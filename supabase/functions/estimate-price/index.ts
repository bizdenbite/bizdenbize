// estimate-price: ilan için fiyat aralığı önerisi (Gemini)
//
// Yalnız giriş yapmış, onaylı üye; saatte en fazla 10 tahmin, en fazla 3 fotoğraf. Fotoğraf adresi yalnız kendi depomuzdan olabilir.
// Hata cevabı her zaman üyeye gösterilebilecek bir cümledir; ayrıntı yalnız sunucu günlüğüne yazılır.
//
// AYARLAR    GEMINI_API_KEY, EXTRA_ORIGINS (deneme sitesi)
// YAYINLAMA  Önce db/65-sunucu.sql çalışmış olmalı (sınır orada sayılır).

import { caller, cors, limit, profile, reply } from "../_shared/ortak.ts";

const MAX_PHOTOS = 3;
const MAX_BYTES = 6 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const cut = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** Yalnız kendi depomuzdaki herkese açık resimler */
function ownPhoto(raw: unknown): string {
  try {
    const u = new URL(String(raw));
    return u.origin === new URL(Deno.env.get("SUPABASE_URL") ?? "").origin && u.pathname.startsWith("/storage/v1/object/public/") ? u.href : "";
  } catch { return ""; }
}

async function photos(urls: unknown, uploads: unknown): Promise<unknown[]> {
  const parts: unknown[] = [];
  const add = (mime: string, data: string) => { if (parts.length < MAX_PHOTOS) parts.push({ inline_data: { mime_type: mime, data } }); };
  for (const raw of (Array.isArray(urls) ? urls : []).slice(0, MAX_PHOTOS)) {
    const url = ownPhoto(raw);
    if (!url) continue;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: "error" });
      const mime = (res.headers.get("content-type") ?? "").split(";")[0];
      const bytes = res.ok && TYPES.includes(mime) ? new Uint8Array(await res.arrayBuffer()) : new Uint8Array();
      if (!bytes.length || bytes.length > MAX_BYTES) continue;
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      add(mime, btoa(binary));
    } catch { /* bir resim açılmazsa tahmin yine yapılır */ }
  }
  for (const p of Array.isArray(uploads) ? uploads : []) {
    const mime = p?.mime ?? "image/jpeg";
    if (typeof p?.data === "string" && TYPES.includes(mime) && p.data.length <= MAX_BYTES * 4 / 3 && /^[A-Za-z0-9+/]+={0,2}$/.test(p.data)) add(mime, p.data);
  }
  return parts;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const no = (status: number, error: string) => reply(req, { error }, status);
  try {
    const user = await caller(req);
    if (!user) return no(401, "Fiyat tahmini için giriş yapmış olman gerekiyor.");
    if ((await profile(user.id))?.status !== "approved") return no(403, "Üyeliğin şu anda aktif değil.");

    const body = await req.json().catch(() => null);
    const title = cut(body?.title, 200);
    if (!title) return no(400, "Önce ilana bir başlık yaz.");
    const description = cut(body.description, 3000), category = cut(body.category, 100), condition = cut(body.condition, 100), city = cut(body.city, 100), domain = body.domain;

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) { console.error("estimate-price: GEMINI_API_KEY yok"); return no(500, "Fiyat tahmini şu anda çalışmıyor."); }
    if (!(await limit("fiyat:" + user.id, 10, 60))) return no(429, "Saatte en fazla 10 fiyat tahmini alabilirsin. Biraz sonra tekrar dene.");

    const photoParts = await photos(body.photoUrls, body.photoBase64);
    const photosSent = photoParts.length;

    const isRealEstate = domain === 'real_estate';

    const persona = isRealEstate
      ? `Sen Almanya'daki emlak piyasasında (ImmoScout24 / WG-Gesucht benzeri) deneyimli bir emlak danışmanısın. ` +
        `Aşağıdaki ev/daire ilanı için MAKUL BİR FİYAT ARALIĞI öner — ilan tipi kiralıksa AYLIK KİRA, satılıksa SATIŞ FİYATI olarak.\n\n`
      : `Sen ikinci el eşya alım-satımı konusunda deneyimli bir uzmansın. ` +
        `Almanya'daki ikinci el piyasasını (Kleinanzeigen benzeri) baz alarak, ` +
        `aşağıdaki ilan için MAKUL BİR FİYAT ARALIĞI öner.\n\n`;

    const conditionLine = (!isRealEstate)
      ? `Durum: ${condition || "belirtilmemiş"}\n`
      : '';

    const visualNote = photosSent > 0
      ? `Önemli: Bu tahmin ürünün fotoğraflarından ve senin genel bilginden yapılıyor; ` +
        `gerçek zamanlı piyasa verisi kullanmıyorsun. Emin değilsen daha geniş bir aralık ver.`
      : `Önemli: Bu ilan için FOTOĞRAF PAYLAŞILMADI — tahmini sadece yazılı bilgiden ve senin genel ` +
        `piyasa bilginden yapıyorsun. Ürünün gerçek durumunu göremediğin için normalden DAHA GENİŞ bir ` +
        `aralık ver ve gerekce alanında fotoğraf olmadığını kısaca belirt.`;

    const parts: unknown[] = [
      {
        text:
          persona +
          `Başlık: ${title}\n` +
          `Kategori: ${category || "belirtilmemiş"}\n` +
          conditionLine +
          `Açıklama: ${description || "yok"}\n` +
          `Şehir: ${city || "belirtilmemiş"}\n\n` +
          `Sadece şu JSON formatında yanıt ver, başka hiçbir şey yazma:\n` +
          `{"min": <sayı>, "max": <sayı>, "gerekce": "<1-2 cümlelik kısa açıklama, Türkçe>"}\n\n` +
          visualNote,
      },
      ...photoParts,
    ];

    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key }, // anahtar adrese yazılmaz: adresler hata metinlerine ve günlüklere düşer
      body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { temperature: 0.4, maxOutputTokens: 300 } }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) { console.error("estimate-price: Gemini", res.status, (await res.text()).slice(0, 300)); return no(502, "Şu anda tahmin alınamadı. Biraz sonra yeniden dene."); }

    const raw = (await res.json())?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    let answer: any = null;
    try { answer = JSON.parse(raw.replace(/```json|```/g, "").trim()); } catch { /* aşağıda */ }
    const min = Math.round(Number(answer?.min)), max = Math.round(Number(answer?.max));
    if (!(min >= 0) || !(max >= min)) { console.error("estimate-price: cevap okunamadı"); return no(502, "Bu ilan için bir aralık çıkaramadık. Açıklamaya biraz daha bilgi ekleyip yeniden dene."); }
    return reply(req, { min, max, gerekce: cut(answer.gerekce, 500) });
  } catch (e) {
    console.error("estimate-price:", e instanceof Error ? e.message : e);
    return no(500, "Şu anda tahmin alınamadı. Biraz sonra yeniden dene.");
  }
});
