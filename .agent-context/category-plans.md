# Category plans — the AI category planner

`src/features/category-plans/` lets a user say what they want from their categories ("simpler",
"we have a baby on the way"), get a whole new set proposed by the server's AI planner, edit it,
and apply it. Every row filed under a category that goes away moves where the plan says. The
wire contract is in the root
[api-contract-conventions.md](../../.agent-context/api-contract-conventions.md#ai-category-plans--category-plans-online-only);
the server side, including exactly what the model sees, is in the backend's
[category-plans.md](../../financial-planner-backend/.agent-context/category-plans.md).

**Privacy is the feature's promise:** the server sends the model only the category tree. The
counts the review shows ("12 entries") are tallied on this device and never leave it.

## Online only, not the outbox

Both calls (`api/categoryPlansApi.ts`) go straight to the server: a proposal changes nothing,
and an apply rewrites the whole set server-side in one step, which no outbox entry can express.
The entry point is gated on `useOnline()` and, before anything is shown, on
`ai.categoryPlans` from `GET /config` ([app-config.md](app-config.md)).

`data/applyPlan.ts`:

- **`proposePlan(prompt)`** and **`applyPlan(plan)`** first flush the outbox and refuse with the
  client-minted `category_plans.unsynced` while a **category** entry is still queued. A plan is
  made against the server's set and its versions; a queued category edit would be lost or turn
  the apply stale. Other queued rows are fine — the refile below rewrites their payloads.
- `proposePlan` sends the request trimmed with `ICON_IDS`, the pack this build can draw, so the
  model only picks drawable icons.
- **After an apply, this device mirrors the server** in one Dexie transaction over
  `refileTables()`: for each mapping entry whose target is a different category,
  `refileLocally({old}, ids[toKey], rootOf(target))` ([categories.md](categories.md#moving-what-is-filed--datarefilets))
  moves transactions, bills, income streams, planned rows, goals' "Use it", merchants, the key
  and pending-import caches and (root-scoped) budgets; then the category table is replaced by
  the response's list. `ids` (plan `key` → id) is what makes that possible: new categories get
  their ids server-side. Afterwards the `transaction`, `planned` and `merchant` watermarks are
  cleared and `pullAll()` runs, so the server's new versions replace the refiled copies (budgets,
  bills, streams and goals pull in full anyway — e.g. a root demoted to a child takes its
  budgets up to its new root server-side, and that arrives with the pull).

## The plan and its edits — `data/planEdits.ts`

`api/types.ts` holds the client shape: `CategoryPlan { summary, notes, categories: PlanItem[],
mapping: PlanMove[] }`. A `PlanItem` with `id` **continues** that category; `id: null` is new.
`parentKey` names another item's `key`. A `PlanMove` sends one current category to a `toKey`.

The edits are pure and each keeps the plan valid by the server's rules (every current category
mapped once, a continued category mapped to its own item, two levels):

- `renameItem`, `setItemIcon`.
- **`retarget(plan, catalog, categoryId, target)`** — where a current category goes. `KEEP`
  restores one the proposal merged away: it continues as itself under its old parent's item when
  that is still a root, else at the top level (a child's blank colour inherits). Any other
  target merges it there, removing the item that continued it. **`retargetBlock`** says when that
  removal is impossible: a required root (`required`), an item with subcategories in the plan
  (`has_children`), or one others merge into (`has_sources`). The select is then locked with a
  `ReasonTooltip`.
- `canDrop` / `dropItem` — a **new** item nothing moves into and nothing sits under.
- `blankNames` — the one thing an edit can leave invalid; Apply stays unready until it's empty.

Anything else the server refuses comes back as a `422` and stays on the review with the
message; `409 settings.category.plan_stale` sends the user back to ask again.

## The review view model — `data/planView.ts`

`buildPlanView(plan, catalog, entriesOf)` is pure (`hooks/usePlanView` feeds it the catalog and
`useFiledCounts`):

- `roots[type]` — the proposed tree: resolved icon (own → the continued category's → the
  parent's → the type's fallback) and colour (own → the parent's), `isNew`, `renamedFrom`,
  `mergedFrom` (labels) and `incoming` (entries those merges bring), `reason`, `canDrop`.
- `changes` — every current category in today's order, with `kind` `same` / `renamed` /
  `moved` / `merged`, its own entry count and where it ends up.
- `targets[type]` — the plan's categories as `MoveTarget`s, for the per-row select.
- `stats` — added, merged, renamed-or-moved, and how many entries move.

## The UI — `components/`

- **`RedesignWithAi`** — the Settings › Categories header button (hidden without AI, explained
  when offline) plus its dialog; `hooks/useCategoryPlanner` holds the steps `ask → thinking →
  review → applying → done`. A response that lands after the dialog closed or moved on is
  dropped (each call carries its turn).
- **`CategoryPlannerDialog`** — **one** `ResponsiveDialog` whose body and footer follow the step,
  so stepping never closes and reopens it (full-height sheet on mobile while reviewing). Apply
  opens a `ConfirmDialog` listing the consequences; while applying the dialog can't be dismissed.
- **`PlanRequest`** — the request box (`aiPromptMax`), example chips, and the privacy line.
- **`PlanReview`** — the AI's summary + the stats line (+ "Undo my edits" once edited), its
  notes, a Spending | Income `PillSwitch`, **Your new categories** (`PlanNodeRow`: tap the chip
  for the `IconPicker`, which is a child of the dialog; the name is an inline input; New / Was …
  badges; "Takes in …"; ✕ on a droppable new one) and **What happens to your current
  categories** (`PlanChangeRow` + `PlanTargetSelect`: Keep as its own category, or any plan
  category of the type). Unchanged ones are folded behind "Show N … that stay as they are".

## Tests

`data/planEdits.test.ts` (rename/icon, keep under the old parent or at the top level, merge a
kept one, each block, drop), `data/planView.test.ts` (identity, merge counts and labels, rename
vs move), `data/applyPlan.test.ts` (refile + replace + watermarks + pull, the unsynced refusal,
the trimmed request with the pack) and `components/RedesignWithAi.test.tsx` (hidden without AI;
ask → review → rename → confirm → apply carries the edit; a failure keeps the request).
Fixtures: `__fixtures__/plans.ts` (`identityPlan`, `mergeIntoNew`, `planItem`).
