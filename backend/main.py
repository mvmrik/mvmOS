import html
import json
import os
import re
import subprocess
from fastapi import FastAPI, Request
from fastapi.responses import RedirectResponse, HTMLResponse, FileResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.responses import PlainTextResponse


class _MvmStaticFiles(StaticFiles):
    """Frontend static files — blocked for externally-mapped domains."""
    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            host = ""
            for name, value in scope.get("headers", []):
                if name == b"host":
                    host = value.decode().split(":")[0].lower()
                    break
            if host:
                from .db import get_conn as _get_conn
                with _get_conn() as _conn:
                    _row = _conn.execute("SELECT id, public_mode FROM domains WHERE domain = ?", (host,)).fetchone()
                if _row and not (_row["public_mode"] and public_hosts.shared_file(scope.get("path", ""))):
                    await PlainTextResponse("Not Found", status_code=404)(scope, receive, send)
                    return
        await super().__call__(scope, receive, send)


class _AppStaticFiles(StaticFiles):
    """An app folder is a project, not a document root: only apps/<id>/public/
    is reachable. /apps/<id>/main.js therefore reads apps/<id>/public/main.js,
    and everything sitting beside that folder — data.db, db.json, the app's own
    server code — has no URL that reaches it."""
    async def get_response(self, path, scope):
        app_id, _, rest = path.partition("/")
        if not rest:
            return PlainTextResponse("Not Found", status_code=404)
        response = await super().get_response(f"{app_id}/public/{rest}", scope)
        # App assets are revalidated, never cached blind. A ?v=<version> URL is
        # tempting to mark immutable, but the version only moves on a release
        # while the file changes with every edit — so an immutable answer means
        # a developer, and anyone mid-update, is served stale code with no way
        # to refresh short of clearing the cache. Revalidation keeps almost all
        # of the saving (an unchanged file answers 304, a few hundred bytes)
        # and can never hand back a file that no longer exists on disk.
        if response.status_code == 200:
            response.headers["cache-control"] = "no-cache"
        return response


from .db import init_db, get_conn
from .assets import asset, manifest as assets_manifest, versioned_html
from .auth import router as auth_router, get_current_session
from .terminal import router as terminal_router
from .savedcommands import router as savedcommands_router
from .files import router as files_router
from .drives import router as drives_router
from . import shared_files
from .desktop import router as desktop_router
from .settings import router as settings_router
from .premium import router as premium_router
from .users import router as users_router
from .packages import router as packages_router
from .deps import router as deps_router
from .plugins import router as plugins_router
from .system import router as system_router
from .widgets import router as widgets_router
from .themes import router as themes_router
from .updates import router as updates_router
from .newsfeed import router as newsfeed_router
from .forum import router as forum_router
from .cron import router as cron_router
from .domains import router as domains_router
from .projects import router as projects_router
from .backup import router as backup_router
from .scheduler import router as scheduler_router
from .ssh_access import router as ssh_access_router, init_ssh_access_db
from . import ssh_connections
from . import ssh_terminal
from .startup import router as startup_router, _init_startup_db, run_startup_apps
from . import public_hosts
from .apphub import router as apphub_router, public_page_router as apphub_public_router, _init_db as _init_apphub_db, is_app_public
from .apikeys import router as apikeys_router, init_db as _init_apikeys_db
from .notifications import router as notifications_router
from .clipboard import router as clipboard_router, purge_on_startup as _purge_clipboard
from .builder import router as builder_router, refresh_installed as _refresh_builder_apps
from .feed import router as feed_router, init_db as _init_feed_db, mark_actions as _mark_feed_actions
from .automations import router as automations_router, desktop_router as automations_desktop_router, watch_requests as _watch_automations
from .platform_api import router as platform_router
from .extapi import admin_router as extapi_admin_router, pub_router as extapi_pub_router, gateway_router as extapi_gateway_router, wellknown_router as extapi_wellknown_router
from .extensions import router as extensions_router
from .wizard import router as wizard_router
from .notfound import render_404_html
from .db import APPS_DIR, WIDGETS_DIR, THEMES_DIR
from . import app_backends, app_isolation, public_loader, projects

app = FastAPI(title="mvmOS", redirect_slashes=False)

init_db()
shared_files.init_db()
_purge_clipboard()
init_ssh_access_db()
ssh_connections.init_db()
_init_startup_db()
_init_apphub_db()
_init_apikeys_db()
_init_feed_db()

