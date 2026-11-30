/* BizdenBize — Charta-Gate (Registrierung)
   Rendert: Rollenwahl, Nachbarschafts-Charta (3 Pflicht-Checkboxen), bei
   Unternehmen/Fachperson zusätzlich die Geschäftsethik-Charta (3 Checkboxen +
   7-Tage-Hinweis), Volltext-Modals. Zweisprachig (de/tr) nach window.BB_LANG.
   Die Texte stehen NUR hier (nicht im Übersetzungs-Wörterbuch lang-de.js).
   Das Zustimmungs-DATUM setzt der Server (Trigger apply_charta_from_signup);
   dieses Skript schickt nur die Flags + Version. */
(function () {
  'use strict';
  var VERSION = '2026-11-v1';          // bei jeder Textänderung der Chartas erhöhen!
  var TX = {"de": {"role_title": "Ich melde mich an als …", "role_member": "Nachbar", "role_business": "Unternehmen", "role_expert": "Experte", "n_title": "Bevor du unser Viertel betrittst: Unser gemeinsames Versprechen", "n_sub": "BizdenBize baut eine neue Diaspora-Kultur auf – jenseits von Misstrauen, Selbstdarstellung und Spaltung. Bitte bestätige vor deiner Anmeldung:", "n_cb": ["**Ehrlichkeit statt Ausnutzung:** Ich teile nur verlässliche Informationen, nutze niemanden aus und stehe für Transparenz und Fairness.", "**Kompetenz statt Selbstdarstellung:** Ich respektiere diesen Raum als Ort für echte Hilfe und Qualität – nicht für Statussymbole oder verdeckte Werbung.", "**Gemeinsame Zukunft statt Teilidentitäten:** Ich lasse politische, religiöse, konfessionelle oder regionale Polarisierung draußen und begegne allen Nachbarn auf Augenhöhe."], "n_link": "Vollständige Nachbarschafts-Charta lesen", "n_submit": "Ich stimme zu & trete dem Viertel bei", "b_title": "Qualitätsversprechen für Unternehmen & Fachleute", "b_sub": "Auf BizdenBize empfehlen wir nur Betriebe und Experten, die für Fairness und Transparenz stehen. Bitte bestätige vor der Freischaltung:", "b_cb": ["**Offizieller Nachweis innerhalb von 7 Tagen:** Ich bestätige meine ordnungsgemäße Gewerbeanmeldung bzw. fachliche Qualifikation in Deutschland und verpflichte mich, die entsprechenden Nachweise **innerhalb von 7 Tagen nach Registrierung** im Profil hochzuladen – andernfalls wird mein Profil gelöscht.", "**Keine versteckten Kosten:** Ich verpflichte mich zu klaren Angeboten, fairen Preisen und absolutem Verzicht auf das Ausnutzen von Sprach- oder Wissensbarrieren.", "**Kein Spam & Akzeptanz der Prüfung:** Ich verzichte auf ungefragte Werbenachrichten (DMs) und akzeptiere, dass mein Profil bei nachgewiesenem Fehlverhalten dauerhaft entfernt wird."], "b_link": "Vollständige Geschäftsethik-Charta lesen", "b_note": "**Wichtig:** Bis zur Prüfung deiner Nachweise bleibt dein Profil nicht öffentlich gelistet. Profile ohne Dokumenten-Upload werden nach 7 Tagen automatisch gelöscht.", "b_submit": "Verifizierung beantragen & Profil einreichen", "after_business": "Nach der Bestätigung deiner E-Mail und dem Einloggen lädst du deine Nachweise im Bereich „Nachweise hochladen“ hoch. Frist: 7 Tage ab Registrierung.", "close": "Schließen", "n_full_title": "Nachbarschafts-Charta", "n_full": ["**Ehrlichkeit und Transparenz sind unser Standard:** Zusammenhalt bedeutet für uns nicht, Fehler zu decken oder unfaire Vorteile zu suchen, sondern höchste Maßstäbe an Integrität und Arbeitsethik zu setzen. Wir geben keine ungeprüften Ratschläge als Fakten aus und nutzen niemals Sprachbarrieren aus.", "**Nicht Statussymbole zählen, sondern Beitrag und Kompetenz:** Unser Viertel ist keine Bühne für Selbstdarstellung, materielles Imponiergehabe oder überhöhte Titel. Anerkennung entsteht durch fundiertes Wissen, verlässliche Arbeit und echte Hilfe.", "**Gemeinsame Zukunft statt Spaltung nach Teilidentitäten:** Religion, Konfession, politische Überzeugung, ethnische Herkunft oder regionale Zugehörigkeit sind weder ein Privileg noch ein Grund zur Ausgrenzung. Unser gemeinsamer Nenner ist ein qualitätsvolles, würdevolles Leben in Deutschland.", "**Verlässliches Wissen und menschliche Verantwortung:** Wir übernehmen Verantwortung für geteilte Informationen. Bei rechtlichen, behördlichen oder gesundheitlichen Fragen vertrauen wir auf geprüfte Quellen und verifizierte Fachleute. KI dient nur als Orientierungshilfe.", "**Datenschutz und gegenseitiger Respekt:** Persönliche Daten oder Dokumente werden niemals ohne Zustimmung geteilt. Kritik richten wir an die Sache, niemals an die Person."], "b_full_title": "Geschäftsethik-Charta", "b_full": ["**Nachweisbare Qualifikation & Legalität:** Ich übe meine Tätigkeit im Einklang mit den deutschen Gesetzen aus und verfüge über alle erforderlichen Zulassungen, Gewerbeanmeldungen, Kammermitgliedschaften oder fachlichen Qualifikationen.", "**Preistransparenz & faire Konditionen:** Ich informiere Kundinnen und Kunden vor Auftragsbeginn klar, verständlich und schriftlich über Leistungen, Preise und mögliche Zusatzkosten. Sprachbarrieren oder Unerfahrenheit werden niemals ausgenutzt.", "**Verbot von Spam, Kaltakquise und Druckverkauf:** Keine ungefragten Werbenachrichten (DMs) oder aufdringlichen Verkaufsgespräche. Im Community-Bereich wird Fachwissen sachlich und hilfreich geteilt.", "**Verantwortung & Umgang mit Kritik:** Echte Erfahrungen und Bewertungen von Kundinnen und Kunden sind auf der Plattform transparent sichtbar. Bei berechtigten Reklamationen wird eine faire Klärung gesucht.", "**Widerrufsvorbehalt bei Verstößen:** Bei nachgewiesener Täuschung, versteckten Kosten oder unfairem Geschäftsgebaren behält sich BizdenBize das Recht vor, Verifizierungsstatus und Profil dauerhaft zu entfernen.", "**Frist zur Nachweiseinreichung & Recht auf Kontolöschung:** Nach Abschluss der Registrierung müssen die offiziellen Nachweise (z. B. Gewerbeanmeldung, Kammerausweis, Diplom oder Zulassung) **innerhalb von 7 Tagen (1 Woche)** vollständig im Profil hochgeladen werden. Erfolgt innerhalb dieser Frist kein gültiger Nachweis-Upload, behält sich BizdenBize das Recht vor, die Registrierung bzw. das Profil **ohne weitere Vorankündigung dauerhaft zu löschen**."], "need_all": "Bitte bestätige alle Punkte, um fortzufahren.", "rpc_error": "Die Bestätigung konnte nicht gespeichert werden. Bitte versuche es erneut.", "ok_note": "Danach lädst du deine Nachweise unter „Nachweise hochladen“ hoch (Frist: 7 Tage)."}, "tr": {"role_title": "Şu sıfatla kaydoluyorum …", "role_member": "Komşu", "role_business": "İşletme", "role_expert": "Uzman", "n_title": "Mahallemize adım atmadan önce: Ortak sözümüz", "n_sub": "BizdenBize; güvensizliğin, gösterişin ve kutuplaşmanın ötesinde yeni bir diaspora kültürü inşa ediyor. Kaydını tamamlamadan önce lütfen onayla:", "n_cb": ["**Suistimal Yerine Güvenilirlik:** Yalnızca güvenilir bilgi paylaşacağımı, kimseyi istismar etmeyeceğimi, şeffaflık ve adaletten yana olacağımı kabul ediyorum.", "**Gösteriş Yerine Liyakat ve Katkı:** Bu alanı statü gösterisi veya gizli reklam mecrası olarak değil, gerçek dayanışma ve kalite alanı olarak göreceğimi taahhüt ediyorum.", "**Alt Kimlikler Yerine Ortak Gelecek:** Siyasi, dini, mezhepsel veya bölgesel kutuplaşmaları dışarıda bırakacağımı ve tüm komşularıma eşit mesafede, saygıyla yaklaşacağımı kabul ediyorum."], "n_link": "Mahalle Kültür Sözleşmesinin tamamını oku", "n_submit": "Kabul Ediyorum ve Mahalleye Katılıyorum", "b_title": "İşletmeler ve Uzmanlar İçin Kalite Taahhüdü", "b_sub": "BizdenBize’de yalnızca güvenilirliği ve şeffaflığı kanıtlanmış işletme ve uzmanlara yer veriyoruz. Başvurunuzu tamamlamak için lütfen onaylayın:", "b_cb": ["**Resmi Kayıt ve 7 Gün İçinde Belge Yükleme:** Almanya’daki ticari kaydımın veya mesleki uzmanlığımın yasal olduğunu beyan eder; gerekli belgeleri **kayıttan itibaren 7 gün içinde** profilime yükleyeceğimi, aksi halde hesabımın silinebileceğini kabul ederim.", "**Şeffaf Fiyat ve Adil Hizmet:** Net fiyatlandırma sunacağımı, gizli maliyet çıkarmayacağımı ve dil/bilgi eksikliğini asla suistimal etmeyeceğimi taahhüt ederim.", "**Spam Yasağı ve Denetim Kabulü:** İzinsiz reklam mesajı (DM) göndermeyeceğimi ve etik ihlal durumunda profilimin kalıcı olarak kapatılabileceğini kabul ederim."], "b_link": "İş Ahlakı Sözleşmesinin tamamını oku", "b_note": "**Önemli:** Belgeleriniz yüklenip onaylanana kadar profiliniz kamuya açık dizinde listelenmez. 7 gün içinde belge yüklenmeyen başvurular sistemden otomatik silinir.", "b_submit": "Doğrulama Başvurusunu Gönder", "after_business": "E-postanı doğrulayıp giriş yaptıktan sonra belgelerini “Belge Yükle” bölümünden yükle. Süre: kayıttan itibaren 7 gün.", "close": "Kapat", "n_full_title": "Mahalle Kültür Sözleşmesi", "n_full": ["**Güvenilirlik ve Şeffaflık Esastır:** \"Bizden biri\" olmayı hatayı örtmek veya haksız kazanç sağlamak için değil, en yüksek güvenilirlik ve iş ahlakı standardını korumak için kullanırız. Bilmediğimiz konuda kesin hüküm vermez, kimsenin çaresizliğinden veya dil bariyerinden faydalanmayız.", "**Gösteriş Değil, Katkı ve Liyakat Konuşur:** Mahallemiz maddi sembollerin, statü yarışının veya abartılı unvanların sergilendiği bir vitrin değildir. Saygınlık; paylaşılan doğru bilgiyle, üretilen işle ve komşuya sunulan gerçek faydayla kazanılır.", "**Alt Kimliklerin Üzerinde Ortak Bir Gelecek Kurarız:** İnanç, mezhep, siyasi görüş, etnik köken veya memleket ayrımı ne bir üstünlük aracı ne de bir dışlama gerekçesidir. Ortak paydamız Almanya’da nitelikli, onurlu ve birlikte güçlenen bir yaşam kurmaktır.", "**Kaynaklı Bilgi ve İnsan Sorumluluğu:** Paylaştığımız bilgilerin doğruluğundan sorumluyuz. Resmi ve kritik süreçlerde spekülasyona değil güncel mevzuata ve doğrulanmış uzmanlığa alan açarız. Yapay zekâ yalnızca yol göstericidir; son söz insan iradesinindir.", "**Mahremiyet ve Karşılıklı Saygı:** Komşularımızın kişisel verilerine ve sınırlarına saygı duyarız; izin alınmadan hiçbir bilgi paylaşılmaz. Eleştirilerimizi kişilere değil fikirlere yöneltiriz."], "b_full_title": "İş Ahlakı Sözleşmesi", "b_full": ["**Yasal Yetkinlik ve Belgelendirilebilir Uzmanlık:** Faaliyetimi Almanya yasalarına uygun şekilde yürütüyorum ve gerekli tüm ruhsat, ticaret kaydı (Gewerbe), oda üyeliği veya mesleki yeterlilik belgelerine sahibim.", "**Fiyat Şeffaflığı ve Adil Koşullar:** Müşterilerimi iş başlangıcından önce hizmet kapsamı, ücretlendirme ve olası ek maliyetler konusunda açık ve yazılı olarak bilgilendiririm. Dil bariyeri veya sistem bilgisizliği asla maddi avantaja çevrilmez.", "**Spam, İzinsiz Reklam ve Baskıcı Satış Yasağı:** İzinsiz tanıtım mesajları (DM) gönderilmez ve satış baskısı kurulmaz. Topluluk alanında uzmanlık bilgisi yapıcı biçimde paylaşılır.", "**Sorumluluk ve Şeffaf Değerlendirme:** Müşterilerin gerçek deneyim ve değerlendirmelerinin profilde şeffaf biçimde görünmesi kabul edilir. Haklı şikâyetlerde yapıcı ve adil çözüm aranır.", "**İhlal Durumunda Doğrulama ve Profil İptali Hakkı:** Yanıltıcı beyan, gizli maliyet veya haksız ticari kazanç tespit edilmesi halinde BizdenBize doğrulama statüsünü ve profili kalıcı olarak kaldırma hakkını saklı tutar.", "**Belge Yükleme Süresi ve Otomatik Kayıt Silme Hakkı:** Kayıt işleminin tamamlanmasının ardından resmi belgelerin (Gewerbe kaydı, oda belgesi, diploma veya ruhsat) **en geç 7 gün (1 hafta) içinde** profil alanına eksiksiz yüklenmesi zorunludur. Bu süre içinde geçerli belge yüklenmemesi durumunda BizdenBize, ilgili işletme/uzman başvurusunu veya hesabını **önceden ek bir ihtara gerek kalmaksızın kalıcı olarak silme hakkını** saklı tutar."], "need_all": "Devam etmek için lütfen tüm maddeleri onayla.", "rpc_error": "Onay kaydedilemedi. Lütfen tekrar dene.", "ok_note": "Ardından belgelerini “Belge Yükle” bölümünden yükle (süre: 7 gün)."}};
  var lang = (window.BB_LANG === 'de') ? 'de' : 'tr';
  var T = TX[lang];

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function md(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }

  var CSS =
    '.bbc{margin:6px 0 14px}' +
    '.bbc-card{background:#F5F0E8;border:1.5px solid #E0D8CC;border-radius:12px;padding:14px 16px;margin:0 0 12px}' +
    '.bbc-h{font-size:15px;font-weight:700;color:#1A1208;margin:0 0 4px;line-height:1.3}' +
    '.bbc-sub{font-size:13px;line-height:1.55;color:#6B6259;margin:0 0 10px}' +
    '.bbc-roles{display:flex;flex-direction:column;gap:6px;margin:0 0 12px}' +
    '.bbc-role{display:flex;gap:8px;align-items:center;font-size:13.5px;cursor:pointer;padding:9px 12px;border:1.5px solid #E0D8CC;border-radius:10px;background:#fff}' +
    '.bbc-role.on{border-color:#003399;background:#F2F5FF}' +
    '.bbc-cb{display:flex;gap:9px;align-items:flex-start;font-size:13px;line-height:1.5;color:#1A1208;cursor:pointer;margin:0 0 9px}' +
    '.bbc-cb input{margin-top:3px;flex-shrink:0;width:auto;cursor:pointer}' +
    '.bbc label.bbc-cb,.bbc label.bbc-role{text-transform:none!important;letter-spacing:normal!important;font-weight:400!important;font-size:13px!important;line-height:1.5!important;color:#1A1208!important;display:flex!important;margin-bottom:9px}' +
    '.bbc label.bbc-role{font-size:13.5px!important;margin-bottom:0;align-items:center}' +
    '.bbc label.bbc-cb strong{font-weight:700}' +
    '.bbc-link{background:none;border:0;padding:0;font:inherit;font-size:13px;font-weight:600;color:#003399;text-decoration:underline;cursor:pointer}' +
    '.bbc-note{font-size:12.5px;line-height:1.5;color:#6B6259;margin:8px 0 0;padding:9px 11px;background:#fff;border-radius:8px;border:1px solid #E0D8CC}' +
    '.bbc-need{font-size:12.5px;color:#D42B2B;margin:4px 0 0;display:none}' +
    '.bbc-ov{position:fixed;inset:0;background:rgba(10,15,30,.6);z-index:10000;display:none;align-items:center;justify-content:center;padding:16px}' +
    '.bbc-ov.open{display:flex}' +
    '.bbc-md{background:#fff;border-radius:16px;max-width:620px;width:100%;max-height:86vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.35)}' +
    '.bbc-md h3{margin:0;padding:18px 20px 10px;font-size:18px;color:#1A1208}' +
    '.bbc-md ol{margin:0;padding:0 20px 8px 40px;overflow-y:auto;font-size:14px;line-height:1.6;color:#1A1208}' +
    '.bbc-md li{margin:0 0 10px}' +
    '.bbc-md .bbc-x{margin:8px 20px 18px;padding:11px;border:0;border-radius:10px;background:#003399;color:#fff;font:inherit;font-weight:600;cursor:pointer}';

  var st = { mount: null, btn: null, label: null, onChange: null, bizOnly: false, fixedRole: 'business' };

  function cbHtml(cls, arr) {
    return arr.map(function (x) {
      return '<label class="bbc-cb"><input type="checkbox" class="' + cls + '"><span>' + md(x) + '</span></label>';
    }).join('');
  }

  function html() {
    return '' +
      '<div class="bbc-card"><div class="bbc-h">' + esc(T.role_title) + '</div><div class="bbc-roles" role="radiogroup">' +
        ['member', 'business', 'expert'].map(function (r, i) {
          return '<label class="bbc-role' + (i === 0 ? ' on' : '') + '"><input type="radio" name="bbc-role" value="' + r + '"' + (i === 0 ? ' checked' : '') + '> ' + esc(T['role_' + r]) + '</label>';
        }).join('') +
      '</div></div>' +
      '<div class="bbc-card" id="bbc-n"><div class="bbc-h">' + esc(T.n_title) + '</div><p class="bbc-sub">' + esc(T.n_sub) + '</p>' +
        cbHtml('bbc-n-cb', T.n_cb) +
        '<button type="button" class="bbc-link" data-open="n">' + esc(T.n_link) + '</button></div>' +
      '<div class="bbc-card" id="bbc-b" style="display:none"><div class="bbc-h">' + esc(T.b_title) + '</div><p class="bbc-sub">' + esc(T.b_sub) + '</p>' +
        cbHtml('bbc-b-cb', T.b_cb) +
        '<button type="button" class="bbc-link" data-open="b">' + esc(T.b_link) + '</button>' +
        '<div class="bbc-note">' + md(T.b_note) + '</div></div>' +
      '<div class="bbc-need" id="bbc-need">' + esc(T.need_all) + '</div>';
  }

  function modal(id, title, items) {
    var d = document.createElement('div');
    d.className = 'bbc-ov'; d.id = 'bbc-ov-' + id; d.setAttribute('data-no-translate', '');
    d.innerHTML = '<div class="bbc-md" role="dialog" aria-modal="true"><h3>' + esc(title) + '</h3><ol>' +
      items.map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') +
      '</ol><button type="button" class="bbc-x">' + esc(T.close) + '</button></div>';
    d.addEventListener('click', function (e) { if (e.target === d || e.target.className === 'bbc-x') d.classList.remove('open'); });
    document.body.appendChild(d);
    return d;
  }

  function role() { if (st.bizOnly) return st.fixedRole; var r = st.mount.querySelector('input[name="bbc-role"]:checked'); return r ? r.value : 'member'; }
  function allChecked(cls) { var l = st.mount.querySelectorAll('.' + cls); for (var i = 0; i < l.length; i++) if (!l[i].checked) return false; return l.length > 0; }

  function complete() { if (st.bizOnly) return allChecked('bbc-b-cb'); return allChecked('bbc-n-cb') && (role() === 'member' || allChecked('bbc-b-cb')); }

  function refresh() {
    var biz = role() !== 'member';
    if (!st.bizOnly) st.mount.querySelector('#bbc-b').style.display = biz ? 'block' : 'none';
    [].forEach.call(st.mount.querySelectorAll('.bbc-role'), function (l) { l.classList.toggle('on', l.querySelector('input').checked); });
    var ok = complete();
    if (st.btn) { st.btn.disabled = !ok; st.btn.style.opacity = ok ? '' : '.5'; st.btn.style.cursor = ok ? '' : 'not-allowed'; }
    if (st.label && !st.bizOnly) st.label.textContent = biz ? T.b_submit : T.n_submit;
    if (ok) st.mount.querySelector('#bbc-need').style.display = 'none';
    if (st.onChange) st.onChange({ role: role(), complete: ok });
  }

  window.BBCharta = {
    VERSION: VERSION,
    /* mount(el, {button: <Registrierungs-Button>, label: <Element im Button für den Text>, onChange}) */
    mount: function (el, opts) {
      opts = opts || {};
      var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
      st.mount = el; st.btn = opts.button || null; st.label = opts.label || null; st.onChange = opts.onChange || null;
      el.className = (el.className ? el.className + ' ' : '') + 'bbc';
      el.setAttribute('data-no-translate', '');
      el.innerHTML = html();
      var mN = modal('n', T.n_full_title, T.n_full), mB = modal('b', T.b_full_title, T.b_full);
      el.addEventListener('change', refresh);
      el.addEventListener('click', function (e) {
        var o = e.target.getAttribute && e.target.getAttribute('data-open');
        if (o === 'n') mN.classList.add('open'); else if (o === 'b') mB.classList.add('open');
      });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { mN.classList.remove('open'); mB.classList.remove('open'); } });
      refresh();
    },
    /* mountBusiness(el, {role:'business'|'expert', button, onChange}) — nur die Geschäftsethik-Charta
       (3 Checkboxen + 7-Tage-Hinweis) für bestehende Mitglieder, die eine Firma/Expertenprofil einreichen. */
    mountBusiness: function (el, opts) {
      opts = opts || {};
      var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
      st.bizOnly = true; st.fixedRole = opts.role === 'expert' ? 'expert' : 'business';
      st.mount = el; st.btn = opts.button || null; st.label = null; st.onChange = opts.onChange || null;
      el.className = (el.className ? el.className + ' ' : '') + 'bbc';
      el.setAttribute('data-no-translate', '');
      el.innerHTML =
        '<div class="bbc-card" id="bbc-b"><div class="bbc-h">' + esc(T.b_title) + '</div><p class="bbc-sub">' + esc(T.b_sub) + '</p>' +
        cbHtml('bbc-b-cb', T.b_cb) +
        '<button type="button" class="bbc-link" data-open="b">' + esc(T.b_link) + '</button>' +
        '<div class="bbc-note">' + md(T.b_note) + '</div></div>' +
        '<div class="bbc-need" id="bbc-need">' + esc(T.need_all) + '</div>';
      var mB = modal('b', T.b_full_title, T.b_full);
      el.addEventListener('change', refresh);
      el.addEventListener('click', function (e) { if (e.target.getAttribute && e.target.getAttribute('data-open') === 'b') mB.classList.add('open'); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') mB.classList.remove('open'); });
      refresh();
    },
    /* trägt Zustimmung + 7-Tage-Frist serverseitig ein (RPC). Gibt {error} zurück. */
    start: async function (sb, r) {
      try {
        var res = await sb.rpc('start_business_verification', { p_role: r || role(), p_charta_version: VERSION });
        return { error: res.error || null };
      } catch (e) { return { error: e }; }
    },
    errorText: function () { return T.rpc_error; },
    isComplete: complete,
    role: function () { return role(); },
    /* zeigt den Hinweis "bitte alle bestätigen" (falls jemand den deaktivierten Button umgeht) */
    showNeed: function () { var n = st.mount && st.mount.querySelector('#bbc-need'); if (n) n.style.display = 'block'; },
    /* Metadaten für supabase.auth.signUp({options:{data:…}}) — nur Flags, kein Zeitstempel */
    meta: function () {
      var biz = role() !== 'member';
      var m = { account_role: role(), charta_ack: true, charta_version: VERSION };
      if (biz) { m.business_charta_ack = true; m.business_charta_version = VERSION; }
      return m;
    },
    afterSignupNote: function () { return role() !== 'member' ? T.after_business : ''; },
    refreshButton: refresh
  };
})();
