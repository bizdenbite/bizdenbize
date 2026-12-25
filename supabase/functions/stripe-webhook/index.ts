// stripe-webhook: Stripe'ın ödeme bildirimini alır, siparişi "ödendi" yapar
//
// İki ödeme de gelince BizdenBize'nin Google takvimine randevu ekler (Google Meet bağlantısıyla), müşteriyi ve danışmanı e-postayla davet eder.
//
// STRIPE     Aynı adrese iki bildirim noktası. Olaylar: checkout.session.completed ve checkout.session.async_payment_succeeded
//              1) kendi hesabımız   → STRIPE_WEBHOOK_SECRET
//              2) bağlı hesaplar    → STRIPE_WEBHOOK_SECRET_CONNECT
// AYARLAR    yukarıdaki ikisi, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN
// YAYINLAMA  "Verify JWT" KAPALI olmalı: Stripe giriş yapmaz, gönderenin kim olduğunu imzası gösterir.

import { emailOf, insert, isId, patch, rows } from "../_shared/ortak.ts";

const env = (name: string) => Deno.env.get(name) ?? "";
const EVENTS = ["checkout.session.completed", "checkout.session.async_payment_succeeded"]; // ikincisi: parası sonradan gelen yöntemler

async function hmac(secret: string, text: string): Promise<string> {
  const bytes = new TextEncoder(), key = await crypto.subtle.importKey("raw", bytes.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes.encode(text)))).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Stripe imzası: "t=…,v1=…", en fazla 5 dakikalık */
async function fromStripe(body: string, header: string): Promise<boolean> {
  const parts = header.split(",").map((p) => p.trim().split("="));
  const time = parts.find(([k]) => k === "t")?.[1] ?? "", signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!(Math.abs(Date.now() / 1000 - Number(time || NaN)) <= 300)) return false;
  for (const secret of [env("STRIPE_WEBHOOK_SECRET"), env("STRIPE_WEBHOOK_SECRET_CONNECT")].filter(Boolean)) {
    const expected = await hmac(secret, `${time}.${body}`);
    if (signatures.some((s) => same(s, expected))) return true;
  }
  return false;
}

async function google(url: string, token: string, body: unknown): Promise<any> {
  const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`google ${res.status} ${data?.error?.message ?? ""}`);
  return data;
}

/** Takvimde randevu ve görüşme bağlantısı */
async function calendar(order: any, title: string, guests: string[]): Promise<{ meet_url: string; calendar_event_id: string }> {
  if (!env("GOOGLE_CLIENT_ID") || !env("GOOGLE_CLIENT_SECRET") || !env("GOOGLE_REFRESH_TOKEN")) throw new Error("google_not_configured");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: env("GOOGLE_REFRESH_TOKEN"), grant_type: "refresh_token" }).toString(),
  });
  const token = (await res.json().catch(() => ({}))).access_token;
  if (!res.ok || !token) throw new Error("google_token " + res.status);

  // Bağlantıyı bilen kapıda beklemeden girer. Böyle bir oda açılamazsa bağlantıyı takvim verir.
  const room = (await google("https://meet.googleapis.com/v2/spaces", token, { config: { accessType: "OPEN" } }).catch(() => null))?.meetingUri ?? "";
  const event = await google("https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all", token, {
    summary: `BizdenBize: ${title}`,
    description: "Videogespräch mit deinem Steuerberater über BizdenBize.\nBitte halte die im Paket genannten Unterlagen bereit." + (room ? `\nGoogle Meet: ${room}` : ""),
    start: { dateTime: new Date(order.slot_start).toISOString(), timeZone: "Europe/Berlin" },
    end: { dateTime: new Date(order.slot_end).toISOString(), timeZone: "Europe/Berlin" },
    attendees: guests.map((email) => ({ email })),
    reminders: { useDefault: true },
    ...(room ? { location: room } : { conferenceData: { createRequest: { requestId: order.id, conferenceSolutionKey: { type: "hangoutsMeet" } } } }),
  });
  const meet_url = room || event.hangoutLink || "";
  if (!event.id || !meet_url) throw new Error("google_no_meet_link");
  return { meet_url, calendar_event_id: event.id };
}

