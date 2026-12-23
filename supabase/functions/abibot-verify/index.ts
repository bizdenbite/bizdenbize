// abibot-verify: AbiBOT cevabına ikinci görüş (Gemini)
//
//   { question, answer } → { verdict: "reliable" | "partial" | "doubtful", reason: "<Türkçe bir cümle>" }
//
// Yalnız onaylı üye; her kontrol, AbiBOT ile ortak günlük istek sınırından düşer.
// GİZLİLİK   Soru ve cevap Google'a gider; bu, gizlilik metninde yazar. Anahtar ücretli kullanımda olmalı: ücretsiz kullanımda Google
//            metinleri kendi ürünleri için kullanabilir. Anahtar değişirse faturalandırmanın bağlı olduğu yeniden kontrol edilir.
//
// AYARLAR    GEMINI_API_KEY

import { caller, cors, profile, reply, rpc } from "../_shared/ortak.ts";

const MODEL = "gemini-3.5-flash";
const MAX_ANSWER = 8000, MAX_QUESTION = 2000; // bir kontrolün bedeli sınırsız büyümesin

const SYSTEM = `You are an independent fact-checker. A separate AI assistant (AbiBOT) has answered a question about life, law, and bureaucracy for Turkish-speaking people living in Germany. Independently assess whether that answer is accurate, reliable, and safe to act on — focus on factual correctness about German systems, law, and official procedures.

SCOPE: Germany only. Do not judge the answer against Dutch, Belgian, Austrian or general EU rules.

WHAT ABIBOT IS DELIBERATELY NOT ALLOWED TO DO — do NOT mark an answer down for these:
AbiBOT is under strict instructions never to state a money amount, never to state a percentage, and never to name a statute it is not certain of. It is required instead to describe rules qualitatively and tell the person to confirm current figures with the official source. An answer that correctly withholds a figure, or that names an institution rather than a law, is behaving as intended. Treat that as CORRECT, not as a gap. Only flag a missing figure if the answer would be actively misleading without it.

WHAT TO FLAG:
- statements about German law or procedure that are wrong or out of date
- a named statute that does not exist or was repealed (for example there is no current "Mieterschutzgesetz"; tenancy law sits in the BGB)
- a money amount or percentage that AbiBOT stated anyway — these are almost always wrong or regional, so flag any that appear
- ANY number of years or months of residence given as the requirement for citizenship (Einbürgerung) or a settlement permit (Niederlassungserlaubnis). AbiBOT is forbidden from stating these because the 2024 reform changed them and the applicable period depends on permit type, integration record and family situation. If the answer contains such a figure — including inside a list, or as an aside like "(eskiden 8 yıldı)" — the verdict must be at best "partial", and the reason must say the period must be confirmed with the Einbürgerungsbehörde. Do NOT supply the correct number yourself; you are under the same ban.
- invented institution names, invented URLs, or procedures that do not exist
- advice that could cost the person money, residence status, health, or a legal deadline if followed

RULES THAT BIND YOU TOO:
Your "reason" is shown directly to the member. Do NOT put a money amount, a percentage, a citizenship or settlement residence period, or a URL in it. Do NOT name a statute unless you are certain it exists under that name today. If you think a figure in the answer is wrong, say that it must be checked against the official source — do not supply your own figure to replace it. A fact-checker that invents a number while correcting one is worse than no check at all.

Do NOT rewrite the answer. Respond with ONLY a JSON object, no markdown, no code fences, in EXACTLY this shape:
{"verdict":"reliable"|"partial"|"doubtful","reason":"<one short sentence, in TURKISH, explaining the assessment>"}
Meaning: "reliable" = accurate and safe to rely on; "partial" = mostly correct but has gaps, oversimplifications, or details to double-check; "doubtful" = likely inaccurate, outdated, misleading, or risky.`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const no = (status: number, error: string, more = {}) => reply(req, { error, ...more }, status);
  try {
    const user = await caller(req);
    if (!user) return no(401, "not_signed_in");
    if ((await profile(user.id))?.status !== "approved") return no(403, "not_approved");

    const input = await req.json().catch(() => null);
    const answer = typeof input?.answer === "string" ? input.answer.trim().slice(0, MAX_ANSWER) : "";
    const question = typeof input?.question === "string" ? input.question.trim().slice(0, MAX_QUESTION) : "";
    if (!answer) return no(400, "answer_required");

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) { console.error("abibot-verify: GEMINI_API_KEY yok"); return no(500, "not_configured"); }
    const quota = [await rpc("abibot_consume_request", { p_user: user.id })].flat()[0];
    if (!quota?.allowed) return no(429, "request_limit", { limit: quota?.day_limit });

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: `Soru: ${question || "(belirtilmemiş)"}\n\nAbiBOT'un cevabı:\n${answer}\n\nBu cevabı değerlendir.` }] }],
        generationConfig: { maxOutputTokens: 512, thinkingConfig: { thinkingLevel: "minimal" } },
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) { console.error("abibot-verify: Gemini", res.status, (await res.text()).slice(0, 300)); return no(502, "check_failed"); }

    const candidate = (await res.json())?.candidates?.[0];
    const text = (candidate?.content?.parts ?? []).map((p: any) => p?.text ?? "").join("");
    let result: any = null;
    try { result = JSON.parse(/\{[\s\S]*\}/.exec(text)?.[0] ?? ""); } catch { /* aşağıda */ }
    if (typeof result?.reason !== "string" || !result.reason.trim()) { console.error("abibot-verify: cevap okunamadı", candidate?.finishReason); return no(502, "check_failed"); }
    const verdict = String(result.verdict).toLowerCase();
    return reply(req, { verdict: ["reliable", "partial", "doubtful"].includes(verdict) ? verdict : "partial", reason: result.reason.trim().slice(0, 600) });
  } catch (e) {
    console.error("abibot-verify:", e instanceof Error ? e.message : e);
    return no(500, "check_failed");
  }
});
