// tax-pay: vergi paketinin ödeme sayfası (Stripe)
//
//   { action: "bb", order_id }        müşteri: BizdenBize payı
//   { action: "advisor", order_id }   müşteri: danışman payı, doğrudan danışmanın kendi Stripe hesabına; BizdenBize kesinti almaz
//   { action: "connect" }             danışman: Stripe hesabını açma ya da tamamlama bağlantısı
//   { action: "connect_status" }      danışman: hesabı ödeme alabiliyor mu?
//
// Tutar her zaman siparişten okunur. Ödendiğini bu fonksiyon değil, Stripe'ın bildirimi yazar (stripe-webhook).
//
// AYARLAR    STRIPE_SECRET_KEY (denemede sk_test_…, yayında sk_live_…), deneme sitesinde SITE_URL
// YAYINLAMA  Adı tam olarak "tax-pay" olmalı: sayfalar bu adı çağırır.

import { caller, cors, isId, patch, reply, rows, SITE } from "../_shared/ortak.ts";

type Answer = [status: number, body: unknown];
type Member = { id: string; email: string };

/** Stripe iç içe alanları a[b][c]=… biçiminde ister */
function form(fields: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(fields).filter(([, v]) => v !== undefined && v !== null).flatMap(([k, v]) => {
    const name = prefix ? `${prefix}[${k}]` : k;
    return typeof v === "object" ? form(v as Record<string, unknown>, name) : [`${encodeURIComponent(name)}=${encodeURIComponent(String(v))}`];
  });
}

async function stripe(path: string, fields?: Record<string, unknown>, account = ""): Promise<any> {
  const res = await fetch("https://api.stripe.com/v1/" + path, {
    method: fields ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${Deno.env.get("STRIPE_SECRET_KEY")}`,
      ...(fields ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(account ? { "Stripe-Account": account } : {}),
    },
    body: fields && form(fields).join("&"),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`stripe ${res.status} ${data?.error?.message ?? ""}`);
  return data;
}

const site = () => (Deno.env.get("SITE_URL") || SITE).replace(/\/$/, "");

async function pay(user: Member, action: "bb" | "advisor", orderId: unknown): Promise<Answer> {
  const order = isId(orderId) ? (await rows(`tax_orders?id=eq.${orderId}&select=*,tax_packages(title_de)`))[0] : null;
  if (!order || order.user_id !== user.id) return [404, { error: "order_not_found" }];
  if (["waitlist", "cancelled", "declined", "completed"].includes(order.status)) return [409, { error: "order_not_payable" }];
  // Ayrılan randevunun süresi dolduysa (35 dakika, ilk ödemeden sonra 24 saat) ödeme alınmaz
  if (order.slot_start && order.hold_until && Date.parse(order.hold_until) < Date.now() && !order.advisor_paid_at) return [409, { error: "slot_expired" }];

  const advisor = action === "advisor";
  if (advisor && !order.bb_paid_at) return [409, { error: "bb_not_paid" }];
  if (advisor ? order.advisor_paid_at : order.bb_paid_at) return [409, { error: "already_paid" }];

  let account = "";
  if (advisor) {
    account = (await rows(`experts?id=eq.${order.expert_id}&select=stripe_account_id`))[0]?.stripe_account_id ?? "";
    if (!account || !(await stripe("accounts/" + account)).charges_enabled) return [409, { error: "advisor_not_ready" }];
  }

  // İki sekmede iki kez ödenmesin: açık ödeme sayfası varsa o açılır
  const column = advisor ? "stripe_adv_session" : "stripe_bb_session";
  const before = order[column] ? await stripe("checkout/sessions/" + order[column], undefined, account).catch(() => null) : null;
  if (before?.status === "complete") return [409, { error: "already_paid" }];
  if (before?.status === "open" && before.url) return [200, { url: before.url }];

  const back = `${site()}/paket-checkout.html?order=${order.id}`;
  const session = await stripe("checkout/sessions", {
    mode: "payment",
    success_url: `${back}&step=${advisor ? "done" : "bb"}`,
    cancel_url: back,
    client_reference_id: order.id,
    customer_email: user.email || undefined, // telefonla açılmış hesapta adres yok
    // Ödeme sayfası, ayrılan randevudan önce kapanır (Stripe'ta en az 30 dakika)
    expires_at: advisor ? undefined : Math.floor(Date.now() / 1000) + 31 * 60,
    line_items: { 0: { quantity: 1, price_data: {
      currency: "eur",
      unit_amount: advisor ? order.advisor_price_cents : order.bb_price_cents,
      product_data: { name: `${advisor ? "Steuerberatung" : "BizdenBize-Unterstützung"}: ${order.tax_packages?.title_de ?? "Steuerpaket"}` },
    } } },
    metadata: { order_id: order.id, kind: action },
  }, account);
  await patch("tax_orders?id=eq." + order.id, { [column]: session.id });
  return [200, { url: session.url }];
}

async function connect(user: Member, action: string): Promise<Answer> {
  const expert = (await rows(`experts?profile_id=eq.${user.id}&select=id,stripe_account_id,stripe_ready&order=created_at&limit=1`))[0];
  if (!expert) return [403, { error: "not_an_expert" }];
  const save = (set: unknown) => patch("experts?id=eq." + expert.id, set);
  let account = expert.stripe_account_id;

  if (action === "connect_status") {
    if (!account) return [200, { ready: false, has_account: false }];
    const ready = !!(await stripe("accounts/" + account)).charges_enabled;
    if (ready !== !!expert.stripe_ready) await save({ stripe_ready: ready });
    return [200, { ready, has_account: true }];
  }

  if (!account) {
    account = (await stripe("accounts", { type: "standard", country: "DE", email: user.email || undefined })).id;
    await save({ stripe_account_id: account, stripe_ready: false });
  }
  const page = site() + "/uzman-paket-fiyatlari.html?stripe=";
  return [200, { url: (await stripe("account_links", { account, type: "account_onboarding", refresh_url: page + "refresh", return_url: page + "return" })).url }];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return reply(req, { error: "method_not_allowed" }, 405);
  let action = "";
  try {
    const user = await caller(req);
    if (!user) return reply(req, { error: "not_signed_in" }, 401);
    if (!Deno.env.get("STRIPE_SECRET_KEY")) { console.error("tax-pay: STRIPE_SECRET_KEY yok"); return reply(req, { error: "stripe_not_configured" }, 503); }

    const input = await req.json().catch(() => null);
    if (!input) return reply(req, { error: "bad_json" }, 400);
    action = String(input.action ?? "");
    const [status, body] = action === "bb" || action === "advisor" ? await pay(user, action, input.order_id)
      : action === "connect" || action === "connect_status" ? await connect(user, action)
      : [400, { error: "unknown_action" }];
    return reply(req, body, status);
  } catch (e) {
    console.error("tax-pay:", action, e instanceof Error ? e.message.replace(/[^\s@"']+@[^\s@"']+/g, "…") : e);
    return reply(req, { error: "payment_provider_error" }, 502);
  }
});
