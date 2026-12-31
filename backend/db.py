import json
import sys
import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "data.db")
APPS_DIR     = os.path.join(os.path.dirname(__file__), "..", "apps")
WIDGETS_DIR  = os.path.join(os.path.dirname(__file__), "..", "widgets")
THEMES_DIR   = os.path.join(os.path.dirname(__file__), "..", "themes")

_SAFE_ID_CHARS = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-")


def safe_id(value: str) -> str:
    """An app, widget or theme id that becomes one folder name under apps/,
    widgets/ or themes/. Anything else, such as "..", would point outside that
    folder, for example at mvmOS's own data.db with every session in it."""
    if (not value or value[0] in "._-" or ".." in value
            or not set(value) <= _SAFE_ID_CHARS):
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="Invalid id")
    return value


def _deny_attach(action, arg1, arg2, db_name, trigger):
    return sqlite3.SQLITE_DENY if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH) else sqlite3.SQLITE_OK


def connect_own_db(db_path: str) -> sqlite3.Connection:
    """Connection for SQL that an app or widget sends from the browser. The
    SQL is free, but only inside that one file: ATTACH (and VACUUM INTO, which
    attaches) could otherwise open or create any file on the server as root."""
    conn = sqlite3.connect(db_path)
    conn.set_authorizer(_deny_attach)
    return conn


OFFICIAL_STORE_URL         = "https://raw.githubusercontent.com/mvmrik/mvmos-store/main/manifest.json"
OFFICIAL_WIDGETS_STORE_URL = "https://raw.githubusercontent.com/mvmrik/mvmos-store/main/widgets/manifest.json"
OFFICIAL_THEMES_STORE_URL  = "https://raw.githubusercontent.com/mvmrik/mvmos-store/main/themes/manifest.json"

# Single source of truth for built-in system apps (id, name, icon, category).
# Adding a new system app only requires adding an entry here — it is auto-seeded
# into the `plugins` table on every backend startup so it participates in
# Start Menu recent/most-used tracking like any store app.
SYSTEM_APPS = [
    {"id": "terminal",        "name": "Terminal",         "icon": "🖥️", "category": "Developer Tools"},
    {"id": "filemanager",     "name": "File Manager",     "icon": "🗂️", "category": "Utilities"},
    {"id": "msc",             "name": "Sites",            "icon": "🛠️", "category": "Creative"},
    {"id": "appstore",        "name": "App Store",        "icon": "📦", "category": "System & Administration"},
    {"id": "startup-manager", "name": "Startup Manager",  "icon": "🚀", "category": "System & Administration"},
    {"id": "apphub",          "name": "Apps Hub",         "icon": "🧩", "category": "Communication"},
    {"id": "settings",        "name": "Settings",         "icon": "⚙️", "category": "System & Administration"},
    {"id": "notifications",  "name": "Notifications",    "icon": "🔔", "category": "Communication"},
    {"id": "cron-manager",    "name": "Cron Manager",     "icon": "⏰", "category": "System & Administration"},
    {"id": "clipboard",       "name": "Clipboard",        "icon": "📋", "category": "Utilities"},
    {"id": "automations",     "name": "Automations",      "icon": "⚡", "category": "Utilities"},
    {"id": "app-builder",     "name": "App Builder",      "icon": "🧱", "category": "Developer Tools"},
    {"id": "forum",           "name": "Forum",            "icon": "💬", "category": "Communication"},
]


def get_conn():
    """Core data.db. Opened with core's own access even when the caller is a
    confined app going through a sanctioned path (the Platform API, or core
    checking that app's session) — an app still cannot open this file itself,
    because it never gets to name the path."""
    isolation = sys.modules.get("backend.app_isolation")
    if isolation is None:
        conn = sqlite3.connect(DB_PATH)   # isolation not installed (CLI, tests)
    else:
        with isolation.release():
            conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    # WAL lets reads run while a write is in flight — with several users on the
    # desktop at once, this is the difference between waiting and not. The
    # timeout is a ceiling, not a delay: a write takes a few ms, so a queued
    # one gets its turn almost immediately and never reaches 5s in practice.
    # Without it, two simultaneous writes fail instantly with "database is
    # locked" instead of queuing.
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


