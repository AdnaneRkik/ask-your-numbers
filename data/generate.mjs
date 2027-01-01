// Makes the shop data of Quillbrook Coffee Gear, an example company. Always the same data, so the test answers stay true.
// It is messy on purpose, the way real shop exports are: test orders, cancelled orders, two currencies, UTC times, refunds.
export const FIRST_DAY = "2025-11-01", LAST_DAY = "2026-12-27", TODAY = "2026-12-28";
function random(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PRODUCTS = [["QB-G1", "Hand Grinder", "Grinders", 89, 38, 10], ["QB-G2", "Electric Grinder", "Grinders", 219, 121, 7], ["QB-K1", "Gooseneck Kettle", "Kettles", 79, 34, 12], ["QB-K2", "Travel Kettle", "Kettles", 45, 21, 5], ["QB-B1", "Pour-over Set", "Brewers", 54, 19, 13], ["QB-B2", "French Press", "Brewers", 39, 14, 10], ["QB-B3", "Cold Brew Jar", "Brewers", 32, 11, 6], ["QB-S1", "Pocket Scale", "Scales", 29, 11, 8], ["QB-S2", "Smart Scale", "Scales", 119, 68, 5], ["QB-A1", "Paper Filters", "Accessories", 9, 2.2, 14], ["QB-A2", "Cleaning Kit", "Accessories", 18, 5.5, 7], ["QB-A3", "Bean Canister", "Accessories", 28, 10, 7]]
  .map(([sku, name, category, price, unit_cost_usd, weight]) => ({ sku, name, category, price, unit_cost_usd, weight }));
const STORES = { US: { currency: "USD", zone: "America/New_York", base: 19, countries: [["US", 0.88], ["CA", 0.12]] }, EU: { currency: "EUR", zone: "Europe/Madrid", base: 7, countries: [["ES", 0.34], ["DE", 0.29], ["FR", 0.25], ["NL", 0.12]] } };
const CAMPAIGNS = [["google", "Brand search", 0.25], ["google", "Grinder shopping", 0.75], ["meta", "New customers video", 0.6], ["meta", "Retargeting", 0.4]];
const FX = [1.09, 1.08, 1.07, 1.06, 1.08, 1.1, 1.11, 1.13, 1.12, 1.14, 1.15, 1.13, 1.14, 1.16]; // dollars for one euro, one rate a month
const FIRST = "Ada Ben Cleo Dario Elin Femi Greta Hugo Ines Jonas Kaia Leo Mara Nils Ona Pavel Rosa Sven Tilda Umar Vera Wes Yara Zane".split(" "), LAST = "Abbot Brandt Cole Dufour Ellis Ferrer Grant Holm Ivers Jansen Keller Lund Moreau Novak Olsen Pratt Quist Reyes Stone Torres Udall Voss Webb Young".split(" ");
const cents = (n) => Math.round(n * 100) / 100, monthOf = (day) => day.slice(0, 7);
const days = []; for (let t = Date.parse(FIRST_DAY + "T00:00Z"); t <= Date.parse(LAST_DAY + "T00:00Z"); t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
export const months = [...new Set(days.map(monthOf))], rate = (day) => FX[months.indexOf(monthOf(day))];
// The moment in UTC when it is this local time in that zone.
function utc(day, seconds, zone) {
  const guess = Date.parse(day + "T00:00:00Z") + seconds * 1000, p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(guess).map((x) => [x.type, x.value]));
  return new Date(2 * guess - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`)).toISOString();
}

export function generate() {
  const r = random(20261228), pick = (list, w) => { let x = r() * list.reduce((s, i) => s + w(i), 0); for (const i of list) if ((x -= w(i)) < 0) return i; return list.at(-1); };
  const orders = [], order_lines = [], refunds = [], customers = [], ad_spend = [], known = { US: [], EU: [] }; let no = 1000, refundNo = 0;
  // What the prepared tables have to add up to. Worked out here, in another way than in BigQuery.
  const truth = { net: {}, orders: {}, spend: {}, newCustomers: {} }, add = (o, k, n) => { o[k] = (o[k] || 0) + n; }, bought = new Set();
  days.forEach((day, i) => {
    const m = +day.slice(5, 7), d = +day.slice(8), weekend = [0, 6].includes(new Date(day + "T12:00Z").getUTCDay()), sale = m === 11 && d >= (day < "2026" ? 28 : 27) || m === 12 && d === 1, season = { 11: 1.25, 12: 1.45, 1: 0.8, 2: 0.85, 7: 0.8, 8: 0.85 }[m] || 1;
    for (const [store, s] of Object.entries(STORES)) {
      const growth = store === "EU" ? 1 + i / 260 : 1 + i / 1400, spendScale = s.base * growth * season * (sale ? 1.6 : 1);
      for (const [platform, campaign, share] of CAMPAIGNS) { const spend = cents(spendScale * (platform === "google" ? 5.2 : campaign === "New customers video" && day >= "2026-06-01" ? 12.5 : 6.4) * share * (0.8 + r() * 0.4)); ad_spend.push({ day, store, platform: platform + "_ads", campaign, currency: s.currency, spend, clicks: Math.round(spend / (0.6 + r() * 0.5)) }); add(truth.spend, `${store} ${monthOf(day)}`, spend * (store === "EU" ? rate(day) : 1)); }
      const count = Math.round(s.base * growth * season * (weekend ? 1.2 : 0.93) * (sale ? 2.4 : 1) * (0.75 + r() * 0.5));
      const times = Array.from({ length: count }, () => Math.floor((r() < 0.35 ? 20 + r() * 3.99 : 7 + r() * 13) * 3600)).sort((a, b) => a - b);
      for (const time of times) {
        const order_id = `Q${++no}`, is_test = r() < 0.006, back = known[store].length > 40 && r() < 0.27, created_at = utc(day, time, s.zone);
        let customer = back ? known[store][Math.floor(r() * known[store].length)] : null;
        if (!customer) { const first = FIRST[Math.floor(r() * FIRST.length)], last = LAST[Math.floor(r() * LAST.length)], n = customers.length + 1; customer = { customer_id: `C${n}`, full_name: `${first} ${last}`, email: `${first}.${last}${n}@example.com`.toLowerCase(), country: pick(s.countries, (c) => c[1])[0], created_at }; customers.push(customer); if (!is_test) known[store].push(customer); }
        const status = r() < 0.032 ? "cancelled" : "paid", source = pick([["google", 32], ["meta", back ? 12 : 27], ["email", back ? 34 : 9], [null, 30]], (c) => c[1])[0], counts = !is_test && status === "paid", off = sale ? 0.2 : source === "email" && r() < 0.5 ? 0.1 : 0;
        orders.push({ order_id, store, created_at, currency: s.currency, status, is_test, customer_id: customer.customer_id, source, discount_code: sale ? "BLACKWEEK" : off ? "WELCOME10" : null });
        const chosen = new Set([pick(PRODUCTS, (p) => p.weight)]); if (r() < 0.38) chosen.add(pick(PRODUCTS, (p) => p.category === "Accessories" ? 20 : p.weight)); if (r() < 0.12) chosen.add(pick(PRODUCTS, (p) => p.weight));
        let line = 0;
        for (const p of chosen) {
          const quantity = is_test ? 25 + Math.floor(r() * 50) : p.price < 30 && r() < 0.3 ? 2 : 1, discount = cents(p.price * quantity * off); line++;
          order_lines.push({ order_id, line_no: line, sku: p.sku, quantity, unit_price: p.price, discount });
          let back$ = 0; const bad = p.sku === "QB-G2" && day >= "2026-09-01" && day <= "2026-10-15";
          if (counts && r() < (bad ? 0.24 : 0.045)) { const later = Date.parse(created_at) + (3 + r() * 18) * 864e5; if (later < Date.parse(LAST_DAY + "T20:00Z")) { back$ = cents(p.price * quantity - discount); refunds.push({ refund_id: `R${++refundNo}`, order_id, line_no: line, refunded_at: new Date(later).toISOString(), amount: back$, reason: bad && r() < 0.85 ? "defect" : pick([["changed mind", 5], ["damaged in transit", 3], ["defect", 2]], (x) => x[1])[0] }); } }
          if (counts) add(truth.net, `${store} ${monthOf(day)}`, (p.price * quantity - discount - back$) * (store === "EU" ? rate(day) : 1));
        }
        if (counts) { add(truth.orders, `${store} ${monthOf(day)}`, 1); if (!bought.has(customer.customer_id)) { bought.add(customer.customer_id); add(truth.newCustomers, `${store} ${monthOf(day)}`, 1); } }
      }
    }
  });
  const products = PRODUCTS.map(({ sku, name, category, unit_cost_usd }) => ({ sku, name, category, unit_cost_usd })), fx_rates = months.map((month, i) => ({ month, eur_usd: FX[i] }));
  return { tables: { orders, order_lines, refunds, products, customers, ad_spend, fx_rates }, truth };
}
if (import.meta.url === `file://${encodeURI(process.argv[1])}`) { const { tables, truth } = generate(); for (const [k, v] of Object.entries(tables)) console.log(k, v.length, JSON.stringify(v[Math.floor(v.length / 2)])); console.log(truth.net, truth.orders); }
