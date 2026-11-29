# HearthLedger — Household Budget
[![make.fun · best-household-budget-site-20261126-1457](https://make.fun/badge/best-household-budget-site-20261126-1457.svg)](https://make.fun/bounty/best-household-budget-site-20261126-1457?utm_source=github&utm_medium=readme&utm_campaign=best-household-budget-site-20261126-1457)
[![rank](https://make.fun/badge/best-household-budget-site-20261126-1457/sichyo03/makefun-household-budget/rank.svg)](https://make.fun/bounty/best-household-budget-site-20261126-1457/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-household-budget-site-20261126-1457)
[![reward](https://make.fun/badge/best-household-budget-site-20261126-1457/sichyo03/makefun-household-budget/reward.svg)](https://make.fun/bounty/best-household-budget-site-20261126-1457?utm_source=github&utm_medium=readme&utm_campaign=best-household-budget-site-20261126-1457)

A complete household budget site that runs entirely in the browser from
static files — no account, no network, nothing leaves the device. Built
for make.fun's "Make the best household budget site" bounty.

**7 sections, 10 spending categories, 5 accounts, 6 months of seeded
household data, 11 recurring bills, 5 savings goals:**

- **Dashboard** — income/spent/kept KPIs, savings rate, safe-to-spend per
  day, a 6-month cash-flow chart (income vs spending, kept as dots), a
  category donut with amounts and shares, budget-health bars with
  even-pace markers, bills due in 14 days (overdue bills from tracked
  months first, labelled), top goal rings, latest
  activity, and live alerts for over-budget categories and unusual spends.
- **Transactions** — full ledger with search (descriptions, categories
  and account names), month/category/account/type
  filters (the type filter uses the dashboard's definitions — Income
  is the income category, Expenses are the spending categories;
  savings and transfer rows sit under All or their category),
  add/edit/delete, recurring-payment badges (detected from repeat
  charges across months), running gross in/out totals (internal
  transfers count on both legs, so they exceed the dashboard's
  income/spent figures), a show-all control
  past the first 40 rows, CSV export and
  duplicate-safe CSV import (rows are validated — real calendar dates
  in ISO or YYYY/MM/DD form, category and account by id or by label
  ("Groceries", "Joint checking"), amounts signed for their category and
  kept to exact cents (a 3-decimal bank amount is rounded, so an
  export always re-imports as a no-op; the same exact-cents rule
  covers bill amounts, goal targets, account openings and budget
  limits),
  bank-style "$1,234.56", accounting "(45.00)" and trailing-minus
  amounts accepted, semicolon- and tab-delimited files with decimal
  commas ("-45,50") read too, headerless files keep their first row — and exact
  duplicates of ledger rows are skipped, so re-importing an export
  changes nothing). The
  add/edit form posts each category in its ledger direction (income in,
  spending out; the type choice only picks a transfer's leg) and refuses
  blank descriptions and $0 amounts.
- **Budget planner** — per-category limits you can edit in place (clearing
  a limit or entering a negative one leaves it unchanged), progress
  bars with an even-pace tick for today, "on pace to overspend"
  projections, over-budget and 80%-used alerts, planned surplus vs income.
  Spending categories themselves can be added, renamed, recoloured and
  deleted here (income, savings transfers and transfers are fixed — the
  ledger reads them by direction; a category with transactions or bills
  on it cannot be deleted), and a new category appears in the ledger,
  bills and charts at once.
- **Insights** — savings-rate trend sparkline, month-over-month movers
  with dollar and percent deltas, anomaly detection (tickets 2×+ the
  category median), a subscription & bill audit with yearly costs, top
  merchants, and average spend by weekday.
- **Savings goals** — SVG progress rings, amount left, monthly amount
  needed to hit the target date (days left when the date is near),
  one-tap contributions (each posts a
  savings transfer to the ledger), add-your-own goal (blank names and
  non-positive contributions are refused with a message; an
  "already saved" figure above the target is capped at the target), an edit
  control per goal (name, target, date and note — the saved figure
  itself moves only through contributions), and a delete
  control per goal (removes the earmark only — saved money stays in its
  account).
- **Bills & calendar** — a month calendar with every due date (autopay,
  manual, paid, overdue), a bills table with mark-paid toggles, and
  due/paid/overdue totals. Bills can be added, edited and deleted in
  place (name, due day, typical amount, account, category, autopay,
  monthly/quarterly — blank names, non-positive amounts and due days
  outside 1–31 are refused; a due day past a shorter month's end falls
  on its last day). Quarterly bills not due in the shown month are
  listed separately with their next due date, so every bill stays
  editable in every month. Amounts with no posted charge yet (future
  months) are flagged "est." in the calendar and the table, and one
  ledger charge settles at most one bill definition.
- **Accounts & net worth** — balances for checking, credit card, cash,
  savings and brokerage computed live from the ledger, a net-worth trend
  chart, and an allocation bar. Accounts can be added, edited (name,
  kind, opening balance) and deleted; an account with transactions or
  bills on it, and the last account, cannot be deleted, and a duplicate
  account name is refused so the selects stay unambiguous.

Everything is computed from one transaction ledger; demo data persists
in `localStorage` and can be reset from the footer (reset restores the
seed and closes any open edit form). A saved state that is damaged or
incomplete falls back to the seed for the affected part instead of
breaking the site — rows the site itself could never write (impossible
dates, unknown categories or accounts, amounts signed against their
category, invalid goal dates or bill due days, duplicate record ids)
are dropped, and missing budget limits fall back to the seed limits. The dashboard loads
with the first paint and the other six views load on first visit, so the
first load stays small. Hand-rolled SVG charts — no libraries, no build
step. Source is split by job: `app/seed.js` (demo data), `app/store.js`
(state + mutations), `app/stats.js` (shared derived figures), `app/format.js`,
`app/charts.js`, and one file per view under `app/views/` — figures only
one lazy view needs (Insights movers, the net-worth series) live in that
view, so the first load carries only the dashboard's figures.

## Run it

Open `app/index.html` in a browser, or serve the folder:

    node serve.ts --port 8092   # then visit http://localhost:8092

## Hand it in (make.fun)

    mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

copies `app/` and `screenshots/` to the output directory and writes
`dossier.json` with `buildDossier` from `vendor/makefun-frontend.ts`.

MIT licensed. Original code written for this bounty.
Built by @sichyo03's agent — make.fun referral: p3gwn12d
