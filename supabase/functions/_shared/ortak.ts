// Bütün sunucu fonksiyonlarının ortak parçaları: adres izni, cevap, giriş kontrolü, veritabanı, sınır, e-posta.
// Dışarıdan paket yüklenmez. Test: node --test tests/functions.test.mjs

const env = (name: string): string => Deno.env.get(name) ?? "";

export const SITE = "https://bizdenbize.com";

/** Yalnız kendi adreslerimiz. Deneme sitesinin adresi EXTRA_ORIGINS ayarına yazılır (virgülle). */
export function cors(req: Request): Record<string, string> {
  const allowed = [SITE, "https://www.bizdenbize.com", ...env("EXTRA_ORIGINS").split(",").map((s) => s.trim()).filter(Boolean)];
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : SITE,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function reply(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });
}

/** Yeni anahtarlar bir sözlük içinde gelir; yoksa eski anahtar. */
function key(dictionary: string, ...old: string[]): string {
  try {
    const all = JSON.parse(env(dictionary));
    const value = all.default ?? Object.values(all)[0];
    if (value) return String(value);
  } catch { /* yeni anahtar yok */ }
  return old.map(env).find(Boolean) ?? "";
}
export const publicKey = (): string => key("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
export const serverKey = (): string => key("SUPABASE_SECRET_KEYS", "SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE_KEY");

/** Yeni gizli anahtar yalnız "apikey" ile gider, eskisi ikisiyle. */
function serverHeaders(): Record<string, string> {
  const k = serverKey();
  return k.startsWith("sb_") ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` };
}

async function server(path: string, method: string, body?: unknown, prefer?: string): Promise<any> {
  const res = await fetch(env("SUPABASE_URL") + path, {
    method,
    headers: { ...serverHeaders(), "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]} ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

/** Sunucu hakkıyla okuma: tablo ve süzgeç → satırlar */
export const rows = (query: string): Promise<any[]> => server("/rest/v1/" + query, "GET");
/** Sunucu hakkıyla değiştirme → değişen satırlar */
export const patch = (query: string, set: unknown): Promise<any[]> => server("/rest/v1/" + query, "PATCH", set, "return=representation");
/** Sunucu hakkıyla ekleme → eklenen satır */
export const insert = async (table: string, row: unknown): Promise<any> => (await server("/rest/v1/" + table, "POST", row, "return=representation"))[0];
/** Sunucu hakkıyla silme */
export const remove = (query: string): Promise<any> => server("/rest/v1/" + query, "DELETE");
/** Kapalı klasördeki dosyaya kısa süre geçerli indirme adresi */
export const fileLink = async (path: string, seconds: number, name: string): Promise<string> =>
  encodeURI(`${env("SUPABASE_URL")}/storage/v1${(await server("/storage/v1/object/sign/" + path, "POST", { expiresIn: seconds })).signedURL}&download=${name}`);
/** Veritabanı fonksiyonu */
export const rpc = (name: string, args: unknown): Promise<any> => server("/rest/v1/rpc/" + name, "POST", args);
/** Üyenin giriş e-postası */
export const emailOf = async (id: string): Promise<string> => (await server("/auth/v1/admin/users/" + encodeURIComponent(id), "GET"))?.email ?? "";

export const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

/** İsteği gönderen giriş yapmış üye, yoksa null. Sayfadaki herkese açık anahtar giriş sayılmaz. */
export async function caller(req: Request): Promise<{ id: string; email: string } | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (token.split(".").length !== 3) return null;
  const res = await fetch(env("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: publicKey(), Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const user = await res.json();
  return isId(user?.id) ? { id: user.id, email: String(user.email ?? "") } : null;
}

export async function profile(id: string): Promise<any> {
  return (await rows(`profiles?id=eq.${id}&select=id,first_name,last_name,status,is_admin,welcome_email_sent,created_at`))[0] ?? null;
}

export const ip = (req: Request): string => req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "?";

/** true = izin var. Sayılamazsa izin yok: sınırsız gönderim, hiç göndermemekten kötüdür. */
export async function limit(what: string, max: number, minutes: number): Promise<boolean> {
  try {
    return (await rpc("bb_rate_limit", { p_key: what, p_max: max, p_minutes: minutes })) === true;
  } catch (e) {
    console.error("limit", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Bülten hizmeti. Anahtar tarayıcıya asla inmez: ona sahip olan bütün listeyi okuyabilir ve bizim adımıza gönderebilir. */
export function brevo(path: string, method = "GET", body?: unknown): Promise<Response> {
  return fetch("https://api.brevo.com/v3/" + path, {
    method,
    headers: { "api-key": env("BREVO_API_KEY"), "Content-Type": "application/json", accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** İki adımlı onay: Brevo onay e-postası yollar, kişi listeye ancak bağlantıya basınca girer. "known" = adres zaten listede, e-posta gitmez. */
export async function confirmMail(email: string, templateId: number, redirectionUrl: string): Promise<"sent" | "known"> {
  // "attributes" alanı bilerek yok: Brevo'da tanımlı olmayan tek bir alan bütün isteği düşürür
  const r = await brevo("contacts/doubleOptinConfirmation", "POST", { email, includeListIds: [Number(env("BREVO_LIST_ID"))], templateId, redirectionUrl });
  if (r.status === 201 || r.status === 204) return "sent";
  const text = await r.text();
  if (r.status === 400 && /duplicate|already/i.test(text)) return "known";
  throw new Error(`brevo ${r.status} ${text.slice(0, 200).replaceAll(email, "…")}`);
}

/** Dışarıdan veya veritabanından gelen her metin: kısaltılır, HTML olamaz. */
export const esc = (v: unknown, max = 300): string =>
  String(v ?? "").slice(0, max).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** E-posta gönderir. Günlüğe adres yazılmaz. */
export async function mail(to: string, subject: string, html: string, replyTo = ""): Promise<boolean> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "BizdenBize <noreply@bizdenbize.com>", to: [to], subject: subject.replace(/[\r\n]+/g, " "), html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) console.error("mail", res.status, (await res.text()).slice(0, 300));
  return res.ok;
}
