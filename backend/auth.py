import asyncio
import os
import subprocess
import pwd as _pwd
import secrets
import time
import hmac
import hashlib
import struct
import base64
from fastapi import APIRouter, Request, HTTPException, Depends
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel
from typing import Optional
from .db import get_conn
from .assets import asset

_MAX_ATTEMPTS = 5
_BLOCK_SECONDS = 15 * 60
_login_attempts: dict[str, list[float]] = {}  # ip -> [timestamps]

def _check_rate_limit(ip: str) -> int:
    """Returns seconds remaining if blocked, 0 if allowed."""
    now = time.time()
    times = _login_attempts.get(ip, [])
    times = [t for t in times if now - t < _BLOCK_SECONDS]
    _login_attempts[ip] = times
    if len(times) >= _MAX_ATTEMPTS:
        return int(_BLOCK_SECONDS - (now - times[0]))
    return 0

def _record_attempt(ip: str):
    _login_attempts.setdefault(ip, []).append(time.time())

def _clear_attempts(ip: str):
    _login_attempts.pop(ip, None)


_XDG_DIRS = ["Desktop", "Downloads", "Documents", "Music", "Pictures", "Videos", "Public", "Templates"]
_TRASH_DIRS = [".Trash", ".Trash/files", ".Trash/info"]

router = APIRouter()


def _init_user_xdg(username: str):
    try:
        import pwd as _pwd
        home = _pwd.getpwnam(username).pw_dir
        prefix = [] if os.geteuid() == 0 else ["sudo"]
        for d in _XDG_DIRS + _TRASH_DIRS:
            path = os.path.join(home, d)
            subprocess.run(prefix + ["runuser", "-u", username, "--", "mkdir", "-p", path],
                           capture_output=True)
    except Exception:
        pass


# ── TOTP helpers ──────────────────────────────────────────────────────────────

def _generate_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode()


def _totp_step(secret: str, code: str) -> int | None:
    try:
        key = base64.b32decode(secret.upper().replace(' ', ''))
        now = int(time.time()) // 30
        code = code.strip().replace(' ', '')
        if len(code) != 6 or not code.isascii() or not code.isdigit():
            return None
        for offset in (-1, 0, 1):
            step = now + offset
            msg = struct.pack('>Q', step)
            h = hmac.new(key, msg, hashlib.sha1).digest()
            off = h[19] & 0xf
            n = struct.unpack('>I', h[off:off+4])[0] & 0x7fffffff
            if hmac.compare_digest(str(n % 1_000_000).zfill(6), code):
                return step
    except Exception:
        pass
    return None


def _verify_totp(secret: str, code: str) -> bool:
    return _totp_step(secret, code) is not None


# pending TOTP logins: pending_token -> {username, expires}
_pending_totp: dict[str, dict] = {}


def _cleanup_pending():
    now = time.time()
    expired = [k for k, v in _pending_totp.items() if v["expires"] < now]
    for k in expired:
        del _pending_totp[k]


# ─────────────────────────────────────────────────────────────────────────────


def get_current_session(request: Request):
    token = request.cookies.get("session")
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    with get_conn() as conn:
        row = conn.execute("SELECT token, effective_user FROM sessions WHERE token = ?", (token,)).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="Invalid session")
    return {"token": row["token"], "effective_user": row["effective_user"]}


def get_current_session_optional(request: Request):
    """Like get_current_session, but returns None instead of raising when
    there's no (or an invalid) OS session cookie — for routes reachable by
    a pure Apps Hub visitor (no mvmOS desktop session at all), which still
    accept an OS session as an alternative identity when one is present."""
    token = request.cookies.get("session")
    if not token:
        return None
    with get_conn() as conn:
        row = conn.execute("SELECT token, effective_user FROM sessions WHERE token = ?", (token,)).fetchone()
    if not row:
        return None
    return {"token": row["token"], "effective_user": row["effective_user"]}


def require_root_session(session=Depends(get_current_session)):
    """Dependency for actions that only the root mvmOS user may perform.

    These are operations on mvmOS itself / the host (service restart, self-update)
    that have no per-user equivalent — a non-root session must not be able to run
    them. Commands that DO have a per-user form should instead run via runuser as
    session['effective_user'] (see backend/terminal.py, backend/files.py)."""
    if session.get("effective_user") != "root":
        raise HTTPException(status_code=403, detail="Root privileges required")
    return session


