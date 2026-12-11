# Planning engine — `src/features/planning/`

The domain logic of the Planning model (bills, goals, income, set-asides): pay periods, the
funding engine, the money actions and the pure view models the Planning, Wallets and Upcoming
screens read. Working docs: `working.local/planning-model/` (02 domain model, 03 set-asides and
balances, 05 settings, 11 decisions). The planner that turns the plan into stored rows stays in
[planned.md](planned.md); the entities live in [bills.md](bills.md), [goals.md](goals.md) and
[set-asides.md](set-asides.md).

Everything under `data/` is pure and clock-free: `today` is an ISO date passed in.

## Pay periods — `data/payPeriods.ts`

- **Main paycheck** (`mainPaycheckOf`): the stream the settings name
  (`mainIncomeStreamId`) while it is active, else the largest by monthly amount in base. None
  while `incomeVaries` or with no active stream. Streams within 10 % of the largest
  (`NEAR_TIE`) are a near tie settled **without exchange rates**, so a rate move cannot flip the
  pay periods: by native monthly amount when they share a currency, else by position (then id).
- **`PayCalendar`** (`payCalendarOf`): `{kind: 'paycheck', stream, perYear}` or
  `{kind: 'month', perYear: 12}` — calendar months on the 1st when there is no main paycheck.
  A paycheck calendar keeps stepping on the stream's cadence after its `endsOn` (only its
  income stops).
- A **period** runs from a payday to the day before the next (`periodOf`, `periodsBetween`);
  a payday opens its own period. `paydaysIn`, `paydayOnOrBefore`, `paydayAfter` search 400
  days either side.
- `perPaycheck(monthly, cal)` spreads a monthly amount over the calendar's paydays
  (× 12 / perYear). `incomeBetween(income, from, to)` is Σ paydays × amount, honouring
  `endsOn`.
- **Safe-to-spend horizon** (`safeHorizonEnd`, inclusive): until payday = the day before the
  next main payday; with no reliable payday (no income, or income varies) today + 30; end of
  month; or today + N days.

## Bill occurrences — `data/occurrences.ts`

- `stepOccurrence(anchor, bill, n)` — month cadences keep the anchor's day, clamped
  (Jan 31 → Feb 28 → Mar 31); day/week cadences step whole days.
- **The schedule's anchor** is `nextDue`, except for a month cadence whose `nextDue` sits on a
  day a short month clamped it to: then it is the latest earlier payment-row occurrence that
  steps onto `nextDue` exactly (Jan 31 for Feb 28), so March comes back to the 31st. Only
  `nextDue` is stored, so every occurrence helper takes the bill's payment rows
  (`paymentRowsOf`). A `nextDue` moved by hand to another day starts a new anchor; one moved to
  a day the old one also clamps to (Apr 30 after the 31st) keeps the old day.
