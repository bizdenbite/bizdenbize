// newsletter: bülten kaydı (Brevo, iki adımlı onay)
//
//   ?action=subscribe  { email }  herkes: Brevo onay e-postası yollar; kişi listeye ancak bağlantıya tıklayınca girer
//   ?action=forget     { email }  yönetici: hesap silinince adresi bültenden çıkarır, başka listede yoksa Brevo'dan siler
//
// Brevo anahtarı tarayıcıya asla inmez: ona sahip olan bütün listeyi okuyabilir ve bizim adımıza gönderebilir.
//
// AYARLAR    BREVO_API_KEY, BREVO_LIST_ID, BREVO_DOI_TEMPLATE_ID, isteğe bağlı BREVO_REDIRECT_URL
// YAYINLAMA  "Verify JWT" KAPALI olmalı: form girişsiz çağırır. Önce db/65-sunucu.sql çalışmış olmalı.

import { caller, cors, ip, limit, profile, reply, SITE } from "../_shared/ortak.ts";

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(e) && e.length <= 254;

function brevo(path: string, method = "GET", body?: unknown): Promise<Response> {
  return fetch("https://api.brevo.com/v3/" + path, {
    method,
    headers: { "api-key": Deno.env.get("BREVO_API_KEY") ?? "", "Content-Type": "application/json", accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const action = new URL(req.url).searchParams.get("action");
  if (req.method !== "POST" || (action !== "subscribe" && action !== "forget")) return reply(req, { error: "unknown_action" }, 400);

  let email = "";
  try { email = String((await req.json())?.email ?? "").trim().toLowerCase(); } catch { return reply(req, { error: "bad_request" }, 400); }
  if (!validEmail(email)) return reply(req, { error: "invalid_email" }, 400);

  const listId = Number(Deno.env.get("BREVO_LIST_ID") ?? "0");
  const templateId = Number(Deno.env.get("BREVO_DOI_TEMPLATE_ID") ?? "0");
  if (!Deno.env.get("BREVO_API_KEY") || !listId || !templateId) {
    console.error("newsletter: ayar eksik");
    return reply(req, { error: "not_configured" }, 500);
  }

  try {
    if (action === "forget") {
      const me = await caller(req);
      if (!me || (await profile(me.id))?.is_admin !== true) return reply(req, { error: "forbidden" }, 403);
      const id = encodeURIComponent(email);
      const found = await brevo("contacts/" + id);
      if (found.status === 404) return reply(req, { ok: true });
      if (!found.ok) throw new Error("brevo " + found.status);
      const others = ((await found.json()).listIds ?? []).filter((n: number) => n !== listId);
      const res = others.length ? await brevo("contacts/" + id, "PUT", { unlinkListIds: [listId] }) : await brevo("contacts/" + id, "DELETE");
      if (!res.ok) throw new Error("brevo " + res.status);
      return reply(req, { ok: true });
    }

    // Aynı yerden saatte 5, aynı adrese günde 2: başkasının kutusu onay e-postasıyla doldurulamaz.
    // Adres sınırında dışarıya yine "tamam" denir; yoksa form, adresin daha önce yazıldığını ele verir.
    if (!(await limit("bulten:" + ip(req), 5, 60))) return reply(req, { error: "too_many" }, 429);
    if (!(await limit("bulten-adres:" + email, 2, 1440))) return reply(req, { ok: true });

    // "attributes" alanı bilerek yok: Brevo'da tanımlı olmayan tek bir alan bütün isteği düşürür.
    const r = await brevo("contacts/doubleOptinConfirmation", "POST", {
      email, includeListIds: [listId], templateId, redirectionUrl: Deno.env.get("BREVO_REDIRECT_URL") ?? `${SITE}/blog.html?bulten=onaylandi`,
    });
    if (r.status === 201 || r.status === 204) return reply(req, { ok: true });
    const text = await r.text();
    if (r.status === 400 && /duplicate|already/i.test(text)) return reply(req, { ok: true }); // zaten kayıtlı: dışarıya söylenmez
    console.error("newsletter: Brevo", r.status, text.slice(0, 200).replaceAll(email, "…"));
    return reply(req, { error: "upstream" }, 502);
  } catch (e) {
    console.error("newsletter:", e instanceof Error ? e.message : e);
    return reply(req, { error: "upstream" }, 502);
  }
});
