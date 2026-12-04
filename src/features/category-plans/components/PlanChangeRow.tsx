import { ArrowRight } from 'lucide-react'
import { IconChip } from '#/components/icons/IconChip'
import type { MoveTarget } from '#/features/categories/data/moveTargets'
import { KEEP } from '#/features/category-plans/data/planEdits'
import type {
  ChangeKind,
  PlanChange,
} from '#/features/category-plans/data/planView'
import { PlanBadge } from './PlanBadge'
import { PlanTargetSelect } from './PlanTargetSelect'

type Props = {
  change: PlanChange
  targets: ReadonlyArray<MoveTarget>
  locked: string | null
  onRetarget: (target: string) => void
}

const BADGE: Record<
  ChangeKind,
  { tone: 'merge' | 'change'; label: string } | null
> = {
  same: null,
  renamed: { tone: 'change', label: 'Renamed' },
  moved: { tone: 'change', label: 'Moved' },
  merged: { tone: 'merge', label: 'Merged' },
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/** One current category and where the plan sends it, which the user can change. */
export function PlanChangeRow({ change, targets, locked, onRetarget }: Props) {
  const badge = BADGE[change.kind]
  const kept = change.kind !== 'merged'
  return (
    <div className="flex flex-col gap-2 border-b border-fp-border px-4 py-[10px] last:border-b-0 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-[10px]">
        <IconChip id={change.icon} color={change.color} size={30} />
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13.5px] font-semibold">
              {change.label}
            </span>
            {badge ? (
              <PlanBadge tone={badge.tone}>{badge.label}</PlanBadge>
            ) : null}
          </div>
          <div className="truncate text-[12px] text-fp-text-3">
            {plural(change.entries, 'entry', 'entries')}
            {change.reason ? ` · ${change.reason}` : ''}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 sm:w-[46%] sm:shrink-0">
        <ArrowRight
          size={15}
          strokeWidth={2}
          className="shrink-0 text-fp-text-3 rtl:rotate-180"
        />
        <div className="min-w-0 flex-1">
          <PlanTargetSelect
            label={`Where ${change.label} goes`}
            // A kept category's own entry is the Keep option.
            targets={
              kept ? targets.filter((t) => t.id !== change.toKey) : targets
            }
            value={kept ? KEEP : change.toKey}
            locked={locked}
            onChange={onRetarget}
          />
        </div>
      </div>
    </div>
  )
}