- `billOccurrences(bill, payments, through)` — from `nextDue`, stopping at `endsOn`; a closed
  bill has none, a one-off at most its `nextDue`. `occurrenceBefore(bill, payments, o)` is the
  one before (status's Behind window). `nthOccurrence(bill, payments, n)` is the Nth, `nextDue`
  being the first (the bill editor's "After N times").
- An occurrence is **settled** when its planned PAYMENT row (`paymentRowsOf`) exists and is no
  longer open (paid in full, closed with the rest abandoned, or skipped).
  `firstOpenOccurrence(bill, rows)` is what `nextDue` should read; `openOccurrences` lists the
  rest. `occurrenceFrom(bill, date, rows)` is the occurrence money set aside on `date` goes
  toward (the first open one due from then); `paymentRowsByBill(planned)` indexes every bill's
  payment rows in one pass for selectors that look up many.

## The funding engine — `data/funding.ts`

`planFunding(input)` → `FundingPlan {calendar, slots, tracks, unlimited, horizonEnd}`. The
planner state derives it once (`planned/data/state.ts`), so the generator, the runner and every
view read the same plan.

- **Slots** = the calendar's paydays from today to `horizonEnd` (13 months, stretched to the
  latest goal date or an undated goal's target run, capped at 10 years). Each slot's
  **capacity** is the income landing in its pay period (`incomeBetween`, base). With
  `incomeVaries` and a floor, every slot holds the floor; with no income at all capacity is
  `Infinity` and `unlimited` is set (the plan funds what it needs — nothing to compare to).
- **Tracks** (`FundingTrack`): one per open bill occurrence (`bill:<id>:<due>`), one per goal
  being planned (`goal:<id>`). Each has a `need` (owner currency) net of what is already set
  aside (and, for a bill occurrence, already paid on its row), a slot **window**
  `[start, end]`, a `tier` and a `deadline`.
  - A bill occurrence's window runs from the slot after the previous occurrence's last slot
    through the last slot on or before its due date; if that is empty it shares the previous
    one (several weekly occurrences covered from one monthly payday). The occurrence before
    the first open one counts as previous even once paid early, so prepaying never spreads
    the next one over its paydays. So a bill due within one
    pay period is covered whole on its payday; a longer cycle (or a far one-off) saves up in
    equal installments. With `incomeVaries` the window ends on the slot **before** the due
    month (next month's bills from this month's income). An occurrence due before the first
    slot has **no window** (`end < start`): "not set aside yet", paid from free money.
  - A goal with a target and a date spreads `target − progress` over the slots through its
    date. A goal with a monthly `amount` draws `perPaycheck(amount)` each slot — until its
    target, or its date — `need` is `Infinity` without a target.
  - Bills with `amount` 0, closed bills, settled occurrences, paused / closed / reached goals
    have no track.
- **Priority** (D10, `byPriority`): tier 1 must-pay bills, 2 must-have goals, 3 nice-to-have
  bills and goals; earliest deadline first within a tier (ongoing goals last), then
  `position`, then key. Each slot pays tracks in that order, each at the pace that finishes it
  in its window (`left / slots left`, or its per-paycheck draw), capped by what capacity is
  left. An underfunded track's pace rises in later slots. **Feasibility floor**
  (`laterRoom`): a must-pay bill or a dated must-have goal takes at least `left − what the
  slots after this one could still give it` — its need placed as late as its window allows,
  higher priority first — so pay that is about to stop (an income with an end, a bonus month)
  goes to it before a nice-to-have takes its even share. The unlimited run has no floor.
- It runs **twice**: `funded` (against capacity) and `required` (unlimited). `shortfall` is
  what the funded run leaves uncovered by a finite track's deadline; `completesAt` the slot it
  is covered in. Amounts are owner currency, unrounded; `roundedSchedule` rounds on the
  running total so a track's rows add up exactly.
- `tracksOf(plan, kind, id)` — one owner's tracks in date order. `rateOf` is the unrounded
  conversion factor the engine uses; `isPlannableGoal`, `isDatedTargetGoal`, `isGoalReached`
  are the shared goal predicates.

## Everyday spending — `data/everyday.ts`

A category budget with `inPlan` (`isPlannedBudget`) is an estimate the plan leaves room for: no
tracks, no set-asides, no planned rows. `PlannerInputs.budgets` carries the budgets, so the
runner and the views derive the same plan. `perSlotOf` annualises its period onto the pay
calendar (weekly 365.25/7, monthly 12, paycheck as is, custom 365.25/days, all ÷ `perYear`).
`funding.simulate` and `laterRoom` take the total out of a slot **once, on reaching the first
track past tier 1**, so must-pay bills are never short because of it; the `required` run takes
it too, and `FundingSlot.capacity` stays the income. `EachPaycheck.everyday` adds to `planned`,
so `left` and the verdict follow, and `UpcomingPeriod.left` subtracts it. A stored plan isn't
rewritten when an estimate changes: a goal that now gets less shows as drift with Recalculate.
Balance ahead counts it as a steady daily estimate (`view/ahead.ts#everydayPerDay`). Not in it:
Safe to spend, which the user confirmed stays as it is (D18; the budgets caption still shows it),
and the Year ahead lanes, which show set-aside money. `averageMonthlySpend` is the editor's *You've spent
about…*: the last 3 full months with such spending, bill payments left out.

`actions/everyday.ts`: `saveEveryday` updates the category's existing budget rather than adding
a second; `removeEveryday` clears `inPlan` and keeps the cap. Editor: `EverydayEditor` over
`useEverydayEditor` and `view/everydayDraft.ts` (it always saves `excludesBills`, since the plan
has the bills already). Only category budgets count: an account or overall cap overlaps them.

## What if — `data/whatIf.ts`, `stores/whatIf.ts`

`whatIf({inputs, state, items, userId, today})` → `{before, after, items, knockOns}`.
`inputsWith` adds the switched-on items as stored-shape rows (`billRowOf`, `goalRowOf`,
`budgetRowOf`, the same builders the writes use; a tried category replaces that category's
budget), then `derivePlannerState` runs the real engine, so the answer is what the plan would
say. `knockOns` compares statuses for what was already planned: `short`, else `later` (a goal's
finish), else `slower` (a goal's per-paycheck pace). Pure; nothing is written.

The store holds **drafts** (`BillDraft`, `GoalDraft`, `BudgetDraft`), not forms, so adding one is
just `createBill` / `createGoal` / `saveEveryday` (`actions/addTryout.ts`). Persisted to
localStorage (`fp-what-if`) so a decision can wait; `endSession` clears it, because it isn't a
Dexie table and `clearLocalDb` wouldn't. The editors take `trial: {itemId}` on their sheet: save
goes to the store and closing returns to the What if sheet (`components/whatIf/`). Copy and the
one-scale comparison live in `view/whatIf.ts`. Tries new items only: not changing or dropping
something already planned, and not extra income.

## Stranded set-asides — `data/rekey.ts`

A bill's set-aside covers one occurrence by its exact date, so a moved due date, a new repeat or
end, or a skipped occurrence would strand it: held forever while the new occurrence is set aside
for again (and Safe to spend subtracts both). `strandedSetAsides(bill, payments, setAsides)`
lists each live set-aside whose occurrence is not one of the bill's open occurrences, with the
open occurrence **nearest its old date**. Money on an occurrence that was **paid** (`done`
payment row) stays — that leftover is the prompt's call; a closed bill's are released already.
The runner moves them (`moveSetAsides`, same bill, dated today) **before** it derives the plan,
so every exact-date matcher (fill, funding, status, Safe to spend, payment release, leftover)
sees them on the right occurrence.

## Fill-then-spill — `data/fill.ts`

`occurrenceNeeds(bill, payments, setAsides, index, rates)` — the open occurrences from
`nextDue` (10 years out) and what each still needs (amount − paid on its row − live
set-asides). `spill(needs, amount)` splits money across them in order, each up to its need; an
excess stays with the last one filled (the first, when none needed anything). Used by a
planned bill set-aside's confirm and by Add money.

## Leftover after a payment — `data/leftover.ts`

`leftoverFor({bill, occurrence, payingWalletId, setAsides, payments, rates})` →
`{lines, total, canKeep, nextOccurrence}`: the occurrence's live set-asides **outside** the
paying wallet, one line per wallet / outside label (with the row ids), the total in the bill's
currency, and whether "Keep it for next time" applies (a repeating, open bill) with the
occurrence it would roll to (the next one not settled). Pure — the prompt is the UI's.

## Balance, Set aside, Free to spend — `data/balances.ts`

`balanceFigures({nodes, walletDeltas, setAsides, goals, bills, base, rates})` →
`{wallets, activeWallets, groups, header}`. `wallets` is keyed by id and holds **every live wallet,
archived ones included**; `activeWallets` is the list money can go to. Per wallet (its own currency): `balance` (opening amount + ledger
delta — the bank's number), `setAside` (Σ its live set-aside lines, `walletSetAsides`),
`free = balance − setAside` (negative = over-committed, `overBy`), its `lines` and the same
three in base (`inBase`). Groups and the header are Σ of their **active** wallets' `inBase`
(archived wallets and anything inside an archived group are left out; their own row still
reads true). Free is derived from the converted Balance and Set aside, so every level adds up
to the minor unit — the 03 §2 invariants, pinned by a property-style test (random trees,
set-asides, payments).

## Safe to spend — `data/safeToSpend.ts`

`safeToSpend({header, planned, index, setAsides, bills, settings, calendar, today, base,
rates})` → `{horizon, end, payday, balance, setAside, free, bills, setAsides, income, safe,
shortBy}` (base). `Safe = header.free − bills − setAsides + income` over H = `safeHorizonEnd`:

- **bills**: open payment rows due by H — what is still open on them less the live
  set-asides of that bill occurrence;
- **setAsides**: open planned set-asides due by H, except a bill's whose occurrence (the
  first open one due from the row's date) also falls by H — its payment is already counted;
- **income**: open income rows due after today, by H.

Deviation from 03 §8's "today…H": overdue payments and set-asides are counted too (until
confirmed, that money is still in Free). A closed bill's or a closed or paused goal's rows are
not counted (`funding.isStoppedOwner`; the input carries `goals` for it). Each term lists its rows (`items`) for the
arithmetic. `payday` is set when the window runs until the next main payday. Budgets are never
subtracted (D18).

## Bill and goal status — `data/status.ts`

`billStatusOf(bill, inputs, state, today)` / `billStatuses(...)` → `BillStatus`, about the
bill's **first open occurrence** (bill currency): `state` — first match of
`done` (closed) · `paid` (no open occurrence left: a settled one-off, an ended bill) · `due`
(its date has come, payment not confirmed) · `covered` (set aside + paid ≥ amount) ·
`not_set_aside` (no payday before it is due) · `short` (`shortBy`: the funded plan can't cover
it by then) · `behind` (`behindBy`: planned set-asides for this occurrence — rows dated after
the previous occurrence — came due and were not made) · `saving_up` (with `coveredOn`, the
payday the plan finishes it). Plus `setAside`, `cycle` (a repeating bill: `each_paycheck` when it
comes at least as often as payday, else `save_up` — never from its current window, which can be one
payday for an annual bill due soon; a one-off: `each_paycheck` when one payday covers it), `perPaycheck` / `requiredPerPaycheck` (the next payday's
funded / unlimited set-aside), `heldIn` (per wallet / outside) and `next` (three open
occurrences with what each holds).

`goalStatusOf(goal, …)` / `goalStatuses(...)` → `GoalStatus` (goal currency): `state` —
`done` · `paused` · `reached` · `short` (`shortBy`, `slipsTo` ≈ the payday it would get there at
the pace it was getting) · `behind` (`behindBy`) · `saving_up` (`ongoing` without a target).
Plus `progress` / `setAside` / `used` / `target` / `left`, `perPaycheck`,
`requiredPerPaycheck`, `finish` (the payday the plan reaches the target) and `heldIn`.

## Each paycheck, verdict, Needs a decision — `data/paycheck.ts`

- `eachPaycheck(inputs, state)` → `{payday, income, bills, savingUp, goals, planned, left}`
  (base) for the **next payday**, from the `required` (unlimited) run so a shortfall shows:
  tracks funded whole that payday are `bills`, tracks saving up over several are `savingUp`,
  goals are `goals` (each a `{total, count, items}`). `income` is that slot's capacity (null
  with no income); `left = income − planned` may be negative.
- `verdictOf(inputs, state, paycheck?)` → `start` (`empty`: nothing planned · `no_income`) ·
  `short` (`per: 'paycheck'` when `left < 0`; `per: 'total'` when this paycheck fits but some
  date can't be met — Σ funded shortfalls) · `tight` (left < `TIGHT_SHARE` = 10 % of pay) ·
  `covered`.
- `needsDecision(state)` → per owner, its first track the funded plan leaves short (one that
  had a payday to try — a bill due before the next payday is just paid from free money):
  `shortBy`, `requiredPerPaycheck`, `deadline`, and for a goal `pushOutTo` (+6 months).

## Upcoming, payday review, year ahead

- **`buildUpcoming({inputs, state, nodes, today})`** (`data/upcoming.ts`) → `{due, dueCount,
  periods, isEmpty}`: the Planned tab's row views (`buildPlannedList`) with Needs confirming
  first, then grouped by pay period (`periodsBetween`) — `kind` `this` (today to the day before
  payday) · `next` · `later` — each with `payments` / `setAsides` / `income` rows and
  `incomeIn`, `paymentsOut`, `setAsideOut`, `left` (base; may be negative). `left` counts like
  Safe to spend: income less each payment's part nothing is set aside for yet, less the
  set-asides for what falls due **after** the period (one paying a bill inside it is that bill,
  counted once) — so it is not `incomeIn − paymentsOut − setAsideOut`. A bill payment row
  carries `coverage` (`covered` / `partial` / `not_set_aside` + the amount set aside for its
  occurrence) and `savedUp` (its bill saves up over several paydays — the collapsed summary
  names these). Calendar months without a main paycheck.
- **Payday review** (`data/review.ts`): `paydayReview(inputs, state, payday, {today,
  walletCurrency, waitingOnly?})` → `{payday, period, depositWalletId, groups, total,
  transfers}` — the period's open set-asides as `ReviewLine`s (owner name and colour,
  remainder, wallet, the occurrence a bill line goes toward or a goal's date, `waiting` = in
  the queue), grouped `bills_before_payday` (its occurrence falls within the period) ·
  `saving_up` · `goals`, each in plan priority with a base total. `transfers` = one per wallet
  other than the deposit wallet (Σ its lines, in the deposit wallet's currency);
  `transfersFor(lines, depositWalletId, depositCurrency, rates)` re-totals edited lines
  (`ticked: false` left out). A closed bill's or a closed or paused goal's set-asides are left
  out. `waitingReviews(...)` lists every payday with lines waiting
  (`review: true`, due), oldest first; `reviewCount` is the badge.
- **`buildYearAhead(inputs, state, today, {months?})`** (`data/yearAhead.ts`) → `{months,
  ramps, goals}`: 12 months from this one, stretched to the latest goal date. Per month
  (`YYYY-MM`): `income` (the streams), `monthlyBills` (occurrences of bills covered from each
  paycheck: total + items), `bigBills` (occurrences of bills saved up for — the markers),
  `goalTargets`, and `setAside` (the funded plan's set-asides on that month's paydays, stacked
  per owner with its colour), and `fromPay` (the capacity of the plan's slots in that month;
  null without one or without income). `ramps`: each saved-up occurrence's run (`from` its first
  payday — its due date when its window is empty — `perPaycheck`, `setAside` now, `byMonth` the
  funded schedule summed per month in bill currency, `short` = the track's shortfall). `goals`: a
  bar per open goal — `from` its first funded payday, `finish` (or `slipsTo`), `target`, `slips`,
  `paused`, `perPaycheck`, `byMonth` (goal currency).

## Money actions — `actions/`

The anytime actions (02, D23) on top of the planned/set-aside/transaction write paths. Local
first, each a Dexie write plus outbox entries; errors are `MoneyActionError` with a stable
`code` (`not_found`, `closed`, `no_wallet`, `bad_amount`, `category_required`,
`no_next_occurrence`, `bad_occurrence`, `signed_out`).

- **`payBill(billId, {occurrence?, amount?, walletId?, date?, note?, useOutside?})`** — Pay now: any
  occurrence not paid yet (default the first open one), in full (default) or in part, early, on
  time or late. An `occurrence` must be on the bill's schedule (`billOccurrences` from `nextDue`
  through it, so within `endsOn`; `earlierOccurrences` before it; or a row it already has), else
  `bad_occurrence` — nothing is written. A skipped one opens first (`reopenToPay`, `nextDue`
  stays). One before `nextDue` is a record of the past: whatever is paid closes it (`closeRest`),
  because an open row before `nextDue` would count as stale. It
  confirms the occurrence's planned payment row — generating it under its deterministic id
  when the occurrence is beyond the planner's horizon — so the payment releases that
  occurrence's set-asides in the paying wallet and `nextDue` moves to the first occurrence
  still open (paying ahead leaves it put). Returns `{transactionId, occurrence, status,
  leftover}` — `leftover` is the leftover report after the payment, **only once the payment
  settles the occurrence** (a part payment returns no lines: the money elsewhere still waits for
  the rest of the bill). It is `leftoverFor` plus, as one more line, what the **paying wallet**
  itself still holds for the occurrence (a settled occurrence would otherwise hold it for good
  when an earlier part came from another wallet). A payment that settles the occurrence also
  files a **quiet** plan rewrite for the bill (the engine's `replanSettledOccurrence`, the one
  place that rule lives), so an early payment doesn't leave the stored plan asking for that
  occurrence's set-asides; `settleBillPayment` (the dialog / QuickAdd path) does the same.
  **`useOutside`**: the occurrence's money held outside pays first (oldest first, the last row
  split, released as spent outside); only the rest is the wallet payment, and a wallet is needed
  only for that rest. Outside money covering it all writes no transaction: the payment row closes
  on the settlement rule (`settleOutsideOnly`: `closeCovered`, `settleVaryingRow`,
  `syncBillNextDue`) and the result has `transactionId` and `walletId` null — the leftover
  report then has no paying wallet, so the prompt offers no *Move*. `paymentUndo.takeBackOutsidePayment`
  undoes it.
- **`billPaymentTarget(billId, plannedId)` + `settleBillPayment(billId, occurrence, payment)`**
  — the same path for a payment written elsewhere (the transaction dialog, QuickAdd —
  `transactions/data/billPayments.ts`): the first picks the open row to settle (the matched one,
  else the first open occurrence's, generated if missing); after the transaction is written with
  that `plannedId`, the second releases in the paying wallet, syncs `nextDue` and returns the
  leftover report. The dialog's amount stays in the wallet's currency (no round trip through the
  bill's).
- **`resolveLeftover(report, 'move' | 'free' | 'keep', {payingWalletId, date?})`** — the
  leftover prompt's answers: *move* records a transfer from each holding wallet to the paying
  wallet and releases those set-asides with `releasedById` = the transfer's **out leg** (the
  money was used for the payment, so history shows no *Taken back* and the row still settles
  its planned row; the paying wallet's own line is released without a transfer; outside money
  stays as it is); *free* releases them with no link (history: *Taken back*);
  *keep* moves them to `report.nextOccurrence` (repeating bills only).
- **`addMoney(owner, parts, {date?, note?})`** — Add money / Split: `parts` are
  `{walletId, amount}` or `{externalLabel, amount}` in the owner's currency. A goal gets one
  set-aside per part; a bill's parts fill its open occurrences in order (`fill.spill`, the
  needs shared across parts) — one set-aside per part and occurrence. Each links to the
  owner's oldest planned set-aside still waiting (so it settles the plan instead of sitting
  beside it), and the owner's plan is rewritten **quietly** afterwards: being ahead lowers
  what later paydays set aside. The over-commit guardrail is the UI's (03 §3).
