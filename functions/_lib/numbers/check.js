// Fixed rules around the AI. The page uses the same file to explain a query in words.
import { ALWAYS, FIRST_DAY, HOW, LAST_DAY, TABLES } from "./tables.js";
export const MAX_BYTES = 200e6;
const bare = (sql) => sql.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''");
const MEASURES = ["sales_before_refunds_usd", "discount_usd", "refunded_usd", "net_revenue_usd", "gross_profit_usd", "ad_spend_usd", "units", "orders", "new_customers", "clicks"];
// Finds an amount that is used without SUM. "Best day" would otherwise show the best single order line of a day.
export function notAdded(sql) {
  let s = sql, i; const start = /\b(sum|avg|min|max|count|countif|corr|stddev\w*|approx_quantiles)\s*\(/i;
  while ((i = s.search(start)) >= 0) { let d = 0, j = s.indexOf("(", i); do { d += s[j] === "(" ? 1 : s[j] === ")" ? -1 : 0; j++; } while (d && j < s.length); s = s.slice(0, i) + " x " + s.slice(j); }
  // A name counts as added up when it was given to a calculation. "net_revenue_usd AS net_revenue_usd" only repeats the column.
  const named = new Set([...sql.matchAll(/(?:\b(\w+)`?\s+)?\bas\s+`?(\w+)/gi)].filter((m) => m[1]?.toLowerCase() !== m[2].toLowerCase()).map((m) => m[2].toLowerCase()));
  // The highest single line of a day is not the revenue of the day either.
  const one = MEASURES.find((m) => !named.has(m) && new RegExp(`\\b(max|min|avg|any_value)\\s*\\(\\s*(distinct\\s+)?(\\w+\\.)?${m}\\s*\\)`, "i").test(sql)); if (one) return one;
  s = s.replace(/\bas\s+`?\w+`?/gi, "");
  return MEASURES.find((m) => !named.has(m) && new RegExp(`\\b${m}\\b`, "i").test(s)) || null;
}
// A number that stands in the query as a value would come from the AI and not from the data. Limits, comparisons, column numbers, 0 and 1 are fine.
export function ownNumber(sql) {
  const s = bare(sql)
    .replace(/\b(limit|offset|interval)\s+\d+/gi, "")
    .replace(/\b(group|order)\s+by\s+[^()]*?(?=\)|\b(having|order|limit|qualify|union)\b|$)/gi, "")
    .replace(/(=|<|>|<=|>=|\bbetween|\band)\s*-?\d+(\.\d+)?/gi, "")
    .replace(/\bin\s*\([\d\s,.]+\)/gi, "")
    .replace(/,\s*\d{1,2}\s*(?=[,)])/g, "").replace(/\bntile\s*\(\s*\d+\s*\)/gi, ""); // only the settings of ROUND, LAG or SUBSTR, never what is inside them
  const typed = /\b(big)?(numeric|float64|int64)\s*'[^']*\d|\bcast\s*\(\s*'[^']*\d|\bselect\s+'\W*\d[\d,.]*'\s+as\b/i.exec(sql); if (typed) return typed[0].match(/\d[\d,.]*/)[0];
  return (s.match(/(?<![\w.])\d+(\.\d+)?(e\d+)?(?![\w.])/gi) || []).find((n) => ![0, 1].includes(Number(n))) || null;
}
// shop.sales has one row per product, so counting rows there does not count orders.
export const countsRows = (sql) => /\bshop\.sales\b/i.test(sql) && !/\bfrom\s*\(\s*select\s+(distinct\s+)?(\w+\.)?order_id\b/i.test(sql) && /\b(count\s*\(\s*(\*|\d+|(all\s+)?(\w+\.)?order_id)\s*\)|countif\s*\(|sum\s*\(\s*1\s*\))/i.test(sql);
// A title may repeat numbers of the question or the query (years, days, "top 5"), but no result.
export const titleNumber = (title, question, sql) => { const known = `${question} ${sql}`; for (const m of String(title).matchAll(/([$€£]\s?)?(\d[\d,.]*)(\s?(%|k\b|m\b|percent|thousand|million))?/gi)) { const n = m[2].replace(/[,.]+$/, ""); if (m[1] || m[3] ? !question.includes(n) : !known.includes(n) && !(Number(n) <= 31) && !/^20\d\d$/.test(n)) return n; } return null; };
// First check, before anything leaves for BigQuery.
export function checkText(sql, allowed = TABLES) {
  if (typeof sql !== "string" || !sql.trim()) return "there is no query";
  const s = bare(sql).trim().replace(/;\s*$/, "");
  if (sql.length > 4000) return "the query is too long";
  if (s.includes(";")) return "only one statement is allowed";
  if (/--|\/\*|#/.test(s)) return "comments are not allowed";
  if (!/^(select|with)\b/i.test(s)) return "only SELECT is allowed";
  if (/\b(insert|update|delete|merge|create|drop|alter|truncate|grant|revoke|export|load|call|execute|declare|begin)\b/i.test(s)) return "only reading is allowed";
  const loose = allowed === TABLES && notAdded(s); if (loose) return `${loose} has one value per row, so it must be added up with SUM`;
  if (allowed === TABLES && /\*\s*100(\.0*)?\b(?!\.?\d)|\b100(\.0*)?\s*\*/.test(s)) return "shares and rates must be fractions, without * 100";
  if (allowed === TABLES) {
    const own = ownNumber(sql); if (own) return `the number ${own} is written into the query. Every number has to come from the tables`;
    if (countsRows(s)) return "shop.sales has several rows per order. Use COUNT(DISTINCT order_id)";
  }
  if (/\b(external_query|information_schema|session_user|ml\.|ai\.|net\.)/i.test(s)) return "this function is not allowed";
  return null;
}
// The question or the title names a product, a category, a store or a channel, but the query never looks at that column. The number would be about everything.
// It knows the names in this list. A question that means a product without naming it still gets through.
const NAMED = [["product", /\b(hand grinder|electric grinder|gooseneck kettle|travel kettle|pour-over set|french press|cold brew jar|pocket scale|smart scale|paper filters|cleaning kit|bean canister)s?\b/i], ["product|category", /\b(grinders|kettles|brewers|scales|accessories)\b/i], ["store|country", /\b(US|EU) store\b|\bin (the )?(US|EU|Europe)\b/], ["country", /\b(germany|france|spain|canada|(the )?netherlands)\b/i], ["channel|campaign", /\b(google|meta)\b|\bemail\b(?! address)/i]];
export function forgotten(words, sql) {
  for (const [column, names] of NAMED) { const m = names.exec(words); if (m && !new RegExp(`\\b(${column})\\b`, "i").test(bare(sql))) return `it is about "${m[0]}", but the query does not filter on it`; }
  return null;
}
// Second check, on what BigQuery itself says the query would do.
export function checkPlan(plan, allowed = TABLES) {
  if (plan.type !== "SELECT") return "only SELECT is allowed";
  if (!plan.tables.length) return "the query reads no table, so its numbers would be made up";
  const other = plan.tables.find((t) => !allowed.includes(t)); if (other) return `the table ${other} is not allowed`;
  // The prepared tables have different kinds of rows. Joined, a sale is counted once for every row on the other side.
  if (allowed === TABLES && plan.tables.length > 1) return "these tables must not be joined, it counts rows twice. Use the one table that has all the columns: shop.sales for revenue and refund rates, shop.marketing for ad spend with revenue";
  if (plan.bytes > MAX_BYTES) return "the query reads too much data";
  return null;
}
// What a number is: dollars, a percentage, a plain count or a ratio. Read from the calculation in the query, not from what the AI calls it.
export function unitOf(name, sql, seen = []) {
  const s = bare(sql), found = [...s.matchAll(new RegExp(`\\bas\\s+\`?${name}\\b`, "gi"))].at(-1); let part = "";
  if (found) { let d = 0, i = found.index - 1; for (; i >= 0; i--) { const c = s[i]; if (c === ")") d++; if (c === "(") { if (!d) break; d--; } if (!d && (c === "," || /\bselect(\s+distinct)?\s$/i.test(s.slice(Math.max(0, i - 16), i + 1)))) break; } part = s.slice(i + 1, found.index); }
  else if (new RegExp(`\\b${name}\\b`, "i").test(s)) part = name;
  let p = part, k; while ((k = p.search(/\bcount(if)?\s*\(/i)) >= 0) { let d = 0, j = p.indexOf("(", k); do { d += p[j] === "(" ? 1 : p[j] === ")" ? -1 : 0; j++; } while (d && j < p.length); p = p.slice(0, k) + " n " + p.slice(j); }
  const money = (x) => /_usd\b/i.test(x), share = /share|rate|margin|percent|pct|growth|change/i.test(name);
  if (/roas|return_on|per_ad_dollar/i.test(name)) return "ratio";
  const cut = p.includes("/") ? p.indexOf("/") : /safe_divide\s*\(/i.test(p) ? p.search(/safe_divide/i) + 1 : -1;
  if (cut >= 0) {
    const top = p[cut] === "/" ? p.slice(0, cut) : p.slice(cut).split(",")[0], below = p[cut] === "/" ? p.slice(cut + 1) : p.slice(cut).split(",").slice(1).join(",");
    if (money(top) && money(below)) return /ad_spend_usd/i.test(below) && !/ad_spend_usd/i.test(top) ? "ratio" : "percent";
    return money(top) ? "usd" : share ? "percent" : "number";
  }
  if (money(p)) return "usd";
  const inner = [...new Set(p.match(/\b[a-z_]\w*\b/gi) || [])].find((w) => w.toLowerCase() !== name.toLowerCase() && !seen.includes(w.toLowerCase()) && new RegExp(`\\bas\\s+\`?${w}\\b`, "i").test(s)); if (inner) return unitOf(inner, sql, [...seen, name.toLowerCase()]); // worked out in an inner query
  if (part.trim() && !/^\w+$/.test(part.trim())) return share ? "percent" : "number";
  return share ? "percent" : /usd|revenue|profit|spen[dt]|cost|discount|value|amount|sales/i.test(name) ? "usd" : "number"; // the number comes from an inner query, so only its name is left
}
const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
// Says in words what the query really filters on, read from the query and not from the AI's title.
export function explain(sql, rows = []) {
  const filters = [], NAMES = { store: "Store", channel: "Channel", product: "Product", category: "Category", country: "Country", reason: "Reason", customer_type: "Customers", campaign: "Campaign" };
  for (const m of sql.matchAll(/\b(store|channel|product|category|country|reason|customer_type|campaign)\s*(=|!=|<>|not\s+in|in)\s*(\([^()]*\)|'[^']*')/gi)) { const values = [...m[3].matchAll(/'([^']*)'/g)].map((x) => x[1]); if (values.length) { const t = `${NAMES[m[1].toLowerCase()]}: ${/!|<|not/i.test(m[2]) ? "not " : ""}${values.join(", ")}`; if (!filters.includes(t)) filters.push(t); } }
  const dates = [...new Set([...sql.matchAll(/'(20\d\d-\d\d-\d\d)'/g)].map((m) => m[1]))].sort();
  const months = [...new Set([...sql.matchAll(/'(20\d\d-\d\d)'/g)].map((m) => m[1]))].sort(), years = [...new Set([...sql.matchAll(/\bYEAR\b[^=]{0,40}=\s*(20\d\d)/gi)].map((m) => m[1]))];
  const period = [dates.length > 1 ? `${day(dates[0])} to ${day(dates.at(-1))}` : dates.length ? `from ${day(dates[0])}` : "", months.map((m) => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })).join(", "), years.join(", ")].filter(Boolean).join(", "); if (period) filters.push(`Dates in the query: ${period}`);
  const notes = [ALWAYS, ...HOW.filter(([re]) => re.test(sql)).map(([, t]) => t)];
  const partial = rows.some((r) => r.some((v) => typeof v === "string" && /^2026-12(-01)?$|^(Dec|December)( 2026)?$/i.test(v))) || dates.some((d) => d > LAST_DAY) || (dates.includes("2026-12-01") && /'2026-12-01'/.test(sql) && !/<\s*'2026-12-01'/.test(sql));
  if (partial) notes.push(`December 2026 is not complete. The data ends on ${day(LAST_DAY)}.`);
  if (dates.some((d) => d < FIRST_DAY)) notes.push(`There is no data before ${day(FIRST_DAY)}.`);
  return { filters, notes };
}
