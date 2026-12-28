// Lets the reader account read the prepared dataset "shop" and nothing else. Then proves it: raw data and changes must be refused.
import { readFileSync } from "node:fs";
import { bigquery } from "../functions/_lib/numbers/bigquery.js";
const key = (n) => JSON.parse(readFileSync(process.env[n], "utf8")), loader = bigquery(key("LOADER_KEY")), rk = key("READER_KEY"), reader = bigquery(rk);
const d = await loader.call("GET", `${loader.path}/datasets/shop`);
if (!d.access.some((a) => a.userByEmail === rk.client_email)) await loader.call("PATCH", `${loader.path}/datasets/shop`, { access: [...d.access, { role: "READER", userByEmail: rk.client_email }] });
const refused = async (what, sql) => { try { await reader.run(sql); console.log(`PROBLEM: ${what} worked`); process.exitCode = 1; } catch (e) { console.log(`refused: ${what} (${e.message.slice(0, 90)})`); } };
for (let i = 0; ; i++) try { console.log("can read shop.sales:", (await reader.run("SELECT COUNT(*) FROM shop.sales")).rows[0][0], "rows"); break; } catch (e) { if (i > 12) throw e; await new Promise((r) => setTimeout(r, 3000)); }
await refused("customer emails", "SELECT email FROM raw.customers LIMIT 1"); await refused("raw orders", "SELECT * FROM raw.orders LIMIT 1");
await refused("a new table", "CREATE TABLE shop.x AS SELECT 1 AS a"); await refused("a deletion", "DROP TABLE shop.sales"); await refused("a new dataset", "CREATE SCHEMA other");