- **`spendFromGoal(goalId, {amount, walletId, categoryId?, date?, note?})`** — Use it: a spend
  with the goal's id under `categoryId ?? goal.useCategoryId` (required the first time, then
  remembered on the goal), releasing the goal's set-asides in the paying wallet. On an open
  goal the plan is then rewritten **quietly**, as after Add money: a spend past what was held
  comes out of free money and still counts as progress, so the stored plan would go stale.
  `useOutside` spends the goal's money held outside first (spent outside, no transaction); a
  wallet and category are needed only for the rest. Returns null when outside money paid it all.
- **`markGoalSpent(goalId, {parts | walletId + amount?, categoryId?, date?})`** — I spent
  it (D30): one spend per paying wallet, as `spendFromGoal` records it but with no recalc (`parts` `{walletId, amount}` in the goal's
  currency; one `walletId` without `amount` spends **what that wallet holds** for the goal),
  then `closeGoal` with the rest freed (other wallets, money held outside unless `useOutside`
  spent it all — `spendAllOutside`). Never one spend of
  everything from one wallet: that wallet's Balance would stop matching its bank. Returns the
  spends' ids. Not atomic; a failure in between leaves an open goal with payments, harmless.
- **`moveSetAsideTo(id, toWalletId, amount?)`, `moveHeldTo(owner, fromWalletId, toWalletId, amount?)`,
  `applyRebalance(moves)`** (`actions/moveSetAside.ts`) — move a label to another wallet by hand: no
  real money moves, the owner and planned link stay, no plan rewrite (what is owed is unchanged).
  `no_wallet` for a target missing, archived or equal to the source; `not_found` for a row no
  longer live; `bad_amount` for an amount outside the row or held, or money that would land as
  nothing in the target's currency (too small, or no rate). `applyRebalance` checks every move
  before writing any, then queues **one batch per target wallet** (a batch carries one id, and
  the id is what tells which wallet the money went to); a row split across wallets moves its
  remainder in the next batch, so a failure part-way leaves valid moves behind and the plan can be
  suggested again. `view/rebalance.ts#suggestRebalance` (pure) makes the plan for an over-committed wallet: goals, then
  bills by the latest occurrence; targets from `figures.activeWallets`, most free first in one
  currency; relief and room measured through the same per-row rounding the figures use.
