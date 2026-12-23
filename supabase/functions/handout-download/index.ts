// handout-download: ücretsiz PDF rehber, bülten kaydı karşılığında (handout-form.js)
//
//   ?action=request   { name, email, slug, newsletter: true }  → { status: "confirm" }: bağlantı yalnız e-postayla gider
//   ?action=download  { slug, token }                          → { url }: e-postadaki bağlantıdan gelene 10 dakika geçerli indirme adresi
//
// Adres bültende zaten kayıtlıysa Brevo onay e-postası yollamaz; o zaman bağlantıyı biz yollarız. Dışarıdan ikisi de aynı görünür:
// form, kimin kayıtlı olduğunu söylemez ve PDF'i yalnız o posta kutusunu açabilen alır.
//
// AYARLAR    BREVO_API_KEY, BREVO_LIST_ID, BREVO_HANDOUT_DOI_TEMPLATE_ID ya da BREVO_DOI_TEMPLATE_ID, RESEND_API_KEY
// YAYINLAMA  "Verify JWT" KAPALI olmalı: form girişsiz çağırır. Önce db/65-sunucu.sql çalışmış olmalı (sınırlar orada sayılır).

import { confirmMail, cors, esc, fileLink, insert, ip, limit, mail, patch, remove, reply, rows, SITE } from "../_shared/ortak.ts";

const LINK_SECONDS = 600;
const TOKEN_HOURS = 24; // istek kaydı da 24 saat sonra silinir

const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
const text = (v: unknown) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]/g, "").trim();

/** İndirme adresi; rehber henüz yüklenmemişse "" */
const pdf = (slug: string) => fileLink(`handouts/${slug}.pdf`, LINK_SECONDS, `Dersimiz-Almanya-${slug}.pdf`)
  .catch((e) => { if (/not.?found|does not exist/i.test(e.message)) return ""; throw e; });

const linkMail = (name: string, link: string) => `<!DOCTYPE html><html lang="tr"><body style="margin:0;background:#FAF7F2;font-family:'Helvetica Neue',Arial,sans-serif;color:#1A1208;">
<div style="max-width:560px;margin:0 auto;padding:32px 16px;"><div style="background:#fff;border-radius:16px;padding:28px 32px;">
<p style="font-size:16px;margin:0 0 14px;">Merhaba ${esc(name)},</p>
<p style="font-size:15px;line-height:1.6;margin:0 0 18px;">Rehberini indirmek için aşağıdaki düğmeye bas. Bağlantı 24 saat geçerlidir.</p>
<p style="margin:0 0 22px;"><a href="${esc(link)}" style="display:inline-block;background:#D42B2B;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:10px;">PDF'i indir</a></p>
<p style="font-size:13px;line-height:1.5;color:#6B5E4E;margin:0;">Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin; başka bir şey yapman gerekmez.</p>
</div></div></body></html>`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const no = (status: number, error: string) => reply(req, { error }, status);
  if (req.method !== "POST") return no(405, "method_not_allowed");
  try {
    const action = new URL(req.url).searchParams.get("action"), b = await req.json().catch(() => null);
    if (!b) return no(400, "bad_json");
    const slug = text(b.slug);
    if (!/^[a-z0-9-]{3,60}$/.test(slug)) return no(400, "slug");

    if (action === "download") {
      const token = text(b.token);
      if (!/^[a-f0-9]{64}$/.test(token)) return no(403, "invalid");
      const lead = (await rows(`handout_leads?token_hash=eq.${await sha256(token)}&handout_slug=eq.${slug}&token_expires_at=gt.${new Date().toISOString()}&select=id,confirmed_at`))[0];
      if (!lead) return no(403, "invalid");
      const url = await pdf(slug);
      if (!url) return no(404, "not_found");
      if (!lead.confirmed_at) await patch("handout_leads?id=eq." + lead.id, { confirmed_at: new Date().toISOString() });
      return reply(req, { url, expires_in: LINK_SECONDS });
    }
    if (action !== "request") return no(400, "unknown_action");

    const name = text(b.name), email = text(b.email).toLowerCase();
    if (text(b.website)) return no(400, "rejected"); // görünmeyen alan: yalnız robotlar doldurur
    if (b.newsletter !== true) return no(400, "newsletter_consent");
    if (name.length < 2 || name.length > 80) return no(400, "name");
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) return no(400, "email");

    const templateId = Number(Deno.env.get("BREVO_HANDOUT_DOI_TEMPLATE_ID") ?? Deno.env.get("BREVO_DOI_TEMPLATE_ID") ?? "0");
    if (!Deno.env.get("BREVO_API_KEY") || !Number(Deno.env.get("BREVO_LIST_ID")) || !templateId) { console.error("handout-download: ayar eksik"); return no(500, "not_configured"); }

    // Başkalarının kutusu onay e-postasıyla doldurulamaz: saatte aynı yerden 8, aynı adrese 10, bütün siteden 60
    if (!(await limit("rehber:" + ip(req), 8, 60)) || !(await limit("rehber-adres:" + email, 10, 60)) || !(await limit("rehber", 60, 60))) return no(429, "rate");
    if (!(await pdf(slug))) return no(404, "not_found");

    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const lead = await insert("handout_leads", {
      name, email, handout_slug: slug, newsletter_requested: true,
      token_hash: await sha256(token), token_expires_at: new Date(Date.now() + TOKEN_HOURS * 3600e3).toISOString(),
    });
    const link = `${SITE}/handout.html?h=${slug}&t=${token}`;
    try {
      if (await confirmMail(email, templateId, link) === "sent" || await mail(email, "BizdenBize — rehberin hazır", linkMail(name, link))) return reply(req, { status: "confirm" });
      throw new Error("e-posta gönderilemedi");
    } catch (e) {
      await remove("handout_leads?id=eq." + lead.id); // bağlantısı gitmeyen istek saklanmaz
      throw e;
    }
  } catch (e) {
    console.error("handout-download:", e instanceof Error ? e.message : e);
    return no(502, "upstream");
  }
});
