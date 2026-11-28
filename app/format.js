// Number, date and text formatting shared by every view. Pure helpers:
// same input, same string, no state.

const usd2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

// Exact cents: stored money figures are rounded to 2 decimals at
// every entry point, so totals never drift by sub-cent amounts.
export function cents(n) { return Math.round(n * 100) / 100; }

// $1,234.56 / -$1,234.56
export function fmt(n) {
  const v = cents(n);
  return `${v < 0 ? '-' : ''}$${usd2.format(Math.abs(v))}`;
}

// $1,235 / -$1,235 (whole dollars). Sign from the rounded value: -$0.40 reads "$0".
export function fmt0(n) {
  const r = Math.round(n);
  return `${r < 0 ? '-' : ''}$${usd0.format(Math.abs(r))}`;
}

// 0.234 -> "23%"
export function pct(x) { return `${Math.round(x * 100)}%`; }

// Integer percents for shares of one whole, summing to exactly 100:
// leftover points go to the largest fractional remainders (ties:
// larger share, then list order), since per-share rounding sums to 99/101.
export function sharePcts(values) {
  const total = values.reduce((s, v) => s + v, 0);
  if (!(total > 0)) return values.map(() => 0);
  const exact = values.map((v) => v / total * 100);
  const out = exact.map((e) => Math.floor(e));
  const left = 100 - out.reduce((s, v) => s + v, 0);
  const order = exact.map((e, i) => i)
    .sort((a, b) => (exact[b] - out[b]) - (exact[a] - out[a]) || values[b] - values[a] || a - b);
  for (let k = 0; k < left; k++) out[order[k]]++;
  return out;
}

// "2026-11" -> "November 2026"
export function monthLabel(id) {
  const [y, m] = id.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

// "2026-11" -> "Nov"
export function shortMonth(id) {
  const [y, m] = id.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' });
}

// Escape user text before it goes into an HTML string.
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
