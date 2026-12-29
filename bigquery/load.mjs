// Fills BigQuery: raw tables first, then the prepared ones, then checks the totals. Safe to run again, it replaces everything.
// Needs LOADER_KEY, the path of a service account key that may write. On the free plan tables vanish after 60 days, so run it monthly.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { generate } from "../data/generate.mjs";
import { bigquery } from "../functions/_lib/numbers/bigquery.js";
const bq = bigquery(JSON.parse(readFileSync(process.env.LOADER_KEY, "utf8"))), { tables, truth } = generate();
const TYPES = { orders: "order_id:STRING,store:STRING,created_at:TIMESTAMP,currency:STRING,status:STRING,is_test:BOOLEAN,customer_id:STRING,source:STRING,discount_code:STRING", order_lines: "order_id:STRING,line_no:INTEGER,sku:STRING,quantity:INTEGER,unit_price:NUMERIC,discount:NUMERIC", refunds: "refund_id:STRING,order_id:STRING,line_no:INTEGER,refunded_at:TIMESTAMP,amount:NUMERIC,reason:STRING", products: "sku:STRING,name:STRING,category:STRING,unit_cost_usd:NUMERIC", customers: "customer_id:STRING,full_name:STRING,email:STRING,country:STRING,created_at:TIMESTAMP", ad_spend: "day:DATE,store:STRING,platform:STRING,campaign:STRING,currency:STRING,spend:NUMERIC,clicks:INTEGER", fx_rates: "month:STRING,eur_usd:NUMERIC" };
const finish = async (job) => { let j = job; while (j.status.state !== "DONE") { await new Promise((r) => setTimeout(r, 700)); j = await bq.call("GET", `${bq.path}/jobs/${j.jobReference.jobId}?location=${j.jobReference.location}`); } if (j.status.errorResult) throw new Error(j.status.errorResult.message); return j; };
for (const id of ["raw", "shop"]) try { await bq.call("POST", `${bq.path}/datasets`, { datasetReference: { datasetId: id }, location: "US" }); } catch (e) { if (e.status !== 409) throw e; }
await Promise.all(Object.entries(tables).map(async ([name, rows]) => {
  const config = { configuration: { load: { destinationTable: { projectId: bq.project, datasetId: "raw", tableId: name }, sourceFormat: "NEWLINE_DELIMITED_JSON", writeDisposition: "WRITE_TRUNCATE", schema: { fields: TYPES[name].split(",").map((f) => { const [n, type] = f.split(":"); return { name: n, type }; }) } } } }, mark = "part" + Date.now();
  await finish(await bq.call("POST", `/upload${bq.path}/jobs?uploadType=multipart`, Buffer.concat([Buffer.from(`--${mark}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(config)}\r\n--${mark}\r\nContent-Type: application/octet-stream\r\n\r\n`), gzipSync(rows.map((r) => JSON.stringify(r)).join("\n")), Buffer.from(`\r\n--${mark}--`)]), `multipart/related; boundary=${mark}`));
  console.log(`raw.${name}: ${rows.length} rows`);
}));
for (const sql of readFileSync(new URL("prepare.sql", import.meta.url), "utf8").split(/;\s*(?:\n|$)/).filter((s) => s.trim())) await finish(await bq.call("POST", `${bq.path}/jobs`, { configuration: { query: { query: sql, useLegacySql: false } } }));
// The same totals, worked out once in JavaScript while making the data and once in BigQuery.
const got = await bq.run("SELECT CONCAT(store, ' ', FORMAT_DATE('%Y-%m', day)) k, SUM(net_revenue_usd) net, SUM(orders) orders, SUM(ad_spend_usd) spend, SUM(new_customers) new_customers FROM shop.marketing GROUP BY 1"), sales = await bq.run("SELECT CONCAT(store, ' ', FORMAT_DATE('%Y-%m', order_date)) k, SUM(net_revenue_usd) FROM shop.sales GROUP BY 1");
let wrong = 0; const cmp = (k, what, a, b) => { if (Math.abs(a - b) > 0.01) { wrong++; console.log(`DIFFERENT ${k} ${what}: ${a} instead of ${b}`); } };
for (const [k, net, orders, spend, fresh] of got.rows) { cmp(k, "revenue", net, truth.net[k]); cmp(k, "orders", orders, truth.orders[k]); cmp(k, "ad spend", spend, truth.spend[k]); cmp(k, "new customers", fresh, truth.newCustomers[k]); }
for (const [k, net] of sales.rows) cmp(k, "revenue in sales", net, truth.net[k]);
if (got.rows.length !== 28 || sales.rows.length !== 28) wrong++;
console.log(wrong ? "NOT RIGHT, do not use it" : "All totals right: 28 store months, revenue, orders, ad spend and new customers"); process.exitCode = wrong ? 1 : 0;