async function appointment(order: any, advisor: string): Promise<void> {
  const save = (set: unknown) => patch("tax_orders?id=eq." + order.id, set);
  try {
    const title = (await rows(`tax_packages?id=eq.${order.package_id}&select=title_de`))[0]?.title_de ?? "Steuerpaket";
    const guests = [await emailOf(order.user_id), advisor ? await emailOf(advisor) : ""];
    if (!guests.every(Boolean)) throw new Error("email_missing");
    await save({ ...await calendar(order, title, guests), meet_error: null });
  } catch (e) {
    await save({ meet_error: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    throw e; // Stripe yeniden bildirir, randevu o zaman bir daha denenir
  }
  const when = new Date(order.slot_start).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });
  for (const user_id of [order.user_id, advisor]) {
    await insert("notifications", { user_id, type: "new_review_request", title: "Randevu onaylandı / Termin bestätigt", body: `${when} Uhr · Google Meet`, link: "paket-checkout.html?order=" + order.id });
  }
}

/** Ne yapıldığı bir kelimeyle; hata olursa Stripe yeniden bildirir */
async function paid(event: any): Promise<string> {
  if (!EVENTS.includes(event?.type)) return "ignored_type";
  const session = event.data?.object, id = session?.metadata?.order_id, kind = session?.metadata?.kind;
  if (session?.payment_status !== "paid") return "not_paid";
  if (!isId(id) || (kind !== "bb" && kind !== "advisor")) return "no_metadata";
  const order = (await rows(`tax_orders?id=eq.${id}&select=*`))[0];
  if (!order) return "order_not_found";
  if (session.currency !== "eur" || session.amount_total !== (kind === "bb" ? order.bb_price_cents : order.advisor_price_cents)) return "amount_mismatch";

  // Danışman payı yalnız siparişteki danışmanın hesabından, bizim payımız yalnız kendi hesabımızdan bildirilebilir
  const expert = order.expert_id ? (await rows(`experts?id=eq.${order.expert_id}&select=profile_id,stripe_account_id`))[0] : null;
  if (kind === "bb" ? event.account : !event.account || event.account !== expert?.stripe_account_id) return "account_mismatch";

  const set: Record<string, unknown> = {}, column = kind === "bb" ? "bb_paid_at" : "advisor_paid_at";
  if (!order[column]) set[column] = new Date().toISOString();
  const now = { ...order, ...set };
  if (!["completed", "declined", "cancelled"].includes(order.status)) { // biten sipariş yeniden açılmaz
    set.status = now.bb_paid_at && now.advisor_paid_at ? "paid" : now.bb_paid_at ? "paid_bb" : "paid_advisor";
    if (set.status === "paid") set.hold_until = null;
    else if (order.slot_start && set.status === "paid_bb") set.hold_until = new Date(Date.now() + 24 * 3600e3).toISOString(); // ikinci ödeme için 24 saat
  }
  if (!(await patch("tax_orders?id=eq." + id, set)).length) throw new Error("order not saved");

  const advisor = expert?.profile_id ?? "";
  if (set.status === "paid" && order.status !== "paid" && advisor) {
    await insert("notifications", { user_id: advisor, type: "new_review_request", title: "Yeni vergi siparişi / Neue Steuer-Bestellung", body: "Ödenmiş bir sipariş seni bekliyor. / Eine bezahlte Bestellung wartet auf dich.", link: "uzman-paket-fiyatlari.html?order=" + id });
  }
  if (set.status === "paid" && order.slot_start && !order.meet_url) await appointment(order, advisor);
  return "ok";
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const body = await req.text();
  if (!(await fromStripe(body, req.headers.get("stripe-signature") ?? ""))) return new Response("bad signature", { status: 400 });
  try {
    const result = await paid(JSON.parse(body));
    if (result !== "ok" && result !== "ignored_type") console.error("stripe-webhook:", result);
    return Response.json({ received: true, result });
  } catch (e) {
    console.error("stripe-webhook:", e instanceof Error ? e.message : e);
    return new Response("error", { status: 500 });
  }
});
