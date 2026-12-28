-- One row per product sold. Test orders and cancelled orders are out, dates are the shop's own time, everything is in dollars.
CREATE OR REPLACE TABLE shop.sales AS
WITH good AS (
  SELECT *, DATE(created_at, IF(store = 'US', 'America/New_York', 'Europe/Madrid')) AS order_date,
    ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY created_at) = 1 AS first_order
  FROM raw.orders WHERE status = 'paid' AND NOT is_test
), back AS (SELECT order_id, line_no, SUM(amount) AS amount FROM raw.refunds GROUP BY 1, 2)
SELECT o.order_id, o.order_date, o.store, c.country, IFNULL(o.source, 'direct') AS channel, p.name AS product, p.category,
  IF(o.first_order, 'new', 'returning') AS customer_type, l.quantity AS units,
  (l.quantity * l.unit_price - l.discount) * x.rate AS sales_before_refunds_usd,
  l.discount * x.rate AS discount_usd,
  IFNULL(b.amount, 0) * x.rate AS refunded_usd,
  (l.quantity * l.unit_price - l.discount - IFNULL(b.amount, 0)) * x.rate AS net_revenue_usd,
  (l.quantity * l.unit_price - l.discount - IFNULL(b.amount, 0)) * x.rate - l.quantity * p.unit_cost_usd AS gross_profit_usd
FROM good o
JOIN raw.order_lines l USING (order_id)
JOIN raw.products p USING (sku)
JOIN raw.customers c USING (customer_id)
LEFT JOIN back b USING (order_id, line_no)
JOIN (SELECT month, eur_usd FROM raw.fx_rates) f ON f.month = FORMAT_DATE('%Y-%m', o.order_date)
CROSS JOIN UNNEST([STRUCT(IF(o.currency = 'EUR', f.eur_usd, 1) AS rate)]) x;

-- One row per refund.
CREATE OR REPLACE TABLE shop.refunds AS
SELECT DATE(r.refunded_at, IF(o.store = 'US', 'America/New_York', 'Europe/Madrid')) AS refund_date,
  DATE(o.created_at, IF(o.store = 'US', 'America/New_York', 'Europe/Madrid')) AS order_date,
  o.store, p.name AS product, p.category, r.reason,
  r.amount * IF(o.currency = 'EUR', f.eur_usd, 1) AS refunded_usd
FROM raw.refunds r JOIN raw.orders o USING (order_id) JOIN raw.order_lines l USING (order_id, line_no) JOIN raw.products p USING (sku)
JOIN raw.fx_rates f ON f.month = FORMAT_DATE('%Y-%m', DATE(o.created_at, IF(o.store = 'US', 'America/New_York', 'Europe/Madrid')));

-- One row per campaign and day.
CREATE OR REPLACE TABLE shop.campaigns AS
SELECT a.day, a.store, REPLACE(a.platform, '_ads', '') AS channel, a.campaign, a.spend * IF(a.currency = 'EUR', f.eur_usd, 1) AS ad_spend_usd, a.clicks
FROM raw.ad_spend a JOIN raw.fx_rates f ON f.month = FORMAT_DATE('%Y-%m', a.day);

-- One row per day, store and channel, with spend and revenue side by side.
CREATE OR REPLACE TABLE shop.marketing AS
WITH spend AS (SELECT day, store, channel, SUM(ad_spend_usd) AS ad_spend_usd FROM shop.campaigns GROUP BY 1, 2, 3),
sold AS (SELECT order_date AS day, store, channel, COUNT(DISTINCT order_id) AS orders, COUNT(DISTINCT IF(customer_type = 'new', order_id, NULL)) AS new_customers, SUM(net_revenue_usd) AS net_revenue_usd FROM shop.sales GROUP BY 1, 2, 3)
SELECT day, store, channel, IFNULL(ad_spend_usd, 0) AS ad_spend_usd, IFNULL(net_revenue_usd, 0) AS net_revenue_usd, IFNULL(orders, 0) AS orders, IFNULL(new_customers, 0) AS new_customers
FROM spend FULL JOIN sold USING (day, store, channel);
