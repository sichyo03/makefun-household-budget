// Transactions: the full ledger — add/edit form, search and filters,
// recurring badges, running gross in/out totals, CSV export and import.
// bindTransactions wires the page after each render (called by main.js).
import { TODAY } from '../seed.js';
import { cents, esc, fmt0, monthLabel } from '../format.js';
import { addTransaction, addTransactions, deleteTransaction, getState, nextId, updateTransaction } from '../store.js';
import { accountOf, categoryOf, monthsAvailable } from '../stats.js';
import { getEditing, setEditing, txFilter, txRow } from './shared.js';

// A real calendar date, not just the shape: "2026-13-45" matches the
// pattern but is not a day, and importing it would invent a month.
function isRealDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

// The ledger reads each category in one direction — income in, savings
// and spending out; a transfer is either leg. So the sign follows the
// category; Type only decides a transfer's direction.
function signedAmount(category, type, abs) {
  if (category === 'income') return abs;
  if (category === 'transfer') return type === 'income' ? abs : -abs;
  return -abs;
}

function filteredTransactions() {
  // Surrounding spaces are not part of the search: "  Costco  " pasted
  // or typed with a stray space must still find the Costco rows
  // instead of reporting no matches.
  const q = txFilter.q.trim().toLowerCase();
  return getState().transactions.filter((t) => {
    if (txFilter.month !== 'all' && t.date.slice(0, 7) !== txFilter.month) return false;
    if (txFilter.category !== 'all' && t.category !== txFilter.category) return false;
    if (txFilter.account !== 'all' && t.account !== txFilter.account) return false;
    // The Type filter uses the site's definitions, like the KPIs:
    // Income is the income category, Expenses the spending ones.
    // Filtering by sign alone listed transfer-in legs as "Income"
    // and sweeps as "Expenses", disagreeing with Income/Spent.
    if (txFilter.type === 'income' && t.category !== 'income') return false;
    if (txFilter.type === 'expense' && !(t.amount < 0 && t.category !== 'savings' && t.category !== 'transfer')) return false;
    // Search covers the account name too: "checking" or "credit card"
    // finds that account's rows, not only rows whose description
    // happens to mention the account.
    if (q && !`${t.desc} ${categoryOf(t.category).label} ${accountOf(t.account).label}`.toLowerCase().includes(q)) return false;
    return true;
  }).slice().reverse();
}

