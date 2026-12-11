import type { ReactNode } from 'react'
import { Dot } from '#/features/planning/components/kit/Spine'
import type {
  MonthBreakdown,
  MonthRow,
} from '#/features/planning/view/yearView'
import { cn } from '#/lib/utils'

type Props = {
  breakdown: MonthBreakdown
  onOpen: (kind: 'bill' | 'goal', id: string) => void
}

/** A month's money in order: coming in, falling due, put aside for later, and what's left. */
export function MonthBreakdownList({ breakdown, onOpen }: Props) {
  const { income, due, paidFromIncome, saving, savingTotal, left } = breakdown
  if (!income && due.length === 0 && saving.length === 0)
    return (
      <p className="text-[12.5px] text-fp-text-3">
        Nothing planned this month.
      </p>
    )
  return (
    <div className="flex flex-col gap-3 text-[12.5px]">
      {income ? (
        <Line label="Coming in">
          <span className="fp-sensitive font-bold text-fp-accent-ink tabular-nums">
            +{income}
          </span>
        </Line>
      ) : null}
      {due.length > 0 ? (
        <Section
          title="Due this month"
          total={paidFromIncome ? `${paidFromIncome} from income` : null}
        >
          {due.map((r) => (
            <Row key={r.key} row={r} onOpen={onOpen} />
          ))}
        </Section>
      ) : null}
      {saving.length > 0 ? (
        <Section title="Put aside for later" total={savingTotal}>
          {saving.map((r) => (
            <Row key={r.key} row={r} onOpen={onOpen} setAside />
          ))}
        </Section>
      ) : null}
      {left ? (
        <div className="border-t border-fp-border pt-2">
          <Line label="Left after bills and saving">
            <span
              className={cn(
                'fp-sensitive font-extrabold tabular-nums',
                left.short && 'text-fp-warn',
              )}
            >
              {left.amount}
            </span>
          </Line>
        </div>
      ) : null}
    </div>
  )
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="font-semibold text-fp-text-2">{label}</span>
      {children}
    </div>
  )
}

function Section({
  title,
  total,
  children,
}: {
  title: string
  total: string | null
  children: ReactNode
}) {
  return (
    <section aria-label={title}>
      <div className="mb-[6px] flex items-baseline justify-between gap-2">
        <span className="text-[10.5px] font-extrabold tracking-[0.07em] text-fp-text-3 uppercase">
          {title}
        </span>
        {total ? (
          <span className="fp-sensitive text-[11px] text-fp-text-3 tabular-nums">
            {total}
          </span>
        ) : null}
      </div>
      <ul className="flex flex-col gap-[6px]">{children}</ul>
    </section>
  )
}

function Row({
  row,
  onOpen,
  setAside = false,
}: {
  row: MonthRow
  onOpen: Props['onOpen']
  setAside?: boolean
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(row.kind, row.ownerId)}
        className="flex w-full items-center gap-2 text-start"
      >
        <Dot color={row.color} />
        <span className="min-w-0 flex-1 truncate font-semibold">
          {row.name}
        </span>
        <span className="flex-none text-[11.5px] text-fp-text-3">
          {row.note}
        </span>
        <span
          className={cn(
            'fp-sensitive flex-none font-bold tabular-nums',
            setAside && 'text-fp-transfer',
          )}
        >
          {row.amount}
        </span>
      </button>
    </li>
  )
}