app.include_router(auth_router)
app.include_router(terminal_router)
app.include_router(savedcommands_router)
app.include_router(drives_router)
app.include_router(files_router)
app.include_router(shared_files.router)
app.include_router(desktop_router)
app.include_router(settings_router)
app.include_router(premium_router)
app.include_router(users_router)
app.include_router(packages_router)
app.include_router(deps_router)
app.include_router(plugins_router)
app.include_router(system_router)
app.include_router(widgets_router)
app.include_router(themes_router)
app.include_router(updates_router)
app.include_router(newsfeed_router)
app.include_router(forum_router)
app.include_router(cron_router)
app.include_router(domains_router)
app.include_router(projects_router)
app.include_router(backup_router)
app.include_router(scheduler_router)
app.include_router(ssh_access_router)
app.include_router(ssh_connections.router)
app.include_router(startup_router)
app.include_router(apphub_router)
app.include_router(apikeys_router)
app.include_router(apphub_public_router, prefix="/pub/apphub")
app.include_router(notifications_router)
app.include_router(clipboard_router, prefix="/pub/clipboard")
app.include_router(automations_router, prefix="/pub/automations")
app.include_router(automations_desktop_router)
app.include_router(builder_router)
# A finished write to an app's own /pub/<app>/ routes is an Automations event.
app.middleware("http")(_watch_automations)
# ...and the same write is offered to its author for sharing in Community.
app.middleware("http")(_mark_feed_actions)
app.include_router(feed_router)
app.include_router(platform_router)
app.include_router(extapi_admin_router)
app.include_router(extapi_pub_router)
app.include_router(extapi_gateway_router)
app.include_router(extapi_wellknown_router)
app.include_router(extensions_router)
app.include_router(wizard_router)

app_backends.load_all(app)

@app.on_event("startup")
async def _start_ssh_terminal():
    ssh_terminal.start()


@app.on_event("shutdown")
async def _stop_ssh_terminal():
    ssh_terminal.stop()


@app.on_event("startup")
async def _run_startup_apps():
    await run_startup_apps()


@app.on_event("startup")
async def _premium_heartbeat():
    import asyncio

    from .premium import heartbeat_loop

    asyncio.create_task(heartbeat_loop())


@app.on_event("startup")
async def _news_feed_loop():
    import asyncio

    from .newsfeed import news_loop

    asyncio.create_task(news_loop())


@app.exception_handler(404)
async def _not_found_handler(request: Request, exc):
    accept = request.headers.get("accept", "")
    if "text/html" in accept:
        return HTMLResponse(render_404_html(), status_code=404)
    return PlainTextResponse("Not Found", status_code=404)

FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend")


_PWA_APP_ID_RE = re.compile(r"^[a-zA-Z0-9_-]+$")


def _public_pwa_meta(app_id: str):
    """Metadata for a public app's standalone PWA, or None when unavailable."""
    if app_id == "apphub" or not _PWA_APP_ID_RE.fullmatch(app_id):
        return None
    if public_loader._source_path(app_id) is None or not is_app_public(app_id):
        return None
    mpath = os.path.join(APPS_DIR, app_id, "manifest.json")
    try:
        with open(mpath, encoding="utf-8") as f:
            manifest = json.load(f)
    except (OSError, ValueError):
        return None
    if manifest.get("public_directory") is False:
        return None
    return {
        "id": app_id,
        "name": str(manifest.get("name") or app_id),
        "icon": str(manifest.get("icon") or "📦"),
    }


@app.get("/pub/{app_id}/manifest.webmanifest", include_in_schema=False)
async def public_app_manifest(app_id: str):
    meta = _public_pwa_meta(app_id)
    if not meta:
        return Response(status_code=404)
    base = f"/pub/{app_id}"
    payload = {
        "id": f"{base}/",
        "name": meta["name"],
        "short_name": meta["name"][:30],
        "start_url": f"{base}/",
        "scope": f"{base}/",
        "display": "standalone",
        "background_color": "#1e1e2e",
        "theme_color": "#1e1e2e",
        "icons": [
            {"src": f"{base}/pwa-icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any maskable"},
            {"src": f"{base}/pwa-icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"},
            {"src": f"{base}/pwa-icon.svg", "sizes": "any", "type":"image/svg+xml", "purpose": "any"},
        ],
    }
    return Response(json.dumps(payload, ensure_ascii=False), media_type="application/manifest+json")


