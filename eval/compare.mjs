// Does an answer hold the right numbers next to the right labels? Extra columns are fine. A store or channel may also be a column instead of a row.
const num = (x) => typeof x === "number", low = (x) => String(x).toLowerCase(), close = (a, b) => Math.abs(a - b) <= Math.max(Math.abs(b) * 0.001, 1e-9) || Math.abs(a - b * 100) <= Math.abs(b) * 0.1; // 12 is as good as 0.12
const label = (want, row, column) => row.some((v) => !num(v) && v !== null && (low(v) === low(want) || (/^\d{4}-\d\d$/.test(want) && low(v).startsWith(want)))) || low(column).replace(/[^a-z0-9]+/g, " ").includes(low(want).replace(/[^a-z0-9]+/g, " "));
const holds = (gold, row, columns) => { const labels = gold.filter((x) => !num(x)), numbers = gold.filter(num); if (!numbers.length) return labels.every((l) => label(l, row, "")); return numbers.every((n) => row.some((v, i) => num(v) && close(v, n) && labels.every((l) => label(l, row, columns[i])))); };
export function right(mode, gold, rows, columns) {
  if (!rows.length) return false;
  if (mode === "first") return holds(gold[0], rows[0], columns);
  if (mode === "has") return rows.some((r) => holds(gold[0], r, columns));
  if (mode === "rank") return rows.length === gold.length && gold.every((g, i) => holds(g, rows[i], columns));
  if (mode === "part") return rows.length >= 3 && rows.every((r) => gold.some((g) => holds(g, r, columns)));
  return rows.length <= gold.length && gold.every((g) => rows.some((r) => holds(g, r, columns)));
}
