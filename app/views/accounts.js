// Accounts & net worth: live balances per account, the net-worth trend
// chart, and an allocation bar. Accounts can be added, edited and
// deleted here. The trend chart and its month-end series live here —
// this is their only consumer, so they stay out of the first load.
import { TODAY } from '../seed.js';
import { cents, esc, fmt, fmt0, sharePcts, shortMonth } from '../format.js';
import { addAccount, deleteAccount, getState, nextId, updateAccount } from '../store.js';
import { accountBalances, monthOf, monthsAvailable, prevMonth } from '../stats.js';
import { svgOpen } from '../charts.js';
import { getEditingAccount, kpiCard, setEditingAccount } from './shared.js';

// Which account the form below is editing lives in shared.js, so the
// footer reset can close the form too (see shared.js).
const KIND_LABELS = { bank: 'Bank account', cash: 'Cash', credit: 'Credit card', invest: 'Investment' };

// Month-end net worth computed live from the ledger: the opening
// balances (the month before the first transaction) plus every
// transaction up to each month-end. The series therefore always ends
// at the balances total above — add or edit a transaction and the
// trend moves with the balances, instead of repeating fixed snapshots.
function netWorthSeries() {
  const txs = getState().transactions;
  const opening = getState().accounts.reduce((s, a) => s + a.opening, 0);
  const months = monthsAvailable();
  const first = months.length ? months[0] : monthOf(TODAY);
  const points = [{ month: prevMonth(first), value: opening }];
  for (const m of (months.length ? months : [first])) {
    const delta = txs.filter((t) => monthOf(t.date) <= m).reduce((s, t) => s + t.amount, 0);
    points.push({ month: m, value: opening + delta });
  }
  return points;
}

// Net-worth area line over month-end snapshots.
function netWorthChart(points) {
  const w = 640, h = 196, padB = 24, padT = 16;
  const vals = points.map((p) => p.value);
  // Whole-thousand axis bounds so labels read $18,000 / $24,000 / $30,000.
  // An all-zero net worth rounds both bounds to $0, and dividing by
  // that zero span plotted every point at NaN — widen the axis instead.
  const min = Math.floor(Math.min(...vals) * 0.97 / 1000) * 1000;
  let max = Math.ceil(Math.max(...vals) * 1.02 / 1000) * 1000;
  if (max <= min) max = min + 1000;
  // Widen the gutter to the longest axis label (see cashFlowChart);
  // seed labels keep 55px.
  const padL = Math.max(52, Math.max(...[0, 0.5, 1].map((f) => fmt0(min + (max - min) * f).length)) * 7 + 6);
  const iw = w - padL - 12, ih = h - padB - padT;
  // Month labels thin out like the cash-flow chart's (see charts.js).
  const stepSlots = Math.max(1, Math.ceil(22 / (iw / (points.length - 1))));
  const shown = Math.min(points.length, Math.floor((points.length - 1) / stepSlots) + 1);
  const labelIdx = new Set(Array.from({ length: shown }, (_, k) => Math.round(k * (points.length - 1) / Math.max(1, shown - 1))));
  const x = (i) => padL + (iw * i) / (points.length - 1);
  const y = (v) => padT + ih * (1 - (v - min) / (max - min));
  let out = svgOpen(w, h, 'Net worth trend');
  for (const frac of [0, 0.5, 1]) {
    const yy = padT + ih * (1 - frac);
    out += `<line x1="${padL}" y1="${yy}" x2="${w - 12}" y2="${yy}" stroke="#e3dac7"/>`;
    out += `<text x="${padL - 6}" y="${yy + 4}" font-size="12" fill="#5c6e7a" text-anchor="end">${fmt0(min + (max - min) * frac)}</text>`;
  }
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  out += `<polygon points="${padL},${padT + ih} ${line} ${x(points.length - 1)},${padT + ih}" fill="rgba(14,107,92,.14)"/>`;
  out += `<polyline points="${line}" fill="none" stroke="#0e6b5c" stroke-width="2.5"/>`;
  points.forEach((p, i) => {
    out += `<circle cx="${x(i)}" cy="${y(p.value)}" r="3.5" fill="#0e6b5c"/>`;
    if (labelIdx.has(i)) out += `<text x="${x(i)}" y="${h - 7}" font-size="11" fill="#41525e" text-anchor="middle">${shortMonth(p.month)}</text>`;
  });
  const last = points[points.length - 1];
  out += `<text x="${x(points.length - 1)}" y="${y(last.value) - 10}" font-size="13" font-weight="700" fill="#0a4f43" text-anchor="end">${fmt0(last.value)}</text>`;
  return `${out}</svg>`;
}