- **Close / reopen / pause / resume** stay in their slices (`bills/data/actions`,
  `goals/data/actions`). Close drops the open unsettled rows after the close date, and the
  planner's orphan pass resolves the rest; pause skips the goal's set-asides already due
  (`rows.skipDueSetAsides`) and stops the plan (the planner's fill removes future ones); reopen
  and resume file a quiet plan rewrite, so the owner is planned again from today.

## Reading it — `hooks/`, `index.ts`

Screens import from `features/planning` (`index.ts`) only. The hooks add no table reads of
their own: they derive from `usePlannedData()` (the planner's one shared read and state, see
[planned.md](planned.md#reading-it-hooks-dataviewsts-datapreviewts)), memoised on it.

- `usePlanning()` → `PlanningView`: `calendar`, `funding`, `bills` / `goals` (statuses by id),
  `paycheck`, `verdict`, `decisions`, `upcoming`, `reviews` (waiting paydays) and
  `reviewCount`.
- `useMoneyFigures()` → `{loading, figures, safe}`: `balanceFigures` over the ledger's running
  totals (`useWalletDeltas` — one read shared with `useWallets`, never the whole ledger) and `safeToSpend` over the planner's
  rows. Safe to spend counts planned rows, so it is only as current as the planner's last run.
- `useYearAhead(months?)` → `buildYearAhead` + `loading`.

Mutations are called directly (`payBill`, `addMoney`, `spendFromGoal`, `markGoalSpent`,
`resolveLeftover`; `confirmPlanned`, `dismissFromReview`, recalc from `features/planned`;
close / reopen / pause / resume from the bills and goals slices).

## The Planning page — `components/`

The screen over the engine (04, design `working.local/planning-model/design/`): `/planning/$section`
([routing.md](routing.md#planning-and-spending-tabs)). The design decides layout and visuals; the
docs decide words and behaviour (D27–D31): Covered / Saving up / Behind / Short, **Must pay** /
Nice to have for bills, **Must have** / Nice to have for goals, "Left for spending", goals in the
`fp-goal` pink.

- **Shell** — `PlanningPage`: `TopNav` (`active="planning"`), the mobile `PlanningSectionStrip`
  (five icon tabs) or the desktop `PlanningTabCard`, `PlanningHeader` (title + **Plan
  something**), the section, the detail panel and `PlanningSheets` (the toast is app-wide). Badges:
  Upcoming counts Needs confirming (warn), Overview counts Needs a decision (danger).
- **Page state** — `stores/planningUi.ts`: the open detail (`PlanOwner`) and **one** sheet
  (`PlanningSheet`, a union by `kind`: chooser, the three editors, the anytime-action sheets,
  delete, review, confirm). Rows deep in a section open sheets through the store instead of
  threaded callbacks; `PlanningSheets` renders the one open. A sheet that leads to another
  (Pay now → leftover, editor → delete) replaces itself.
- **Toasts** — `stores/toast.ts` (`toast(message, action?)`), drawn by `PlanningToastView`:
  bottom-centre dark pill, 3.6 s, optional action. Every write confirms with one. The view is
  mounted app-wide by the root layout (`shell/AppToastHost`), so Wallets and Settings use the
  same `toast()` and a toast raised just before leaving a page still shows.
- **Kit** — `components/kit/`: `PlanCard`/`CardHeader`, `MicroLabel`, `StatusChip` (ok, warn,
  danger, blue, goal, neutral), `Spine`/`Dot`, `ProgressBar`, `ItemMenu` (the ⋯ menu, destructive
  last), `CountBadge`, `InfoLine` (the blue "what this will do" line).
- **Copy and maths for the screens** live in `view/` (pure, tested): `format.ts` (rounded money,
  "Oct 18" / "Jun 2027", "a paycheck" vs "a month" by the pay calendar), `repeat.ts` (the docs'
  repeat names: Just once · Weekly · Monthly · Quarterly · Semi-annual · Annual · Custom),
  `colors.ts` (the item palette), `emergencyFund.ts`, and one `*Draft.ts` per editor.
- **Loading** (the Spending/Wallets rule: skeletons for figures only, never zeros, never whole
  cards). While `usePlanning().loading`, each section draws its real chrome — headings, the
  *By paycheck · Year ahead* switch, Review (disabled, no count), Add buttons, the Next 30 days
  axis and its dated ticks — and skeletons where the data goes: `VerdictCard copy={null}`,
  `PaycheckCard bar={null}`, `Next30Card events={null}`, `HeadedCard bar={null}`,
  `SectionHeading loading` + `SkeletonItemRows` (`lists/LoadingList`), `PeriodCardSkeleton`,
  `YearAheadSkeleton`. Empty states, Needs a decision and the section badges wait for the
  load. The page is `aria-busy` with one `sr-only` `role="status"`.
  `components/planningLoading.test.tsx` pins chrome present, skeletons in place, no figure.

### Plan something and the editors

- `PlanChooser`: A bill · Everyday spending · A goal · Income, "Not sure yet? See how it fits
  first →" (What if), and — while there is no open goal — **Start an emergency fund**:
  a must-have goal targeting 3 × the monthly must-pay bills (`emergencyFundPreset`; no target
  before there are bills). Section headers' **+ Add bill / goal / income** skip it.
- Editors (and every sheet) mount their body only once the planner's inputs and the category
  catalog have loaded (`usePlanningReady`), so the first state holds the real defaults; each has a `use*Editor` hook
  (form, block reason, preview, save) and a pure `view/*Draft.ts` (form ↔ entity, `*Block`,
  `*Preview`). Saving shows the hint above the buttons until ready (`DialogActions`), and a
  dirty close asks first (`useDiscardGuard`).
- **Bill** (`BillEditor`): What is it? · How much? (`AmountWell`, the currency follows the
  "Paid from" wallet pill, which also offers *Decide when paying*) · Repeats · *When is it due?* /
  *Next due date* · Category (`CategoryPicker`, default Housing) · the preview line · More
  options: Ends (`BillEndsField`: Never / After N times / On a date), Auto-pay ("Log it automatically on the due date"), Must pay ↔
  Nice to have, Save up in (bills not covered by each paycheck), Merchant (the shared
  `MerchantOptions` in a popover), Note, Colour. **After N times** (1–999, default 12) is an
  editor convenience, not stored: the draft (`endsOnOf`) saves it as `endsOn` = the Nth
  occurrence from the form's next due date (`nthOccurrence`, so custom repeats and month-end
  clamping hold, and the bill's payments keep a clamped 31st), with *Last one on Mar 1, 2027*
  under the count. A stored end always **re-opens as On a date** — the count isn't kept and
  would shrink as occurrences settle; switching to On a date starts from the count's date. Preview (`billPreview`): *Covered from each
  paycheck.* when it repeats at least as often as pay; *We'll set aside SR X a paycheck so it's
  ready on Mar 1.* (amount ÷ the paydays from today through the due date — the engine's first
  window); *Due before your next paycheck. It will come out of what is free now.* when no payday comes
  first.
- **Goal** (`GoalEditor`): What are you saving for? · How much do you need? (optional) · By when?
  (optional, with **No date**) · How much each month? (only without a date) · Save in · How
  important? (Must have ↔ Nice to have, inline as in the design) · the preview · More options:
  Colour. Valid with a name and either a date + target or a monthly amount (`goalBlock`); a new
  goal's currency is its Save-in wallet's, an existing goal keeps its own. Preview
  (`goalPreview`): *Set aside SR X a paycheck to have SR T by Jun 2027.* ((target − saved) ÷
  the paydays to the date), *Set aside SR X a month. Done around Aug 2027.*, *…with no end
  date.*, or what is missing. The emergency fund suggestion opens it pre-filled
  (`GoalPreset`).
- **Income** (`IncomeEditor`, not in the design — built in its language from 02 Income): What is
  it? · How much comes in? (+ "Paid into" pill) · How often? (no Just once) · *Paid on [25] of
  each month* (monthly) or *Next payday* (any other cadence: the anchor every payday steps
  from) · the preview (*SR 12,000 monthly · next payday Oct 25.* — the picked payday when it is
  still ahead) · the main paycheck: a **Sets my pay periods** tag on it, else (while one exists)
  a **Use for my pay periods** switch that saves `mainIncomeStreamId` · More options: Category
  (default **Salary**, required on create), Log it automatically when it arrives, Ends, Note,
  Colour.

### Overview — `components/overview/`

Copy and shapes in `view/overview.ts`; the cards only draw them.

- `VerdictCard` (`verdictCopy`): **Start your plan** (empty: nothing else renders; *Plan
  something* → chooser), **Add your income to see if you're covered** (`start/no_income`; *Add
  income*), **You're covered** / **Tight** (*See what's coming* → Upcoming), **Short by SR X a
  paycheck** / **{name} won't be ready in time** / **N bills and goals won't be ready in time**
  (danger tint; the sub names the earliest-due decision with its amount and date, *on Mar 14
  (in 93 days)*, plus how many others; **See why and what you can change** opens the
  `shortfall` sheet).
- `PaycheckCard` (`paycheckBar`): the stacked bar — Bills (grey), Saving up for bills
  (`fp-chart-set-aside`), Goals (`fp-goal`), Left for spending (accent) — segments are buttons
  to their section, values inline above 11 %. When the plan outruns pay the bar scales to the
  plan, a danger line marks *Your pay · SR X* (positioned by `inset-inline-end`, so it mirrors)
  and a hatch covers the overflow. Legend rows under it (Left for spending in danger when
  negative). Under the legend, inside the card, `LastMonthLine`: *Last month: Needs 48% ·
  Wants 31% · Savings 21% ›* from `useLastMonthNeedsWants` (the reports slice; calendar month,
  all accounts), opening `/reports?range=last_month`; nothing while last month has no split.
- `Next30Card` (`next30Events`): bill payments and paydays in the next 30 days from Upcoming's
  periods; a warn pill "N to confirm" with the names; desktop a 136px axis — one dot per day
  (`groupByDay`; several events split the dot as a conic gradient, a payday rings it in accent),
  painted after the labels so it sits over their stems; each event's label (name + amount, no
  date — the axis ticks and the tooltip carry it) above/below on a stem — `placeLabels` on the
  measured axis width: a label within 104px of the last on its side tries the other side, then
  hides (dot stays) — ticks Today / +7 / … logical-positioned; mobile a dot strip and a list.
  Hover (`EventTip`): the day, then each event's amount, repeat/income, wallet, auto-pay and
  cover; a dot's tip goes to the side its labels leave free. Click opens `EventDialog` (local
  state in `OverviewSection`, not a planning sheet): a label or list row → that event; a dot →
  its day's events, listed first when there are several (back returns to the list). Bills get
  **Pay now** (the `payNow` sheet for that occurrence) and **View bill** (Bills + its detail);
  a payday **View income**.
- `YearOfBillsCard` (`useBillsYear`, `data/billsYear.ts`): *Your bills over a year* — a month on
  average and the year's total, a bar per calendar month from this one (the heaviest read out
  until another is hovered or tapped), an estimates note, and Income / Bills / Left after
  bills. A month is what was paid in it (linked spend transactions, whatever their date) plus
  what is still open in it (less part payments), so paying a bill never shrinks the year: a
  monthly bill stays twelve payments. Goals are not counted; hidden when no bill falls in the year.
