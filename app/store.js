// The ledger store: one state object, persisted to localStorage, with
// every mutation the UI can make. Derived figures live in stats.js;
// this file only owns the data and how it changes.
import { seedState } from './seed.js';
import { cents } from './format.js';

const KEY = 'hearthledger-v3-state';
let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 3 && Array.isArray(parsed.transactions)) {
        // A partial or mistyped save must not blank the site: each key
        // is taken only if it has the shape the views expect.
        const seed = seedState();
        const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
        const finite = (v) => Number.isFinite(v);
        // The same validity the forms enforce (real dates, known
        // category/account, category-signed amounts, non-blank names,
        // due days 1–31), and every money figure heals to exact cents.
        // Accounts live in the state, so the known set comes from the
        // save's own list; an empty/mistyped/duplicate-id list falls
        // back to the seed's five.
        const KINDS = new Set(['bank', 'cash', 'credit', 'invest']);
        const acctRows = Array.isArray(parsed.accounts)
          ? parsed.accounts.filter((a) => isObj(a) && typeof a.id === 'string' && a.id && typeof a.label === 'string' && a.label.trim() && finite(a.opening) && KINDS.has(a.kind))
          : [];
        const accounts = acctRows.length && new Set(acctRows.map((a) => a.id)).size === acctRows.length
          ? acctRows.map((a) => ({ id: a.id, label: a.label, opening: cents(a.opening), kind: a.kind }))
          : seed.accounts;
        const acctIds = new Set(accounts.map((a) => a.id));
        // Categories live in the state too, so the known set comes
        // from the save's own list. Income, savings and transfers are
        // structural (read by id): a list missing any of them, empty
        // or with duplicate ids falls back to the seed's thirteen.
        const STRUCT = ['income', 'savings', 'transfer'];
        const catRows = Array.isArray(parsed.categories)
          ? parsed.categories.filter((c) => isObj(c) && typeof c.id === 'string' && c.id && typeof c.label === 'string' && c.label.trim())
          : [];
        const catOk = catRows.length && new Set(catRows.map((c) => c.id)).size === catRows.length && STRUCT.every((id) => catRows.some((c) => c.id === id));
        const categories = catOk
          ? catRows.map((c) => ({ id: c.id, label: c.label, color: /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : '#999999' }))
          : seed.categories;
        const catIds = new Set(categories.map((c) => c.id));
        const billCatIds = new Set([...catIds].filter((c) => !STRUCT.includes(c)));
        const isRealDate = (s) => {
          if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
          const [y, m, d] = s.split('-').map(Number);
          const dt = new Date(y, m - 1, d);
          return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
        };
        const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
        const signOk = (t) => t.category === 'income' ? t.amount > 0 : t.category === 'transfer' ? t.amount !== 0 : t.amount < 0;
        // Edit/delete act by id, so keep only the first row per id —
        // duplicates would be edited or deleted together.
        const uniq = (rows) => { const seen = new Set(); return rows.filter((r) => { if (seen.has(r.id)) return false; seen.add(r.id); return true; }); };
        // Budgets always cover every spending category: seed limits
        // overlaid with known non-negative ones only, so a partial
        // object cannot shrink the planner.
        const budgets = {};
        for (const c of categories) if (!STRUCT.includes(c.id)) budgets[c.id] = seed.budgets[c.id] ?? 0;
        if (isObj(parsed.budgets)) for (const [k, v] of Object.entries(parsed.budgets)) if (k in budgets && finite(v) && v >= 0) budgets[k] = cents(v);
        const paidBills = {};
        if (isObj(parsed.paidBills)) for (const [k, v] of Object.entries(parsed.paidBills)) if (isMonth(k) && Array.isArray(v)) paidBills[k] = v.filter((x) => typeof x === 'string');
        return {
          version: 3,
          month: isMonth(parsed.month) ? parsed.month : seed.month,
          transactions: uniq(parsed.transactions.filter((t) => isObj(t) && typeof t.id === 'string' && t.id && isRealDate(t.date) && typeof t.desc === 'string' && t.desc.trim() && catIds.has(t.category) && acctIds.has(t.account) && finite(t.amount) && cents(t.amount) !== 0 && signOk(t)).map((t) => ({ ...t, amount: cents(t.amount) }))),
          accounts,
          categories,
          budgets,
          goals: Array.isArray(parsed.goals) ? uniq(parsed.goals.filter((g) => isObj(g) && typeof g.id === 'string' && g.id && typeof g.name === 'string' && g.name.trim() && finite(g.target) && g.target >= 1 && finite(g.saved) && g.saved >= 0 && isRealDate(g.by) && typeof g.note === 'string').map((g) => ({ ...g, target: cents(g.target), saved: Math.min(cents(g.saved), cents(g.target)) }))) : seed.goals,
          bills: Array.isArray(parsed.bills) ? uniq(parsed.bills.filter((b) => isObj(b) && typeof b.id === 'string' && b.id && typeof b.name === 'string' && b.name.trim() && Number.isInteger(b.dueDay) && b.dueDay >= 1 && b.dueDay <= 31 && finite(b.amount) && cents(b.amount) > 0 && acctIds.has(b.account) && billCatIds.has(b.category) && typeof b.autopay === 'boolean' && (b.quarterly === undefined || typeof b.quarterly === 'boolean')).map((b) => ({ ...b, amount: cents(b.amount) }))) : seed.bills,
          paidBills: Object.keys(paidBills).length ? paidBills : seed.paidBills,
        };
      }
    }
  } catch (e) { /* storage unavailable or corrupt: fall through to the seed */ }
  return seedState();
}

