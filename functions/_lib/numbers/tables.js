// What the AI is told about the data, and the words shown to the reader under "How it was counted".
export const TODAY = "2026-12-28", FIRST_DAY = "2025-11-01", LAST_DAY = "2026-12-27";
export const TABLES = ["shop.sales", "shop.marketing", "shop.campaigns", "shop.refunds"];
export const SCHEMA = `shop.sales, one row per product line of an order:
  order_id STRING, order_date DATE, store ('US','EU'), country ('US','CA','ES','DE','FR','NL'), channel ('google','meta','email','direct'),
  product ('Hand Grinder','Electric Grinder','Gooseneck Kettle','Travel Kettle','Pour-over Set','French Press','Cold Brew Jar','Pocket Scale','Smart Scale','Paper Filters','Cleaning Kit','Bean Canister'),
  category ('Grinders','Kettles','Brewers','Scales','Accessories'), customer_type ('new','returning'), units INT64,
  sales_before_refunds_usd, discount_usd, refunded_usd, net_revenue_usd, gross_profit_usd
shop.marketing, one row per day, store and channel, for questions that need ad spend and revenue together:
  day DATE, store, channel, ad_spend_usd, net_revenue_usd, orders INT64, new_customers INT64
shop.campaigns, one row per day, store and campaign:
  day DATE, store, channel ('google','meta'), campaign ('Brand search','Grinder shopping','New customers video','Retargeting'), ad_spend_usd, clicks INT64
shop.refunds, one row per refund:
  refund_date DATE, order_date DATE, store, product, category, reason ('defect','changed mind','damaged in transit'), refunded_usd`;
export const RULES = `- Revenue and sales mean net_revenue_usd: after discounts and refunds, in dollars.
- Number of orders in shop.sales: COUNT(DISTINCT order_id), because an order has several rows. In shop.marketing: SUM(orders).
- Average order value: net revenue divided by the number of orders.
- Gross profit: SUM(gross_profit_usd). Margin: gross profit divided by net revenue.
- ROAS or return on ad spend: SUM(net_revenue_usd) / SUM(ad_spend_usd) from shop.marketing, for google and meta only.
- Cost per new customer: SUM(ad_spend_usd) / SUM(new_customers) from shop.marketing, for google and meta only.
- Refund rate: SUM(refunded_usd) / SUM(sales_before_refunds_usd) from shop.sales.
- When refunds are counted for a period, the period is about refund_date in shop.refunds.
- Campaigns have spend and clicks only. Revenue or orders per campaign are not in the data.
- Shares and rates are fractions, 0.12 for 12%.`;
export const HOW = [
  [/net_revenue_usd/, "Revenue is after discounts and refunds. A refund counts on the day of the order."],
  [/gross_profit_usd/, "Gross profit is revenue minus what the products cost. Shipping, ads and salaries are not in it."],
  [/COUNT\(\s*DISTINCT\s+(\w+\.)?order_id|SUM\(\s*(\w+\.)?orders\s*\)/i, "An order counts once, however many products are in it."],
  [/ad_spend_usd[\s\S]*net_revenue_usd|net_revenue_usd[\s\S]*ad_spend_usd/, "Revenue belongs to the channel of the last visit before the order."],
  [/new_customers|customer_type/, "A new customer is somebody with a first paid order."],
  [/refund_date/, "Refunds are counted on the day the money went back."],
  [/refunded_usd[\s\S]*sales_before_refunds_usd/, "The refund rate is money refunded, divided by sales before refunds."],
];
export const ALWAYS = "Test orders and cancelled orders are left out. Euros are changed to dollars at one rate per month. Days follow the shop's own time zone.";