- `DecisionsCard` (`decisionNote`): goals get **Push out** (to `pushOutTo`, +6 months, with a
  toast) and **Adjust**; bills **Adjust**.
- `YearAheadCard` (below `<md` only, last on the page): Upcoming's `YearLanes` with `compact`
  columns (`laneWidths`) under a *Year ahead* heading, so a phone scrolls the year sideways and
  taps a month for its breakdown. Upcoming's mobile Year ahead keeps its month cards.

### Upcoming — `components/upcoming/`

`UpcomingSection`: a header with **Review** (accent count = `reviewCount`; opens the payday
review for the oldest waiting payday, else the next one), then the view.

- **By paycheck** (`ByPaycheckList`, copy in `view/upcoming.ts`): the warn **Needs confirming**
  band (`upcoming.due`; *Was due Oct 1 · Main bank*, **Skip** / **Confirm** through
  `usePlannedRowActions` — one tap when the row knows its wallet, else the confirm dialog as the
  `confirmPlanned` sheet; a one-tap write toasts *Gym marked as paid* / *Gym skipped* /
  *SR 940 set aside for Umrah*, copy in `confirmedText` / `skippedText`), then one `PeriodCard` per pay period: *Until payday* · *Now → Oct
  24* · *N days left* (footer *Still to pay before payday*: payments less what their occurrence
  holds), *Next paycheck · Oct 25* · *Oct 25 – Nov 24* · *+SR 12,000 in* with sub-heads
  Paycheck / Bills due / Set aside for later (footer *Left for spending*, danger when
  negative), and one *Later* label over the later cards, each folded to "Bills SR X · Set aside
  SR Y · Left SR Z · Car service Jan 15". Calendar months read *This month* / *Next month*.
