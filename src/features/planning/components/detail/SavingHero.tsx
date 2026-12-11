import { StatusChip } from '#/features/planning/components/kit/StatusChip'
import type { Chip } from '#/features/planning/view/itemCopy'
import type { SavingFill } from '#/features/planning/view/savingView'
import { cn } from '#/lib/utils'

type Props = {
  title: string
  when: string | null
  figure: string
  fill: SavingFill
  color: string
  chips: Chip[]
  lines: string[]
  /** A smaller card, for a later payment under the current one. */
  compact?: boolean
}

/** What is saved toward one payment or target, what the plan adds, and how it is pacing. */
export function SavingHero({
  title,
  when,
  figure,
  fill,
  color,
  chips,
  lines,
  compact = false,
}: Props) {
  return (
    <section
      aria-label={title}
      className={cn(
        'rounded-[16px] bg-fp-surface-2',
        compact ? 'px-4 py-3' : 'px-4 py-[14px]',
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] font-bold text-fp-text-2">{title}</span>
        {when ? (
          <span className="flex-none text-[12px] text-fp-text-3">{when}</span>
        ) : null}
      </div>
      <div
        className={cn(
          'fp-sensitive mt-1 font-extrabold tracking-[-0.02em] tabular-nums',
          compact ? 'text-[17px]' : 'text-[23px]',
        )}
      >
        {figure}
      </div>
      <SavingBar fill={fill} color={color} />
      <Legend fill={fill} color={color} />
      <div className="mt-2 flex flex-wrap gap-[6px]">
        {chips.map((c) => (
          <StatusChip key={c.label} tone={c.tone}>
            {c.label}
          </StatusChip>
        ))}
      </div>
      {lines.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-[2px] text-[12.5px] text-fp-text-2">
          {lines.map((l) => (
            <li key={l} className="fp-sensitive">
              {l}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

const planned = (color: string) =>
  `color-mix(in srgb, ${color} 35%, transparent)`

function SavingBar({ fill, color }: { fill: SavingFill; color: string }) {
  return (
    <div className="relative mt-[10px]">
      <div
        aria-hidden
        className="flex h-[10px] overflow-hidden rounded-full bg-fp-surface"
      >
        <span style={{ width: `${fill.saved * 100}%`, background: color }} />
        <span
          style={{
            width: `${fill.planned * 100}%`,
            background: planned(color),
          }}
        />
        <span
          className="bg-fp-danger/40"
          style={{ width: `${fill.short * 100}%` }}
        />
      </div>
      {fill.expected !== null ? (
        <span
          aria-hidden
          data-testid="expected-tick"
          className="absolute -top-[3px] h-[16px] w-[2px] -translate-x-1/2 rounded-full bg-fp-text rtl:translate-x-1/2"
          style={{ insetInlineStart: `${fill.expected * 100}%` }}
        />
      ) : null}
    </div>
  )
}

function Legend({ fill, color }: { fill: SavingFill; color: string }) {
  const items = [
    { key: 'saved', label: 'Set aside', swatch: color, show: true },
    {
      key: 'planned',
      label: 'Planned',
      swatch: planned(color),
      show: fill.planned > 0,
    },
    {
      key: 'short',
      label: 'Not covered',
      swatch: 'color-mix(in srgb, var(--fp-danger) 40%, transparent)',
      show: fill.short > 0,
    },
  ].filter((i) => i.show)
  return (
    <div className="mt-[6px] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-fp-text-3">
      {items.map((i) => (
        <span key={i.key} className="flex items-center gap-1">
          <span
            aria-hidden
            className="size-[8px] rounded-full"
            style={{ background: i.swatch }}
          />
          {i.label}
        </span>
      ))}
      {fill.expected !== null ? (
        <span className="flex items-center gap-1">
          <span
            aria-hidden
            className="h-[10px] w-[2px] rounded-full bg-fp-text"
          />
          Where the plan expected today
        </span>
      ) : null}
    </div>
  )
}
