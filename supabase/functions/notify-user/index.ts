// notify-user: sitenin gönderdiği bütün e-postalar (bülten hariç)
//
// KURAL: Kime ve ne gideceğini istek değil, bu dosya ve veritabanı belirler. İstek yalnız "şu oldu" der.
//
//   type                  kim çağırabilir             kime gider
//   direct_question       soruyu soran üye            üyeye onay, uzmana haber     { review_id }
//   expert_answered       cevaplayan uzman, yönetici  soruyu soran üyeye           { review_id }
//   question_rated        puanı veren üye             uzmana                       { review_id }
//   expert_application    başvuran üye                yöneticiye
//   welcome               üyenin kendisi              kendisine, yalnız bir kez
//   admin_new_signup      herkes (kayıt anı)          yöneticiye                   { user_id, data }
//   contact_notification  herkes (iletişim formu)     destek adresine              { data }
//
// Sağlık, hukuk ve oturum soruları özeldir: soru ve cevap metni e-postaya yazılmaz, yalnız siteye bağlantı gider.
//
// AYARLAR    RESEND_API_KEY, ADMIN_EMAIL (yazılmazsa destek adresi), SUPPORT_EMAIL, EXTRA_ORIGINS (deneme sitesi)
// YAYINLAMA  "Verify JWT" KAPALI olmalı: kayıt ve iletişim formu girişsiz çağırır. Girişi bu dosya kontrol eder.
//            Önce db/65-sunucu.sql çalışmış olmalı (sınırlar orada sayılır).

import { caller, cors, emailOf, esc, ip, isId, limit, mail, patch, profile, reply, rows, SITE } from "../_shared/ortak.ts";

const SUPPORT = () => Deno.env.get("SUPPORT_EMAIL") || "support@bizdenbize.com";
const ADMIN = () => Deno.env.get("ADMIN_EMAIL") || SUPPORT();