export function getState() { return state; }

// Bumped on every save so stats.js caches can tell a changed state
// from the last render without re-scanning the ledger.
let version = 0;
export function stateVersion() { return version; }

export function save() {
  version++;
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { /* storage full or blocked: keep working in memory */ }
}

export function resetDemo() { state = seedState(); save(); }
export function setMonth(month) { state.month = month; save(); }

// Ids stay unique across loads: a per-load time stamp plus an
// existence check, so no id already in the state is reused.
const idStamp = Date.now().toString(36);
let idSeq = 100000;
export function nextId(prefix) {
  let id;
  do { id = `${prefix}${idStamp}${++idSeq}${Math.floor(Math.random() * 997)}`; }
  while (state.transactions.some((t) => t.id === id) || state.goals.some((g) => g.id === id) || state.bills.some((b) => b.id === id) || state.accounts.some((a) => a.id === id) || state.categories.some((c) => c.id === id));
  return id;
}

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

export function addTransaction(tx) {
  state.transactions.push(tx);
  state.transactions.sort(byDate);
  save();
}

// Bulk add for CSV import: one sort and one save for the whole file
// (row-by-row froze the page on a 2,000-row bank export).
export function addTransactions(list) {
  state.transactions.push(...list);
  state.transactions.sort(byDate);
  save();
}

export function updateTransaction(id, patch) {
  const t = state.transactions.find((x) => x.id === id);
  if (t) { Object.assign(t, patch); state.transactions.sort(byDate); save(); }
}

export function deleteTransaction(id) {
  state.transactions = state.transactions.filter((x) => x.id !== id);
  save();
}

export function setBudget(category, amount) { state.budgets[category] = amount; save(); }

export function addCategory(category) {
  state.categories.push(category);
  if (!(category.id in state.budgets)) state.budgets[category.id] = 0;
  save();
}

// Editing a category changes its label or colour only. The id never
// changes, so ledger rows, bills and CSV files keep naming it.
export function updateCategory(id, patch) {
  const c = state.categories.find((x) => x.id === id);
  if (c) { Object.assign(c, patch); save(); }
}

// Deleting a category removes its definition and limit; the view
// refuses while rows still point at it, so nothing names a vanished
// category. Structural categories are never offered for deletion.
export function deleteCategory(id) {
  state.categories = state.categories.filter((x) => x.id !== id);
  delete state.budgets[id];
  save();
}

export function addAccount(account) { state.accounts.push(account); save(); }

// Editing an account changes label, kind or opening figure (the
// balance before the first transaction); the ledger is untouched.
export function updateAccount(id, patch) {
  const a = state.accounts.find((x) => x.id === id);
  if (a) { Object.assign(a, patch); save(); }
}

// Deleting an account removes the definition only; the view refuses
// while rows still point at it, so nothing names a vanished account.
export function deleteAccount(id) {
  state.accounts = state.accounts.filter((x) => x.id !== id);
  save();
}

export function contributeToGoal(id, amount) {
  const g = state.goals.find((x) => x.id === id);
  if (g) { g.saved = Math.min(g.target, Math.max(0, cents(g.saved + amount))); save(); }
}

// Saved never exceeds the target (the rule contributeToGoal enforces):
// an over-large "already saved" figure is capped on the way in.
export function addGoal(goal) { state.goals.push({ ...goal, saved: Math.min(goal.saved, goal.target) }); save(); }

// Editing a goal changes its name, target, date or note only. The saved
// figure is never raised here — it moves only through contributions,
// which post real transfers; a lowered target clamps it down.
export function updateGoal(id, patch) {
  const g = state.goals.find((x) => x.id === id);
  if (g) { Object.assign(g, patch); g.saved = Math.min(g.saved, g.target); save(); }
}

// Deleting a goal removes the earmark only: the ledger and account
// balances are untouched, so money already saved stays where it is.
export function deleteGoal(id) {
  state.goals = state.goals.filter((x) => x.id !== id);
  save();
}

export function addBill(bill) { state.bills.push(bill); save(); }

// Editing a bill changes its name, due day, typical amount, account,
// category or flags. Paid marks are keyed by bill id and month, so an
// edit keeps the months already settled; the ledger is untouched.
export function updateBill(id, patch) {
  const b = state.bills.find((x) => x.id === id);
  if (b) { Object.assign(b, patch); save(); }
}

// Deleting a bill removes the recurring definition only: charges
// already in the ledger stay, so past months keep their figures.
export function deleteBill(id) {
  state.bills = state.bills.filter((x) => x.id !== id);
  save();
}

export function toggleBillPaid(billId, month) {
  const list = state.paidBills[month] || (state.paidBills[month] = []);
  const i = list.indexOf(billId);
  if (i >= 0) list.splice(i, 1); else list.push(billId);
  save();
}

export function isBillPaid(billId, month) {
  return (state.paidBills[month] || []).includes(billId);
}
