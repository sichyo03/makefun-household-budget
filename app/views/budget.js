// Budget planner: per-category monthly limits with even-pace markers,
// overspend projections and alerts. Limits are editable in place. The
// per-category spend helper lives here — its only consumer — so it
// stays out of the first load. Spending categories themselves are
// managed here too (add, rename, recolour, delete): the planner is
// where a household thinks in categories, and a fixed list would
// force pets, travel or debt payments into the wrong bucket.
import { TODAY } from '../seed.js';
import { cents, esc, fmt, fmt0, monthLabel, pct } from '../format.js';
import { addCategory, deleteCategory, getState, setBudget, updateCategory } from '../store.js';
import { categoryOf, monthTotals, monthTransactions } from '../stats.js';
import { budgetBar } from '../charts.js';
import { daysInMonth, getEditingCategory, kpiCard, monthPhase, paceFrac, setEditingCategory } from './shared.js';

// Income, savings and transfers are structural — the ledger reads
// them by id and direction — so only spending categories are managed.
const STRUCT = ['income', 'savings', 'transfer'];
const PALETTE = ['#0e6b5c', '#e8a13d', '#3e6fa3', '#7a5c9e', '#c0453e', '#2e8b7a', '#e07a5f', '#577590', '#90a955', '#b56576', '#8a6d3b', '#4a7c59'];

function spendingCats(state) {
  return state.categories.filter((c) => !STRUCT.includes(c.id));
}

function categoryIdFor(state, label) {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'category';
  let id = base, n = 2;
  while (state.categories.some((c) => c.id === id)) id = `${base}-${n++}`;
  return id;
}

function spentInCategory(month, category) {
  return monthTransactions(month)
    .filter((t) => t.category === category && t.amount < 0)
    .reduce((s, t) => s + (-t.amount), 0);
}

