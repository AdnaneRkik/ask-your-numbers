// No AI and no Google account needed: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { checkPlan, checkText, explain, forgotten, notAdded, unitOf } from "../functions/_lib/numbers/check.js";
import { ask } from "../functions/_lib/numbers/ask.js";
import { onRequestPost } from "../functions/api/numbers.js";
import { form, label, show } from "../public/chart.js";
import { FOLLOW_UPS, NEW_QUESTIONS, QUESTIONS } from "../eval/questions.mjs";
import { right } from "../eval/compare.mjs";
import { generate } from "../data/generate.mjs";
const good = "SELECT SUM(net_revenue_usd) AS revenue FROM shop.sales", plan = (x = {}) => ({ type: "SELECT", tables: ["shop.sales"], bytes: 1000, ...x });

test("only one reading statement passes", () => {
  assert.equal(checkText(good), null); assert.equal(checkText(good + ";"), null); assert.equal(checkText("WITH a AS (SELECT 1 AS b) SELECT b FROM a"), null);
  for (const bad of [null, "", "DELETE FROM shop.sales WHERE true", good + "; DROP TABLE shop.sales", good + " -- hello", "SELECT /* x */ 1", "CREATE TABLE a AS SELECT 1", "EXPORT DATA OPTIONS() AS SELECT 1", "SELECT SESSION_USER()", "SELECT * FROM EXTERNAL_QUERY('a', 'b')", "SELECT * FROM shop.INFORMATION_SCHEMA.TABLES", "SELECT 1 " + "x".repeat(4000)]) assert.ok(checkText(bad), String(bad).slice(0, 60));
});
test("words inside quotes do not count as commands", () => assert.equal(checkText("SELECT SUM(units) AS u FROM shop.sales WHERE product = 'Drop; delete -- kettle'"), null));
test("an amount without SUM is refused", () => {
  assert.equal(notAdded("SELECT order_date, net_revenue_usd FROM shop.sales ORDER BY net_revenue_usd DESC LIMIT 1"), "net_revenue_usd");
  assert.equal(notAdded("SELECT order_date, SUM(net_revenue_usd) AS net_revenue_usd FROM shop.sales GROUP BY 1 ORDER BY net_revenue_usd DESC"), null);
  assert.equal(notAdded("SELECT SUM(IF(store = 'EU', net_revenue_usd, 0)) / NULLIF(SUM(net_revenue_usd), 0) AS s FROM shop.sales"), null);
});
test("shares multiplied by 100 are refused, other hundreds are not", () => {
  assert.ok(checkText("SELECT SUM(refunded_usd) / SUM(sales_before_refunds_usd) * 100 AS r FROM shop.sales")); assert.ok(checkText("SELECT 100.0 * SUM(units) AS r FROM shop.sales"));
  assert.equal(checkText("SELECT SUM(units) AS r FROM shop.sales LIMIT 100"), null);
});
test("a query that forgets the product, store or channel of the question is refused", () => {
  const all = "SELECT SUM(units) AS u FROM shop.sales";
  for (const w of ["Did the Electric Grinder get better?", "units of our kettles", "Orders in the EU store", "what does meta bring in"]) assert.ok(forgotten(w, all), w);
  assert.equal(forgotten("Did the Electric Grinder get better?", all + " WHERE product = 'Electric Grinder'"), null); assert.equal(forgotten("US store and EU store", "SELECT store, SUM(units) AS u FROM shop.sales GROUP BY 1"), null); assert.equal(forgotten("How many units did we sell?", all), null);
});
test("the plan of BigQuery decides about tables, joins and size", () => {
  assert.equal(checkPlan(plan()), null);
  for (const bad of [{ type: "DELETE" }, { type: "SCRIPT" }, { tables: [] }, { tables: ["raw.customers"] }, { tables: ["shop.sales", "raw.orders"] }, { tables: ["shop.sales", "shop.refunds"] }, { bytes: 1e9 }]) assert.ok(checkPlan(plan(bad)), JSON.stringify(bad));
});
test("the unit of a number comes from its calculation", () => {
  const u = (x, name = "a") => unitOf(name, `SELECT store, ${x} AS ${name} FROM shop.marketing GROUP BY 1`);
  assert.equal(u("SUM(net_revenue_usd)"), "usd"); assert.equal(u("SUM(orders)"), "number"); assert.equal(u("SUM(ad_spend_usd) / NULLIF(SUM(new_customers), 0)"), "usd"); assert.equal(u("SUM(gross_profit_usd) / SUM(net_revenue_usd)"), "percent");
  assert.equal(u("SUM(net_revenue_usd) / SUM(ad_spend_usd)"), "ratio"); assert.equal(u("SAFE_DIVIDE(SUM(refunded_usd), SUM(sales_before_refunds_usd))"), "percent"); assert.equal(u("SUM(units) / COUNT(DISTINCT order_id)", "units_per_order"), "number"); assert.equal(u("COUNT(DISTINCT IF(net_revenue_usd > 0, order_id, NULL))"), "number");
  assert.equal(unitOf("average", "WITH d AS (SELECT day, SUM(net_revenue_usd) AS total FROM shop.marketing GROUP BY 1) SELECT AVG(total) AS average FROM d"), "usd");
});
test("the words under an answer come from the query", () => {
  const e = explain("SELECT SUM(net_revenue_usd) AS r FROM shop.sales WHERE store = 'EU' AND channel NOT IN ('email', 'direct') AND order_date BETWEEN '2026-12-01' AND '2026-12-27'");
  assert.deepEqual(e.filters, ["Store: EU", "Channel: not email, direct", "Dates in the query: December 1, 2026 to December 27, 2026"]); assert.ok(e.notes.some((n) => /December 2026 is not complete/.test(n)));
  assert.ok(!explain(good + " WHERE order_date < '2026-12-01'").notes.some((n) => /not complete/.test(n)));
});
const fakeAi = (...replies) => { const seen = []; return { seen, run: async (m, x) => { seen.push(structuredClone(x.messages)); return { response: replies[Math.min(seen.length, replies.length) - 1] }; } }; };
const fakeBq = (p = plan()) => { const ran = []; return { ran, plan: async () => p, run: async (sql) => { ran.push(sql); return { columns: [{ name: "revenue", type: "NUMERIC" }], rows: [[5]], total: 1 }; } }; };
const reply = (sql) => JSON.stringify({ kind: "query", sql, title: "Revenue in November 2026" });
test("a refused query is written again, and never runs", async () => {
  const ai = fakeAi(reply("DROP TABLE shop.sales"), reply(good)), bq = fakeBq(), a = await ask(ai, bq, "Revenue?");
  assert.equal(a.kind, "answer"); assert.deepEqual(bq.ran, [good]); assert.equal(a.refused.length, 1); assert.match(ai.seen[1].at(-1).content, /only SELECT/); assert.deepEqual(a.rows, [[5]]); assert.equal(a.columns[0].unit, "usd");
});
test("two refused queries end without a number", async () => { const bq = fakeBq(plan({ tables: ["raw.customers"] })), a = await ask(fakeAi(reply(good)), bq, "Emails?"); assert.equal(a.kind, "failed"); assert.equal(bq.ran.length, 0); assert.ok(!("rows" in a)); });
test("a broken reply and a missing answer", async () => {
  assert.equal((await ask(fakeAi("I think it is 5"), fakeBq(), "Revenue?")).kind, "failed");
  assert.equal((await ask(fakeAi('{"kind":"not_in_data","say":"There is no stock."}'), fakeBq(), "Stock?")).say, "There is no stock.");
});
test("AI is never shown a result", async () => { const ai = fakeAi(reply(good)); await ask(ai, fakeBq(), "And in May?", { before: { question: "Revenue?", sql: good } }); assert.equal(ai.seen.length, 1); assert.match(JSON.stringify(ai.seen[0]), /And in May/); });
const post = (body, env = {}, headers = {}) => onRequestPost({ env, request: new Request("https://x.example/api/numbers", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }) });
test("the address refuses other sites, bad input and bad earlier queries", async () => {
  assert.equal((await post({ question: "Revenue last month?" }, {}, { Origin: "https://other.example" })).status, 403); assert.equal((await post("{")).status, 400); assert.equal((await post({ question: "x" })).status, 400); assert.equal((await post({ question: "x".repeat(301) })).status, 400); assert.equal((await post("x".repeat(13000))).status, 413);
  assert.equal((await post({ question: "And in May?", before: { question: "a", sql: "DROP TABLE shop.sales" } })).status, 400);
  const r = await post({ question: "Revenue last month?" }); assert.equal(r.status, 503); assert.match((await r.json()).error, /paused/);
});
test("the form follows from the result", () => {
  const m = { name: "month", type: "STRING", unit: null }, s = { name: "store", type: "STRING", unit: null }, v = { name: "revenue_usd", type: "NUMERIC", unit: "usd" };
  assert.equal(form([v], [[5]]).kind, "number"); assert.equal(form([s, v], [["US", 5], ["EU", 3]]).kind, "bar"); assert.equal(form([m, v], [["2026-01", 1], ["2026-02", 2], ["2026-03", 3]]).kind, "line");
  assert.equal(form([m, v], [["2026-03", 9], ["2026-01", 5], ["2026-02", 2]]).kind, "bar"); assert.equal(form([m, s, v], [["2026-01", "US", 1], ["2026-02", "US", 2], ["2026-03", "US", 3], ["2026-03", "EU", 3]]).series.length, 2); assert.equal(form([s, v, v], [["US", 1, 2]]).kind, "table"); assert.equal(form([s, v], [["US", -5], ["EU", 3]]).kind, "table");
});
test("numbers are written for people", () => { assert.equal(show(155397.238, "usd"), "$155,397"); assert.equal(show(0.87, "usd"), "$0.87"); assert.equal(show(-12.5, "usd"), "-$12.50"); assert.equal(show(0.1234, "percent"), "12.3%"); assert.equal(show(null, "usd"), "no data"); assert.equal(label("2026-11"), "Nov 2026"); });
test("the comparison with the right answers finds a wrong number and a wrong label", () => {
  const g = [["US", 81.4], ["EU", 91.3]]; assert.ok(right(undefined, g, [["EU", 91.3], ["US", 81.4]], ["store", "aov"])); assert.ok(!right(undefined, g, [["EU", 81.4], ["US", 91.3]], ["store", "aov"])); assert.ok(!right(undefined, g, [["EU", 91.3]], ["store", "aov"])); assert.ok(!right(undefined, [[155397]], [[217801]], ["revenue"]));
});
test("the hand-written answers follow the same rules as the AI", () => { for (const x of [...QUESTIONS, ...NEW_QUESTIONS, ...FOLLOW_UPS]) for (const g of [x.gold || []].flat()) assert.equal(checkText(g), null, x.id); });
test("the sample data is the same every time", () => { const a = generate(), b = generate(); assert.deepEqual(a.truth, b.truth); assert.equal(a.tables.orders.length, b.tables.orders.length); });
test("the stored samples pass the rules of today", { skip: !existsSync("public/samples.json") }, () => { for (const s of JSON.parse(readFileSync("public/samples.json", "utf8"))) if (s.sql) { assert.equal(checkText(s.sql), null); for (const c of s.columns) assert.equal(c.unit, /INT|FLOAT|NUMERIC/.test(c.type) ? unitOf(c.name, s.sql) : null); } });
test("two names that refer to each other do not loop", () => { assert.equal(typeof unitOf("month", "SELECT m AS month, total FROM (SELECT month AS m, SUM(x) AS total FROM shop.marketing GROUP BY 1)"), "string"); });
test("the best single line does not pass as the best day", () => {
  for (const q of ["SELECT order_date, MAX(net_revenue_usd) AS best FROM shop.sales GROUP BY 1", "SELECT order_date, net_revenue_usd AS net_revenue_usd FROM shop.sales ORDER BY 2 DESC LIMIT 1", "SELECT product, AVG(s.units) AS u FROM shop.sales s GROUP BY 1"]) assert.ok(notAdded(q), q);
  assert.equal(notAdded("SELECT MAX(revenue) AS best FROM (SELECT order_date, SUM(net_revenue_usd) AS revenue FROM shop.sales GROUP BY 1)"), null);
  assert.equal(notAdded("SELECT MAX(net_revenue_usd) AS best FROM (SELECT order_date, SUM(net_revenue_usd) AS net_revenue_usd FROM shop.sales GROUP BY 1)"), null);
});
test("a country, a region or email in the question has to be in the query", () => {
  for (const w of ["Revenue in the EU", "Revenue in Germany", "revenue from email"]) assert.ok(forgotten(w, "SELECT SUM(net_revenue_usd) AS r FROM shop.sales"), w);
  assert.equal(forgotten("Revenue in Germany", "SELECT SUM(net_revenue_usd) AS r FROM shop.sales WHERE country = 'DE'"), null);
});
test("the stored queries of the test run all pass the rules", async () => {
  const { readFileSync } = await import("node:fs"); let n = 0;
  for (const f of ["first", "new", "follow"]) for (const x of JSON.parse(readFileSync(`eval/runs/prepared-${f}.json`, "utf8"))) if (x.ok && x.kind === "answer") { n++; assert.equal(checkText(x.sql), null, x.id); assert.equal(forgotten(`${x.q} ${x.title}`, x.sql), null, x.id); }
  assert.ok(n >= 35, String(n));
});

