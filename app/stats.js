// Derived figures shared across views. Figures only one lazy view
// needs live in that view, so the first load carries only what the
// dashboard and chrome use. Pure reads; nothing mutates.
import { TODAY } from './seed.js';
import { getState, isBillPaid, stateVersion } from './store.js';

export function categoryOf(id) {
  return getState().categories.find((c) => c.id === id) || { id, label: id, color: '#999' };
}
export function accountOf(id) {
  return getState().accounts.find((a) => a.id === id) || { id, label: id };
}

// ---------- months ----------
export const monthOf = (dateStr) => dateStr.slice(0, 7);

export function monthsAvailable() {
  return [...new Set(getState().transactions.map((t) => monthOf(t.date)))].sort();
}

export function prevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function nextMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function monthTransactions(month) {
  return getState().transactions.filter((t) => monthOf(t.date) === month);
}

export function monthTotals(month) {
  let income = 0, spent = 0, saved = 0;
  for (const t of monthTransactions(month)) {
    if (t.category === 'income') income += t.amount;
    else if (t.category === 'savings') saved += -t.amount;
    else if (t.amount < 0 && t.category !== 'transfer') spent += -t.amount;
  }
  // With no income the rate is undefined, not 0% — callers show "—".
  return { income, spent, saved, net: income - spent - saved, savingsRate: income > 0 ? (income - spent) / income : null };
}

export function spendingByCategory(month) {
  const map = new Map();
  for (const t of monthTransactions(month)) {
    if (t.amount < 0 && t.category !== 'savings' && t.category !== 'transfer') {
      map.set(t.category, (map.get(t.category) || 0) + (-t.amount));
    }
  }
  return [...map.entries()]
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);
}

// Income vs spending for every month on record, for the cash-flow chart.
export function cashFlowSeries() {
  return monthsAvailable().map((m) => {
    const t = monthTotals(m);
    return { month: m, income: t.income, spent: t.spent, net: t.income - t.spent };
  });
}

// ---------- recurring detection ----------
// Recurring = seed-flagged, or the *same charge* (same description
// and amount) in at least 3 months; varying amounts are just shopping.
// Cached per state version (rebuilding per row slowed "Show all").
let recCache = null, recVersion = -1;
export function recurringMerchants() {
  if (recCache && recVersion === stateVersion()) return recCache;
  const byDesc = new Map();
  for (const t of getState().transactions) {
    if (t.amount >= 0 || t.category === 'transfer' || t.category === 'savings') continue;
    if (!byDesc.has(t.desc)) {
      byDesc.set(t.desc, { desc: t.desc, category: t.category, months: new Set(), amounts: [], flagged: false, byAmount: new Map() });
    }
    const r = byDesc.get(t.desc);
    const amt = -t.amount;
    r.months.add(monthOf(t.date));
    r.amounts.push(amt);
    if (!r.byAmount.has(amt)) r.byAmount.set(amt, new Set());
    r.byAmount.get(amt).add(monthOf(t.date));
    if (t.recurring) r.flagged = true;
  }
  recCache = [...byDesc.values()]
    .filter((r) => r.flagged || [...r.byAmount.values()].some((ms) => ms.size >= 3))
    .map((r) => {
      // One definition for both columns: the yearly cost is the typical
      // (median) charge times twelve, so the audit's $/mo and $/yr
      // figures always agree with each other.
      const typical = r.amounts.slice().sort((a, b) => a - b)[Math.floor(r.amounts.length / 2)];
      return { desc: r.desc, category: r.category, months: r.months.size, typical, yearly: typical * 12 };
    })
    .sort((a, b) => b.yearly - a.yearly);
  recVersion = stateVersion();
  return recCache;
}

export function isRecurringTx(t) {
  return Boolean(t.recurring) || recurringMerchants().some((r) => r.desc === t.desc);
}