- Rows (`UpcomingRowItem`) show the **owner's** name (a planned set-aside row's own name has a
  " set-aside" suffix), a Bill / Goal / Income tag and Auto-pay. Every future bill payment
  (auto-pay too, D23) offers **Pay now** for that occurrence; every set-aside **Set aside now**
  (confirms the planned row early). State line: *Set aside ✓* (covered, within 40 days),
  *Overdue*, *Due in N days* (≤ 10), else the date; a set-aside's is *N paychecks left* (its
  slot through its funding track's last slot) or *ongoing* (no date). A row opens its bill's or goal's detail
  (income: the confirm dialog).

- **Year ahead** (the header's *By paycheck · Year ahead* switch; `YearAheadView` over
  `useYearAhead`, placement in `view/yearView.ts`): desktop **lanes** (`YearLanes`, design default)
  — a horizontally scrolling grid, a sticky label column, the current month's column tinted for
  the full height (a guide cell under the rows, `-z-1` in an `isolate` grid), month heads that
  open a popover of
  the month's breakdown (`monthBreakdown` → `MonthBreakdownList`, shared with the mobile cards:
  *Coming in* · *Due this month* — each bill once, its occurrences summed, a saved-up bill noted
  *"Jan 10 · from savings"*, goal dates; header *"SR 3,000 from income"* · *Put aside for later* —
  only saved-up bills (*"for Mar 15"*) and goals (*"by Jun 2027"*): an each-paycheck bill's
  set-aside **is** the bill, so it is never listed twice · *Left after bills and saving* =
  `fromPay` − everything the month's paydays set aside, as the engine counts it (an each-paycheck
  bill already covered by an earlier set-aside takes nothing more — subtracting whole bill amounts
  went wrongly negative), amber when short, hidden without a payday; the Due header's
  *"SR X from income"* is what the month's pay sets aside for each-paycheck bills; one controlled open
  month, its head tinted while open, a close button by the title); lanes Income (the brief's lane the mock lacked) ·
  Monthly bills (a total per month; its chevron expands a row per bill with its dates in each
  month, `monthlyBillLanes`) · one lane per bill saved up for (`view/yearLanes.ts#billLanes`; label column adds a status
  line from `BillStatus` — *"SR 400 saved · on track"*, amber *"… · SR 200 behind"* / *"… short"*,
  *Fully set aside*, *Not set aside yet*; a ramp from its first payday to the month before it is
  due: `FillBar` = saved (solid) | planned (40 %) of the bill, amber track when short, and a
  `+400` per month in bill currency under it; a gem marker on the due month, amber-ringed when
  short. A ramp never shares a column with a marker: an annual bill's next ramp often starts
  saving in the due month, so it starts the month after and that month's amount goes into the
  marker's tooltip, *"Also sets aside SR 100 toward Dec 10, 2027"*. Every month cell and marker
  is a `LaneTip` — a tooltip on hover/focus and on tap, since touch has no hover; a mouse click
  opens the bill or goal — with the month's amount and *"SR 800 of SR 1,200 by month end"*; the Bills group head notes what the paycheck-covered bills cost a month, the Goals
  head what goals set aside a paycheck — `groupNotes`; the group labels are sticky spans, as a
  sticky full-width row can't stick) · one bar per goal (`goalLanes`; its label adds *"SR 5,500 of SR 13,000"* / *"SR 800 saved"*, then the status line) to its finish (a `role="group"` in its colour at 15 %, a `+1,000` `LaneTip` per month in goal currency, and a thin `FillBar` of saved | planned against the target; the status — *"On track · SR 940 a paycheck"*, *"… ·
  ongoing"*, *"… · done Dec 2028"*, amber *"SR 200 behind · …"* / *"… · slips to Aug 2027"*, dimmed *Paused* — is the group's aria-label and the label column's third line). The goal date on its bar rings that month's cell (tooltip *"Goal date · SR 13,000"*); only a date off the bar gets the outlined target cell · *Total set aside* per month with a stacked bar (its label opens the
  review; each month's cell opens that month's popover). Rows are placed on explicit grid rows; `YearLanes` carries its own `TooltipProvider`; columns
  follow the document direction. Mobile: **month cards** (`YearMonthCards`, D22): the month's name over its `MonthBreakdownList`.
- **Rail** (`UpcomingRail`, stacked below on mobile): **Balance ahead** (`view/ahead.ts#balanceAhead`,
  `BalanceAheadCard`) — active wallets' Balance and Free to spend for 30 days from
  `useMoneyFigures().figures.header`: income adds, payments subtract and **release their own
  occurrence's set-aside** (`coverage.setAside`, F8 — the old forecast compared to a fixed
  reserve and cried "Dips into goal money" on a bill that was saved for), planned set-asides
  earmark more. Overdue rows land today. Dashed lines on paydays, a hover/drag readout, and a
  note: *"Free to spend is lowest on Oct 20 at SR X, just before pay arrives."* / *"…goes below
  zero on …"*. Everyday spending leaves as a steady amount each day from tomorrow, whatever has
  been spent this period; the readout then reads ≈ and a line says it is an estimate. The SVG is `dir="ltr"` (time runs left to right in both directions).
  **Where it's headed** (`HeadedCard`) — the next paycheck's Bills / Saving up for bills / Goals as
  bars (share of pay) and *Left for spending*, from the same `paycheckBar` as Overview.

### Payday review — `components/review/PaydayReviewSheet.tsx`

The one-sheet variant (design default, 03 §4, D31): `paydayReview` for the requested payday
(none given — **Review**, the Automatic notice, the year view — means the oldest waiting one,
else the next payday), groups **Bills due before next
payday** · **Saving up for bills** · **Goals** (each with its base total). Each line: tick, name
+ "Due Nov 1" / "By Jun 2027" / an undated goal's "SR 4,500 of SR 30,000" (else "Ongoing"), a
wallet select, an amount field (its own
currency). Per destination other than the deposit wallet a ticked-by-default **"I've moved SR X
to Savings"** card (`transfersFor` over the ticked, edited lines). The over-commit guardrail
reads free money after those transfers and turns the button into **Set aside anyway**.
**Set aside SR X** → `actions/confirmReview.ts#confirmReview`: one transfer per ticked
destination (`createTransfer`), then `confirmPlanned` per ticked line at its amount and wallet;
**Not now** → `postponeReview` (`dismissFromReview` on the waiting lines: they stay in Needs
confirming). Unticked lines are left alone. The Automatic-mode notice
(`usePaydayNoticeStore`, carrying its `base` currency) becomes a toast with a **Review**
action that opens this sheet and goes to Planning › Upcoming (`usePaydayNoticeToast`). It
shows on **every** page: `AppToastHost` (the hook + `PlanningToastView`) is mounted once by
the root layout, not by `PlanningPage`.

### Bills, Goals, Income — `components/lists/`