export function transactionsView() {
  const state = getState();
  // The month filter can go stale the same way the month picker could:
  // deleting (or re-dating) the last transaction in the filtered month
  // leaves the select showing "All months" while the ledger still
  // filters on the vanished month and reports no matches. Fall back to
  // all months so the control and the page agree.
  if (txFilter.month !== 'all' && !monthsAvailable().includes(txFilter.month)) txFilter.month = 'all';
  // Same for the account filter: an account deleted on the Accounts
  // page (possible only with no rows on it) must not leave the select
  // showing "All accounts" while the ledger filters on it.
  if (txFilter.account !== 'all' && !state.accounts.some((a) => a.id === txFilter.account)) txFilter.account = 'all';
  // Same for the category filter: a category deleted on the Budget
  // page (possible only with no rows in it) must not leave the
  // select showing "All categories" while the ledger filters on it.
  if (txFilter.category !== 'all' && !state.categories.some((c) => c.id === txFilter.category)) txFilter.category = 'all';
  const rows = filteredTransactions();
  const shown = txFilter.showAll ? rows : rows.slice(0, 40);
  // Gross flows of the shown rows: internal transfers count on both
  // legs, so "All accounts" gross in exceeds household income — the
  // label says gross rather than masquerading as Income/Spent.
  const totalIn = rows.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const totalOut = rows.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);
  const editing = getEditing() ? state.transactions.find((t) => t.id === getEditing()) : null;
  // The add form defaults to Groceries while it exists; a household
  // that deleted it gets its first spending category instead of a
  // select with nothing chosen.
  const defaultCat = state.categories.some((c) => c.id === 'groceries')
    ? 'groceries'
    : state.categories.find((c) => !['income', 'savings', 'transfer'].includes(c.id))?.id;
  const f = editing || { date: TODAY, desc: '', category: defaultCat, amount: '', account: state.accounts[0]?.id };
  const catOptions = state.categories.map((c) => `<option value="${c.id}"${f.category === c.id ? ' selected' : ''}>${esc(c.label)}</option>`).join('');
  const acctOptions = state.accounts.map((a) => `<option value="${a.id}"${f.account === a.id ? ' selected' : ''}>${esc(a.label)}</option>`).join('');
  const monthOptions = `<option value="all">All months</option>` + monthsAvailable().map((m) => `<option value="${m}"${txFilter.month === m ? ' selected' : ''}>${monthLabel(m)}</option>`).join('');

  let html = `<section class="card"><div class="card-head"><h2>${editing ? 'Edit transaction' : 'Add a transaction'}</h2>
    <span class="chip">${state.transactions.length} on record</span></div>
    <form id="tx-form"><div class="form-grid">
    <label class="field">Date<input type="date" name="date" value="${f.date}" required></label>
    <label class="field">Description<input type="text" name="desc" value="${esc(f.desc)}" placeholder="e.g. Market Basket weekly shop" required></label>
    <label class="field">Category<select name="category">${catOptions}</select></label>
    <label class="field">Amount (USD)<input type="number" name="amount" step="0.01" value="${editing ? Math.abs(f.amount) : ''}" placeholder="0.00" required></label>
    <label class="field">Type<select name="type"><option value="expense"${!editing || f.amount < 0 ? ' selected' : ''}>Expense</option><option value="income"${editing && f.amount >= 0 ? ' selected' : ''}>Income</option></select></label>
    <label class="field">Account<select name="account">${acctOptions}</select></label>
    </div><div class="form-actions"><button class="btn primary" type="submit">${editing ? 'Save changes' : 'Add transaction'}</button>
    ${editing ? '<button class="btn ghost" type="button" id="tx-cancel">Cancel edit</button>' : ''}
    </div></form></section>`;

  html += `<section class="card section-gap"><div class="card-head"><h2>Ledger</h2>
    <span class="ledger-totals">Showing <b>${shown.length}</b>${shown.length < rows.length ? ` of <b>${rows.length}</b>` : ''} &middot; gross in <b class="pos">${fmt0(totalIn)}</b> &middot; gross out <b>${fmt0(totalOut)}</b></span></div>
    <div class="toolbar">
    <label class="field search">Search<input type="search" id="tx-q" value="${esc(txFilter.q)}" placeholder="Search descriptions, categories or accounts…"></label>
    <label class="field">Month<select id="tx-month">${monthOptions}</select></label>
    <label class="field">Category<select id="tx-cat"><option value="all">All categories</option>${state.categories.map((c) => `<option value="${c.id}"${txFilter.category === c.id ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
    <label class="field">Account<select id="tx-acct"><option value="all">All accounts</option>${state.accounts.map((a) => `<option value="${a.id}"${txFilter.account === a.id ? ' selected' : ''}>${esc(a.label)}</option>`).join('')}</select></label>
    <label class="field">Type<select id="tx-type"><option value="all"${txFilter.type === 'all' ? ' selected' : ''}>All</option><option value="income"${txFilter.type === 'income' ? ' selected' : ''}>Income</option><option value="expense"${txFilter.type === 'expense' ? ' selected' : ''}>Expenses</option></select></label>
    <button class="btn" type="button" id="tx-export">Export CSV</button>
    <label class="btn file-btn">Import CSV<input type="file" id="tx-import" accept=".csv,text/csv" hidden></label>
    </div>
    ${rows.length ? `<table><thead><tr><th>Description</th><th>Category</th><th class="num">Amount</th><th class="num">Actions</th></tr></thead><tbody>
      ${shown.map((t) => txRow(t, { actions: true })).join('')}</tbody></table>
      ${rows.length > 40 ? `<div class="form-actions"><button class="btn" type="button" id="tx-showall">${txFilter.showAll ? 'Show first 40' : `Show all ${rows.length} transactions`}</button></div>` : ''}`
      : state.transactions.length ? '<p class="empty-note">No transactions match those filters.</p>' : '<p class="empty-note">No transactions yet — add the first one above.</p>'}
    </section>`;
  return html;
}

// ---------- wiring (called by main.js after each render) ----------
export function bindTransactions({ render, toast }) {
  const app = document.getElementById('app');
  const txForm = document.getElementById('tx-form');
  if (txForm) {
    // Keep the Type select honest: it shows the direction the category
    // will post in, and is only editable for transfers (either leg).
    const catSel = txForm.querySelector('select[name="category"]');
    const typeSel = txForm.querySelector('select[name="type"]');
    const syncType = () => {
      if (catSel.value === 'income') typeSel.value = 'income';
      else if (catSel.value !== 'transfer') typeSel.value = 'expense';
      typeSel.disabled = catSel.value !== 'transfer';
    };
    catSel.addEventListener('change', syncType);
    syncType();
    txForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(txForm);
      const amount = cents(Math.abs(Number(fd.get('amount')) || 0));
      // Ledger amounts are exact cents; a $0 row moves no money.
      if (amount <= 0) { toast('Amount must be more than $0'); return; }
      const date = String(fd.get('date'));
      if (!isRealDate(date)) { toast('Pick a real calendar date'); return; }
      // A whitespace-only description trims to nothing — a blank row in
      // the ledger. The CSV import already rejects empty descriptions;
      // the form now does the same.
      const desc = String(fd.get('desc')).trim();
      if (!desc) { toast('Add a description'); return; }
      const category = String(fd.get('category'));
      const patch = {
        date, desc, category,
        amount: signedAmount(category, String(fd.get('type')), amount),
        account: String(fd.get('account')),
      };
      // The row being edited can be deleted while the form is open:
      // the form then reads "Add a transaction", so the submit must
      // add — updating a vanished id would silently drop the new row
      // behind a "Transaction updated" toast.
      const editingId = getEditing();
      const editingTx = editingId ? getState().transactions.find((x) => x.id === editingId) : null;
      if (editingTx) { updateTransaction(editingId, patch); setEditing(null); toast('Transaction updated'); }
      else { setEditing(null); addTransaction({ id: nextId('tx'), ...patch }); toast('Transaction added'); }
      render();
    });
    const cancel = document.getElementById('tx-cancel');
    if (cancel) cancel.addEventListener('click', () => { setEditing(null); render(); });
  }
  // Search keeps focus/caret across the re-render. render() is async,
  // so restore after the paint — restoring synchronously focuses the
  // old input an instant before it is replaced.
  const q = document.getElementById('tx-q');
  if (q) {
    q.addEventListener('input', () => {
      txFilter.q = q.value;
      const pos = q.selectionStart, val = q.value;
      render().then(() => {
        const again = document.getElementById('tx-q');
        // A newer keystroke may already have painted a newer input;
        // only restore into the input that still shows this value.
        if (again && again.value === val) { again.focus(); again.setSelectionRange(pos, pos); }
      });
    });
  }
  const bindFilter = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => { txFilter[key] = el.value; render(); });
  };
  bindFilter('tx-month', 'month'); bindFilter('tx-cat', 'category');
  bindFilter('tx-acct', 'account'); bindFilter('tx-type', 'type');
  const showAllBtn = document.getElementById('tx-showall');
  if (showAllBtn) showAllBtn.addEventListener('click', () => { txFilter.showAll = !txFilter.showAll; render(); });
  // The edit form sits at the top of the page: go there after the
  // paint (render() is async, and a same-page render now keeps the
  // scroll place instead of jumping to the top on its own).
  app.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => { setEditing(b.dataset.edit); render().then(() => window.scrollTo(0, 0)); }));
  app.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
    // Deleting the row open in the edit form ends the edit: the form
    // falls back to "Add a transaction", and its next submit must add.
    if (getEditing() === b.dataset.del) setEditing(null);
    deleteTransaction(b.dataset.del); toast('Transaction deleted'); render();
  }));
  const exp = document.getElementById('tx-export');
  if (exp) exp.addEventListener('click', () => exportCsv(toast));
  const imp = document.getElementById('tx-import');
  if (imp) imp.addEventListener('change', () => { if (imp.files[0]) importCsv(imp.files[0], render, toast); });
}

// ---------- CSV export / import ----------
function exportCsv(toast) {
  const rows = [['date', 'description', 'category', 'amount', 'account']];
  for (const t of getState().transactions) {
    rows.push([t.date, `"${t.desc.replace(/"/g, '""')}"`, t.category, t.amount.toFixed(2), t.account]);
  }
  const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'hearthledger-transactions.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  toast(`CSV exported — ${getState().transactions.length} rows`);
}

