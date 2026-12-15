(() => {
  const base = '/api/pub/apphub';
  const errors = {
    totp_invalid_code: 'users_2fa_code_invalid',
    totp_invalid_password: 'ah_totp_password_invalid',
    totp_expired: 'ah_totp_expired',
    totp_setup_expired: 'ah_totp_setup_expired',
    totp_rate_limited: 'ah_totp_rate_limited',
    device_invalid_code: 'ah_device_invalid',
    device_expired: 'ah_device_expired',
    device_retry: 'ah_device_retry',
  };

  async function request(path, body, token) {
    const headers = {};
    if (token) headers['X-Pub-Token'] = token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: JSON.stringify(body),
    }).catch(() => null);
    const data = await response?.json().catch(() => null);
    return { status: response?.status, data: data || {} };
  }

  function showCode(container, challenge, { t, inputClass, buttonClass, cancelClass, errorClass, onCancel, onSuccess }) {
    container.innerHTML = `
      <form novalidate style="display:flex;flex-direction:column;gap:10px">
        <label for="ah-login-code">${t('ah_totp_code')}</label>
        <input id="ah-login-code" class="${inputClass}" inputmode="numeric" autocomplete="one-time-code"
               required pattern="[0-9]{6}" maxlength="6" dir="ltr">
        <div class="${errorClass}" role="alert"></div>
        <button class="${buttonClass}" type="submit">${t('ah_totp_verify')}</button>
        <button class="${cancelClass}" type="button">${t('ah_cancel')}</button>
      </form>`;
    const form = container.firstElementChild;
    const input = form.querySelector('input');
    const submit = form.querySelector('button[type="submit"]');
    const error = form.querySelector('[role="alert"]');
    form.querySelector('button[type="button"]').onclick = onCancel;
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      if (!input.validity.valid) {
        error.textContent = t('users_2fa_code_required');
        input.focus();
        return;
      }
      submit.disabled = true;
      error.textContent = '';
      const { data } = await request('/login/totp', { pending_token: challenge, code: input.value });
      if (!form.isConnected) return;
      if (data.token) {
        await onSuccess(data);
        return;
      }
      error.textContent = t(errors[data.detail] || 'ah_login_failed');
      if (data.detail === 'totp_expired') return;
      submit.disabled = false;
      input.select();
      input.focus();
    };
    input.focus();
  }

  async function showDeviceLogin(container, {t, cancelClass, errorClass, onCancel, onSuccess}) {
    container.innerHTML = `
      <div style="display:grid;gap:12px">
        <strong>${t('ah_device_start')}</strong>
        <div data-device-code style="font:700 2rem ui-monospace,monospace;letter-spacing:.18em;text-align:center" dir="ltr"></div>
        <p data-device-hint style="font-size:.875rem" aria-live="polite">${t('ah_pub_loading')}</p>
        <div class="${errorClass}" role="alert"></div>
        <button class="${cancelClass}" type="button">${t('ah_cancel')}</button>
      </div>`;
    const view = container.firstElementChild;
    const error = view.querySelector('[role="alert"]');
    let credential;
    let timer;
    view.querySelector('button').onclick = () => {
      clearTimeout(timer);
      if (credential) request('/login/device/cancel', credential);
      onCancel();
    };
    const {status, data} = await request('/login/device', {});
    if (!view.isConnected) {
      if (data.poll_token) request('/login/device/cancel', {poll_token:data.poll_token});
      return;
    }
    const hint = view.querySelector('[data-device-hint]');
    if (status !== 200) {
      hint.textContent = '';
      error.textContent = t(errors[data.detail] || 'ah_login_failed');
      return;
    }
    credential = {poll_token:data.poll_token};
    view.querySelector('[data-device-code]').textContent = data.code;
    hint.textContent = t('ah_device_wait');
    const deadline = performance.now() + data.expires_in * 1000;

    async function poll() {
      if (!view.isConnected) return;
      const {status, data} = await request('/login/device/poll', credential);
      if (!view.isConnected) return;
      if (data.token) {
        await onSuccess(data);
      } else if (status === 404 || performance.now() >= deadline) {
        view.querySelector('[data-device-code]').textContent = '';
        hint.textContent = '';
        error.textContent = t('ah_device_expired');
      } else {
        timer = setTimeout(poll, 2000);
      }
    }
    timer = setTimeout(poll, 2000);
  }

  function showDeviceApproval(container, {t, token, inputClass, buttonClass, cancelClass, errorClass, onClose}) {
    container.innerHTML = `
      <form novalidate style="display:grid;gap:12px">
        <strong>${t('ah_device_approve')}</strong>
        <p style="font-size:.875rem">${t('ah_device_instruction')} ${t('ah_device_notice')}</p>
        <label>${t('ah_device_code')}
          <input name="device" class="${inputClass}" inputmode="numeric" autocomplete="off"
                 required pattern="[0-9]{6}" maxlength="6" dir="ltr">
        </label>
        <label hidden>${t('ah_totp_code')}
          <input name="totp" class="${inputClass}" inputmode="numeric" autocomplete="one-time-code"
                 pattern="[0-9]{6}" maxlength="6" dir="ltr">
        </label>
        <div class="${errorClass}" role="alert"></div>
        <div role="status" hidden></div>
        <button class="${buttonClass}" type="submit">${t('ah_device_approve')}</button>
        <button class="${cancelClass}" type="button">${t('ah_cancel')}</button>
      </form>`;
    const form = container.firstElementChild;
    const code = form.elements.device;
    const totp = form.elements.totp;
    const submit = form.querySelector('button[type="submit"]');
    const close = form.querySelector('button[type="button"]');
    const error = form.querySelector('[role="alert"]');
    close.onclick = onClose;
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const invalid = [code, totp].find(input => !input.validity.valid);
      if (invalid) {
        error.textContent = t('users_2fa_code_required');
        invalid.focus();
        return;
      }
      error.textContent = '';
      submit.disabled = true;
      const {data} = await request('/me/device-login', {code:code.value, totp:totp.value || null}, token);
      if (!form.isConnected) return;
      if (data.approved) {
        const status = form.querySelector('[role="status"]');
        status.hidden = false;
        status.textContent = t('ah_device_success');
        code.parentElement.hidden = true;
        totp.parentElement.hidden = true;
        submit.hidden = true;
        close.textContent = t('close');
        close.focus();
        return;
      }
      if (data.totp_required) {
        totp.parentElement.hidden = false;
        totp.required = true;
        totp.focus();
      } else {
        error.textContent = t(errors[data.detail] || 'ah_login_failed');
      }
      submit.disabled = false;
    };
    code.focus();
  }

  window.MvmAppHubSignIn = { request, showCode, errors, showDeviceLogin, showDeviceApproval };
})();