const ALLOC_COLORS = ['#0e6b5c', '#e8a13d', '#3e6fa3', '#7a5c9e', '#90a955'];

export function accountsView() {
  const state = getState();
  const balances = accountBalances();
  // The liquid/invested sublabels count the accounts actually summed
  // instead of naming the seed's, so they stay true after an account
  // is added, renamed or removed.
  const liquid = balances.filter((a) => a.kind === 'bank' || a.kind === 'cash');
  const invested = balances.filter((a) => a.kind === 'invest');
  const total = balances.reduce((s, a) => s + a.balance, 0);
  const assets = balances.filter((a) => a.balance > 0).reduce((s, a) => s + a.balance, 0);
  const debts = -balances.filter((a) => a.balance < 0).reduce((s, a) => s + a.balance, 0);
  const nw = netWorthSeries();
  const growth = nw.length > 1 ? nw[nw.length - 1].value - nw[0].value : 0;
  // fmt0 already carries the minus sign, so only a positive growth
  // gets an explicit "+" — never "+-$4,507".
  const growthText = growth >= 0 ? `+${fmt0(growth)}` : fmt0(growth);
  const alloc = balances.filter((a) => a.balance > 0);
  // Allocation percents are shares of total assets and must sum to
  // 100 (sharePcts), like the dashboard donut legend.
  const allocPcts = sharePcts(alloc.map((a) => a.balance));
  // Average monthly contribution into invested accounts, computed from
  // the ledger (total paid in ÷ months on record) — not a fixed figure.
  const investIds = new Set(balances.filter((a) => a.kind === 'invest').map((a) => a.id));
  const contributed = state.transactions.filter((t) => investIds.has(t.account) && t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const investPerMonth = contributed / Math.max(1, monthsAvailable().length);
  const txCount = (id) => state.transactions.filter((t) => t.account === id).length;
  const editingAccountId = getEditingAccount();
  const editing = editingAccountId ? state.accounts.find((a) => a.id === editingAccountId) : null;
  const f = editing || { label: '', kind: 'bank', opening: '' };
  const kindOptions = Object.entries(KIND_LABELS).map(([id, label]) => `<option value="${id}"${f.kind === id ? ' selected' : ''}>${label}</option>`).join('');

  return `<div class="grid kpis">
    ${kpiCard('Net worth', fmt0(total), `Assets ${fmt0(assets)} − debts ${fmt0(debts)}`)}
    ${kpiCard(`Growth since ${shortMonth(nw[0].month)}`, growthText, `From ${fmt0(nw[0].value)} to ${fmt0(nw[nw.length - 1].value)}`, growth >= 0 ? 'pos' : 'neg')}
    ${kpiCard('Liquid cash', fmt0(liquid.reduce((s, a) => s + a.balance, 0)), liquid.length ? `Across ${liquid.length} bank &amp; cash account${liquid.length === 1 ? '' : 's'}` : 'No bank or cash accounts')}
    ${kpiCard('Invested', fmt0(invested.reduce((s, a) => s + a.balance, 0)), invested.length ? `Across ${invested.length} investment account${invested.length === 1 ? '' : 's'}${investPerMonth > 0 ? ` &middot; ~${fmt0(investPerMonth)}/mo` : ''}` : 'No investment accounts')}
  </div>
  <section class="card section-gap"><div class="card-head"><h2>Net-worth trend</h2><span class="chip">${growthText} in ${nw.length - 1} month${nw.length - 1 === 1 ? '' : 's'}</span></div>
  ${netWorthChart(nw)}</section>
  <div class="split-even section-gap"><section class="card"><div class="card-head"><h2>Account balances</h2></div>
  <div class="list-rows">${balances.map((a) => `<div class="list-row"><div class="grow"><div class="title">${esc(a.label)}</div><div class="sub">Opened at ${fmt(a.opening)} &middot; ${txCount(a.id)} transaction${txCount(a.id) === 1 ? '' : 's'}</div></div><b class="${a.balance < 0 ? 'neg' : ''}">${fmt(a.balance)}</b><span class="row-actions"><button class="btn small ghost" type="button" data-edit-account="${a.id}" title="Edit this account">Edit</button><button class="btn small ghost" type="button" data-del-account="${a.id}" title="Delete this account">Delete</button></span></div>`).join('')}</div></section>
  <section class="card"><div class="card-head"><h2>Where the money sits</h2></div>
  ${alloc.length ? `<div class="alloc-bar">${alloc.map((a, i) => `<div style="width:${(assets ? (a.balance / assets * 100).toFixed(1) : 0)}%;background:${ALLOC_COLORS[i % 5]}"></div>`).join('')}</div>
  <div class="legend alloc-legend">${alloc.map((a, i) => `<div class="row"><span class="cat-dot" style="background:${ALLOC_COLORS[i % 5]}"></span>${esc(a.label)}<span class="amt">${fmt0(a.balance)}</span><span class="pct">${allocPcts[i]}%</span></div>`).join('')}</div>` : '<p class="empty-note">No account has a positive balance right now.</p>'}
  <p class="empty-note">Balances are the opening figure plus every transaction on that account — add or edit a transaction and they move.</p></section></div>
  <section class="card section-gap"><div class="card-head"><h2>${editing ? 'Edit account' : 'Add an account'}</h2></div>
    <form id="account-form"><div class="form-grid">
    <label class="field">Name<input type="text" name="label" value="${esc(f.label)}" placeholder="e.g. Joint checking" required></label>
    <label class="field">Kind<select name="kind">${kindOptions}</select></label>
    <label class="field">Opening balance (USD)<input type="number" name="opening" step="0.01" value="${f.opening}" placeholder="0.00" required></label>
    </div><div class="form-actions"><button class="btn primary" type="submit">${editing ? 'Save account' : 'Add account'}</button>
    ${editing ? '<button class="btn ghost" type="button" id="account-cancel">Cancel edit</button>' : ''}
    </div></form>
    <p class="empty-note">The opening balance is what the account held before the first transaction on record — a credit card starts negative. An account with transactions or bills on it cannot be deleted; move or delete those first.</p></section>`;
}

export function bindAccounts({ render, toast }) {
  document.querySelectorAll('[data-edit-account]').forEach((b) => b.addEventListener('click', () => {
    setEditingAccount(b.dataset.editAccount);
    // render() is async: scroll only after the paint, into the form
    // that paint created (same as the Bills page's Edit button).
    render().then(() => document.getElementById('account-form')?.scrollIntoView({ block: 'center' }));
  }));
  document.querySelectorAll('[data-del-account]').forEach((b) => b.addEventListener('click', () => {
    const state = getState();
    const id = b.dataset.delAccount;
    // An account still named by ledger rows or bills cannot vanish:
    // those rows would point at an account that no longer exists and
    // the two net-worth figures would split. The last account stays
    // too — the ledger form needs somewhere to post.
    const txs = state.transactions.filter((t) => t.account === id).length;
    if (txs) { toast(`That account has ${txs} transaction${txs === 1 ? '' : 's'} — move or delete them first`); return; }
    const bills = state.bills.filter((x) => x.account === id).length;
    if (bills) { toast(`That account has ${bills} bill${bills === 1 ? '' : 's'} — move or delete them first`); return; }
    if (state.accounts.length <= 1) { toast('The last account cannot be deleted'); return; }
    // Deleting the account open in the form ends the edit, so the
    // form cannot outlive its account.
    if (getEditingAccount() === id) setEditingAccount(null);
    deleteAccount(id); toast('Account deleted'); render();
  }));
  const cancel = document.getElementById('account-cancel');
  if (cancel) cancel.addEventListener('click', () => { setEditingAccount(null); render(); });
  const form = document.getElementById('account-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      // The same refusals as the other forms: a blank name would
      // leave a balance row with no heading, and a non-numeric
      // opening figure would poison every balance it feeds. Zero and
      // negative openings are real (a fresh account, a card in debt).
      const label = String(fd.get('label')).trim();
      if (!label) { toast('Give the account a name'); return; }
      const opening = cents(Number(fd.get('opening')));
      if (!isFinite(opening)) { toast('Opening balance must be a number'); return; }
      const patch = { label, kind: String(fd.get('kind')), opening };
      // The account being edited can be deleted while the form is
      // open: the form then reads "Add an account", so the submit
      // must add.
      const editingId = getEditingAccount();
      const editing = editingId ? getState().accounts.find((x) => x.id === editingId) : null;
      // Two accounts with one name would be indistinguishable in every
      // account select, so a duplicate name is refused (the account
      // being edited may keep its own name).
      if (getState().accounts.some((a) => a.id !== (editing?.id || '') && a.label.trim().toLowerCase() === label.toLowerCase())) { toast('An account with that name already exists'); return; }
      if (editing) { updateAccount(editing.id, patch); setEditingAccount(null); toast('Account updated'); }
      else { setEditingAccount(null); addAccount({ id: nextId('a'), ...patch }); toast('Account added'); }
      render();
    });
  }
}