function importCsv(file, render, toast) {
  file.text().then((text) => {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    // Category/account may be the id (the site's export) or the label
    // a spreadsheet shows ("Groceries", "Joint checking"): resolve
    // both, case-insensitively, to the id the ledger stores.
    const catMap = new Map(getState().categories.flatMap((c) => [[c.id, c.id], [c.label.toLowerCase(), c.id]]));
    const acctMap = new Map(getState().accounts.flatMap((a) => [[a.id, a.id], [a.label.toLowerCase(), a.id]]));
    // A row already in the ledger is a duplicate (the site's own
    // export must not double every figure). Unknown
    // category/account, $0 rows, impossible dates and
    // category-missigned amounts are invalid.
    const seen = new Set(getState().transactions.map((t) => `${t.date}|${t.desc}|${t.category}|${t.amount}|${t.account}`));
    // Valid rows are collected and added in one batch at the end
    // (addTransactions: one sort, one save) instead of one ledger
    // write per row.
    const batch = [];
    let added = 0, dupes = 0, invalid = 0;
    // Skip line 1 only if it is a header (a headerless export starts
    // with a real date). Sniff ;/tab delimiters from line 1 (quoted
    // fields stripped; 4+ separators to switch).
    const bare = (lines[0] || '').replace(/"([^"]|"")*"/g, '');
    const delim = [';', '\t'].find((d) => bare.split(d).length > 4) || ',';
    const splitRe = new RegExp('("([^"]|"")*"|[^' + delim + ']*)', 'g');
    const firstField = ((lines[0] || '').match(splitRe) || [''])[0].replace(/^"|"$/g, '').trim();
    // 2026/11/10 normalizes to ISO; 10/11/2026 stays rejected (the
    // day/month readings disagree).
    const normDate = (s) => (/^\d{4}\/\d{2}\/\d{2}$/.test(s) ? s.replace(/\//g, '-') : s);
    const dataLines = isRealDate(normDate(firstField)) ? lines : lines.slice(1);
    for (const line of dataLines) {
      const parts = line.match(splitRe).filter((p) => p !== '');
      if (parts.length < 5) { invalid += 1; continue; }
      const clean = (s) => s.replace(/^"|"$/g, '').replace(/""/g, '"').trim();
      const date = normDate(clean(parts[0])), desc = clean(parts[1]);
      const catRaw = clean(parts[2]);
      const category = catMap.get(catRaw) || catMap.get(catRaw.toLowerCase());
      // Amounts arrive as "-1,234.56", "-$45.67", "(45.00)" or
      // "45.00-" (the last two are accounting negatives): strip the
      // currency sign/separators, read those as money out. With a
      // non-comma delimiter a comma is the decimal mark ("-45,50");
      // the last separator decides, so "1,234.56" still parses US.
      let rawAmt = clean(parts[3]).replace(/[$\s]/g, '');
      if (delim === ',') rawAmt = rawAmt.replace(/,/g, '');
      else if (rawAmt.includes(',')) rawAmt = rawAmt.lastIndexOf(',') > rawAmt.lastIndexOf('.') ? rawAmt.replace(/\./g, '').replace(',', '.') : rawAmt.replace(/,/g, '');
      let amount;
      if (/^\(.*\)$/.test(rawAmt)) amount = -Math.abs(Number(rawAmt.slice(1, -1)));
      else if (rawAmt.endsWith('-')) amount = -Math.abs(Number(rawAmt.slice(0, -1)));
      else amount = Number(rawAmt);
      // Exact cents, so a 3-decimal bank amount round-trips as one row.
      amount = cents(amount);
      const acctRaw = clean(parts[4]);
      const account = acctMap.get(acctRaw) || acctMap.get(acctRaw.toLowerCase());
      const signOk = category === 'income' ? amount > 0 : category === 'transfer' ? amount !== 0 : amount < 0;
      if (!isRealDate(date) || !desc || !isFinite(amount) || !signOk || !category || !account) { invalid += 1; continue; }
      const key = `${date}|${desc}|${category}|${amount}|${account}`;
      if (seen.has(key)) { dupes += 1; continue; }
      seen.add(key);
      batch.push({ id: nextId('tx'), date, desc, category, amount, account });
      added += 1;
    }
    if (batch.length) addTransactions(batch);
    const notes = [];
    if (dupes) notes.push(`${dupes} duplicate${dupes === 1 ? '' : 's'} skipped`);
    if (invalid) notes.push(`${invalid} invalid row${invalid === 1 ? '' : 's'} skipped`);
    toast(added ? `Imported ${added} transaction${added === 1 ? '' : 's'}${notes.length ? ` · ${notes.join(' · ')}` : ''}` : (notes.length ? `Nothing imported · ${notes.join(' · ')}` : 'No valid rows found in that CSV'));
    render();
  }).catch(() => toast('Could not read that file'));
}