def _public_pwa_icon_svg(meta: dict) -> str:
    icon = html.escape(meta["icon"])
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#89b4fa"/>
<text x="256" y="365" text-anchor="middle" font-size="350" font-family="Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif">{icon}</text>
</svg>'''


@app.get("/pub/{app_id}/pwa-icon.svg", include_in_schema=False)
async def public_app_icon(app_id: str):
    meta = _public_pwa_meta(app_id)
    if not meta:
        return Response(status_code=404)
    return Response(_public_pwa_icon_svg(meta), media_type="image/svg+xml")


@app.get("/pub/{app_id}/pwa-icon-{size}.png", include_in_schema=False)
def public_app_icon_png(app_id: str, size: int):
    meta = _public_pwa_meta(app_id)
    if not meta or size not in (192, 512):
        return Response(status_code=404)
    prepared = os.path.join(
        os.path.dirname(__file__), "apphub_pub", "pwa-icons", f"{app_id}-{size}.png"
    )
    if os.path.isfile(prepared):
        return FileResponse(prepared, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})
    try:
        image = subprocess.run(
            ["convert", "-background", "none", "svg:-", "-resize", f"{size}x{size}", "png:-"],
            input=_public_pwa_icon_svg(meta).encode(), stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, check=True, timeout=5,
        ).stdout
    except (OSError, subprocess.SubprocessError):
        # Without ImageMagick the icon is a plain square in the app's colour: a browser still accepts it
        # for installing the page, which needs a PNG of this size.
        image = _plain_png(size, (0x89, 0xb4, 0xfa))
    return Response(image, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


def _plain_png(size: int, rgb: tuple) -> bytes:
    """A square PNG of one colour, made without any image library."""
    import struct, zlib
    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xffffffff)
    row = b"\x00" + bytes(rgb) * size
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(row * size, 9)) + chunk(b"IEND", b""))


@app.get("/pub/{app_id}/pwa-sw.js", include_in_schema=False)
async def public_app_service_worker(app_id: str):
    if not _public_pwa_meta(app_id):
        return Response(status_code=404)
    # A fetch listener is required for installability; deliberately do not
    # cache user-specific app data or Apps Hub tokens.
    worker = "self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',()=>{});"
    return Response(worker, media_type="application/javascript", headers={"Cache-Control": "no-cache"})


def _public_pwa_snippet(app_id: str) -> str:
    """Head and body additions that offer a native PWA install for public apps."""
    meta = _public_pwa_meta(app_id)
    if not meta:
        return ""
    base = f"/pub/{app_id}"
    name_js = json.dumps(meta["name"], ensure_ascii=False)
    return f'''<link rel="manifest" href="{base}/manifest.webmanifest">
