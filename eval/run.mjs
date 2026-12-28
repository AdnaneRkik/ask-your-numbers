// Asks the questions and compares the numbers with the answers written by hand. Usage: node eval/run.mjs prepared|raw|raw-rules [first|new|all|follow] [ids]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { QUESTIONS, NEW_QUESTIONS, FOLLOW_UPS } from "./questions.mjs"; import { right } from "./compare.mjs"; import { RAW_RULES, RAW_SCHEMA, RAW_TABLES } from "./raw.mjs";
import { ask, PREPARED } from "../functions/_lib/numbers/ask.js"; import { bigquery } from "../functions/_lib/numbers/bigquery.js"; import { restAi } from "../scripts/rest-ai.mjs";
const [arm = "prepared", set = "first", ...ids] = process.argv.slice(2), key = (n) => bigquery(JSON.parse(readFileSync(process.env[n], "utf8")));
const setup = { prepared: PREPARED, raw: { schema: RAW_SCHEMA, rules: "- Amounts in dollars. Shares and rates are fractions, 0.12 for 12%.", allowed: RAW_TABLES }, "raw-rules": { schema: RAW_SCHEMA, rules: RAW_RULES, allowed: RAW_TABLES } }[arm];
const reader = key("READER_KEY"), bq = arm === "prepared" ? reader : key("LOADER_KEY"), ai = restAi(), rows = [];
const list = { first: QUESTIONS, new: NEW_QUESTIONS, all: [...QUESTIONS, ...NEW_QUESTIONS], follow: FOLLOW_UPS }[set].filter((x) => (!ids.length || ids.includes(x.id)) && (arm === "prepared" || !x.decline));
const earlier = set === "follow" ? JSON.parse(readFileSync("eval/runs/prepared-first.json", "utf8")) : []; let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (next < list.length) {
  const i = next++, x = list[i]; let a; try { const b = earlier.find((e) => e.id === x.after); a = await ask(ai, bq, x.q, { setup, before: b && { question: b.q, sql: b.sql } }); } catch (e) { a = { kind: "error", say: e.message, refused: [], units: 0 }; }
  let ok; if (x.decline) ok = a.kind === "not_in_data"; else { const golds = await Promise.all([x.gold].flat().map((g) => reader.run(g, undefined, { maxRows: 500 }))); ok = a.kind === "answer" && golds.some((g) => right(x.mode, g.rows, a.rows, a.columns.map((c) => c.name))); x.right = golds[0].rows.slice(0, 3); }
  rows[i] = { id: x.id, q: x.q, decline: !!x.decline, ok, kind: a.kind, title: a.title, say: a.say, sql: a.sql, columns: a.columns, got: a.rows?.slice(0, 3), want: x.right, refused: a.refused, units: a.units };
} }));
const err = rows.filter((x) => x.kind === "error").length;
console.log(`${arm} ${set}: ${rows.filter((x) => x.ok).length} of ${rows.length} right, ${err} errors, ${Math.round(rows.reduce((n, x) => n + x.units, 0))} units`);
for (const x of rows.filter((x) => !x.ok || process.env.SHOW)) console.log(`\n${x.ok ? "ok   " : "WRONG"} ${x.id} ${x.q}\n  ${x.kind} ${x.title || x.say} ${x.refused.length ? "refused: " + x.refused.join(" / ") : ""}\n  ${x.sql || ""}\n  got ${JSON.stringify(x.got)}\n  want ${JSON.stringify(x.want)}`);
if (!ids.length && !err) { mkdirSync("eval/runs", { recursive: true }); writeFileSync(`eval/runs/${arm}-${set}.json`, JSON.stringify(rows, null, 1)); }
