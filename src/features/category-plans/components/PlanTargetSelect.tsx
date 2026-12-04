import { ReasonTooltip } from '#/components/ReasonTooltip'
import { IconChip } from '#/components/icons/IconChip'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import type { MoveTarget } from '#/features/categories/data/moveTargets'
import { KEEP } from '#/features/category-plans/data/planEdits'
import { cn } from '#/lib/utils'

type Props = {
  label: string
  /** The plan's categories of the same type, each followed by its subcategories. */
  targets: ReadonlyArray<MoveTarget>
  /** A target's key, or `KEEP`. */
  value: string
  /** Why it can't go anywhere else; the select is then locked. */
  locked: string | null
  onChange: (target: string) => void
}

/** Where one current category ends up: kept as itself, or merged into one of the plan's. */
export function PlanTargetSelect({
  label,
  targets,
  value,
  locked,
  onChange,
}: Props) {
  return (
    <ReasonTooltip reason={locked}>
      <div tabIndex={locked ? 0 : undefined} className="min-w-0 rounded-[12px]">
        <Select
          value={value}
          onValueChange={onChange}
          disabled={locked !== null}
        >
          <SelectTrigger aria-label={label} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-[320px]">
            <SelectItem value={KEEP} className="font-semibold">
              Keep as its own category
            </SelectItem>
            <SelectSeparator />
            {targets.map((t) => (
              <SelectItem
                key={t.id}
                value={t.id}
                className={cn(t.parentName && 'ps-7')}
                textValue={t.label}
              >
                <IconChip
                  id={t.icon}
                  color={t.color}
                  size={22}
                  iconSize={13}
                  className="rounded-[7px]"
                />
                <span
                  className={cn('truncate', !t.parentName && 'font-semibold')}
                >
                  {t.parentName ? (
                    <span className="text-fp-text-3 in-data-[slot=select-item]:hidden">
                      {t.parentName} ›{' '}
                    </span>
                  ) : null}
                  {t.name}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </ReasonTooltip>
  )
}