XDG_DIRS = ["Desktop", "Downloads", "Documents", "Music", "Pictures", "Videos", "Public", "Templates"]


def init_user_dirs():
    home = os.path.expanduser("~")
    if not os.access(home, os.W_OK):
        return
    for d in XDG_DIRS:
        os.makedirs(os.path.join(home, d), exist_ok=True)


def init_db():
    init_user_dirs()
    os.makedirs(APPS_DIR, exist_ok=True)
    os.makedirs(WIDGETS_DIR, exist_ok=True)
    os.makedirs(THEMES_DIR, exist_ok=True)
    with get_conn() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                created_at INTEGER DEFAULT (strftime('%s','now')),
                effective_user TEXT NOT NULL DEFAULT 'root'
            );

            CREATE TABLE IF NOT EXISTS desktop_state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                config TEXT NOT NULL DEFAULT '{}'
            );

            INSERT OR IGNORE INTO desktop_state (id, config) VALUES (1, '{}');

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL DEFAULT '{}'
            );

            CREATE TABLE IF NOT EXISTS stores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                manifest_url TEXT NOT NULL UNIQUE,
                official INTEGER NOT NULL DEFAULT 0,
                added_at INTEGER DEFAULT (strftime('%s','now'))
            );

            CREATE TABLE IF NOT EXISTS plugins (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                icon TEXT NOT NULL DEFAULT '📦',
                category TEXT NOT NULL DEFAULT 'Utilities',
                version TEXT NOT NULL DEFAULT '1.0.0',
                description TEXT NOT NULL DEFAULT '',
                store_id INTEGER REFERENCES stores(id),
                installed_at INTEGER DEFAULT (strftime('%s','now')),
                last_opened_at INTEGER,
                open_count INTEGER NOT NULL DEFAULT 0,
                is_system INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS widget_stores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                manifest_url TEXT NOT NULL UNIQUE,
                official INTEGER NOT NULL DEFAULT 0,
                added_at INTEGER DEFAULT (strftime('%s','now'))
            );

            CREATE TABLE IF NOT EXISTS theme_stores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                manifest_url TEXT NOT NULL UNIQUE,
                official INTEGER NOT NULL DEFAULT 0,
                added_at INTEGER DEFAULT (strftime('%s','now'))
            );

            CREATE TABLE IF NOT EXISTS themes (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                icon TEXT NOT NULL DEFAULT '🎨',
                category TEXT NOT NULL DEFAULT 'Dark',
                version TEXT NOT NULL DEFAULT '1.0.0',
                description TEXT NOT NULL DEFAULT '',
                layout TEXT NOT NULL DEFAULT 'macos',
                store_id INTEGER REFERENCES theme_stores(id),
                installed_at INTEGER DEFAULT (strftime('%s','now')),
                is_active INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS domains (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                domain TEXT UNIQUE,
                path TEXT UNIQUE,
                app_id TEXT NOT NULL REFERENCES plugins(id) ON DELETE CASCADE,
                created_at INTEGER DEFAULT (strftime('%s','now'))
            );

            CREATE TABLE IF NOT EXISTS widgets (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                icon TEXT NOT NULL DEFAULT '🔲',
                category TEXT NOT NULL DEFAULT 'System',
                version TEXT NOT NULL DEFAULT '1.0.0',
                description TEXT NOT NULL DEFAULT '',
                widget_type TEXT NOT NULL DEFAULT 'taskbar',
                store_id INTEGER REFERENCES widget_stores(id),
                installed_at INTEGER DEFAULT (strftime('%s','now')),
                taskbar_order INTEGER,
                desktop_x INTEGER,
                desktop_y INTEGER,
                size TEXT DEFAULT 'm'
            );

            CREATE TABLE IF NOT EXISTS user_totp (
                username TEXT PRIMARY KEY,
                secret TEXT NOT NULL,
                created_at INTEGER DEFAULT (strftime('%s','now'))
            );

            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                kind TEXT NOT NULL DEFAULT 'persistent',
                source TEXT NOT NULL DEFAULT 'system',
                title TEXT NOT NULL,
                body TEXT NOT NULL DEFAULT '',
                action_app TEXT,
                ref TEXT,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                -- Who it is from, as a display name. A notification can come
                -- from another person and not only from the machine.
                sender TEXT,
                -- A notification outlives the moment it was created and is read
                -- by whoever it was addressed to, in whatever language they
                -- happen to be using — which is not necessarily the language of
                -- the person who caused it. So the text is stored twice: title/
                -- body as written (the fallback, and the only form for genuinely
                -- free text), and a translation key plus its variables, which
                -- the reader's own client resolves at the moment it renders.
                title_key TEXT,
                body_key TEXT,
                vars TEXT,
                -- Where clicking it should go. action_app opens an app on the
                -- desktop; this is a plain URL, which is what a public page has.
                link TEXT,
                -- Which surface the recipient is on: 'os' for an mvmOS desktop
                -- account, 'hub' for an Apps Hub profile. The two are separate
                -- audiences that happen to share this table and can even share
                -- a name (a Linux login and an Apps Hub profile both called
                -- "martin" are different people), so the username alone cannot
                -- keep a system notice off a public page.
                audience TEXT NOT NULL DEFAULT 'hub'
            );
            CREATE INDEX IF NOT EXISTS idx_notifications_username ON notifications(username, created_at DESC);

            -- Clipboard: text lives here, files live in <install>/clipboard/.
            -- Ownership is a column, never a folder: audience 'hub' means owner
            -- is an Apps Hub profile id, 'os' means owner is a desktop login.
            CREATE TABLE IF NOT EXISTS clipboard_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                audience TEXT NOT NULL,
                owner TEXT NOT NULL,
                kind TEXT NOT NULL,
                name TEXT,
                mime TEXT,
                size INTEGER NOT NULL DEFAULT 0,
                text TEXT,
                stored TEXT,
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                expires_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_clipboard_owner ON clipboard_items(audience, owner, id DESC);

            -- Automations: rules of an Apps Hub profile (user_id), their
            -- journal, the once-a-day claims, and the owner's switch for rules
            -- between apps (one row, user_id '*').
            CREATE TABLE IF NOT EXISTS automations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                enabled INTEGER NOT NULL DEFAULT 1,
                app TEXT NOT NULL,
                event TEXT,
                schedule TEXT,
                rule TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                last_run TEXT,
                last_status TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_automations_user ON automations(user_id, id);
            CREATE INDEX IF NOT EXISTS idx_automations_event ON automations(enabled, app, event);
            CREATE INDEX IF NOT EXISTS idx_automations_schedule ON automations(enabled, schedule);
            CREATE TABLE IF NOT EXISTS automation_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                automation_id INTEGER NOT NULL,
                ran_at TEXT NOT NULL,
                status TEXT NOT NULL,
                detail TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_automation_runs ON automation_runs(automation_id, id);
            CREATE TABLE IF NOT EXISTS automation_once (
                automation_id INTEGER NOT NULL,
                claim TEXT NOT NULL,
                PRIMARY KEY (automation_id, claim)
            );
            -- The rest of a run that reached a "wait" step: the step to go on
            -- from and when (local time, to the minute), with what the run knew.
            CREATE TABLE IF NOT EXISTS automation_waits (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                automation_id INTEGER NOT NULL,
                due TEXT NOT NULL,
                step INTEGER NOT NULL,
                ctx TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_automation_waits_due ON automation_waits(due);
            -- Rules started by a value: whether the comparison held at the last
            -- check, so the rule runs only when it turns true.
            CREATE TABLE IF NOT EXISTS automation_watch (
                automation_id INTEGER PRIMARY KEY,
                holds INTEGER NOT NULL,
                failing INTEGER NOT NULL DEFAULT 0,
                checked_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS automation_settings (
                user_id TEXT PRIMARY KEY,
                cross INTEGER NOT NULL DEFAULT 0
            );

            -- Terminal: commands a person saved to run with one click. Owner is
            -- the Linux user the desktop session works as.
            CREATE TABLE IF NOT EXISTS saved_commands (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner TEXT NOT NULL,
                name TEXT NOT NULL,
                command TEXT NOT NULL,
                cwd TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_saved_commands_owner ON saved_commands(owner, name);
        """)
        # migrations for existing DBs
        try:
            conn.execute("ALTER TABLE widgets ADD COLUMN size TEXT DEFAULT 'm'")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE domains ADD COLUMN path TEXT")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE domains ADD COLUMN public_mode TEXT")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE plugins ADD COLUMN is_system INTEGER NOT NULL DEFAULT 0")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE notifications ADD COLUMN ref TEXT")
        except Exception:
            pass
        for column in ("sender TEXT", "title_key TEXT", "body_key TEXT", "vars TEXT", "link TEXT",
                       "audience TEXT"):
            try:
                conn.execute(f"ALTER TABLE notifications ADD COLUMN {column}")
            except Exception:
                pass
        # Rows written before audience existed: everything the desktop itself
        # created (system notices, a plugin's own mvmOS.notify()) belongs to the
        # OS account; everything else was addressed to an Apps Hub profile by an
        # app. Runs once — new rows always carry an audience of their own.
        conn.execute(
            "UPDATE notifications SET audience = CASE WHEN source IN ('system','app') "
            "THEN 'os' ELSE 'hub' END WHERE audience IS NULL"
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_notifications_ref ON notifications(username, source, ref)")
        for app in SYSTEM_APPS:
            conn.execute(
                "INSERT INTO plugins (id, name, icon, category, version, description, is_system) "
                "VALUES (?, ?, ?, ?, '1.0.0', '', 1) "
                "ON CONFLICT(id) DO UPDATE SET name=excluded.name, icon=excluded.icon, "
                "category=excluded.category, is_system=1",
                (app["id"], app["name"], app["icon"], app["category"]),
            )
        # An installed app's own manifest is the authority on its identity, so
        # re-read it at startup: an app that changed its name, icon or category
        # in the Store follows without a reinstall, and a renamed app never has
        # to be listed anywhere in core.
        for row in conn.execute("SELECT id FROM plugins WHERE is_system=0").fetchall():
            try:
                with open(os.path.join(APPS_DIR, row["id"], "manifest.json")) as f:
                    mf = json.load(f)
            except Exception:
                continue          # uninstalled, unreadable or hand-made app row
            fields = {k: mf[k] for k in ("name", "icon", "category") if mf.get(k)}
            if fields:
                conn.execute(
                    "UPDATE plugins SET " + ", ".join(f"{k}=?" for k in fields) + " WHERE id=?",
                    (*fields.values(), row["id"]),
                )
        conn.execute(
            "INSERT OR IGNORE INTO stores (name, manifest_url, official) VALUES (?, ?, 1)",
            ("mvmOS Store", OFFICIAL_STORE_URL),
        )
        conn.execute(
            "INSERT OR IGNORE INTO widget_stores (name, manifest_url, official) VALUES (?, ?, 1)",
            ("mvmOS Widgets", OFFICIAL_WIDGETS_STORE_URL),
        )
        conn.execute(
            "INSERT OR IGNORE INTO theme_stores (name, manifest_url, official) VALUES (?, ?, 1)",
            ("mvmOS Themes", OFFICIAL_THEMES_STORE_URL),
        )
        # Seed default theme if no theme is installed
        existing = conn.execute("SELECT id FROM themes LIMIT 1").fetchone()
        if not existing:
            conn.execute(
                "INSERT OR IGNORE INTO themes (id, name, icon, category, version, description, layout, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)",
                ("default", "mvmOS Default", "🖤", "Dark", "1.0.0", "The default dark theme.", "macos"),
            )