export function budgetView() {
  const state = getState(), month = state.month;
  const t = monthTotals(month);
  const pace = paceFrac(month);
  const budgeted = Object.keys(state.budgets);
  const totalBudget = budgeted.reduce((s, c) => s + state.budgets[c], 0);
  const totalSpent = budgeted.reduce((s, c) => s + spentInCategory(month, c), 0);
  // Income left after the plan and the savings sweep. Negative means
  // the plan itself exceeds income — a shortfall, not "-$X unallocated".
  const unalloc = t.income - totalBudget - t.saved;

  let alerts = '';
  const rows = budgeted.map((category) => {
    const limit = state.budgets[category], used = spentInCategory(month, category);
    // A $0 limit with any spend is over budget, not "on track" (frac 2
    // also sorts it to the top, like the most-over category it is).
    const frac = limit > 0 ? used / limit : (used > 0 ? 2 : 0);
    // Pace projection only makes sense for day-to-day categories. A
    // category whose month is entirely recurring charges (rent,
    // subscriptions, utilities) is already fully posted — projecting it
    // linearly would invent spending that cannot happen.
    const catTxs = monthTransactions(month).filter((t) => t.category === category && t.amount < 0);
    const fixed = catTxs.length > 0 && catTxs.every((t) => t.recurring);
    const projected = pace && !fixed ? used / pace : used;
    let status;
    if (frac > 1) {
      status = `<span class="chip red">over by ${fmt0(used - limit)}</span>`;
      alerts += `<div class="alert bad"><span class="alert-ic">&#9888;</span><div><b>${esc(categoryOf(category).label)}</b> is ${fmt0(used - limit)} over its ${fmt0(limit)} budget.</div></div>`;
    } else if (pace && projected > limit && frac >= 0.5) {
      status = '<span class="chip amber">on pace to overspend</span>';
      alerts += `<div class="alert warn"><span class="alert-ic">&#9673;</span><div><b>${esc(categoryOf(category).label)}</b> at this pace ends near ${fmt0(projected)} vs a ${fmt0(limit)} budget.</div></div>`;
    } else if (!fixed && frac >= 0.8) status = '<span class="chip amber">80%+ used</span>';
    else status = '<span class="chip">on track</span>';
    return { category, limit, used, frac, status };
  }).sort((a, b) => b.frac - a.frac);

  let html = `<div class="grid kpis">
    ${kpiCard('Planned spending', fmt0(totalBudget), `${budgeted.length} budgeted categories`)}
    ${kpiCard('Spent so far', fmt0(totalSpent), totalBudget ? `${pct(totalSpent / totalBudget)} of plan` : totalSpent ? 'over a $0 plan' : 'no plan set')}
    ${kpiCard('Income', fmt0(t.income), t.saved > 0 ? `${fmt0(t.saved)} to savings &middot; ${unalloc >= 0 ? `${fmt0(unalloc)} unallocated` : `${fmt0(-unalloc)} shortfall`}` : t.income - totalBudget >= 0 ? `Planned surplus ${fmt0(t.income - totalBudget)}` : `Planned shortfall ${fmt0(totalBudget - t.income)}`)}
    ${kpiCard('Month progress', pace ? pct(pace) : monthPhase(month) === 'future' ? '0%' : '100%', pace ? `Day ${Number(TODAY.slice(8, 10))} of ${daysInMonth(month)}` : monthPhase(month) === 'future' ? `${monthLabel(month)} not started` : `${monthLabel(month)} closed`)}
  </div>`;
  if (alerts) html += `<div class="section-gap">${alerts}</div>`;
  html += `<section class="card section-gap"><div class="card-head"><h2>Category budgets — ${monthLabel(month)}</h2>
    <span class="card-sub head-note">The tick on each bar is even pace for today. Edit a limit and it saves instantly.</span></div>
    <table><thead><tr><th>Category</th><th class="col-progress">Progress</th><th class="num">Spent</th><th class="num">Limit</th><th class="num">Left</th><th>Status</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><span class="cat-dot" style="background:${categoryOf(r.category).color}"></span><b>${esc(categoryOf(r.category).label)}</b></td>
      <td>${budgetBar(r.used, r.limit, pace)}</td>
      <td class="num">${fmt(r.used)}</td>
      <td class="num"><input class="budget-input" data-cat="${r.category}" type="number" min="0" step="10" value="${r.limit}" aria-label="Budget limit for ${esc(categoryOf(r.category).label)}"></td>
      <td class="num ${r.limit - r.used < 0 ? 'neg' : ''}">${fmt(r.limit - r.used)}</td>
      <td>${r.status}</td></tr>`).join('')}
    </tbody></table>
    <p class="empty-note">Unspent budget does not roll over automatically — the household sweeps leftovers into the emergency fund on the 24th (see Transactions &rarr; Savings transfer).</p></section>`;

  const cats = spendingCats(state);
  const editingCatId = getEditingCategory();
  const editingCat = editingCatId ? cats.find((c) => c.id === editingCatId) : null;
  const usedColors = new Set(state.categories.map((c) => c.color));
  const cf = editingCat || { label: '', color: PALETTE.find((c) => !usedColors.has(c)) || '#999999' };
  const cfLimit = editingCat ? (state.budgets[editingCat.id] ?? 0) : '';
  html += `<section class="card section-gap"><div class="card-head"><h2>Categories</h2>
    <span class="card-sub head-note">Your own spending categories — they appear in the ledger, bills and charts.</span></div>
    <table><thead><tr><th>Category</th><th class="num">Limit</th><th class="num">Transactions</th><th class="num">Action</th></tr></thead><tbody>
    ${cats.map((c) => `<tr><td><span class="cat-dot" style="background:${c.color}"></span><b>${esc(c.label)}</b></td>
      <td class="num">${fmt0(state.budgets[c.id] ?? 0)}</td>
      <td class="num">${state.transactions.filter((t) => t.category === c.id).length}</td>
      <td class="num"><span class="row-actions"><button class="btn small ghost" type="button" data-edit-cat="${c.id}" title="Edit this category">Edit</button><button class="btn small ghost" type="button" data-del-cat="${c.id}" title="Delete this category">Delete</button></span></td></tr>`).join('')}
    </tbody></table>
    <form id="cat-form"><div class="form-grid">
    <label class="field">Name<input type="text" name="label" value="${esc(cf.label)}" placeholder="e.g. Pets" required></label>
    <label class="field">Monthly limit (USD)<input type="number" name="limit" min="0" step="10" value="${cfLimit}" placeholder="0" required></label>
    <label class="field">Colour<input type="color" name="color" value="${cf.color}"></label>
    </div><div class="form-actions"><button class="btn primary" type="submit">${editingCat ? 'Save category' : 'Add category'}</button>
    ${editingCat ? '<button class="btn ghost" type="button" id="cat-cancel">Cancel edit</button>' : ''}
    </div></form>
    <p class="empty-note">Income, savings transfers and transfers are fixed — the ledger reads them by direction. A category with transactions or bills on it cannot be deleted; move those rows first.</p></section>`;
  return html;
}

export function bindBudget({ render, toast }) {
  document.querySelectorAll('.budget-input').forEach((input) => {
    input.addEventListener('change', () => {
      // Clearing the field is not a $0 budget: an empty, unreadable or
      // negative value leaves the limit unchanged (the re-render
      // restores it) instead of silently zeroing the category's plan.
      const v = cents(Number(input.value));
      if (input.value.trim() === '' || !isFinite(v) || v < 0) { toast('Enter a limit — left unchanged'); render(); return; }
      setBudget(input.dataset.cat, v);
      toast('Budget updated');
      render();
    });
  });
  document.querySelectorAll('[data-edit-cat]').forEach((b) => b.addEventListener('click', () => {
    setEditingCategory(b.dataset.editCat);
    // render() is async: scroll only after the paint, into the form
    // that paint created (same discipline as the Bills form).
    render().then(() => document.getElementById('cat-form')?.scrollIntoView({ block: 'center' }));
  }));
  document.querySelectorAll('[data-del-cat]').forEach((b) => b.addEventListener('click', () => {
    const state = getState(), id = b.dataset.delCat;
    // No ledger row or bill may be left naming a vanished category,
    // and the household needs at least one place to put spending.
    const txCount = state.transactions.filter((t) => t.category === id).length;
    if (txCount) { toast(`That category has ${txCount} transaction${txCount === 1 ? '' : 's'} — recategorize or delete them first`); return; }
    const billCount = state.bills.filter((x) => x.category === id).length;
    if (billCount) { toast(`That category has ${billCount} bill${billCount === 1 ? '' : 's'} — move or delete them first`); return; }
    if (spendingCats(state).length <= 1) { toast('Keep at least one spending category'); return; }
    if (getEditingCategory() === id) setEditingCategory(null);
    deleteCategory(id); toast('Category deleted'); render();
  }));
  const cancel = document.getElementById('cat-cancel');
  if (cancel) cancel.addEventListener('click', () => { setEditingCategory(null); render(); });
  const form = document.getElementById('cat-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const label = String(fd.get('label')).trim();
      if (!label) { toast('Give the category a name'); return; }
      const limitRaw = String(fd.get('limit')).trim();
      const limit = cents(Number(limitRaw));
      if (limitRaw === '' || !isFinite(limit) || limit < 0) { toast('Enter a limit — $0 or more'); return; }
      const color = /^#[0-9a-fA-F]{6}$/.test(String(fd.get('color'))) ? String(fd.get('color')) : '#999999';
      const state = getState();
      const editingId = getEditingCategory();
      const editing = editingId ? state.categories.find((x) => x.id === editingId) : null;
      // Two categories with one name would be indistinguishable in
      // every select, so a duplicate name is refused (the category
      // being edited may keep its own name).
      if (state.categories.some((c) => c.id !== (editing?.id || '') && c.label.trim().toLowerCase() === label.toLowerCase())) { toast('A category with that name already exists'); return; }
      // The category being edited can be deleted while the form is
      // open: the form then reads "Add category", so submit adds.
      if (editing) { updateCategory(editing.id, { label, color }); setBudget(editing.id, limit); setEditingCategory(null); toast('Category updated'); }
      else { const id = categoryIdFor(state, label); addCategory({ id, label, color }); setBudget(id, limit); setEditingCategory(null); toast('Category added'); }
      render();
    });
  }
}