def verify_linux_password(username: str, password: str) -> bool:
    try:
        import pam
        return pam.pam().authenticate(username, password)
    except Exception:
        return False


LOGIN_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>mvmOS &mdash; Login</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:radial-gradient(ellipse at 50% 0%,#17233d 0%,#0f0f0f 60%);color:#e0e0e0;font-family:'Segoe UI',sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:1rem}
  .card{background:linear-gradient(180deg,#1d1d1d,#161616);border:1px solid #2c2c2c;border-radius:16px;padding:2.4rem 2.2rem 2rem;width:100%;max-width:380px;box-shadow:0 16px 48px #000c,0 0 0 1px #ffffff08 inset}
  .brand{display:flex;flex-direction:column;align-items:center;margin-bottom:1.6rem;text-align:center}
  .brand img{width:160px;height:160px;object-fit:contain;filter:drop-shadow(0 8px 24px #2a6ee055);margin-bottom:.6rem}
  p.sub{color:#8a8a8a;font-size:.88rem;margin-top:.3rem}
  .users{display:flex;flex-direction:column;gap:6px;margin-bottom:1.2rem}
  .user-btn{display:flex;align-items:center;gap:12px;background:#111;border:2px solid #2c2c2c;border-radius:10px;padding:.6rem .9rem;cursor:pointer;transition:border-color .15s,background .15s;text-align:left;color:#e0e0e0;width:100%}
  .user-btn:hover{background:#1e1e1e;border-color:#555}
  .user-btn.active{border-color:#2a6ee0;background:#0d1a30}
  .user-avatar{width:36px;height:36px;border-radius:50%;background:#2a6ee0;display:flex;align-items:center;justify-content:center;font-size:1.1rem;flex-shrink:0}
  .user-name{font-size:.92rem;font-weight:600;word-break:break-all}
  .field{display:flex;flex-direction:column;gap:.5rem;margin-bottom:1rem}
  .hidden{display:none!important}
  label{font-size:.8rem;color:#aaa}
  input[type=text],input[type=password]{width:100%;background:#111;border:1px solid #333;border-radius:8px;color:#e0e0e0;padding:.65rem .8rem;font-size:.95rem;outline:none;transition:border-color .2s,box-shadow .2s}
  input[type=text]:focus,input[type=password]:focus{border-color:#2a6ee0;box-shadow:0 0 0 3px #2a6ee033}
  .remember{display:flex;align-items:flex-start;gap:.5rem;margin-bottom:1rem;font-size:.8rem;color:#aaa;line-height:1.35;cursor:pointer}
  .remember input{margin-top:.15rem;flex-shrink:0;cursor:pointer}
  button.submit{width:100%;background:#2a6ee0;color:#fff;border:none;border-radius:8px;padding:.75rem;font-size:1rem;font-weight:600;cursor:pointer;transition:background .2s}
  button.submit:hover{background:#1a5ec0}
  button.submit:disabled{opacity:.5;cursor:not-allowed}
  .error{color:#e05555;font-size:.83rem;margin-bottom:.7rem;display:none}
  .error.show{display:block}
  .other-link{margin-top:.8rem;font-size:.8rem;color:#555;text-align:center;cursor:pointer}
  .other-link:hover{color:#aaa}
  #totp-step{display:none}
  .totp-icon{font-size:2rem;text-align:center;margin-bottom:.4rem}
  .totp-hint{font-size:.82rem;color:#888;text-align:center;margin-bottom:1.2rem;line-height:1.4}
  #totp-input{text-align:center;font-size:1.6rem;letter-spacing:.22em;font-family:monospace;padding:.55rem .5rem}
</style>
</head>
<body>
<div class="card">
  <div class="brand">
    <img src="__LOGO__" alt="mvmOS">
    <p class="sub" id="card-sub"></p>
  </div>

  <div id="login-step">
    <div class="error" id="err"></div>
    <div class="users hidden" id="user-list"></div>
    <div class="field hidden" id="name-wrap">
      <label for="username" data-t="username"></label>
      <input id="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false">
    </div>
    <div class="field">
      <label for="password" data-t="password"></label>
      <input id="password" type="password" autocomplete="current-password">
    </div>
    <label class="remember"><input type="checkbox" id="remember"><span data-t="remember"></span></label>
    <button class="submit" id="submit-btn" data-t="signin"></button>
    <div class="other-link hidden" id="other-link" data-t="other"></div>
    <div class="other-link hidden" id="saved-link" data-t="saved"></div>
  </div>

  <div id="totp-step">
    <div class="totp-icon">&#128272;</div>
    <div class="totp-hint"><span data-t="totpHint"></span> <strong id="totp-username"></strong></div>
    <div class="error" id="totp-err"></div>
    <label for="totp-input" style="display:block;margin-bottom:.4rem" data-t="totpLabel"></label>
    <input id="totp-input" type="text" inputmode="numeric" pattern="[0-9 ]*" maxlength="7"
           placeholder="000 000" autocomplete="one-time-code" style="margin-bottom:.8rem">
    <button class="submit" id="totp-submit" data-t="verify"></button>
    <div class="other-link" id="totp-back" data-t="back"></div>
  </div>
</div>
<script>
const I18N = {
  en: {select:'Select your account', signIn:'Sign in to continue', username:'Username', password:'Password', signin:'Sign in',
       remember:'Remember this user and show them automatically on the next sign-in from this browser',
       other:'Use a different account', saved:'Choose a saved account', invalid:'Invalid username or password. Please try again.',
       totpTitle:'Two-factor authentication', totpHint:'Enter the 6-digit code from your authenticator app for', totpLabel:'Authenticator code',
       verify:'Verify', back:'Back to password', enter6:'Enter 6-digit code.', invalidCode:'Invalid code. Please try again.'},
  bg: {select:'Изберете профил', signIn:'Влезте, за да продължите', username:'Потребител', password:'Парола', signin:'Вход',
       remember:'Запомни потребителя и го показвай автоматично при следващ вход от този браузър',
       other:'Друг профил', saved:'Избор от запомнените профили', invalid:'Грешно потребителско име или парола. Опитайте отново.',
       totpTitle:'Двуфакторна автентикация', totpHint:'Въведете 6-цифрения код от приложението за автентикация за', totpLabel:'Код за автентикация',
       verify:'Потвърди', back:'Обратно към паролата', enter6:'Въведете 6-цифрен код.', invalidCode:'Грешен код. Опитайте отново.'},
  de: {select:'Konto auswählen', signIn:'Zum Fortfahren anmelden', username:'Benutzername', password:'Passwort', signin:'Anmelden',
       remember:'Benutzer merken und beim nächsten Anmelden in diesem Browser automatisch anzeigen',
       other:'Anderes Konto verwenden', saved:'Gespeichertes Konto wählen', invalid:'Benutzername oder Passwort ist falsch. Bitte erneut versuchen.',
       totpTitle:'Zwei-Faktor-Authentifizierung', totpHint:'Geben Sie den 6-stelligen Code Ihrer Authenticator-App ein für', totpLabel:'Authenticator-Code',
       verify:'Bestätigen', back:'Zurück zum Passwort', enter6:'6-stelligen Code eingeben.', invalidCode:'Ungültiger Code. Bitte erneut versuchen.'},
  es: {select:'Selecciona tu cuenta', signIn:'Inicia sesión para continuar', username:'Usuario', password:'Contraseña', signin:'Iniciar sesión',
       remember:'Recordar al usuario y mostrarlo automáticamente en el próximo inicio de sesión desde este navegador',
       other:'Usar otra cuenta', saved:'Elegir una cuenta guardada', invalid:'Usuario o contraseña incorrectos. Inténtalo de nuevo.',
       totpTitle:'Autenticación en dos pasos', totpHint:'Introduce el código de 6 dígitos de tu aplicación de autenticación para', totpLabel:'Código de autenticación',
       verify:'Verificar', back:'Volver a la contraseña', enter6:'Introduce el código de 6 dígitos.', invalidCode:'Código incorrecto. Inténtalo de nuevo.'},
  fr: {select:'Choisissez votre compte', signIn:'Connectez-vous pour continuer', username:'Nom d\\'utilisateur', password:'Mot de passe', signin:'Se connecter',
       remember:'Mémoriser l\\'utilisateur et l\\'afficher automatiquement à la prochaine connexion depuis ce navigateur',
       other:'Utiliser un autre compte', saved:'Choisir un compte enregistré', invalid:'Nom d\\'utilisateur ou mot de passe incorrect. Veuillez réessayer.',
       totpTitle:'Authentification à deux facteurs', totpHint:'Saisissez le code à 6 chiffres de votre application d\\'authentification pour', totpLabel:'Code d\\'authentification',
       verify:'Vérifier', back:'Retour au mot de passe', enter6:'Saisissez le code à 6 chiffres.', invalidCode:'Code incorrect. Veuillez réessayer.'},
  ja: {select:'アカウントを選択', signIn:'続行するにはサインインしてください', username:'ユーザー名', password:'パスワード', signin:'サインイン',
       remember:'ユーザーを記憶し、このブラウザーでの次回サインイン時に自動的に表示する',
       other:'別のアカウントを使う', saved:'保存済みのアカウントを選ぶ', invalid:'ユーザー名またはパスワードが正しくありません。もう一度お試しください。',
       totpTitle:'2 段階認証', totpHint:'認証アプリの 6 桁のコードを入力してください:', totpLabel:'認証コード',
       verify:'確認', back:'パスワード入力に戻る', enter6:'6 桁のコードを入力してください。', invalidCode:'コードが正しくありません。もう一度お試しください。'},
  'pt-BR': {select:'Selecione sua conta', signIn:'Entre para continuar', username:'Usuário', password:'Senha', signin:'Entrar',
       remember:'Lembrar o usuário e mostrá-lo automaticamente no próximo login neste navegador',
       other:'Usar outra conta', saved:'Escolher uma conta salva', invalid:'Usuário ou senha inválidos. Tente novamente.',
       totpTitle:'Autenticação em duas etapas', totpHint:'Digite o código de 6 dígitos do seu app autenticador para', totpLabel:'Código do autenticador',
       verify:'Verificar', back:'Voltar à senha', enter6:'Digite o código de 6 dígitos.', invalidCode:'Código inválido. Tente novamente.'},
  ru: {select:'Выберите учётную запись', signIn:'Войдите, чтобы продолжить', username:'Имя пользователя', password:'Пароль', signin:'Войти',
       remember:'Запомнить пользователя и автоматически показывать его при следующем входе из этого браузера',
       other:'Другая учётная запись', saved:'Выбрать сохранённую учётную запись', invalid:'Неверное имя пользователя или пароль. Попробуйте ещё раз.',
       totpTitle:'Двухфакторная аутентификация', totpHint:'Введите 6-значный код из приложения-аутентификатора для', totpLabel:'Код аутентификатора',
       verify:'Подтвердить', back:'Назад к паролю', enter6:'Введите 6-значный код.', invalidCode:'Неверный код. Попробуйте ещё раз.'},
  'zh-CN': {select:'选择账户', signIn:'登录以继续', username:'用户名', password:'密码', signin:'登录',
       remember:'记住该用户，并在此浏览器下次登录时自动显示',
       other:'使用其他账户', saved:'选择已保存的账户', invalid:'用户名或密码错误，请重试。',
       totpTitle:'双重身份验证', totpHint:'请输入身份验证器应用中的 6 位验证码，账户：', totpLabel:'验证码',
       verify:'验证', back:'返回密码', enter6:'请输入 6 位验证码。', invalidCode:'验证码错误，请重试。'}
};
function pickLang() {
  const list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
  for (const l of list) {
    if (I18N[l]) return l;
    const base = String(l).split('-')[0];
    if (I18N[base]) return base;
  }
  return 'en';
}
const LANG = pickLang();
const T = k => (I18N[LANG] && I18N[LANG][k]) || I18N.en[k];
document.documentElement.lang = LANG;
document.querySelectorAll('[data-t]').forEach(el => { el.textContent = T(el.dataset.t); });
document.getElementById('password').placeholder = T('password');

// The server never lists accounts. This browser only knows the users that
// signed in here with "remember" ticked, kept in localStorage.
const KEY_USERS = 'mvmos_login_users';
const KEY_REMEMBER = 'mvmos_login_remember';
function store(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
function savedUsers() {
  return store(() => {
    const v = JSON.parse(localStorage.getItem(KEY_USERS) || '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string' && x) : [];
  }, []);
}
function writeUsers(list) { store(() => localStorage.setItem(KEY_USERS, JSON.stringify(list.slice(0, 8)))); }
function rememberWanted() { return store(() => localStorage.getItem(KEY_REMEMBER) !== '0', true); }
function applyRemember(username) {
  const on = document.getElementById('remember').checked;
  store(() => localStorage.setItem(KEY_REMEMBER, on ? '1' : '0'));
  const rest = savedUsers().filter(u => u !== username);
  writeUsers(on ? [username, ...rest] : rest);
}

let selectedUser = null;   // chosen from the saved list
let manual = false;        // typing the username by hand
let totpPendingToken = null;
let totpUser = null;

function currentUser() {
  return manual ? document.getElementById('username').value.trim() : selectedUser;
}

function render() {
  const list = savedUsers();
  manual = manual || list.length === 0;
  const box = document.getElementById('user-list');
  box.textContent = '';
  list.forEach(name => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'user-btn' + (name === selectedUser ? ' active' : '');
    const av = document.createElement('div');
    av.className = 'user-avatar';
    av.textContent = '\\u{1F464}';
    const nm = document.createElement('span');
    nm.className = 'user-name';
    nm.textContent = name;
    btn.append(av, nm);
    btn.addEventListener('click', () => { selectedUser = name; render(); document.getElementById('password').focus(); });
    box.appendChild(btn);
  });
  box.classList.toggle('hidden', manual);
  document.getElementById('name-wrap').classList.toggle('hidden', !manual);
  document.getElementById('other-link').classList.toggle('hidden', manual);
  document.getElementById('saved-link').classList.toggle('hidden', !(manual && list.length));
  document.getElementById('card-sub').textContent = manual ? T('signIn') : T('select');
}

document.getElementById('other-link').addEventListener('click', () => {
  manual = true; selectedUser = null; render();
  document.getElementById('username').focus();
});
document.getElementById('saved-link').addEventListener('click', () => {
  manual = false; selectedUser = savedUsers()[0] || null; render();
  document.getElementById('password').focus();
});

async function doLogin() {
  const username = currentUser();
  const err = document.getElementById('err');
  err.classList.remove('show');
  const password = document.getElementById('password').value;
  if (!username) { err.textContent = T('invalid'); err.classList.add('show'); return; }
  const res = await fetch('/login', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: `username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`,
    redirect: 'manual',
  });
  if (res.status === 202) {
    const data = await res.json();
    totpPendingToken = data.pending_token;
    totpUser = username;
    document.getElementById('totp-username').textContent = username;
    document.getElementById('login-step').style.display = 'none';
    document.getElementById('totp-step').style.display = 'block';
    document.getElementById('card-sub').textContent = T('totpTitle');
    document.getElementById('totp-input').value = '';
    document.getElementById('totp-err').classList.remove('show');
    setTimeout(() => document.getElementById('totp-input').focus(), 50);
  } else if (res.type === 'opaqueredirect' || res.status === 303 || res.ok) {
    applyRemember(username);
    window.location.href = '/';
  } else if (res.status === 429) {
    const msg = await res.text();
    err.textContent = msg;
    err.classList.add('show');
    document.getElementById('password').value = '';
    document.getElementById('submit-btn').disabled = true;
  } else {
    err.textContent = T('invalid');
    err.classList.add('show');
    document.getElementById('password').value = '';
    document.getElementById('password').focus();
  }
}

async function doTotpLogin() {
  const code = document.getElementById('totp-input').value.trim().replace(/\\s/g, '');
  const err = document.getElementById('totp-err');
  err.classList.remove('show');
  if (code.length !== 6) {
    err.textContent = T('enter6');
    err.classList.add('show');
    return;
  }
  const btn = document.getElementById('totp-submit');
  btn.disabled = true;
  const res = await fetch('/login/totp', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({pending_token: totpPendingToken, code}),
    redirect: 'manual',
  });
  btn.disabled = false;
  if (res.type === 'opaqueredirect' || res.status === 303) {
    applyRemember(totpUser);
    window.location.href = '/';
  } else if (res.status === 429) {
    const msg = await res.text();
    err.textContent = msg;
    err.classList.add('show');
    btn.disabled = true;
  } else {
    err.textContent = T('invalidCode');
    err.classList.add('show');
    document.getElementById('totp-input').value = '';
    document.getElementById('totp-input').focus();
  }
}

document.getElementById('totp-back').addEventListener('click', () => {
  totpPendingToken = null;
  document.getElementById('totp-step').style.display = 'none';
  document.getElementById('login-step').style.display = 'block';
  document.getElementById('card-sub').textContent = manual ? T('signIn') : T('select');
  document.getElementById('password').value = '';
  document.getElementById('password').focus();
});

document.getElementById('submit-btn').addEventListener('click', doLogin);
document.getElementById('password').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
document.getElementById('username').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('password').focus(); });
document.getElementById('totp-submit').addEventListener('click', doTotpLogin);
document.getElementById('totp-input').addEventListener('keydown', e => { if (e.key === 'Enter') doTotpLogin(); });
document.getElementById('remember').checked = rememberWanted();
selectedUser = savedUsers()[0] || null;
render();
(manual ? document.getElementById('username') : document.getElementById('password')).focus();
</script>
</body>
</html>"""


@router.get("/login", response_class=HTMLResponse)
async def login_page():
    return LOGIN_HTML.replace("__LOGO__", asset("/logo.png"))


@router.post("/login")
async def login(request: Request):
    ip = request.headers.get("X-Real-IP") or request.client.host
    wait = _check_rate_limit(ip)
    if wait > 0:
        mins = (wait + 59) // 60
        return HTMLResponse(content=f"Too many attempts. Try again in {mins} minute{'s' if mins != 1 else ''}.", status_code=429)

    form = await request.form()
    username = form.get("username", "")
    password = form.get("password", "")

    if not verify_linux_password(username, password):
        _record_attempt(ip)
        remaining = _MAX_ATTEMPTS - len(_login_attempts.get(ip, []))
        if remaining <= 0:
            return HTMLResponse(content=f"Too many attempts. Try again in 15 minutes.", status_code=429)
        return HTMLResponse(content="Unauthorized", status_code=401)

    _clear_attempts(ip)

    # Check if TOTP is enabled for this user
    with get_conn() as conn:
        totp_row = conn.execute("SELECT secret FROM user_totp WHERE username = ?", (username,)).fetchone()

    if totp_row:
        # Return a pending token — client must complete TOTP step
        _cleanup_pending()
        pending_token = secrets.token_hex(32)
        _pending_totp[pending_token] = {"username": username, "expires": time.time() + 300}
        return JSONResponse({"totp_required": True, "pending_token": pending_token}, status_code=202)

    await asyncio.to_thread(_init_user_xdg, username)
    token = secrets.token_hex(32)
    with get_conn() as conn:
        conn.execute("INSERT INTO sessions (token, effective_user) VALUES (?, ?)", (token, username))

    resp = RedirectResponse(url="/", status_code=303)
    resp.set_cookie("session", token, httponly=True, samesite="lax", max_age=30*24*3600)
    # Start the redirect to / on a fresh connection. Some HTTP proxies corrupt
    # the second request on a reused keep-alive connection, which breaks the
    # first page after login when mvmOS is served directly over plain HTTP.
    # Hop-by-hop header — reverse proxies strip it, so this is a no-op there.
    resp.headers["connection"] = "close"
    return resp


class TotpLoginRequest(BaseModel):
    pending_token: str
    code: str


@router.post("/login/totp")
def login_totp(body: TotpLoginRequest, request: Request):
    ip = request.headers.get("X-Real-IP") or request.client.host
    wait = _check_rate_limit(ip)
    if wait > 0:
        mins = (wait + 59) // 60
        return HTMLResponse(content=f"Too many attempts. Try again in {mins} minute{'s' if mins != 1 else ''}.", status_code=429)

    pending = _pending_totp.get(body.pending_token)
    if not pending or pending["expires"] < time.time():
        _pending_totp.pop(body.pending_token, None)
        return HTMLResponse(content="Session expired. Please log in again.", status_code=401)

    username = pending["username"]
    with get_conn() as conn:
        totp_row = conn.execute("SELECT secret FROM user_totp WHERE username = ?", (username,)).fetchone()

    if not totp_row or not _verify_totp(totp_row["secret"], body.code):
        _record_attempt(ip)
        remaining = _MAX_ATTEMPTS - len(_login_attempts.get(ip, []))
        if remaining <= 0:
            _pending_totp.pop(body.pending_token, None)
            return HTMLResponse(content="Too many attempts. Try again in 15 minutes.", status_code=429)
        return HTMLResponse(content="Invalid code", status_code=401)

    _clear_attempts(ip)
    _pending_totp.pop(body.pending_token, None)
    _init_user_xdg(username)

    token = secrets.token_hex(32)
    with get_conn() as conn:
        conn.execute("INSERT INTO sessions (token, effective_user) VALUES (?, ?)", (token, username))

    resp = RedirectResponse(url="/", status_code=303)
    resp.set_cookie("session", token, httponly=True, samesite="lax", max_age=30*24*3600)
    resp.headers["connection"] = "close"
    return resp


@router.get("/api/auth/whoami")
async def whoami(session=Depends(get_current_session)):
    return JSONResponse({"effective_user": session["effective_user"]},
                        headers={"Cache-Control": "no-store"})


class VerifyRequest(BaseModel):
    password: str
    username: Optional[str] = None


def user_can_sudo(username: str) -> bool:
    import grp
    if username == "root":
        return True
    for group in ("sudo", "wheel"):
        try:
            if username in grp.getgrnam(group).gr_mem:
                return True
        except KeyError:
            pass
    return False


def require_sudo_password(session: dict, password: str, request: Request):
    """Lets a sudo-capable user run one action as root after typing their own
    Linux password, the same way sudo would. The password is checked again on
    the server for every action, so the action cannot be reached by skipping
    the password dialog, and failures share the login rate limit."""
    username = session["effective_user"]
    if username == "root":
        return
    if not user_can_sudo(username):
        raise HTTPException(status_code=403, detail="Your Linux user is not allowed to use sudo")
    ip = request.headers.get("X-Real-IP") or request.client.host
    wait = _check_rate_limit(ip)
    if wait > 0:
        mins = (wait + 59) // 60
        raise HTTPException(status_code=429, detail=f"Too many attempts. Try again in {mins} minute{'s' if mins != 1 else ''}.")
    if not password or not verify_linux_password(username, password):
        _record_attempt(ip)
        raise HTTPException(status_code=403, detail="Wrong password")
    _clear_attempts(ip)


# Administrator mode: after the user's own sudo password is confirmed, the
# client gets a short-lived key that makes file actions run as root. The key
# only works together with the session it was issued for and expires after
# _ADMIN_IDLE seconds without use, like sudo's own timestamp.
_ADMIN_IDLE = 15 * 60
_admin_keys: dict[str, dict] = {}  # key -> {session, expires}


def acting_user(session: dict, request: Request) -> str:
    """The Linux user a file action runs as: root while the request carries a
    valid administrator key, otherwise the session's own user. A key that has
    expired is refused instead of silently falling back, so the user is asked
    for the password again rather than seeing unexplained permission errors."""
    key = request.headers.get("X-Admin-Key") or request.query_params.get("admin_key")
    if not key:
        return session["effective_user"]
    now = time.time()
    entry = _admin_keys.get(key)
    if not entry or entry["session"] != session["token"] or entry["expires"] < now:
        _admin_keys.pop(key, None)
        raise HTTPException(status_code=403, detail="admin_expired")
    entry["expires"] = now + _ADMIN_IDLE
    return "root"


def ensure_admin(session: dict, request: Request) -> dict:
    """System-wide actions (Linux users, packages, services, installing apps,
    core update...) run as root for everyone, so the server itself must check
    who asks: a password dialog in the browser alone can be skipped by calling
    the endpoint directly. Root's own session passes; a sudo user passes with
    the administrator key from /api/auth/admin, i.e. after typing their own
    Linux password, the same way sudo works. Anyone else gets admin_required,
    on which the desktop asks for the password and repeats the request."""
    if session.get("effective_user") == "root":
        return session
    key = request.headers.get("X-Admin-Key") or request.query_params.get("admin_key")
    entry = _admin_keys.get(key or "")
    now = time.time()
    if entry and entry["session"] == session["token"] and entry["expires"] >= now:
        entry["expires"] = now + _ADMIN_IDLE
        return session
    raise HTTPException(status_code=403, detail="admin_required")


def require_admin(request: Request, session=Depends(get_current_session)) -> dict:
    """Dependency form of ensure_admin."""
    return ensure_admin(session, request)


class AdminRequest(BaseModel):
    password: str = ""


@router.post("/api/auth/admin")
async def admin_start(body: AdminRequest, request: Request, session=Depends(get_current_session)):
    require_sudo_password(session, body.password, request)
    now = time.time()
    for k in [k for k, v in _admin_keys.items() if v["expires"] < now]:
        del _admin_keys[k]
    key = secrets.token_urlsafe(32)
    _admin_keys[key] = {"session": session["token"], "expires": now + _ADMIN_IDLE}
    return JSONResponse({"key": key})


@router.get("/api/auth/admin")
async def admin_status(request: Request, session=Depends(get_current_session)):
    """Seconds left before the administrator key expires. Only reads the
    timer, so showing a countdown does not keep the key alive."""
    key = request.headers.get("X-Admin-Key") or request.query_params.get("admin_key")
    entry = _admin_keys.get(key or "")
    if not entry or entry["session"] != session["token"]:
        return JSONResponse({"remaining": 0})
    return JSONResponse({"remaining": max(0, int(entry["expires"] - time.time()))})


@router.delete("/api/auth/admin")
async def admin_end(request: Request, session=Depends(get_current_session)):
    key = request.headers.get("X-Admin-Key") or request.query_params.get("admin_key")
    entry = _admin_keys.get(key or "")
    if entry and entry["session"] == session["token"]:
        del _admin_keys[key]
    return JSONResponse({"ok": True})


@router.get("/api/auth/can-sudo")
async def can_sudo(session=Depends(get_current_session)):
    username = session["effective_user"]
    if username == "root":
        return JSONResponse({"ok": True, "is_root": True})
    return JSONResponse({"ok": user_can_sudo(username)})


@router.post("/api/auth/verify")
async def verify_password(body: VerifyRequest, request: Request, session=Depends(get_current_session)):
    ip = request.headers.get("X-Real-IP") or request.client.host
    wait = _check_rate_limit(ip)
    if wait > 0:
        mins = (wait + 59) // 60
        raise HTTPException(status_code=429, detail=f"Too many attempts. Try again in {mins} minute{'s' if mins != 1 else ''}.")
    username = body.username if body.username else session["effective_user"]
    if not verify_linux_password(username, body.password):
        _record_attempt(ip)
        raise HTTPException(status_code=403, detail="Wrong password")
    _clear_attempts(ip)
    return JSONResponse({"ok": True})


class SwitchUserRequest(BaseModel):
    username: str
    password: str


@router.post("/api/auth/switch")
async def switch_user(body: SwitchUserRequest, request: Request):
    token = request.cookies.get("session")
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    if not verify_linux_password(body.username, body.password):
        raise HTTPException(status_code=403, detail="Invalid username or password")

    with get_conn() as conn:
        conn.execute("UPDATE sessions SET effective_user = ? WHERE token = ?", (body.username, token))

    return JSONResponse({"ok": True, "effective_user": body.username})


@router.post("/logout")
async def logout(request: Request):
    token = request.cookies.get("session")
    if token:
        with get_conn() as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
    resp = RedirectResponse(url="/login", status_code=303)
    resp.delete_cookie("session")
    return resp


# ── TOTP management API ───────────────────────────────────────────────────────

def _ensure_own_or_admin(username: str, session: dict, request: Request):
    """Everyone manages their own two-factor login; changing another user's
    needs administrator rights, or anyone could remove root's second factor."""
    if username != session["effective_user"]:
        ensure_admin(session, request)


@router.get("/api/auth/totp/{username}")
async def totp_status(username: str, _session=Depends(get_current_session)):
    with get_conn() as conn:
        row = conn.execute("SELECT secret FROM user_totp WHERE username = ?", (username,)).fetchone()
    return JSONResponse({"enabled": row is not None})


@router.post("/api/auth/totp/{username}/setup")
async def totp_setup(username: str, request: Request, session=Depends(get_current_session)):
    _ensure_own_or_admin(username, session, request)
    secret = _generate_totp_secret()
    label = f"mvmOS:{username}"
    issuer = "mvmOS"
    otpauth_url = f"otpauth://totp/{label}?secret={secret}&issuer={issuer}&algorithm=SHA1&digits=6&period=30"
    return JSONResponse({"secret": secret, "otpauth_url": otpauth_url})


class TotpConfirmRequest(BaseModel):
    secret: str
    code: str


@router.post("/api/auth/totp/{username}/confirm")
async def totp_confirm(username: str, body: TotpConfirmRequest, request: Request, session=Depends(get_current_session)):
    _ensure_own_or_admin(username, session, request)
    if not _verify_totp(body.secret, body.code):
        raise HTTPException(status_code=400, detail="Invalid code. Check your authenticator and try again.")
    with get_conn() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO user_totp (username, secret) VALUES (?, ?)",
            (username, body.secret)
        )
    return JSONResponse({"ok": True})


@router.delete("/api/auth/totp/{username}")
async def totp_disable(username: str, request: Request, session=Depends(get_current_session)):
    _ensure_own_or_admin(username, session, request)
    with get_conn() as conn:
        conn.execute("DELETE FROM user_totp WHERE username = ?", (username,))
    return JSONResponse({"ok": True})
