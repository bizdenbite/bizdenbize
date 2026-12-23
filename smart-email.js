/* BizdenBize — an e-mail link (mailto:) opens a small window: copy the address or open the e-mail app.
   Who reads the mail in the browser has no e-mail app; without the window nothing would happen there.
   At the end of <body>:  <script src="smart-email.js"></script>
   For a button:          showEmailModal('a@example.com', 'Subject') */
(function () {
  let modal, link, scroll; // link: the whole address, with subject and text

  function create() {
    const button = 'width:100%;border-radius:9px;font-weight:600;cursor:pointer;font-family:inherit;';
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-overlay" id="ec-modal" style="display:none;position:fixed;inset:0;z-index:99999;background:rgba(26,18,8,.55);backdrop-filter:blur(4px);align-items:center;justify-content:center;">
        <div class="modal" style="max-width:420px;padding:28px;text-align:center;background:#fff;border-radius:20px;box-shadow:0 20px 60px rgba(0,0,0,.2);font-family:'Instrument Sans',sans-serif,system-ui;">
          <div style="font-size:36px;margin-bottom:8px;" aria-hidden="true">✉️</div>
          <h2 style="font-family:'Playfair Display',serif,Georgia;font-size:20px;font-weight:700;color:var(--ink,#1A1208);margin:0 0 4px;">E-posta İletişim Seçeneği</h2>
          <div id="ec-email-text" data-no-translate style="font-size:13px;color:var(--indigo,#4338CA);font-weight:600;margin-bottom:20px;word-break:break-all;"></div>

          <button type="button" id="ec-btn-copy" style="${button}padding:12px;background:var(--indigo,#4338CA);color:#fff;border:none;font-size:14px;margin-bottom:6px;">📋 E-posta Adresini Kopyala</button>
          <div id="ec-note" role="status" style="font-size:11px;color:var(--muted,#6B5E4E);margin-bottom:16px;">(Gmail, Hotmail, Yahoo vb. yapıştırmak için)</div>

          <button type="button" id="ec-btn-app" style="${button}padding:11px;background:var(--warm,#F0EAE0);color:var(--ink,#1A1208);border:1.5px solid var(--sand,#D4C5A9);font-size:13px;margin-bottom:14px;">✉️ E-posta Uygulamasında Aç</button>

          <button type="button" data-bb-close style="background:none;border:none;font-size:12px;color:var(--muted,#6B5E4E);cursor:pointer;text-decoration:underline;">Kapat</button>
        </div>
      </div>`);
    modal = document.getElementById('ec-modal');
    document.getElementById('ec-btn-copy').addEventListener('click', copy);
    document.getElementById('ec-btn-app').addEventListener('click', () => { close(); location.href = link; });
    modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-bb-close]')) close(); });
  }

  const address = () => decodeURIComponent(link.slice('mailto:'.length).split('?')[0]);

  function open(mailto) {
    link = mailto;
    if (!modal) create();
    document.getElementById('ec-email-text').textContent = address();
    document.getElementById('ec-note').textContent = '(Gmail, Hotmail, Yahoo vb. yapıştırmak için)';
    modal.style.display = 'flex';
    modal.classList.add('open');
    scroll = document.body.style.overflow; // another window may already be open below
    document.body.style.overflow = 'hidden';
  }

  function close() {
    modal.style.display = 'none';
    modal.classList.remove('open');
    document.body.style.overflow = scroll;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address());
    } catch { // not allowed here: the address stays on the screen
      document.getElementById('ec-note').textContent = 'Kopyalanamadı. Adresi seçip kendin kopyala.';
      return;
    }
    close();
    const tip = document.createElement('div');
    tip.setAttribute('role', 'status');
    tip.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1E7B4B;color:#fff;padding:12px 24px;border-radius:10px;font-size:13px;font-weight:600;z-index:99999;box-shadow:0 4px 20px rgba(0,0,0,0.2);';
    tip.textContent = `📋 E-posta kopyalandı! (Gmail veya Webmail'e yapıştırabilirsiniz)`;
    document.body.append(tip);
    setTimeout(() => tip.remove(), 3500);
  }

  window.showEmailModal = (email, subject) => {
    if (email) open(`mailto:${email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`);
  };

  // Not in the capture phase: a link may complete its address in its own click event (the feedback button does)
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="mailto:"]');
    if (!a || e.defaultPrevented) return;
    e.preventDefault();
    open(a.getAttribute('href'));
  });
})();
