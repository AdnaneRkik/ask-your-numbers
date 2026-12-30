import { ask, MAX_QUESTION } from "../_lib/numbers/ask.js";
import { bigquery } from "../_lib/numbers/bigquery.js";
import { checkText } from "../_lib/numbers/check.js";
import { overLimit } from "../_lib/numbers/limit.js";
const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const PAUSED = "New questions are paused because the free daily AI allowance is used up or a service is busy. The sample questions still work.";
let bq, usedKey; // signed in once and kept while this server lives

// Takes one question, gives back checked numbers. Stores nothing. The key it uses can read the prepared tables and nothing else.
export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Use the project page to ask questions." }, 403);
  const raw = await request.text(); if (raw.length > 12000) return json({ error: "The question is too long." }, 413);
  let question, before; try { const b = JSON.parse(raw); question = String(b.question || "").trim(); before = b.before; } catch { return json({ error: "Send JSON with a question." }, 400); }
  if (question.length < 5) return json({ error: "Write a question first." }, 400);
  if (question.length > MAX_QUESTION) return json({ error: `Keep the question under ${MAX_QUESTION} characters.` }, 400);
  if (before) { before = { question: String(before.question || "").slice(0, MAX_QUESTION), sql: String(before.sql || "") }; if (checkText(before.sql)) return json({ error: "The question before this one is not valid. Ask it again first." }, 400); }
  if (await overLimit(request, "numbers", 4, 20)) return json({ error: "That is a lot of questions. Please wait a minute and try again." }, 429);
  if (!env.AI || !env.NUMBERS_READER_KEY) return json({ error: PAUSED }, 503);
  try {
    if (!bq || usedKey !== env.NUMBERS_READER_KEY) { bq = bigquery(JSON.parse(env.NUMBERS_READER_KEY)); usedKey = env.NUMBERS_READER_KEY; }
    const { units, ...answer } = await ask(env.AI, bq, question, { before }); return json(answer);
  } catch (e) { console.error("numbers:", e.message); return json({ error: PAUSED }, 503); }
}
