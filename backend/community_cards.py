"""Private Apps Hub cards published and handled by installed app backends."""

import inspect
import json
import logging
import math
import re
import secrets
import sys
import time
from datetime import datetime, timezone
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from . import app_isolation
from .apphub import _confine_app, _db

log = logging.getLogger(__name__)
APP_ID = re.compile(r"[a-zA-Z0-9_-]{1,64}")
Identifier = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")]
Text = Annotated[str, Field(min_length=1, max_length=5000)]
Localized = Text | Annotated[dict[str, Text], Field(min_length=1, max_length=12)]
Status = Literal["completed", "declined", "cancelled"]


class CardField(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Identifier
    label: Localized
    type: Literal["text", "number", "select"]
    required: bool = False
    options: Annotated[dict[Identifier, Localized], Field(max_length=30)] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check_options(self):
        if (self.type == "select") != bool(self.options):
            raise ValueError("Select fields require options")
        return self


class CardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Identifier
    label: Localized
    fields: Annotated[list[Identifier], Field(max_length=8)] = Field(default_factory=list)
    primary: bool = False
    opens_page: bool = False


class CardContent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Localized
    source: Localized
    fields: Annotated[list[CardField], Field(max_length=8)] = Field(default_factory=list)
    actions: Annotated[list[CardAction], Field(max_length=6)] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_ids(self):
        field_ids = {field.id for field in self.fields}
        action_ids = {action.id for action in self.actions}
        if len(field_ids) != len(self.fields) or len(action_ids) != len(self.actions) or "later" in action_ids:
            raise ValueError("Duplicate or reserved field/action ID")
        if any(set(action.fields) - field_ids for action in self.actions):
            raise ValueError("Action references an unknown field")
        return self


class CardActionBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    action: Identifier
    values: Annotated[dict[Identifier, str | int | float], Field(max_length=8)] = Field(default_factory=dict)


def init_db(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS feed_cards (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            app_id TEXT NOT NULL,
            app_key TEXT NOT NULL,
            recipient_id TEXT NOT NULL REFERENCES public_users(id) ON DELETE CASCADE,
            author_id TEXT REFERENCES public_users(id) ON DELETE SET NULL,
            content TEXT NOT NULL,
            important INTEGER NOT NULL,
            seen INTEGER NOT NULL DEFAULT 0,
            state TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL,
            sort_at TEXT,
            expires_at TEXT,
            claim TEXT,
            claim_until REAL,
            UNIQUE (app_id, recipient_id, app_key)
        );
        CREATE INDEX IF NOT EXISTS feed_cards_recipient ON feed_cards(recipient_id, state, created_at);
        CREATE INDEX IF NOT EXISTS feed_cards_source ON feed_cards(app_id, app_key);
    """)


def _now():
    return datetime.now(timezone.utc).isoformat()


def _check_app(app_id):
    root = app_isolation._current_root()
    if not APP_ID.fullmatch(app_id) or (root and root.rsplit("/", 1)[-1] != app_id):
        raise PermissionError("Invalid Community card source")


def publish(app_id: str, key: str, recipient_id: str, *, text: Localized, source: Localized,
            author_id: str | None = None, important: bool = False, expires_at: datetime | None = None,
            fields=(), actions=()):
    """Publish once per app, recipient and key. Use a new key for a new event."""
    _check_app(app_id)
    if not key or len(key) > 160 or (expires_at and expires_at.utcoffset() is None):
        raise ValueError("Invalid Community card key or expiry")
    content = CardContent(text=text, source=source, fields=fields, actions=actions).model_dump_json()
    expiry = expires_at.astimezone(timezone.utc).isoformat() if expires_at else None
    with _db() as conn:
        return bool(conn.execute("""
            INSERT INTO feed_cards (app_id, app_key, recipient_id, author_id, content, important, created_at, expires_at)
            SELECT ?, ?, id, (SELECT id FROM public_users WHERE id=?), ?, ?, ?, ?
            FROM public_users WHERE id=?
            ON CONFLICT(app_id, recipient_id, app_key) DO NOTHING
        """, (app_id, key, author_id, content, int(important), _now(), expiry, recipient_id)).rowcount)


def finish(app_id: str, keys, state: Status = "cancelled"):
    """Close the app's pending cards when an event changes elsewhere."""
    _check_app(app_id)
    if state not in ("completed", "declined", "cancelled"):
        raise ValueError("Invalid Community card state")
    with _db() as conn:
        conn.executemany("""
            UPDATE feed_cards SET state=?, claim=NULL, claim_until=NULL
            WHERE app_id=? AND app_key=? AND state='pending'
        """, ((state, app_id, key) for key in keys))
    _resolve_notifications(app_id, keys)


def _resolve_notifications(app_id, keys):
    """A card and a bell notification about the same event share the app's key
    as their ref; once the card is settled the notification is read too."""
    module = sys.modules.get("backend.notifications")
    if module:
        module.resolve(app_id, keys)


def _hook(app_id, name):
    for prefix in ("app_public_", "app_desktop_", "app_backend_"):
        hook = getattr(sys.modules.get(prefix + app_id), name, None)
        if callable(hook):
            return hook
    return None


def reconcile(user_id):
    """Expire cards and let an app validate the availability of its events in bulk."""
    with _db() as conn:
        conn.execute("""
            UPDATE feed_cards SET state='expired', claim=NULL, claim_until=NULL
            WHERE recipient_id=? AND state='pending' AND expires_at<=?
        """, (user_id, _now()))
        rows = conn.execute("""
            SELECT id, app_id, app_key FROM feed_cards
            WHERE recipient_id=? AND state='pending' AND (claim IS NULL OR claim_until<=?)
        """, (user_id, time.time())).fetchall()
    groups = {}
    for row in rows:
        groups.setdefault(row["app_id"], {})[row["app_key"]] = row["id"]
    invalid = []
    for app_id, ids in groups.items():
        hook = _hook(app_id, "_community_available")
        if not callable(hook):
            continue
        try:
            with _confine_app(app_id):
                available = set(hook(user_id, tuple(ids)))
            invalid.extend((ids[key],) for key in ids.keys() - available)
        except Exception:
            log.exception("Community availability check failed for %s", app_id)
    if invalid:
        with _db() as conn:
            conn.executemany("""
                UPDATE feed_cards SET state='cancelled', claim=NULL, claim_until=NULL
                WHERE id=? AND state='pending' AND (claim IS NULL OR claim_until<=unixepoch())
            """, invalid)


def serialize(row, author):
    pending = row["state"] == "pending"
    content = json.loads(row["content"])
    if not pending:
        content.update(fields=[], actions=[])
    return dict(content, kind="card", id=row["id"], app_id=row["app_id"], author=author,
                state=row["state"], important=pending and bool(row["important"]),
                created_at=row["created_at"], sort_at=row["sort_at"])


def _values(content, action, values):
    fields = {field.id: field for field in content.fields if field.id in action.fields}
    if set(values) - fields.keys():
        raise HTTPException(422, "feed_card_invalid_values")
    clean = {}
    for key, field in fields.items():
        value = values.get(key)
        if value is None or value == "":
            if field.required:
                raise HTTPException(422, "feed_card_invalid_values")
            continue
        valid = (
            (field.type == "text" and isinstance(value, str) and len(value) <= 2000)
            or (field.type == "number" and type(value) in (int, float)
                and abs(value) <= 1e15 and math.isfinite(value))
            or (field.type == "select" and isinstance(value, str) and value in field.options)
        )
        if not valid:
            raise HTTPException(422, "feed_card_invalid_values")
        clean[key] = value
    return clean


def _destination(value):
    if not isinstance(value, str) or not re.fullmatch(r"/(?!/)[^\\\s]*", value):
        raise ValueError("Invalid Community destination")
    parsed = urlsplit(value)
    if parsed.scheme or parsed.netloc:
        raise ValueError("Invalid Community destination")
    return value


async def act(card_id, user_id, body):
    reconcile(user_id)
    now = time.time()
    claim = secrets.token_hex(16)
    with _db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM feed_cards WHERE id=? AND recipient_id=?", (card_id, user_id)).fetchone()
        if not row:
            raise HTTPException(404)
        if row["state"] != "pending":
            return {"state": row["state"]}
        if row["claim_until"] and row["claim_until"] > now:
            raise HTTPException(409, "feed_card_busy")
        if body.action == "later":
            if body.values:
                raise HTTPException(422, "feed_card_invalid_values")
            sort_at = _now() if row["important"] else row["sort_at"]
            conn.execute("UPDATE feed_cards SET important=0, seen=1, sort_at=? WHERE id=?", (sort_at, card_id))
            return {"state": "pending", "important": False, "sort_at": sort_at}
        content = CardContent.model_validate_json(row["content"])
        action = next((action for action in content.actions if action.id == body.action), None)
        if not action:
            raise HTTPException(422, "feed_card_invalid_values")
        values = _values(content, action, body.values)
        hook = _hook(row["app_id"], "_community_action")
        if not callable(hook):
            raise HTTPException(409, "feed_card_unavailable")
        conn.execute("UPDATE feed_cards SET claim=?, claim_until=? WHERE id=?", (claim, now + 60, card_id))

    try:
        # The hook receives an authenticated recipient and a stable idempotency
        # key. The app owns the domain change and can safely replay it.
        with _confine_app(row["app_id"]):
            result = hook(user_id, row["app_key"], action.id, values, f"{card_id}:{action.id}")
            if inspect.isawaitable(result):
                result = await result
        state = result["state"]
        if state not in ("pending", "completed", "declined", "cancelled"):
            raise ValueError("Invalid Community action state")
        destination = _destination(result["url"]) if "url" in result else None
        with _db() as conn:
            changed = conn.execute("""
                UPDATE feed_cards SET state=?, seen=1, claim=NULL, claim_until=NULL
                WHERE id=? AND claim=?
            """, (state, card_id, claim)).rowcount
            if not changed:
                current = conn.execute("SELECT state FROM feed_cards WHERE id=?", (card_id,)).fetchone()
                return {"state": current["state"] if current else "cancelled"}
        if state != "pending":
            _resolve_notifications(row["app_id"], [row["app_key"]])
        return {"state": state, "url": destination}
    except HTTPException as exc:
        # Keep app errors private; the Community UI can retry.
        raise HTTPException(exc.status_code, "feed_card_unavailable") from None
    except Exception:
        log.exception("Community action failed for %s", row["app_id"])
        raise HTTPException(502, "feed_card_unavailable") from None
    finally:
        with _db() as conn:
            conn.execute("UPDATE feed_cards SET claim=NULL, claim_until=NULL WHERE id=? AND claim=?", (card_id, claim))
