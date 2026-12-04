import { useState } from 'react'
import { Info } from 'lucide-react'
import { PillSwitch } from '#/components/dialog/PillSwitch'
import { IconPicker } from '#/components/icons/IconPicker'
import type { CategoryCatalog } from '#/features/categories/data/catalog'
import type { CategoryPlan } from '#/features/category-plans/api/types'
import {
  dropItem,
  itemOf,
  renameItem,
  retarget,
  retargetBlock,
  setItemIcon,
} from '#/features/category-plans/data/planEdits'
import type { RetargetBlock } from '#/features/category-plans/data/planEdits'
import type { PlanView } from '#/features/category-plans/data/planView'
import type { TxType } from '#/features/transactions/api/types'
import { isIconId } from '#/lib/icons/catalog.gen'
import { PlanChangeRow } from './PlanChangeRow'
import { PlanNodeRow } from './PlanNodeRow'

const CARD = 'overflow-hidden rounded-2xl border border-fp-border bg-fp-surface'
const HEADING = 'mb-2 text-[13px] font-extrabold text-fp-text'

const TYPES = [
  { value: 'spend', label: 'Spending' },
  { value: 'income', label: 'Income' },
] as const

const LOCKED: Record<RetargetBlock, string> = {
  required: 'Savings and the two “Other” categories always stay.',
  has_children:
    'It keeps subcategories in this plan. Move those elsewhere first.',
  has_sources:
    'Other categories merge into it in this plan. Send those elsewhere first.',
}

type Props = {
  plan: CategoryPlan
  view: PlanView
  catalog: CategoryCatalog
  onEdit: (change: (plan: CategoryPlan) => CategoryPlan) => void
  /** Present once the user has changed the proposal. */
  onUndoEdits?: () => void
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/** The proposal: what the AI said, the new set, and what happens to each current category. */
export function PlanReview({
  plan,
  view,
  catalog,
  onEdit,
  onUndoEdits,
}: Props) {
  const [type, setType] = useState<TxType>('spend')
  const [showSame, setShowSame] = useState(false)
  const [picking, setPicking] = useState<string | null>(null)
  const pickingItem = picking ? itemOf(plan, picking) : undefined
  const pickingNode = view.roots[pickingItem?.type ?? type]
    .flatMap((n) => [n, ...n.children])
    .find((n) => n.key === picking)

  const changes = view.changes.filter((c) => c.type === type)
  const same = changes.filter((c) => c.kind === 'same')
  const shown = showSame ? changes : changes.filter((c) => c.kind !== 'same')

  return (
    <>
      <div className="rounded-[14px] bg-fp-accent-soft px-4 py-3">
        <p className="text-[13.5px] leading-[1.55] text-fp-text">
          {plan.summary}
        </p>
        <div className="mt-[6px] flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-[12px] font-semibold text-fp-text-2">
            {summaryLine(view)}
          </p>
          {onUndoEdits ? (
            <button
              type="button"
              onClick={onUndoEdits}
              className="text-[12px] font-bold text-fp-accent-ink hover:underline"
            >
              Undo my edits
            </button>
          ) : null}
        </div>
      </div>

      {plan.notes.length > 0 ? (
        <ul className="flex flex-col gap-[6px]">
          {plan.notes.map((note) => (
            <li
              key={note}
              className="flex items-start gap-2 text-[12.5px] leading-[1.5] text-fp-text-2"
            >
              <Info
                size={14}
                strokeWidth={2}
                className="mt-[2px] shrink-0 text-fp-text-3"
              />
              {note}
            </li>
          ))}
        </ul>
      ) : null}

      <PillSwitch<TxType>
        label="Category type"
        options={TYPES}
        value={type}
        onChange={setType}
      />

      <section>
        <h3 className={HEADING}>Your new categories</h3>
        <div className={CARD}>
          {view.roots[type].map((node) => (
            <div key={node.key}>
              {[node, ...node.children].map((n) => (
                <PlanNodeRow
                  key={n.key}
                  node={n}
                  isChild={n !== node}
                  onRename={(name) => onEdit((p) => renameItem(p, n.key, name))}
                  onIcon={() => setPicking(n.key)}
                  onDrop={() => onEdit((p) => dropItem(p, n.key))}
                />
              ))}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className={HEADING}>What happens to your current categories</h3>
        <div className={CARD}>
          {shown.length === 0 ? (
            <p className="px-4 py-3 text-[13px] text-fp-text-3">
              Nothing changes here.
            </p>
          ) : (
            shown.map((change) => {
              const block = retargetBlock(plan, catalog, change.categoryId)
              return (
                <PlanChangeRow
                  key={change.categoryId}
                  change={change}
                  targets={view.targets[type]}
                  locked={block ? LOCKED[block] : null}
                  onRetarget={(target) =>
                    onEdit((p) =>
                      retarget(p, catalog, change.categoryId, target),
                    )
                  }
                />
              )
            })
          )}
        </div>
        {same.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowSame((v) => !v)}
            className="mt-2 text-[12.5px] font-bold text-fp-accent-ink hover:underline"
          >
            {showSame
              ? 'Hide the ones that stay as they are'
              : `Show ${plural(same.length, 'category', 'categories')} that stay as they are`}
          </button>
        ) : null}
      </section>

      <IconPicker
        open={picking !== null}
        onOpenChange={(open) => {
          if (!open) setPicking(null)
        }}
        value={isIconId(pickingItem?.icon) ? pickingItem.icon : null}
        color={pickingNode?.color ?? '#64748B'}
        onSelect={(icon) => {
          if (picking && icon) onEdit((p) => setItemIcon(p, picking, icon))
        }}
      />
    </>
  )
}

function summaryLine(view: PlanView): string {
  const { added, merged, reshaped, moving } = view.stats
  const parts = [
    added > 0 ? `${added} new` : null,
    merged > 0 ? `${merged} merged` : null,
    reshaped > 0 ? `${reshaped} renamed or moved` : null,
  ].filter((p): p is string => p !== null)
  if (parts.length === 0) return 'No changes to your categories.'
  const entries =
    moving > 0 ? ` · ${plural(moving, 'entry moves', 'entries move')}` : ''
  return parts.join(' · ') + entries
}