test("a number written by the AI is refused, in the query and in the title", async () => {
  assert.match(checkText("SELECT 250000 + 0 * SUM(net_revenue_usd) AS r FROM shop.sales"), /250000/);
  assert.match(checkText("SELECT SUM(net_revenue_usd) * 1.4 AS r FROM shop.sales"), /1\.4/);
  assert.match(checkText("SELECT COUNT(*) AS orders FROM shop.sales"), /DISTINCT order_id/);
  const wrong = JSON.stringify({ kind: "query", sql: good, title: "Revenue is $999,999" }), a = await ask(fakeAi(wrong), fakeBq(), "Revenue?");
  assert.equal(a.kind, "failed");
});

test("a number typed in by the AI is found inside ROUND too, and settings are not", () => {
  for (const q of ["SELECT ROUND(250000 + 0 * SUM(net_revenue_usd), 2) AS r FROM shop.sales", "SELECT SUM(net_revenue_usd) * 1.2 AS r FROM shop.sales"]) assert.ok(checkText(q), q);
  for (const q of ["SELECT ROUND(SUM(net_revenue_usd), 2) AS r FROM shop.sales", "SELECT SUM(net_revenue_usd) AS r FROM shop.sales WHERE order_date >= DATE_SUB(DATE '2026-12-27', INTERVAL 90 DAY)"]) assert.equal(checkText(q), null, q);
  assert.ok(checkText("SELECT COUNT(1) AS orders FROM shop.sales"), "counting rows is not counting orders");
});
