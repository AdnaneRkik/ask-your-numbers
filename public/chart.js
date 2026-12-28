// Draws an answer: one number, bars, lines or a table. The form follows from the shape of the result, no AI and no library.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svg = (tag, a, text) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };
const COLORS = ["#2E6DA8", "#C4631C", "#1E8A6E", "#8A5BB5"], FIXED = { US: 0, EU: 1, google: 0, meta: 1, email: 2, direct: 3, new: 0, returning: 1 };
const n = (v, o) => v.toLocaleString("en-US", o);
export function show(v, unit) {
  if (v === null || v === undefined) return "no data"; if (typeof v !== "number") return label(v);
  if (unit === "usd") return (v < 0 ? "-$" : "$") + n(Math.abs(v), Math.abs(v) >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (unit === "percent") return n(v * 100, { maximumFractionDigits: 1 }) + "%";
  return n(v, { maximumFractionDigits: 2 });
}
const MONTH = /^20\d\d-\d\d$/, DAY = /^20\d\d-\d\d-\d\d$/;
export function label(v) {
  if (typeof v === "boolean") return v ? "yes" : "no"; if (typeof v !== "string") return String(v);
  if (MONTH.test(v)) return new Date(v + "-15T12:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  if (DAY.test(v)) return new Date(v + "T12:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return v;
}
export const heading = (name) => { const s = name.replace(/_usd$/i, "").replace(/_/g, " ").trim(); return /^roas$/i.test(s) ? "Return per ad dollar" : s[0].toUpperCase() + s.slice(1); };
// The form: "number" for one value, "line" for something over time, "bar" for a short comparison, else "table".
export function form(columns, rows) {
  const nums = columns.map((c, i) => (c.unit ? i : -1)).filter((i) => i >= 0), names = columns.map((c, i) => (c.unit ? -1 : i)).filter((i) => i >= 0);
  if (nums.length !== 1 || !rows.length) return { kind: "table" };
  const v = nums[0], values = rows.map((r) => r[v]);
  if (rows.length === 1 && names.length <= 1) return { kind: "number", v, x: names[0] };
  const t = names.find((i) => rows.every((r) => MONTH.test(r[i]) || DAY.test(r[i]))), s = names.find((i) => i !== t);
  if (t !== undefined && names.length <= 2 && values.every((x) => x === null || typeof x === "number")) {
    const xs = [...new Set(rows.map((r) => r[t]))], series = s === undefined ? [null] : [...new Set(rows.map((r) => r[s]))];
    if (xs.length >= 3 && series.length <= 4 && (s !== undefined || xs.every((x, i) => !i || x > xs[i - 1]))) return { kind: "line", v, x: t, s, xs: xs.sort(), series: series.sort() };
  }
  if (names.length === 1 && rows.length >= 2 && rows.length <= 12 && values.every((x) => x >= 0 && x !== null)) return { kind: "bar", v, x: names[0] };
  return { kind: "table" };
}
export function table(columns, rows) {
  const t = el("table"), h = el("tr"); columns.forEach((c) => h.append(el("th", c.unit ? "num" : "", heading(c.name)))); t.append(h);
  for (const r of rows) { const tr = el("tr"); r.forEach((v, i) => tr.append(el("td", columns[i].unit ? "num" : "", show(v, columns[i].unit)))); t.append(tr); }
  const s = el("div", "scroll"); s.tabIndex = 0; s.append(t); return s;
}
function bars(f, columns, rows) {
  const box = el("div", "bars"), max = Math.max(...rows.map((r) => r[f.v])) || 1;
  for (const r of rows) { const row = el("div", "bar"), track = el("span", "bar__t"), fill = el("i"); fill.style.width = `${Math.max((r[f.v] / max) * 100, 0.5)}%`; track.append(fill, el("b", "", show(r[f.v], columns[f.v].unit))); track.style.setProperty("--w", r[f.v] / max); row.append(el("span", "bar__n", typeof r[f.x] === "boolean" ? `${heading(columns[f.x].name)}: ${label(r[f.x])}` : label(r[f.x])), track); box.append(row); }
  return box;
}
function ticks(max) { const step = [1, 2, 2.5, 5, 10].map((m) => m * 10 ** Math.floor(Math.log10(max / 4))).find((s) => max / s <= 4) || max / 4, out = []; for (let v = 0; v < max + step * 0.999; v += step) out.push(v); return out; }
const short = (v, unit) => (unit === "percent" ? n(v * 100, { maximumFractionDigits: 1 }) + "%" : (unit === "usd" ? "$" : "") + n(v, v >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: 2 }));
function lines(f, columns, rows, wide) {
  const unit = columns[f.v].unit, W = Math.max(wide, 280), H = 270, L = 52, R = 14, T = 12, B = 30, at = new Map(rows.map((r) => [`${r[f.x]}|${f.s === undefined ? null : r[f.s]}`, r[f.v]]));
  const ys = ticks(Math.max(...rows.map((r) => r[f.v] ?? 0)) || 1), top = ys.at(-1), X = (i) => L + (i * (W - L - R)) / (f.xs.length - 1), Y = (v) => T + (1 - v / top) * (H - T - B);
  const color = (s) => COLORS[f.series.every((x) => x in FIXED) ? FIXED[s] : f.series.indexOf(s)] || COLORS[0], get = (x, s) => at.get(`${x}|${s}`);
  const box = el("div", "lines"), g = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": `Line chart of ${heading(columns[f.v].name)}. The numbers are in the table below.` });
  if (f.series.length > 1) { const lg = el("div", "legend"); f.series.forEach((s) => { const i = el("i"); i.style.background = color(s); const x = el("span"); x.append(i, label(s)); lg.append(x); }); box.append(lg); }
  for (const v of ys) g.append(svg("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: "grid" }), svg("text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end" }, short(v, unit)));
  const every = Math.ceil(f.xs.length / Math.max(Math.floor((W - L) / 74), 1));
  f.xs.forEach((x, i) => { if (i % every === 0) g.append(svg("text", { x: X(i), y: H - 8, "text-anchor": i === 0 ? "start" : i === f.xs.length - 1 ? "end" : "middle" }, label(x).replace(/,? 20(\d\d)$/, DAY.test(x) ? "" : " ’$1"))); });
  for (const s of f.series) {
    let d = ""; f.xs.forEach((x, i) => { const v = get(x, s); if (v != null) d += `${d && get(f.xs[i - 1], s) != null ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; });
    g.append(svg("path", { d, class: "ln", stroke: color(s) })); if (f.xs.length <= 16) f.xs.forEach((x, i) => { const v = get(x, s); if (v != null) g.append(svg("circle", { cx: X(i), cy: Y(v), r: 4, fill: color(s), class: "dot" })); });
  }
  const cross = svg("line", { y1: T, y2: H - B, class: "cross", visibility: "hidden" }), tip = el("div", "tip"); tip.hidden = true; g.append(cross);
  const point = (i) => {
    tip.replaceChildren(el("small", "", label(f.xs[i]))); for (const s of f.series) { const p = el("div"), k = el("i"), v = get(f.xs[i], s); k.style.background = color(s); p.append(k, el("b", "", show(v ?? null, unit))); if (s !== null) p.append(` ${label(s)}`); tip.append(p); }
    cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible"); tip.hidden = false; tip.style.left = Math.min(Math.max(X(i) + (X(i) > W / 2 ? -tip.offsetWidth - 12 : 12), 0), Math.max(W - tip.offsetWidth, 0)) + "px";
  }, away = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
  let now = 0; g.tabIndex = 0; g.addEventListener("pointermove", (e) => { const r = g.getBoundingClientRect(); now = Math.min(Math.max(Math.round((((e.clientX - r.left) / r.width) * W - L) / ((W - L - R) / (f.xs.length - 1))), 0), f.xs.length - 1); point(now); });
  g.addEventListener("pointerleave", away); g.addEventListener("blur", away); g.addEventListener("focus", () => point(now)); g.addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); now = Math.min(Math.max(now + d, 0), f.xs.length - 1); point(now); } });
  const plot = el("div", "plot"); plot.append(g, tip); box.append(plot); return box;
}
export function draw(box, columns, rows) {
  const f = form(columns, rows); if (!rows.length) return box.replaceChildren(el("p", "note", "The query ran, and nothing in the data matches it."));
  if (f.kind === "number") { const v = rows[0][f.v], exact = columns[f.v].unit === "usd" && v !== null ? (v < 0 ? "-$" : "$") + n(Math.abs(v), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : show(v, columns[f.v].unit); return box.replaceChildren(el("p", "big", exact), ...(f.x === undefined ? [] : [el("p", "muted", label(rows[0][f.x]))])); }
  if (f.kind === "table") return box.replaceChildren(table(columns, rows));
  if (f.kind === "bar") return box.replaceChildren(bars(f, columns, rows));
  const more = el("details"), sum = el("summary", "", "Show the numbers as a table"); more.append(sum, table(columns, rows));
  const paint = () => box.replaceChildren(lines(f, columns, rows, box.clientWidth), more); paint();
  let w = box.clientWidth; const o = new ResizeObserver(() => { if (!box.contains(more)) return o.disconnect(); if (Math.abs(box.clientWidth - w) > 2) { w = box.clientWidth; paint(); } }); o.observe(box);
}