// ---------- insights ----------
// Anomaly: an expense at least twice its category's median ticket and at
// least $75, in the chosen month.
export function anomalies(month) {
  const medians = new Map();
  for (const c of getState().categories) {
    const amounts = getState().transactions
      .filter((t) => t.category === c.id && t.amount < 0)
      .map((t) => -t.amount).sort((a, b) => a - b);
    if (amounts.length) medians.set(c.id, amounts[Math.floor(amounts.length / 2)]);
  }
  return monthTransactions(month)
    .filter((t) => t.amount < 0 && t.category !== 'savings' && t.category !== 'transfer')
    .filter((t) => { const med = medians.get(t.category) || 0; return -t.amount >= 75 && -t.amount >= med * 2; })
    .map((t) => ({ tx: t, median: medians.get(t.category), ratio: (-t.amount) / (medians.get(t.category) || 1) }))
    .sort((a, b) => b.ratio - a.ratio);
}

// ---------- bills & accounts ----------
// A bill's seed amount is the *typical* charge. When the ledger
// carries that month's actual charge, the bill shows it so totals
// reconcile; bills with no charge yet keep the typical, flagged est.
export function billsForMonth(month) {
  const [y, m] = month.split('-').map(Number);
  // A bill due on the 29th–31st falls on the month's last day in a
  // shorter month — the date must be a real day of that month, and
  // the calendar groups by the effective day, not the nominal one.
  const dim = new Date(y, m, 0).getDate();
  const txs = monthTransactions(month);
  // One charge settles at most one bill: first in list order takes
  // the actual; the next keeps its typical, flagged estimated.
  const claimed = new Set();
  return getState().bills
    .filter((b) => !b.quarterly || [1, 4, 7, 10].includes(m))
    .map((b) => {
      const day = Math.min(b.dueDay, dim);
      const date = `${month}-${String(day).padStart(2, '0')}`;
      const paid = isBillPaid(b.id, month);
      const hits = txs.filter((t) => !claimed.has(t.id) && t.date === date && t.category === b.category && t.account === b.account && t.amount < 0);
      let hit = hits.length === 1 ? hits[0] : null;
      // A corrected due day, category or account breaks the exact
      // match while the real charge sits in the same month under the
      // bill's name: fall back to the one recurring charge that fits
      // on name and on category or account.
      if (!hit) {
        const head = b.name.split(' ')[0].toLowerCase();
        const near = txs.filter((t) => !claimed.has(t.id) && t.amount < 0 && (t.category === b.category || t.account === b.account) && isRecurringTx(t) && t.desc.toLowerCase().startsWith(head));
        if (near.length === 1) hit = near[0];
      }
      const actual = hit ? -hit.amount : null;
      if (hit) claimed.add(hit.id);
      // Overdue is simply unpaid and past its due date — including a
      // closed month's bill the user unmarks, not just this month's.
      return { ...b, dueDay: day, amount: actual ?? b.amount, estimated: actual === null, date, paid, overdue: !paid && date < TODAY };
    })
    .sort((a, b) => a.dueDay - b.dueDay);
}

// Unpaid bills needing attention: overdue in tracked history plus
// everything due through the horizon. Tracked history is the unbroken
// run of months ending now — a silent gap would project bills onto
// untracked years.
export function upcomingBills(withinDays) {
  const horizon = new Date(`${TODAY}T12:00:00`);
  horizon.setDate(horizon.getDate() + withinDays);
  const horizonStr = horizon.toISOString().slice(0, 10);
  const cur = monthOf(TODAY);
  const active = new Set([...monthsAvailable(), ...Object.keys(getState().paidBills)]);
  let start = cur;
  for (let i = 0; i < 240; i++) {
    const prev = prevMonth(start);
    if (!active.has(prev)) break;
    start = prev;
  }
  if (start === cur) start = prevMonth(cur);
  const months = [];
  for (let m = start; m <= nextMonth(cur); m = nextMonth(m)) months.push(m);
  return months.flatMap((m) => billsForMonth(m))
    .filter((b) => !b.paid && b.date <= horizonStr)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function accountBalances() {
  const txs = getState().transactions;
  return getState().accounts.map((a) => {
    const delta = txs.filter((t) => t.account === a.id).reduce((s, t) => s + t.amount, 0);
    return { id: a.id, label: a.label, kind: a.kind, opening: a.opening, balance: a.opening + delta };
  });
}

export function netWorthNow() {
  return accountBalances().reduce((s, a) => s + a.balance, 0);
}
