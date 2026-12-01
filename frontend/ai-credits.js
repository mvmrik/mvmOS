(function () {
  'use strict';
  const labels = {
    en: ['AI credits', 'Do you agree to pay {amount} credits for {action}?', 'You don’t have enough credits. This action costs {amount} and your balance is {balance}.', 'Pay', 'Cancel', 'Close', 'this AI action'],
    bg: ['AI кредити', 'Съгласни ли сте да заплатите {amount} кредита за {action}?', 'Нямате достатъчно кредити. Действието струва {amount}, а разполагате с {balance}.', 'Плати', 'Отказ', 'Затвори', 'това AI действие'],
    de: ['KI-Guthaben', 'Möchtest du {amount} Guthaben für {action} ausgeben?', 'Dein Guthaben reicht nicht aus. Die Aktion kostet {amount}, dein Kontostand beträgt {balance}.', 'Bezahlen', 'Abbrechen', 'Schließen', 'diese KI-Aktion'],
    es: ['Créditos de IA', '¿Aceptas pagar {amount} créditos por {action}?', 'No tienes créditos suficientes. Esta acción cuesta {amount} y tu saldo es {balance}.', 'Pagar', 'Cancelar', 'Cerrar', 'esta acción de IA'],
    fr: ['Crédits IA', 'Acceptez-vous de payer {amount} crédits pour {action} ?', 'Vos crédits sont insuffisants. Cette action coûte {amount} crédits et votre solde est de {balance}.', 'Payer', 'Annuler', 'Fermer', 'cette action IA'],
    ja: ['AI クレジット', '{action}に {amount} クレジットを支払いますか？', 'クレジットが不足しています。必要数は {amount}、残高は {balance} です。', '支払う', 'キャンセル', '閉じる', 'この AI 操作'],
    'pt-BR': ['Créditos de IA', 'Você concorda em pagar {amount} créditos por {action}?', 'Você não tem créditos suficientes. Esta ação custa {amount} e seu saldo é {balance}.', 'Pagar', 'Cancelar', 'Fechar', 'esta ação de IA'],
    ru: ['Кредиты ИИ', 'Вы согласны заплатить {amount} кредитов за {action}?', 'Недостаточно кредитов. Действие стоит {amount}, ваш баланс — {balance}.', 'Оплатить', 'Отмена', 'Закрыть', 'это действие ИИ'],
    'zh-CN': ['AI 点数', '您同意为{action}支付 {amount} 点数吗？', '点数不足。此操作需要 {amount} 点，您的余额为 {balance} 点。', '支付', '取消', '关闭', '此 AI 操作']
  };

  const actions = {
    en: ['an AI message', 'generating an image', 'translating subtitles', 'AI bots'],
    bg: ['AI съобщение', 'генериране на изображение', 'превод на субтитри', 'AI ботове'],
    de: ['eine KI-Nachricht', 'die Bilderstellung', 'die Untertitelübersetzung', 'KI-Bots'],
    es: ['un mensaje de IA', 'generar una imagen', 'traducir subtítulos', 'bots de IA'],
    fr: ['un message IA', 'générer une image', 'traduire des sous-titres', 'des bots IA'],
    ja: ['AI メッセージ', '画像生成', '字幕の翻訳', 'AI ボット'],
    'pt-BR': ['uma mensagem de IA', 'gerar uma imagem', 'traduzir legendas', 'bots de IA'],
    ru: ['сообщение ИИ', 'создание изображения', 'перевод субтитров', 'ботов ИИ'],
    'zh-CN': ['AI 消息', '生成图片', '翻译字幕', 'AI 机器人']
  };
  const actionIndex = { message: 0, image: 1, translation: 2, bot: 3 };

  function show(quote, action) {
    const lang = window.mvmOS?.lang || document.documentElement.lang;
    const [title, confirm, insufficient, pay, cancel, close, fallback] = labels[lang] || labels.en;
    const blocked = quote.error === 'insufficient_credits' || quote.balance < quote.total;
    const text = (blocked ? insufficient : confirm)
      .replace('{amount}', String(quote.total)).replace('{balance}', String(quote.balance))
      .replace('{action}', action || (actions[lang] || actions.en)[actionIndex[quote.kind]] || fallback);
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      dialog.style.cssText = 'background:var(--surface,#18202a);color:var(--text,#f2f5f8);border:1px solid var(--border,#596574);border-radius:14px;padding:24px;box-sizing:border-box;width:min(420px,calc(100vw - 32px));box-shadow:0 12px 48px #0006;font:inherit';
      const heading = document.createElement('strong');
      heading.textContent = title;
      const message = document.createElement('p');
      message.textContent = text;
      const buttons = document.createElement('form');
      buttons.method = 'dialog';
      buttons.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:20px';
      function button(label, value) {
        const node = document.createElement('button');
        node.className = 's-btn';
        node.value = value;
        node.textContent = label;
        node.style.cssText = 'font:inherit;padding:8px 14px;border:1px solid var(--border,#596574);border-radius:8px;background:var(--surface,#18202a);color:inherit;cursor:pointer';
        return node;
      }
      const dismiss = button(blocked ? close : cancel, 'cancel');
      dismiss.autofocus = true;
      buttons.append(dismiss);
      if (!blocked) {
        const accept = button(pay, 'pay');
        accept.style.background = 'var(--accent,#2563eb)';
        accept.style.color = 'var(--on-accent,#fff)';
        buttons.append(accept);
      }
      dialog.append(heading, message, buttons);
      dialog.setAttribute('aria-label', title);
      document.body.append(dialog);
      dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(!blocked && dialog.returnValue === 'pay');
      }, { once: true });
      dialog.showModal();
    });
  }

  async function fetchWithConfirmation(url, options = {}, action) {
    const headers = new Headers(options.headers);
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(url, { ...options, headers });
      if (response.status !== 402) return response;
      const body = await response.clone().json().catch(() => null);
      const quote = body?.detail;
      if (!quote || !['confirm_ai_credits', 'insufficient_credits'].includes(quote.error)) return response;
      if (quote.error === 'confirm_ai_credits' && headers.get('X-AI-Credits') === String(quote.total)) return response;
      const accepted = await show(quote, action);
      if (!accepted) {
        const error = quote.error === 'insufficient_credits' ? 'insufficient_credits' : 'credit_cancelled';
        return new Response(JSON.stringify({ error, detail: error }), {
          status: response.status, headers: { 'Content-Type': 'application/json' }
        });
      }
      headers.set('X-AI-Credits', String(quote.total));
    }
    return new Response(JSON.stringify({ error: 'credit_price_changed' }), {
      status: 409, headers: { 'Content-Type': 'application/json' }
    });
  }

  window.mvmAICredits = { fetch: fetchWithConfirmation, confirm: show };
})();