- **Bills** / **Goals**: a `SectionHeading` ("Bills 8", a summary line, **+ Add bill / goal**),
  then one `TierCard` per non-empty tier — bills **Must pay** / Nice to have, goals **Must have**
  / Nice to have (D27) — each noting its per-paycheck total, then the collapsed `DoneCard`
  (bills **Done**: closed, plus one-offs with nothing left to pay — those have no Reopen; goals
  **Reached**: closed). An `ItemRow` is grip · spine · name (+ a progress bar: set-aside blue
  for a bill saved up for, the goal's own colour for a goal with a target) · meta · figure +
  chip · ⋯ (`useItemActions`). Chips and meta come from `view/itemCopy.ts` (`billChip` /
  `billMeta`, `goalChip` / `goalMeta`): a bill covered from each paycheck reads *Due Nov 1* /
  *Due in 3 days*, one saved up for *Saving up 800 / 2,400*; *Covered ✓*, *Behind by SR 200*,
  *Short SR X*, *Due · confirm*. A goal's figure is its per-paycheck pace ("—" while paused).
- **Reorder**: `useTierDrag` over `view/reorder.ts` — HTML drag and drop (dropping on a row of
  the other tier moves the item into that tier: `mustPay` / `mustHave` flips) and ↑ / ↓ on the
  grip button for keyboards. Both tiers are renumbered from 0 and only moved rows are written
  (`updateBill` / `updateGoal` with `position`, which `updateGoal` now accepts). Phones have
  no drag (the grip is hidden below `md`), so there `useTierDrag().moveActions` adds **Move up ·
  Move down · Move to {other tier}** to each row's ⋯ menu (`useIsDesktop` decides); the other
  tier is entered at its nearest edge (top of Nice to have, bottom of Must pay / Must have).
- **Income**: one card, every stream (ended ones dimmed) — label + **Sets my pay periods** on
  the main paycheck, "Monthly · 25th · into Main bank", the amount with its cadence's short
  suffix, ⋯ **Edit · Use for my pay periods · Delete**; a row opens its editor. Header:
  monthly income and where pay periods run from, then a quiet **Planning settings** link
  (`SectionHeading`'s `subLink`) to `/settings/preferences#planning`; a footnote explains the
  main paycheck.
- Empty states are dashed cards (`EmptyPlanCard`) with the docs' copy; Goals adds the
  **Emergency fund** pill. They show whenever nothing is **active** (finished items don't count),
  with the Done / Reached card still under them.

### Detail panels — `components/detail/`

`DetailHost` renders the open `PlanOwner` (a row's click) in `DetailFrame`: on desktop a 400px
rounded panel floating 12px in from the page's end edge, like the old Goals pane (no reflow, Esc
closes, the design's width rather than the kit's 330; the design's square edge panel was turned
down); a bottom sheet on mobile. A section tab's click closes it (not the section change itself, so Overview can switch
to Bills and open a bill in one go). Header (both): colour dot, name, "Semi-annual · Insurance · Must pay" / "Must have goal · by Jun 2027", the ⋯ menu.

- Hero. A bill saved up for: one `SavingHero` per `occurrenceSavings` entry
  (`data/occurrenceSaving.ts`, bill currency) — *"This payment · Mar 1, 2027"* + *Due in N days*,
  then *"Next payment · Mar 1, 2028"* (compact, chip *Saving early*) only once money goes toward it
  (something set aside for it, or a set-aside planned before the first date), so it is always
  clear which date money is for. Each: *"SR 800 of SR 1,200"*, a bar of set aside | planned before
  the due date (the funding track) | not covered (danger), a tick where the stored plan expected
  it today (`expected` = Σ stored set-aside rows of this cycle dated ≤ today, capped at your part
  of the bill; current date only; the tick sits after `fromOthers`), a legend, and a chip from `view/savingView.ts`: *Fully set aside* · *SR X
  short* · *SR X ahead* / *On track* / *SR X behind* (against `expected`, within one whole unit is
  on track) — plus lines *"SR 1,000 still to set aside before Mar 1, 2027."*, *"Next SR 333 on Dec
  25, then a month until Feb 25."*, *"The plan had SR 480 set aside by today."*. Money held outside the wallets for the
  date (`fromOthers`, someone else paying) still fills the bar and lowers what the plan sets
  aside, but the pace chip compares only your own part with `expected`, and a line reads *"SR 600
  is covered by Dad, so your part is SR 600."*. A goal with a
  target (open): `SavingHero` *Saved so far* in its colour via `goalSavingView` — planned = its
  track's funding through its date, expected = progress + the stored plan's `behind`, chips
  `goalChip` + *SR X ahead of / behind plan*, lines pace · to go · finish / slips. Otherwise
  `DetailHero`: *Next payment* (covered each paycheck) / *Saved so far* (goal without a target),
  a note and the chip.
- `DetailActions`: bill **Pay now** · Add money · Edit; goal **Add money** · Use it · Edit;
  closed **Reopen** · Edit (Mark as done / End this bill / Pause live in the ⋯ menu).
- `DetailTabs`, below the buttons, shows one view at a time. Bill: **Dates** (default) ·
  **History** · **Plan**. Goal: **History** (default) · **Plan**.
- **Dates** (`BillDates`, pure `view/billCycles.ts`): *Overdue*, *Coming up* (Show later dates)
  and *Past* (Show earlier dates, which also lists dates from before the bill was added). A
  schedule date before `nextDue` with no row reads *Not recorded*, unless a row sits within half a
  cycle of it (a moved due day). A row expands to its payments and set-asides, each opening where
  it can be changed, and to **Pay** · **Skip** · **Close the rest** · **Change amount** ·
  **Undo skip**. A varying bill offers its recent average as the estimate
  (`estimateSuggestion`: two or more paid cycles, 5 % or more off).
- **Plan** holds `HeldIn` + `PlanBox` + `ComingSetAsides` (open planned set-asides; each opens the
  confirm dialog, which sets aside, moves or skips; a bill's rows say *"for the Mar 1, 2028
  payment"* — `occurrenceForSetAside`: the track the funding plan funds on that payday, else the
  first open date on or after it).
- `HeldIn` (`BillStatus.heldIn` / `GoalStatus.heldIn`), `PlanBox` (`view/planText.ts`: one
  sentence per shape, *SR X behind / ahead of plan*, and — when `useBillPlan` / `useGoalPlan`
  says the stored plan is off — `planDrift`: *"Your plan says SR 500 a paycheck; today it works
  out to SR 1,000."* when only the per-paycheck figure moved, else the rows as written against a
  recalc's, *"Your plan sets aside SR 1,750 × 2 from Oct 25; today it works out to SR 3,500 on
  Nov 25."* — + **Recalculate**, then *Plan updated · Undo* from the recalc-undo store),
  `HistoryList` (every line opens its record: `SetAsideSheet` or the transaction editor;
  `view/history.ts`: Set aside / Moved in /
  Moved to *wallet* / Taken back (a set-aside released by no transaction — freed, the docs'
  word) / Paid / Paid · auto-pay (the settlement's id is `autoSettlementId`) / Used (sub "Visa
  fees · Main bank": leaf category · wallet) / Skipped, latest first, 15 at a time). **Money a
  transfer moved is told once** (`view/setAsideMoves.ts`): both rows of a move carry the
  transfer's id, so they are told apart by wallet — the side holding a live or paid row (failing
  one, the rows created last) is where it arrived; the released rows in the other wallet are the
  sources. A source reads *Set aside* + *Moved to Main bank* (unsigned, on its release date); the
  arrival adds no line of its own until it is freed (*Taken back*) or moved on (its own *Moved
  to*). A source whose arrival a second move re-stamped is paired with it by wallet, day and
  amount (any amount across currencies, which can't be compared here); part of an arrival moved on is found
  the same way, by what the arrival's own rows fall short of (same currency only: across
  currencies that part still shows a *Set aside* line of its own). *Moved in* is left for an
  arrival whose source is not among the item's rows. A **move with no transfer between wallets**
  reads the same way, under an id of its own (`moveWithoutTransfer`). Moves between occurrences
  or owners carry no id and keep the plain story: *Taken back* there, *Set aside* in the new row.

### Anytime-action sheets — `components/sheets/`

Every action is on each row's ⋯ menu and in the detail panel (`hooks/useItemActions`: bill
**Edit · Add money · Pay now · End this bill** / **Mark as paid** (one-off) **· Delete**; goal
**Edit · Add money · Use it · Mark as done · Pause / Resume · Delete**; a closed one **Reopen ·
Delete**). Reopen / Pause / Resume act at once with a toast; the rest open a sheet.

- **Add money** (`AddMoneySheet`, 03 §3): the amount on the blue tint ("It stays in the wallet.
  We just label it."), *Set aside in* wallet cards with each one's free money
  (`useMoneyFigures`) plus **Held outside your wallets** (+ where), **Split across wallets**
  (`SplitRows`: rows of wallet + amount, "SR X left to place" / "Adds up", saving blocked until it adds up),
  When?. The guardrail (`view/addMoney.ts#overCommits`, parts summed per wallet in its own
  currency) shows *"Main bank has SR 300 free. Setting aside SR 500 leaves it SR 200
  over-committed."* and the button turns into **Set aside anyway** — a warning, never a block
  (D31). Calls `addMoney`. With `owner: null` and a `walletId` (Wallets' row menu **Set
  aside…**, 03 §3) it is titled *Set aside in {wallet}*, starts in that wallet and asks **For**
  (open bills and goals, grouped) before it can save (`usePlanOwner` takes null).
- **Pay now** (`PayNowSheet`): *Which due date?* (`payChoices`: Overdue, Coming up, Earlier),
  Full amount ↔ Different amount (a varying bill just asks *How much was it?*), Paid from, *When
  did you pay it?*, and the effect line (`view/payNow.ts`): what leaves the wallet and
  how much the occurrence's set-asides **in that wallet** cover. When the occurrence holds money
  outside, `OutsideToggle` (*Use SR 300 held outside* · the labels) lets it pay first; the effect
  line says what outside money pays, and when it covers everything *Paid from* hides and the
  button reads *Pay SR X from money held outside*. Calls `payBill`; when the result's `leftover`
  has lines it opens the **leftover prompt** in its place (with the paying wallet, or none),
  else toasts.
- **One set-aside** (`SetAsideSheet`, `view/setAsideState.ts`, `actions/setAsideEdit.ts`): a live
  one edits amount, wallet or outside label, date, due date and note, or **Take back** (keeps the
  record) or **Delete** (a mistake, asks first). A freed one offers **Set aside again** and Delete.
  One a payment used or a move carried off is read-only, since un-releasing it would count the
  money twice. One **spent outside** (`kind: 'spent'`) offers **Take back the payment**
  (`takeBackOutsidePayment`). History reads it as *Paid* / *Used* (sub: its label); the bill's
  Dates line adds *· paid with it* and counts it in the cycle's `paid`. Each write files a quiet plan rewrite, as Add money does.
- **Moving set-asides** (`MoveSetAsideSheet`, sheet kind `move`; `FixOverSheet`; `view/moveSetAside.ts`):
  Move takes one live row (`SetAsideSheet`) or all an owner holds in a wallet (`HeldIn`; for a bill
  that spans every due date, so it can exceed the line, which shows only the next one). `FixOverSheet`
  is hosted by the Wallets page and opens only from a wallet row's **Fix**: it reads
  `suggestRebalance` once on opening, edits are checked by `planOverCommits`, and nothing is written
  until `applyRebalance` on confirm.
- **Why your plan is short** (`components/shortfall/ShortfallSheet`, sheet kind `shortfall`, from
  the verdict): `data/shortfall.ts#explainShortfall` → per owner with a short track (earliest
  deadline first) `total` / `already` / `coming` / `shortBy` (they add up: `already` is derived
  from the other two), its paydays, `laterShort`, and a **cause** — `too_soon` (all the pay in
  its window, less everyday spending below tier 1, is under its need) or `crowded` (the pay was
  there; `paidFirst` = what the higher-priority tracks took from those slots, by owner, base).
  `overrun` lays out the next paycheck when the plan asks more than it brings. Copy in
  `view/shortfall.ts`. Each item is a collapsible card (first open): the three-part bar, *Why*,
  the paid-first rows, and *What you can change* (Put money in → `addMoney`, Change → editor,
  Update your income only for `too_soon`). It **lays out choices, never picks one** (user
  decision 2026-12-11). Every row opens its sheet with `openSheetFrom`, so closing that sheet
  returns here (`planningUi.returnTo`) and the user sees the effect; *Try changes in What if*
  likewise.
- **One date's amount** (`CycleAmountSheet`, `setOccurrenceAmount`): pins the amount on that
  occurrence's row; funding, status and fill-then-spill read it through `occurrenceAmount`.
- **A payment** (`PaymentEditorSheet`): the transaction editor, mounted over Planning.
- **Leftover** (`LeftoverSheet`, 03 §5, D31): money the occurrence still holds once a payment
  settles it (never after a part payment) — **Move it to {paying wallet}** (a real transfer; only when some is in another
  wallet), **Free it up**, **Keep it for next time** (repeating bills). `resolveLeftover`.
- **Mark as done** (`MarkDoneSheet`): goals — progress box, then *What happens to the SR X set
  aside?*: **I spent it** (default, D30: `SpentFrom` — *Paid from* wallet + *How much did you
  spend?*, prefilled with what that wallet holds and reset on a wallet change; **Paid from
  several wallets** switches to `SplitRows` prefilled one row per holding wallet; *The other SR X
  set aside is freed.* — plus the category, remembered on the goal → `markGoalSpent` with the
  parts; `OutsideToggle` there marks the money held outside spent instead of freed —
  `useOutside`), **Free it up**, **Move it to another bill or goal** (a picker of open ones; a
  bill gets its next due occurrence) → `closeGoal`. Bills: *End {name}* / *Mark {name} as paid*
  with Free / Move → `closeBill`. Nothing set aside → no question.
- **Use it** (`UseItSheet`, D20): amount, `OutsideToggle` when the goal holds money outside,
  paid from + category (asked until the goal remembers one; hidden when outside money covers it
  all) → `spendFromGoal`.
- **Delete** (`DeleteItemConfirm`): the P3 confirm, with what happens to set-asides and history.

## Tests

`data/{payPeriods,occurrences,funding,leftover,balances,safeToSpend,status,paycheck,shortfall,views}.test.ts`, `view/shortfall.test.ts`
(leftover + fill; views = Upcoming, review, year ahead; `testing/state.ts` builds a planner
state from rows, `plannedScenario` with the planner's rows written); `hooks/usePlanning.test.tsx`; `actions/actions.test.ts`
(the testing plan's anytime actions); `actions/moveSetAside.test.ts`, `view/rebalance.test.ts`; generation and the runner in
`planned/data/{generate,reconcile,runner}.test.ts`; payments in
`planned/data/billPayments.test.ts`.
