// The same data the way a shop exports it. Used to see how much the prepared tables help.
export const RAW_SCHEMA = `raw.orders: order_id STRING, store STRING ('US','EU'), created_at TIMESTAMP, currency STRING ('USD','EUR'), status STRING ('paid','cancelled'), is_test BOOL, customer_id STRING, source STRING ('google','meta','email', or NULL), discount_code STRING
raw.order_lines: order_id STRING, line_no INT64, sku STRING, quantity INT64, unit_price NUMERIC, discount NUMERIC
raw.refunds: refund_id STRING, order_id STRING, line_no INT64, refunded_at TIMESTAMP, amount NUMERIC, reason STRING ('defect','changed mind','damaged in transit')
raw.products: sku STRING, name STRING ('Hand Grinder','Electric Grinder','Gooseneck Kettle','Travel Kettle','Pour-over Set','French Press','Cold Brew Jar','Pocket Scale','Smart Scale','Paper Filters','Cleaning Kit','Bean Canister'), category STRING ('Grinders','Kettles','Brewers','Scales','Accessories'), unit_cost_usd NUMERIC
raw.customers: customer_id STRING, full_name STRING, email STRING, country STRING ('US','CA','ES','DE','FR','NL'), created_at TIMESTAMP
raw.ad_spend: day DATE, store STRING, platform STRING ('google_ads','meta_ads'), campaign STRING, currency STRING, spend NUMERIC, clicks INT64
raw.fx_rates: month STRING ('2026-11'), eur_usd NUMERIC (dollars for one euro)`;
export const RAW_TABLES = ["orders", "order_lines", "refunds", "products", "customers", "ad_spend", "fx_rates"].map((t) => "raw." + t);
export const RAW_RULES = `- Leave out orders with is_test = true or status = 'cancelled'.
- All money in dollars: multiply euros by eur_usd of the month.
- The day of an order is its local day: time zone America/New_York for the US store, Europe/Madrid for the EU store.
- Revenue: quantity * unit_price - discount - refunds of that line. A refund counts on the day of the order.
- Number of orders: COUNT(DISTINCT order_id). Average order value: revenue divided by orders.
- Gross profit: revenue minus quantity * unit_cost_usd. Margin: gross profit divided by revenue.
- Channel of an order is its source, NULL means 'direct'. ROAS: revenue of the channel divided by its ad spend.
- A new customer is one with a first paid order that is not a test. Cost per new customer: ad spend divided by new customers of that channel.
- Refund rate: refunds divided by sales before refunds. Questions about the date of refunds use refunded_at in local time.
- Shares and rates are fractions, 0.12 for 12%.`;
