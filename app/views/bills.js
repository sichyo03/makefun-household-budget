// Bills & calendar: every due date on one month calendar (autopay,
// manual, paid, overdue) plus a bills table with mark-paid toggles and
// add/edit/delete controls — a mistaken bill must be correctable in
// place, like a transaction, budget limit or goal, not only by a full
// demo reset. Editing a bill changes its definition (name, due day,
// typical amount, account, category, flags); charges already in the
// ledger stay, and paid marks are kept per bill id and month.
import { TODAY } from '../seed.js';
import { cents, esc, fmt, fmt0, monthLabel, shortMonth } from '../format.js';
import { addBill, deleteBill, getState, nextId, toggleBillPaid, updateBill } from '../store.js';
import { accountOf, billsForMonth } from '../stats.js';
import { daysInMonth, getEditingBill, kpiCard, setEditingBill } from './shared.js';

// Which bill the form below is editing lives in shared.js, so the
// footer reset can close the form too (see shared.js).

// Bills match expense charges in the ledger, so only spending
// categories are offered — income, savings and transfers never bill.

export function billsView() {
  const state = getState(), month = state.month;
  const billCats = state.categories.filter((c) => !['income', 'savings', 'transfer'].includes(c.id));
  const bills = billsForMonth(month);
  const total = bills.reduce((s, b) => s + b.amount, 0);
  const paidTotal = bills.filter((b) => b.paid).reduce((s, b) => s + b.amount, 0);
  const overdueCount = bills.filter((b) => b.overdue).length;
  const [y, m] = month.split('-').map(Number);
  const firstDow = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Mon=0
  const dim = daysInMonth(month);
  const byDay = new Map();
  for (const b of bills) { if (!byDay.has(b.dueDay)) byDay.set(b.dueDay, []); byDay.get(b.dueDay).push(b); }

  let cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="cal-dow">${d}</div>`).join('');
  for (let i = 0; i < firstDow; i++) cells += '<div class="cal-day blank"></div>';
  for (let d = 1; d <= dim; d++) {
    const dateStr = `${month}-${String(d).padStart(2, '0')}`;
    const dayBills = byDay.get(d) || [];
    cells += `<div class="cal-day${dateStr === TODAY ? ' today' : ''}"><span class="dnum">${d}</span>`
      + dayBills.map((b) => `<span class="cal-bill${b.paid ? ' paid' : b.autopay ? ' auto' : ''}" title="${esc(b.name)} — ${fmt(b.amount)}${b.estimated ? ' (est.)' : ''}">${esc(b.name.split(' — ')[0])} ${fmt0(b.amount)}${b.estimated ? ' est.' : ''}</span>`).join('')
      + `</div>`;
  }

  // Bills not due this month (quarterly ones in an off month) still
  // need their Edit/Delete controls: without a row here the definition
  // is unreachable for eight months a year, and adding a quarterly
  // bill in November would toast "added" while showing nothing.
  const dueIds = new Set(bills.map((b) => b.id));
  const offMonth = state.bills.filter((b) => !dueIds.has(b.id));
  const nextDue = (b) => {
    for (let k = 1; k <= 12; k++) {
      const mm = ((m - 1 + k) % 12) + 1, yy = y + Math.floor((m - 1 + k) / 12);
      if (!b.quarterly || [1, 4, 7, 10].includes(mm)) {
        const id = `${yy}-${String(mm).padStart(2, '0')}`;
        return `${id}-${String(Math.min(b.dueDay, daysInMonth(id))).padStart(2, '0')}`;
      }
    }
  };

  const editingBillId = getEditingBill();
  const editing = editingBillId ? state.bills.find((b) => b.id === editingBillId) : null;
  // The add form defaults to Utilities while it exists; a household
  // that deleted it gets its first spending category instead.
  const defaultCat = billCats.some((c) => c.id === 'utilities') ? 'utilities' : billCats[0]?.id;
  const f = editing || { name: '', dueDay: 15, amount: '', account: state.accounts[0]?.id, category: defaultCat, autopay: true, quarterly: false };
  const acctOptions = state.accounts.map((a) => `<option value="${a.id}"${f.account === a.id ? ' selected' : ''}>${esc(a.label)}</option>`).join('');
  const catOptions = billCats.map((c) => `<option value="${c.id}"${f.category === c.id ? ' selected' : ''}>${esc(c.label)}</option>`).join('');

  return `<div class="grid kpis">
    ${kpiCard(`Due in ${shortMonth(month)}`, fmt0(total), `${bills.length} bill${bills.length === 1 ? '' : 's'} &amp; subscriptions`)}
    ${kpiCard('Already paid', fmt0(paidTotal), `${bills.filter((b) => b.paid).length} of ${bills.length} settled`)}
    ${kpiCard('Still to go', fmt0(total - paidTotal), overdueCount ? `${overdueCount} overdue!` : 'Nothing overdue', overdueCount ? 'neg' : '')}
    ${kpiCard('On autopay', String(bills.filter((b) => b.autopay).length), `of ${bills.length} bill${bills.length === 1 ? '' : 's'}`)}
  </div>
  <section class="card section-gap"><div class="card-head"><h2>${monthLabel(month)} calendar</h2><span class="card-sub head-note">Amber = manual, teal = autopay, struck-through = paid.</span></div>
  <div class="cal-grid">${cells}</div></section>
  <section class="card section-gap"><div class="card-head"><h2>All bills — ${monthLabel(month)}</h2></div>
  ${bills.length ? `<table><thead><tr><th>Bill</th><th>Due</th><th>Account</th><th class="num">Amount</th><th>Status</th><th class="num">Action</th></tr></thead><tbody>
  ${bills.map((b) => `<tr><td><b>${esc(b.name)}</b>${b.quarterly ? ' <span class="chip grey">quarterly</span>' : ''}</td><td>${b.date}</td><td>${esc(accountOf(b.account).label)}</td><td class="num">${fmt(b.amount)}${b.estimated ? ' <span class="chip grey">est.</span>' : ''}</td>
    <td>${b.paid ? '<span class="chip">paid</span>' : b.overdue ? '<span class="chip red">overdue</span>' : b.autopay ? '<span class="chip">autopay</span>' : '<span class="chip amber">manual</span>'}</td>
    <td class="num"><span class="row-actions"><button class="btn small" data-bill="${b.id}">${b.paid ? 'Mark unpaid' : 'Mark paid'}</button><button class="btn small ghost" type="button" data-edit-bill="${b.id}" title="Edit this bill">Edit</button><button class="btn small ghost" type="button" data-del-bill="${b.id}" title="Delete this bill">Delete</button></span></td></tr>`).join('')}
  </tbody></table>` : '<p class="empty-note">No bills due this month — add one below and it appears here and on the calendar.</p>'}</section>
  ${offMonth.length ? `<section class="card section-gap"><div class="card-head"><h2>Not due in ${monthLabel(month)}</h2><span class="card-sub head-note">Quarterly bills due in other months — edit or delete them here any time.</span></div>
  <table><thead><tr><th>Bill</th><th>Next due</th><th>Account</th><th class="num">Typical amount</th><th class="num">Action</th></tr></thead><tbody>
  ${offMonth.map((b) => `<tr><td><b>${esc(b.name)}</b>${b.quarterly ? ' <span class="chip grey">quarterly</span>' : ''}</td><td>${nextDue(b)}</td><td>${esc(accountOf(b.account).label)}</td><td class="num">${fmt(b.amount)}</td>
    <td class="num"><span class="row-actions"><button class="btn small ghost" type="button" data-edit-bill="${b.id}" title="Edit this bill">Edit</button><button class="btn small ghost" type="button" data-del-bill="${b.id}" title="Delete this bill">Delete</button></span></td></tr>`).join('')}
  </tbody></table></section>` : ''}
  <section class="card section-gap"><div class="card-head"><h2>${editing ? 'Edit bill' : 'Add a bill'}</h2></div>
    <form id="bill-form"><div class="form-grid">
    <label class="field">Name<input type="text" name="name" value="${esc(f.name)}" placeholder="e.g. Car insurance" required></label>
    <label class="field">Due day<input type="number" name="dueDay" min="1" max="31" step="1" value="${f.dueDay}" required></label>
    <label class="field">Typical amount (USD)<input type="number" name="amount" min="0.01" step="0.01" value="${f.amount}" placeholder="0.00" required></label>
    <label class="field">Account<select name="account">${acctOptions}</select></label>
    <label class="field">Category<select name="category">${catOptions}</select></label>
    <label class="field">Autopay<select name="autopay"><option value="yes"${f.autopay ? ' selected' : ''}>On autopay</option><option value="no"${!f.autopay ? ' selected' : ''}>Manual</option></select></label>
    <label class="field">Repeats<select name="quarterly"><option value="monthly"${!f.quarterly ? ' selected' : ''}>Every month</option><option value="quarterly"${f.quarterly ? ' selected' : ''}>Quarterly (Jan/Apr/Jul/Oct)</option></select></label>
    </div><div class="form-actions"><button class="btn primary" type="submit">${editing ? 'Save bill' : 'Add bill'}</button>
    ${editing ? '<button class="btn ghost" type="button" id="bill-cancel">Cancel edit</button>' : ''}
    </div></form>
    <p class="empty-note">The typical amount is an estimate until the ledger carries that month&rsquo;s charge on the due day — then the bill shows the actual amount. A due day past the end of a shorter month falls on its last day.</p></section>`;
}

export function bindBills({ render, toast }) {
  document.querySelectorAll('[data-bill]').forEach((b) => b.addEventListener('click', () => {
    toggleBillPaid(b.dataset.bill, getState().month);
    toast('Bill status updated'); render();
  }));
  document.querySelectorAll('[data-edit-bill]').forEach((b) => b.addEventListener('click', () => {
    setEditingBill(b.dataset.editBill);
    // render() is async: scroll only after the paint, into the form
    // that paint created (scrolling the old page first, then painting
    // over it, left the open form below the fold).
    render().then(() => document.getElementById('bill-form')?.scrollIntoView({ block: 'center' }));
  }));
  document.querySelectorAll('[data-del-bill]').forEach((b) => b.addEventListener('click', () => {
    // Deleting the bill open in the form ends the edit, so the form
    // cannot outlive its bill.
    if (getEditingBill() === b.dataset.delBill) setEditingBill(null);
    deleteBill(b.dataset.delBill); toast('Bill deleted'); render();
  }));
  const cancel = document.getElementById('bill-cancel');
  if (cancel) cancel.addEventListener('click', () => { setEditingBill(null); render(); });
  const form = document.getElementById('bill-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      // The same refusals as the ledger and goal forms: a blank name,
      // a non-positive amount or a due day that is not a day of the
      // month would leave a bill the calendar cannot place.
      const name = String(fd.get('name')).trim();
      if (!name) { toast('Give the bill a name'); return; }
      const amount = cents(Number(fd.get('amount')));
      if (!isFinite(amount) || amount <= 0) { toast('Amount must be more than $0'); return; }
      const dueDay = Number(fd.get('dueDay'));
      if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) { toast('Due day must be 1–31'); return; }
      const patch = {
        name, dueDay, amount,
        account: String(fd.get('account')), category: String(fd.get('category')),
        autopay: String(fd.get('autopay')) === 'yes',
        quarterly: String(fd.get('quarterly')) === 'quarterly',
      };
      // The bill being edited can be deleted while the form is open:
      // the form then reads "Add a bill", so the submit must add.
      const editingId = getEditingBill();
      const editing = editingId ? getState().bills.find((x) => x.id === editingId) : null;
      if (editing) { updateBill(editing.id, patch); setEditingBill(null); toast('Bill updated'); }
      else { setEditingBill(null); addBill({ id: nextId('b'), ...patch }); toast('Bill added'); }
      render();
    });
  }
}