<meta name="theme-color" content="#1e1e2e">
<link rel="apple-touch-icon" href="{base}/pwa-icon-192.png">
<script>(function(){{let p;const b=document.createElement('button');b.hidden=true;b.type='button';b.textContent=(function(){{var m={{bg:'Инсталирай ',fr:'Installer ',es:'Instalar ',de:'Installieren ',ru:'Установить ',ja:'インストール ',pt:'Instalar ',zh:'安装 '}};var l=(navigator.language||'').toLowerCase();for(var k in m){{if(l.indexOf(k)===0)return m[k];}}return 'Install ';}})()+{name_js};b.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;border:0;border-radius:999px;padding:10px 16px;background:#89b4fa;color:#1e1e2e;font:700 14px system-ui;box-shadow:0 4px 16px #0008;cursor:pointer';window.addEventListener('beforeinstallprompt',e=>{{e.preventDefault();p=e;b.hidden=false;}});b.onclick=async()=>{{if(!p)return;p.prompt();await p.userChoice;p=null;b.hidden=true;}};window.addEventListener('appinstalled',()=>b.remove());if('serviceWorker'in navigator)navigator.serviceWorker.register('{base}/pwa-sw.js').catch(()=>{{}});document.addEventListener('DOMContentLoaded',()=>document.body.appendChild(b));}})();</script>'''




_IS_PUBLIC_SERVER = os.environ.get("MVMOS_PUBLIC") == "1"

@app.middleware("http")
async def ai_credit_confirmation(request: Request, call_next):
    from .apphub import ai_credit_confirmation as confirmation
    amount = request.headers.get("X-AI-Credits", "")
    token = confirmation.set(int(amount) if amount.isascii() and amount.isdecimal() and len(amount) <= 12 else None)
    try:
        return await call_next(request)
    finally:
        confirmation.reset(token)


@app.middleware("http")
async def auth_middleware(request: Request, call_next):
    host = request.headers.get("host", "").split(":")[0].lower()
    with get_conn() as conn:
        is_external = conn.execute("SELECT id FROM domains WHERE domain = ?", (host,)).fetchone()
    if is_external:
        return await call_next(request)

    path = request.url.path

    # Check if path is a registered subpath site
    with get_conn() as conn:
        subpath_rows = conn.execute("SELECT path FROM domains WHERE path IS NOT NULL").fetchall()
    for row in subpath_rows:
        prefix = row["path"].rstrip("/")
        if path == prefix or path.startswith(prefix + "/"):
            return await call_next(request)

    # How an AI client finds where to connect with an invitation (OAuth
    # discovery). They only describe public addresses under /pub/api/v1.
    # The same names without a path are asked for as a fallback; they answer
    # a plain 404 instead of sending the client to the login page.
    if path.startswith(("/.well-known/oauth-authorization-server/pub/api/v1/", "/.well-known/oauth-protected-resource/pub/api/v1/",
                        "/.well-known/openid-configuration/pub/api/v1/")) or path in (
            "/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource", "/.well-known/openid-configuration"):
        return await call_next(request)

    # Public server mode — only /pub/* is allowed, everything else is 404
    if _IS_PUBLIC_SERVER:
        if path.startswith("/pub/"):
            return await call_next(request)
        return Response(status_code=404)

    public = {"/login", "/login/totp", "/favicon.ico"}
    # /api/platform/ is reachable with an Apps Hub token instead of a desktop
    # session — a public page has no session cookie at all. Each endpoint
    # checks the identity it needs and 401s on its own.
    if path in public or path.startswith("/api/scheduler/") or path.startswith("/api/platform/") or path.startswith("/static") or path.startswith("/pub/") or path.startswith("/api/pub/") or path.endswith((".js", ".css", ".ico", ".png", ".svg", ".webp", ".jpg", ".jpeg", ".woff", ".woff2", ".webmanifest")) or "/public/" in path or path.endswith("/public"):
        return await call_next(request)

    # Public app pages also import ES modules from the app static mount.
    if path.startswith("/apps/") and path.endswith(".mjs"):
        return await call_next(request)

    # Generic opt-out for app-backend routes that are already protected by
    # their own secret (e.g. webhook callbacks from a third-party server that
    # can never carry an mvmOS session cookie). See app_backends.py.
    if app_backends.allows_no_session(request.app.routes, request.scope):
        return await call_next(request)
    token = request.cookies.get("session")
    if not token:
        return RedirectResponse(url="/login")
    with get_conn() as conn:
        row = conn.execute("SELECT token FROM sessions WHERE token = ?", (token,)).fetchone()
    if not row:
        return RedirectResponse(url="/login")
    return await call_next(request)


@app.middleware("http")
async def domain_middleware(request: Request, call_next):
    host = request.headers.get("host", "").split(":")[0].lower()

    # Check subpath-mapped sites first
    req_path = request.url.path
    if not req_path.endswith((".js", ".css", ".ico", ".png", ".svg", ".webp", ".jpg", ".jpeg", ".woff", ".woff2", ".json", ".html", ".txt", ".map")):
        with get_conn() as conn:
            rows = conn.execute(
                "SELECT app_id, path FROM domains WHERE path IS NOT NULL ORDER BY length(path) DESC"
            ).fetchall()
        for row in rows:
            prefix = row["path"].rstrip("/")
            if req_path == prefix or req_path.startswith(prefix + "/"):
                subpath = req_path[len(prefix):]
                return await _dispatch_public(row["app_id"], subpath, request)

    # Check external domain mapping
    with get_conn() as conn:
        row = conn.execute("SELECT app_id, public_mode FROM domains WHERE domain = ?", (host,)).fetchone()
    if not row:
        return await call_next(request)

    # Apps Hub / single-app host: the public pages' own routes and shared files
    # go to the normal handlers; the page itself and anything else is served below.
    if row["public_mode"] and request.url.path != "/" and public_hosts.allows(row["public_mode"], row["app_id"], request.url.path):
        response = await call_next(request)
        # A single-app host lists only that app on the Apps Hub shelf: the others
        # are not served here, so a tile for them could only lead to a 404.
        if row["public_mode"] == "app" and request.url.path == "/api/pub/apphub/apps" and response.status_code == 200:
            return await public_hosts.only_app(response, row["app_id"])
        return response

    # Block .py files always
    if request.url.path.endswith(".py"):
        return Response(status_code=404)

    app_id = row["app_id"]
    path = request.url.path.rstrip("/") or "/"

    # Serve static files from public/
    public_dir = public_loader.get_app_public_dir(app_id)
    return await _dispatch_public(app_id, path, request)


_PUB_APP_RE = re.compile(r"^/pub/([a-zA-Z0-9_-]+)/")
_APPS_PUBLIC_RE = re.compile(r"^/apps/[a-zA-Z0-9_-]+/public(/|$)")


def _app_wants_public_chrome(app_id: str) -> bool:
    """Manifest opt-out: an app can set "public_chrome": false to render fully
    standalone public pages (own header/footer/identity) with no injected
    Apps Hub chrome — e.g. an app whose public pages are end-user-owned sites,
    not the app's own public interface."""
    import json
    mpath = os.path.join(APPS_DIR, app_id, "manifest.json")
    try:
        with open(mpath) as f:
            m = json.load(f)
    except Exception:
        return True
    return m.get("public_chrome", True) is not False


_PUBLIC_THEME_BOOTSTRAP = """<script>(function(){try{var r=document.documentElement,t=localStorage.getItem('apphub_theme'),f=localStorage.getItem('apphub_font_size')||'md',s={sm:'90%',md:'100%',lg:'112%',xl:'125%',xxl:'140%',xxxl:'155%'};if(t==='auto')t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';r.style.fontSize=s[f]||s.md;if(t==='light'){r.style.cssText+=';--bg:#f6f8fa;--surface1:#ffffff;--surface2:#eaeef2;--border:#d0d7de;--fg:#1f2328;--fg2:#656d76;--accent:#0969da;--green:#1a7f37;--red:#cf222e;--yellow:#9a6700;--pub-bg:#f6f8fa;--pub-surface1:#ffffff;--pub-surface2:#eaeef2;--pub-border:#d0d7de;--pub-fg:#1f2328;--pub-fg2:#656d76;--pub-dim:#8c959f;--pub-crust:#eef1f4;--pub-accent:#0969da;--pub-accent-hover:#0860ca;--pub-green:#1a7f37;--pub-red:#cf222e;--pub-yellow:#9a6700;--pub-warning:#9a6700'}}catch(e){}})();</script>""" + f'<script src="{asset("/accent-contrast.js")}"></script>'

_LANG_BOOTSTRAP_CACHE: dict = {}

def _public_lang_bootstrap(browser_only: bool = False) -> str:
    """Runs before /i18n/i18n.js (included later, in <body>) so that loader
    sees window.mvmOS.pubLang already set and never touches the desktop-only
    /api/settings endpoint (401s with no OS session — see
    frontend/i18n/i18n.js). Mirrors the theme bootstrap above: last-known
    preference is cached in localStorage by apphub_pub/index.html's Settings
    tab, 'auto' resolved here from navigator.language against whatever
    languages core actually ships (frontend/i18n/*.js) rather than a
    hardcoded pair, so a newly added language file is picked up for real
    per-visitor detection with no change needed here. A recipient-facing
    mvmShare link is deliberately browser-only: it must not inherit an Apps
    Hub profile or a previous visitor's preference from this shared origin."""
    cache_key = "browser_only" if browser_only else "default"
    i18n_dir = os.path.join(os.path.dirname(__file__), "..", "frontend", "i18n")
    # Cached rather than listed per request, since this runs for every public
    # HTML response. The key is the files' own mtimes, not the directory's: a
    # language file edited in place leaves the directory untouched, so a cache
    # keyed on the directory kept handing out the previous stamp and browsers
    # went on serving the language table from before the edit — every new key
    # rendering as its raw name until the process happened to restart.
    try:
        entries = sorted(
            (f[:-3], int(os.path.getmtime(os.path.join(i18n_dir, f))))
            for f in os.listdir(i18n_dir) if f.endswith(".js") and f != "i18n.js"
        )
    except OSError:
        entries = [("en", 0)]
    stamp = tuple(entries)
    cached = _LANG_BOOTSTRAP_CACHE.get(cache_key)
    if cached and cached.get("stamp") == stamp:
        return cached["html"]
    langs_js  = json.dumps([code for code, _ in entries])
    stamps_js = json.dumps({code: mt for code, mt in entries})
    # document.write is deliberate. The language is only knowable on the client
    # (localStorage, then navigator.language), so the server cannot put a plain
    # <script src> here — and every other way of loading it is asynchronous,
    # which means the page paints before the table exists. That is what made the
    # header render "Home"/"Profile" from layout.js's English fallbacks and then
    # visibly flip to Bulgarian a moment later. Written during head parsing this
    # blocks until the table is in place, so the first paint is already
    # translated. The stamp is each file's mtime rather than Date.now(), so the
    # browser really caches it instead of re-fetching ~80 KB on every page.
    html = (
        "<script>(function(){try{window.mvmOS=window.mvmOS||{};"
        "var avail=" + langs_js + ",stamps=" + stamps_js + ";"
        "window.mvmOS.availableLangs=avail;"
        "window.mvmOS.langStamps=stamps;"
        "window.mvmOS.browserLanguageOnly=" + ("true" if browser_only else "false") + ";"
        "window.mvmOS.publicSharePage=" + ("true" if browser_only else "false") + ";"
        "var l=" + ("'auto'" if browser_only else "localStorage.getItem('apphub_language')||'auto'") + ";"
        "if(l==='auto'){"
        "var nav=(navigator.language||'en').toLowerCase();"
        "l=avail.find(function(x){return nav.indexOf(x)===0})||'en';"
        "}"
        "window.mvmOS.pubLang=l;"
        "document.write('<scr'+'ipt src=\"/i18n/'+l+'.js?v='+(stamps[l]||0)+'\"><\\/scr'+'ipt>');"
        "}catch(e){}})();</script>"
    )
    _LANG_BOOTSTRAP_CACHE[cache_key] = {"stamp": stamp, "html": html}
    return html


@app.middleware("http")
async def block_apps_public_middleware(request: Request, call_next):
    """/apps/<id>/public/... is a static-file backdoor into the same pages
    served properly at /pub/<id>/ (auth checks, layout injection). Block it
    so /pub/<id>/ is the only real entry point."""
    if _APPS_PUBLIC_RE.match(request.url.path):
        return Response(status_code=404)
    return await call_next(request)



@app.middleware("http")
async def extension_bridge_middleware(request: Request, call_next):
    """Add frontend/extension-bridge.js to every public HTML page, so any page
    shown inside the mvmOS Apps browser extension can learn which site the
    user is on. Game pages under /api/pub/ get it as well, since that is where
    a game actually runs. Outside the extension the script does nothing."""
    response = await call_next(request)
    path = request.url.path
    if (not (path.startswith("/pub/") or path.startswith("/api/pub/"))
            or not response.headers.get("content-type", "").startswith("text/html")
            or response.headers.get("X-Mvm-No-Public-Chrome") == "1"):
        return response
    body = b""
    async for chunk in response.body_iterator:
        body += chunk if isinstance(chunk, bytes) else chunk.encode()
    html = body.decode("utf-8", errors="ignore")
    bridge_path = os.path.join(os.path.dirname(__file__), "..", "frontend", "extension-bridge.js")
    try:
        version = int(os.path.getmtime(bridge_path))
    except OSError:
        version = 0
    snippet = f'<script src="/extension-bridge.js?v={version}"></script>'
    html = html.replace("</head>", snippet + "</head>", 1) if "</head>" in html else snippet + html
    headers = dict(response.headers)
    for h in ("content-length", "etag", "last-modified", "accept-ranges"):
        headers.pop(h, None)
    return Response(content=html, status_code=response.status_code, headers=headers, media_type="text/html")


@app.middleware("http")
async def layout_inject_middleware(request: Request, call_next):
    """Auto-inject the shared header/footer chrome (backend/apphub_pub/layout.js)
    into every /pub/<app>/ HTML page. Apps never include this themselves — it's
    added centrally here so every public app gets it for free, including future ones."""
    response = await call_next(request)
    m = _PUB_APP_RE.match(request.url.path)
    if (not m or not response.headers.get("content-type", "").startswith("text/html")
            or response.headers.get("X-Mvm-No-Public-Chrome") == "1"):
        return response
    app_id = m.group(1)
    # A received mvmShare link is a tiny decrypt-and-open page, not an Apps
    # Hub destination. Its URL is replaced as soon as the browser decrypts it.
    is_mvmshare_recipient = (
        app_id == "mvmshare"
        and request.url.path.startswith("/pub/mvmshare/s/")
    )
    wants_public_chrome = _app_wants_public_chrome(app_id)
    # A browser-extension popup embeds this page as its whole interface, so the
    # Apps Hub header, footer and navigation have nothing to offer there — the
    # popup already shows the app name and its own settings button, and the
    # chrome only costs a visible extra load. The same page opened normally is
    # untouched: the flag is set by the extension shell, not by the app.
    ext_popup = request.query_params.get("ext") == "1"

    body = b""
    async for chunk in response.body_iterator:
        body += chunk if isinstance(chunk, bytes) else chunk.encode()

    html = body.decode("utf-8", errors="ignore")
    if ext_popup:
        # The popup page stays as the app wrote it, apart from the shared date
        # and time control, which apps in the popup need as much as anywhere.
        picker_snippet = (f'<script src="{asset("/datetime-picker.js")}"></script>'
                          f'<script src="{asset("/units.js")}"></script>'
                          f'<script src="{asset("/file-picker.js")}"></script>'
                          f'<script src="{asset("/uploader.js")}"></script>')
        html = html.replace("</head>", picker_snippet + "</head>", 1) if "</head>" in html else picker_snippet + html
        headers = dict(response.headers)
        for h in ("content-length", "etag", "last-modified", "accept-ranges"):
            headers.pop(h, None)
        return Response(content=html, status_code=response.status_code, headers=headers, media_type="text/html")
    # Every file the app's page names goes through asset(), whichever route
    # served the page, so a changed script never arrives stale from a cache.
    path = request.url.path
    html = versioned_html(html, path if path.endswith("/") else path.rsplit("/", 1)[0] + "/")
    # Asked before the asset list goes in: that list names layout.js too.
    has_layout = "/pub/apphub/layout.js" in html
    # The page's own scripts get window.asset too, before anything of theirs runs,
    # so a file they load themselves is versioned like the ones named in the HTML.
    boot = f'<script>window.__assets={assets_manifest()}</script><script src="{asset("/asset.js")}"></script><script src="{asset("/ai-credits.js")}"></script>'
    html, n = re.subn(r"<head\b[^>]*>", lambda h: h.group(0) + boot, html, count=1)
    if not n:
        html = boot + html
    picker_snippet = (f'<script src="{asset("/datetime-picker.js")}"></script>'
                      f'<script src="{asset("/units.js")}"></script>'
                      f'<script src="{asset("/file-picker.js")}"></script>'
                      f'<script src="{asset("/uploader.js")}"></script>')
    html = html.replace("</head>", picker_snippet + "</head>", 1) if "</head>" in html else picker_snippet + html
    keyboard_snippet = f'<script src="{asset("/keyboard-preference.js")}" data-mvm-keyboard-scope="public"></script>'
    html = html.replace("</head>", keyboard_snippet + "</head>", 1) if "</head>" in html else keyboard_snippet + html

    if is_mvmshare_recipient or not wants_public_chrome or has_layout:
        snippet = ""
    else:
        snippet = f'<script src="{asset("/pub/apphub/layout.js")}" data-mvm-app="{app_id}"></script>'
    if snippet:
        html = html.replace("</body>", snippet + "</body>", 1) if "</body>" in html else html + snippet
    pwa = None if is_mvmshare_recipient or not wants_public_chrome else _public_pwa_snippet(app_id)
    if pwa:
        html = html.replace("</head>", pwa + "</head>", 1) if "</head>" in html else pwa + html
    html = html.replace("</head>", _PUBLIC_THEME_BOOTSTRAP + "</head>", 1) if "</head>" in html else _PUBLIC_THEME_BOOTSTRAP + html
    browser_language_only = is_mvmshare_recipient
    lang_bootstrap = _public_lang_bootstrap(browser_only=browser_language_only)
    html = html.replace("</head>", lang_bootstrap + "</head>", 1) if "</head>" in html else lang_bootstrap + html

    headers = dict(response.headers)
    for h in ("content-length", "etag", "last-modified", "accept-ranges"):
        headers.pop(h, None)
    return Response(content=html, status_code=response.status_code, headers=headers, media_type="text/html")


def _versioned_html():
    index_path = os.path.join(FRONTEND_DIR, "index.html")
    html = open(index_path).read()

    # Every local file the page names goes through asset(), the same function
    # the browser has as window.asset, so a changed file always has a new URL.
    html = re.sub(r'\b(src|href)="(/[^"]*)"', lambda m: f'{m.group(1)}="{asset(m.group(2))}"', html)
    boot = f'<script>window.__assets={assets_manifest()}</script><script src="{asset("/asset.js")}"></script><script src="{asset("/ai-credits.js")}"></script>'
    html = html.replace("<head>", "<head>" + boot, 1)

    # Inject mvmOS version as meta tag
    try:
        version_path = os.path.join(os.path.dirname(FRONTEND_DIR), "version.txt")
        mvmos_version = open(version_path).read().strip()
        html = html.replace('<meta charset="UTF-8">', f'<meta charset="UTF-8">\n<meta name="mvmos-version" content="{mvmos_version}">')
    except Exception:
        pass

    return html


@app.get("/")
async def serve_index(request: Request):
    host = request.headers.get("host", "").split(":")[0].lower()
    with get_conn() as conn:
        is_external = conn.execute("SELECT id FROM domains WHERE domain = ?", (host,)).fetchone()
    if is_external:
        return Response(status_code=404)
    return HTMLResponse(_versioned_html())


async def _dispatch_public(app_id: str, subpath: str, request: Request) -> Response:
    """Serve a public app — static files first, then API routes, then SPA fallback."""
    import httpx
    path = "/" + subpath.lstrip("/") if subpath else "/"
    public_dir = public_loader.get_app_public_dir(app_id)

    # Block .py files
    if path.endswith(".py"):
        return Response(status_code=404)

    # Exact static file
    if public_dir:
        rel = path.lstrip("/")
        exact = os.path.join(public_dir, rel)
        if rel and os.path.isfile(exact) and not exact.endswith(".py"):
            return FileResponse(exact)
        index = os.path.join(public_dir, rel, "index.html") if rel else os.path.join(public_dir, "index.html")
        if os.path.isfile(index):
            return FileResponse(index)

    # API route via httpx ASGI
    pub_path = f"/pub/{app_id}{path}"
    qs = request.scope.get("query_string", b"")
    url = f"http://testserver{pub_path}"
    if qs:
        url += f"?{qs.decode()}"
    body_bytes = await request.body()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
        r = await client.request(
            method=request.method,
            url=url,
            content=body_bytes,
            headers={k: v for k, v in request.headers.items()
                     if k.lower() not in ("host", "content-length")},
        )

    if r.status_code == 404 and public_dir:
        index = os.path.join(public_dir, "index.html")
        if os.path.isfile(index):
            return FileResponse(index)

    skip = {"content-encoding", "transfer-encoding", "content-length"}
    return Response(content=r.content, status_code=r.status_code,
                    headers={k: v for k, v in r.headers.items() if k.lower() not in skip})



# Confine apps/<id>/ server code to its own folder before any of it is loaded.
# Core and backend/apps/<id>/ are unaffected — only an app's own module and
# routes run confined, so an app cannot open core data.db or a sibling app's
# files. Anything it legitimately needs goes through /api/platform/.
app_isolation.install()

# Load app-specific public routes after the core public PWA routes above.
# This keeps /pub/<app>/manifest.webmanifest and its worker from being
# swallowed by an app's optional SPA catch-all route.
try:
    _refresh_builder_apps()
except Exception as _e:   # a damaged app made here must never stop the server
    print(f"[builder] refresh failed: {_e}")
public_loader.load_all(app)
projects.init(app)

app.mount("/apps", _AppStaticFiles(directory=APPS_DIR, html=True), name="apps")
app.mount("/widgets", StaticFiles(directory=WIDGETS_DIR), name="widgets")
app.mount("/themes", StaticFiles(directory=THEMES_DIR), name="themes")
app.mount("/", _MvmStaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")


app.middleware("http")(shared_files.cors_middleware)
