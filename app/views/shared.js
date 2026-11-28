// Small building blocks shared by the view modules: KPI cards, ledger
// rows, month-pace helpers, and the transactions page's filter/editing
// state (kept here so main.js can reset it without loading the view).
import { TODAY } from '../seed.js';
import { esc, fmt } from '../format.js';
import { accountOf, categoryOf, isRecurringTx } from '../stats.js';

export function kpiCard(label, value, sub, cls = '') {
  return `<div class="card kpi"><div class="kpi-label">${esc(label)}</div>
    <div class="kpi-value ${cls}">${value}</div>
    <div class="kpi-sub">${sub}</div></div>`;
}

export function txRow(t, { actions = false } = {}) {
  const cat = categoryOf(t.category);
  const rec = isRecurringTx(t) ? ' <span class="chip grey" title="Recurring payment">recurring</span>' : '';
  const act = actions
    ? `<td class="num"><span class="row-actions"><button class="icon-btn" data-edit="${t.id}" title="Edit" aria-label="Edit transaction">&#9998;</button><button class="icon-btn" data-del="${t.id}" title="Delete" aria-label="Delete transaction">&#10005;</button></span></td>` : '';
  return `<tr><td><div class="tx-desc">${esc(t.desc)}${rec}</div>
    <div class="tx-meta">${t.date} &middot; ${esc(accountOf(t.account).label)}</div></td>
    <td><span class="cat-dot" style="background:${cat.color}"></span>${esc(cat.label)}</td>
    <td class="num ${t.amount >= 0 ? 'pos' : ''}">${fmt(t.amount)}</td>${act}</tr>`;
}

export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

// How far through the current month "today" sits (null for closed months).
export function paceFrac(month) {
  if (month !== TODAY.slice(0, 7)) return null;
  return Number(TODAY.slice(8, 10)) / daysInMonth(month);
}

// A month with no pace is either finished or not yet begun — the labels
// must say which (a December transaction makes December selectable, and
// it is not "closed").
export function monthPhase(month) {
  const cur = TODAY.slice(0, 7);
  return month === cur ? 'current' : month < cur ? 'past' : 'future';
}

// Transactions page state: active filters, the ledger's "Show all"
// flag (40 rows at a time unless set; reset clears it), + editing row.
export const txFilter = { q: '', category: 'all', account: 'all', type: 'all', month: 'all', showAll: false };
let editingId = null;
export function setEditing(id) { editingId = id; }
export function getEditing() { return editingId; }

// Which bill / goal the Bills and Goals forms are editing. Kept here
// with the ledger's edit state so main.js can clear all three on
// "Reset demo data" without importing the lazy views (which would
// pull them into the first load). A stale id after a delete simply
// renders as "not editing".
let editingBillId = null;
export function setEditingBill(id) { editingBillId = id; }
export function getEditingBill() { return editingBillId; }
let editingGoalId = null;
export function setEditingGoal(id) { editingGoalId = id; }
export function getEditingGoal() { return editingGoalId; }
let editingAccountId = null;
export function setEditingAccount(id) { editingAccountId = id; }
export function getEditingAccount() { return editingAccountId; }
let editingCategoryId = null;
export function setEditingCategory(id) { editingCategoryId = id; }
export function getEditingCategory() { return editingCategoryId; }
