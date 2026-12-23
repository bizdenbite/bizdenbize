// translate-widget.js: 🌐 button that translates one text with AI (server function abibot-chat, mode 'translate').
//   1. <script src="translate-widget.js"></script> after bb-ortak.js and before the script that draws the texts
//   2. in the HTML of a card, a comment or a message: ${mhTranslateMenuHtml('.card-desc')}
//      translates the .card-desc of the same card (CARD lists what counts as a card);
//      for a text that is on the page only once: ${mhTranslateMenuHtml('#d-desc')}
// The translation appears below the text.
(function () {
  if (window.mhTranslateMenuHtml) return; // loaded twice
  const SB_URL = 'https://wxjudojlwksivhzjnmim.supabase.co';
  const SB_KEY = 'sb_publishable_52tr_hEnnQ3kllZexTue0Q_ByF71303';
  const CARD = '[data-comment-id],[data-post-id],[data-msg-id],[data-listing-id],.review-item';
  const LANGS = { tr: '🇹🇷 Türkçe', de: '🇩🇪 Almanca', en: '🇬🇧 İngilizce' };
  const WHY = { // what the server says → what the member can do
    login: 'Çeviri için giriş yapmalısın.',
    request_limit: 'Bugünlük istek sınırına ulaştın.',
    not_approved: 'Hesabın şu an aktif değil. Bir yanlışlık varsa iletişim sayfasından bize yaz.',
    text_too_long: 'Bu metin çeviri için çok uzun.',
  };

  const style = document.createElement('style');
  style.textContent = `
    .msg-translate-wrap { position: relative; display: inline-block; }
    .msg-translate-btn {
      background: none; border: none; cursor: pointer; font-size: 13px;
      color: var(--muted); padding: 4px 8px; border-radius: 6px; line-height: 1;
    }
    .msg-translate-btn:hover { background: var(--warm); color: var(--ink); }
    .msg-translate-dropdown {
      display: none; position: fixed;
      background: #fff; border: 1px solid var(--sand); border-radius: 10px;
      box-shadow: 0 6px 20px rgba(26,18,8,.14); padding: 6px; z-index: 9999; white-space: nowrap; /* above the button "Geri bildirim" */
    }
    .msg-translate-dropdown.open { display: block; }
    .msg-translate-opt {
      display: block; width: 100%; text-align: left; background: none; border: none;
      padding: 6px 10px; border-radius: 7px; font-size: 12.5px; cursor: pointer;
      color: var(--ink); font-family: 'Instrument Sans', sans-serif;
    }
    .msg-translate-opt:hover { background: var(--warm); }
    .msg-translation-box {
      margin-top: 6px; padding: 8px 10px; border-radius: 10px; font-size: 12.5px;
      line-height: 1.5; background: var(--warm); color: var(--ink); max-width: 100%;
    }
    .msg-translation-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 3px; }
    .msg-translation-lang { font-size: 10.5px; font-weight: 700; color: var(--muted); }
    .msg-translation-close { background: none; border: none; cursor: pointer; font-size: 13px; color: inherit; padding: 0 2px; }
    .msg-translation-text { overflow-wrap: anywhere; white-space: pre-wrap; }
    .msg-translation-note {
      margin-top: 6px; padding-top: 5px; border-top: 1px solid rgba(26,18,8,.08);
      font-size: 10.5px; line-height: 1.4; color: var(--muted);
    }`;
  document.head.appendChild(style);

  window.mhTranslateMenuHtml = (selector) => `<span class="msg-translate-wrap">
      <button type="button" class="msg-translate-btn" onclick="event.stopPropagation();toggleMsgTranslateMenu(this)" title="Yapay zeka ile çevir" aria-label="Yapay zeka ile çevir">🌐</button>
      <div class="msg-translate-dropdown">${Object.entries(LANGS).map(([lang, name]) => `
        <button type="button" class="msg-translate-opt" onclick="event.stopPropagation();translateMhContent(this,'${lang}','${selector}')">${name}</button>`).join('')}
      </div>
    </span>`;

  const closeMenus = () => document.querySelectorAll('.msg-translate-dropdown.open').forEach((d) => d.classList.remove('open'));
  document.addEventListener('click', (e) => { if (!e.target.closest('.msg-translate-wrap')) closeMenus(); });
  document.addEventListener('scroll', closeMenus, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });

  window.toggleMsgTranslateMenu = (btn) => {
    const menu = btn.nextElementSibling, wasOpen = menu.classList.contains('open');
    closeMenus();
    if (wasOpen) return;
    menu.classList.add('open');
    const at = btn.getBoundingClientRect(), high = menu.offsetHeight, wide = menu.offsetWidth;
    menu.style.top = (at.top >= high + 12 ? at.top - high - 4 : at.bottom + 4) + 'px';
    menu.style.left = Math.max(8, Math.min(at.left, window.innerWidth - wide - 8)) + 'px';
  };

  // Before the first text leaves this browser the member reads where it goes
  function mayStart() {
    if (localStorage.getItem('bb_translate_ok')) return true;
    if (!confirm('Çeviri için bu metin bir yapay zeka servisine gönderilir. Devam edilsin mi?')) return false;
    localStorage.setItem('bb_translate_ok', '1');
    return true;
  }

  const done = new Map(); // language + text → translation: the same text is asked for only once
  window.translateMhContent = async (option, lang, selector) => {
    closeMenus();
    const around = selector[0] === '#' ? document : option.closest(CARD) || option.closest('.msg-translate-wrap').parentElement;
    const from = around.querySelector(selector), text = from ? from.innerText.trim() : '';
    if (!text || !mayStart()) return;

    from.parentElement.querySelector(':scope > .msg-translation-box')?.remove();
    // The note about the AI belongs to every translation and stands there from the start
    const box = document.createElement('div');
    box.className = 'msg-translation-box';
    box.innerHTML = `
      <div class="msg-translation-header">
        <span class="msg-translation-lang">${LANGS[lang]}</span>
        <button type="button" class="msg-translation-close" aria-label="Kapat" onclick="event.stopPropagation();this.closest('.msg-translation-box').remove()">✕</button>
      </div>
      <div class="msg-translation-text" role="status">⏳ Çeviriliyor...</div>
      <div class="msg-translation-note">🤖 Bu çeviri yapay zeka ile yapıldı; hatalı olabilir. Resmî işlerde aslına bak.</div>`;
    from.insertAdjacentElement('afterend', box);

    const key = `${lang} ${text}`;
    let answer = done.get(key), why;
    if (!answer) {
      try {
        const token = await bbToken();
        const res = token && await fetch(`${SB_URL}/functions/v1/abibot-chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: `Bearer ${token}` },
          body: JSON.stringify({ mode: 'translate', lang, text }), // without the mode it would count as a question to AbiBOT
        });
        if (!res || res.status === 401) why = 'login';
        else {
          const data = await res.json();
          if (res.ok) answer = data.answer; else why = data.error;
        }
      } catch { /* no connection: the general sentence below */ }
    }

    const out = box.querySelector('.msg-translation-text');
    if (answer) {
      done.set(key, answer);
      out.setAttribute('data-no-translate', ''); // the German mode must not touch it
    }
    out.textContent = answer || WHY[why] || 'Çeviri alınamadı. Biraz sonra tekrar dene.';
  };
})();