const CATS: Record<string, string> = {
  legal: "Hukuki", visa: "Vize & Oturma", medical: "Tıbbi", tax: "Vergi & Finans", housing: "Konut & Kira",
  employment: "İş & Çalışma", school: "Okul & Yardımlar", insurance: "Sigorta & Araç", migration: "Avrupa'ya Göç",
};
const category = (raw: unknown) => esc(CATS[String(raw)] ?? raw, 60) || "Genel";
const fullName = (p: any) => esc(`${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim(), 80);
const recent = (when: unknown) => Date.now() - Date.parse(String(when)) < 60 * 60 * 1000;

// ── Görünüm ─────────────────────────────────────────────────────
// Logo bir tablo hücresidir: Outlook, satır içi öğelerde iç boşluğu yok sayar.
const page = (title: string, inner: string) => `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:'Helvetica Neue',Arial,sans-serif;background:#FAF7F2;margin:0;padding:40px 20px;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #D4C5A9;">
  <div style="background:#FAF7F2;padding:28px 32px 24px;text-align:center;border-bottom:1px solid #EDE4D8;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;">
      <tr><td style="background:#003399;border-radius:6px;padding:9px 18px;font-family:Georgia,'Times New Roman',serif;font-weight:700;font-size:26px;letter-spacing:-.3px;color:#ffffff;line-height:1.1;">BizdenBize</td></tr>
    </table>
    <div style="font-size:12px;color:#6B5E4E;margin-top:12px;letter-spacing:.2px;">Gurbetteki İyilerin Dijital Mahallesi</div>
  </div>
  <div style="padding:32px;"><div style="font-size:22px;font-weight:700;color:#1A1208;margin-bottom:12px;">${title}</div>${inner}</div>
  <div style="padding:20px 32px;background:#FAF7F2;text-align:center;border-top:1px solid #EDE4D8;font-size:12px;color:#6B5E4E;">
    <a href="${SITE}" style="color:#6B5E4E;">bizdenbize.com</a> · <a href="${SITE}/legal.html" style="color:#6B5E4E;">Impressum</a> · <a href="mailto:${SUPPORT()}" style="color:#6B5E4E;">${esc(SUPPORT())}</a>
  </div>
</div>
</body></html>`;
const text = (html: string) => `<p style="font-size:15px;color:#3a342c;line-height:1.6;margin:0 0 16px;">${html}</p>`;
const fact = (label: string, value: string) => value ? `<p style="font-size:14px;color:#3a342c;line-height:1.6;margin:0 0 6px;"><strong>${label}:</strong> ${value}</p>` : "";
const button = (label: string, path: string) => `<div style="text-align:center;margin:24px 0 8px;"><a href="${SITE}/${path}" style="display:inline-block;background:#D42B2B;color:#fff;text-decoration:none;padding:14px 32px;border-radius:9px;font-size:15px;font-weight:600;">${label}</a></div>`;
const hello = (p: any, otherwise: string) => `Merhaba ${fullName(p) || otherwise},`;

// ── Olaylar ─────────────────────────────────────────────────────
type Result = [body: unknown, status: number];
const no = (status: number, error: string): Result => [{ error }, status];
const sent = (ok: boolean): Result => [{ success: ok }, ok ? 200 : 502];

async function send(id: string, subject: string, html: string): Promise<boolean> {
  const to = await emailOf(id);
  return to ? await mail(to, subject, html) : false;
}

/** Üç soru e-postası: satır veritabanından okunur, çağıranın o sorudaki rolüne bakılır, her olay bir kez gider. */
async function question(type: string, me: string, reviewId: unknown): Promise<Result> {
  if (!isId(reviewId)) return no(400, "review_id");
  const r = (await rows(`expert_reviews?id=eq.${reviewId}&select=user_id,expert_id,category,rating,created_at,answered_at,rated_at`))[0];
  const expert = r?.expert_id ? (await rows(`experts?id=eq.${r.expert_id}&select=id,profile_id`))[0] : null;
  if (!r || !expert) return no(404, "not_found");

  const allowed = type === "expert_answered" ? me === expert.profile_id || (await profile(me))?.is_admin === true : me === r.user_id;
  if (!allowed) return no(403, "forbidden");
  const when = { direct_question: r.created_at, expert_answered: r.answered_at, question_rated: r.rated_at }[type];
  if (!when || !recent(when) || !(await limit(`mail:${type}:${reviewId}`, 1, 1440))) return no(409, "already_sent");

  const kind = category(r.category);
  const panel = `expert-profile.html?id=${expert.id}`;
  if (type === "expert_answered") {
    return sent(await send(r.user_id, "Uzman yanıtın hazır ✅", page("Uzman yanıtın hazır ✅",
      text(hello(await profile(r.user_id), "değerli üyemiz")) + text(`<strong>${kind}</strong> konusundaki sorun yanıtlandı. Sorun ve yanıt özel olduğu için burada yazmıyoruz; sitede yalnız sen görürsün.`) + button("Yanıtı oku →", `abibot.html?review=${reviewId}`))));
  }
  if (type === "question_rated") {
    return sent(await send(expert.profile_id, "Yanıtına puan verildi — BizdenBize", page("Yanıtına puan verildi",
      text(hello(await profile(expert.profile_id), "değerli uzmanımız")) + text(`<strong>${kind}</strong> konusundaki yanıtına <strong>${Number(r.rating) || 0} / 5</strong> puan verildi.`) + button("Profilini aç →", panel))));
  }
  const toExpert = await send(expert.profile_id, "📩 Sana yeni bir soru var — BizdenBize", page("Yeni bir soru seni bekliyor 📩",
    text(hello(await profile(expert.profile_id), "değerli uzmanımız")) + text(`Bir üye sana <strong>${kind}</strong> konusunda soru sordu.`) + button("Soruyu aç →", panel)));
  const toMember = await send(me, "✉️ Sorun uzmana iletildi — BizdenBize", page("Sorun iletildi ✉️",
    text(hello(await profile(me), "değerli üyemiz")) + text(`<strong>${kind}</strong> konusundaki sorunu <strong>${fullName(await profile(expert.profile_id)) || "uzmanımıza"}</strong> ilettik. Yanıt gelince e-posta göndereceğiz.`) + button("Sorularımı aç →", `abibot.html?review=${reviewId}`)));
  return sent(toExpert && toMember);
}

async function application(me: string): Promise<Result> {
  const e = (await rows(`experts?profile_id=eq.${me}&select=title,categories,created_at&order=created_at.desc&limit=1`))[0];
  if (!e) return no(404, "not_found");
  if (!(await limit(`mail:application:${me}`, 2, 1440))) return no(409, "already_sent");
  return sent(await mail(ADMIN(), "🎓 Yeni uzman başvurusu", page("Yeni uzman başvurusu",
    fact("Ad", fullName(await profile(me))) + fact("Unvan", esc(e.title, 120)) + fact("Alanlar", (Array.isArray(e.categories) ? e.categories : []).map(category).join(", ")) + button("Panelde incele →", "admin.html"))));
}

async function welcome(me: string): Promise<Result> {
  const changed = await patch(`profiles?id=eq.${me}&status=eq.approved&welcome_email_sent=not.is.true`, { welcome_email_sent: true });
  if (!changed?.length) return no(409, "already_sent");
  const ok = await send(me, "BizdenBize'ye hoş geldin! 🎉", page("Hoş geldin! 🎉",
    text(hello(changed[0], "değerli üyemiz")) + text("E-posta adresini doğruladın, artık BizdenBize topluluğunun bir parçasısın. Beklemen gereken bir şey yok.") +
    text("🏘️ <strong>Mahallem</strong>: soru sor, paylaş, tanış<br>🤖 <strong>AbiBOT</strong>: Almanya'daki hayata dair sorularına yanıt<br>🛍️ <strong>İlanlar</strong>: ev, iş, eşya<br>🎓 <strong>Uzmanlar</strong>: uzmana doğrudan danış") + button("Mahallene git →", "mahallem.html")));
  if (!ok) await patch(`profiles?id=eq.${me}`, { welcome_email_sent: false }); // bir sonraki girişte yeniden denenir
  return sent(ok);
}

async function signup(id: unknown, d: any): Promise<Result> {
  if (!isId(id)) return no(400, "user_id");
  const p = await profile(id);
  if (!p || !recent(p.created_at)) return no(404, "not_found");
  if (!(await limit(`mail:signup:${id}`, 1, 1440)) || !(await limit("mail:signup", 60, 60))) return no(429, "too_many");
  return sent(await mail(ADMIN(), `🆕 Yeni kayıt: ${fullName(p) || "İsimsiz"}`, page("Yeni üye kaydı",
    fact("Ad", fullName(p)) + fact("E-posta", esc(await emailOf(id), 160)) + fact("Zorluklar", esc(d?.challenges, 1000)) + fact("Neden katılmak istiyor", esc(d?.reason, 1000)) + fact("Nereden duydu", esc(d?.source, 300)) +
    text("Onaylaman gereken bir şey yok: hesap, e-posta doğrulanınca açılır.") + button("Paneli aç →", "admin.html"))));
}

async function contact(from: string, d: any): Promise<Result> {
  const message = String(d?.message ?? "").trim();
  if (!message) return no(400, "message");
  if (!(await limit(`mail:contact:${from}`, 5, 60)) || !(await limit("mail:contact", 60, 60))) return no(429, "too_many");
  const email = String(d?.email ?? "").trim();
  const valid = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/i.test(email) && email.length <= 254;
  return sent(await mail(SUPPORT(), `📬 İletişim: ${String(d?.subject || d?.name || "yeni mesaj").slice(0, 100)}`, page("Yeni iletişim mesajı",
    fact("Ad", esc(d?.name, 120)) + fact("E-posta", esc(email, 160)) + fact("Konu", esc(d?.subject, 200)) +
    `<div style="margin:14px 0;padding:14px 16px;background:#FAF7F2;border-left:3px solid #D42B2B;border-radius:6px;font-size:14px;color:#1A1208;line-height:1.6;white-space:pre-wrap;">${esc(message, 5000)}</div>` +
    text(valid ? "Yanıtlamak için bu e-postaya doğrudan yanıt yaz: gönderene gider." : "Yazılan e-posta adresi geçerli değil; doğrudan yanıt gönderilemez.")), valid ? email : ""));
}

// ── Giriş ───────────────────────────────────────────────────────
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return reply(req, { error: "method" }, 405);
  let body: any;
  try { body = await req.json(); } catch { return reply(req, { error: "bad_request" }, 400); }
  const type = String(body?.type ?? "");
  try {
    let result: Result;
    if (type === "contact_notification") result = await contact(ip(req), body.data);
    else if (type === "admin_new_signup") result = await signup(body.user_id, body.data);
    else if (!["direct_question", "expert_answered", "question_rated", "expert_application", "welcome"].includes(type)) result = no(400, "type");
    else {
      const me = await caller(req);
      if (!me) result = no(401, "login");
      else if (type === "welcome") result = await welcome(me.id);
      else if (type === "expert_application") result = await application(me.id);
      else result = await question(type, me.id, body.review_id);
    }
    console.log(`notify-user ${type} ${result[1]}`);
    return reply(req, result[0], result[1]);
  } catch (e) {
    console.error("notify-user", type, e instanceof Error ? e.message : e);
    return reply(req, { error: "server" }, 500);
  }
});
