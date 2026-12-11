import type { LocalBill, LocalGoal } from '#/db/types'
import type { YearAhead } from '#/features/planning/data/yearAhead'
import type { CurrencyCode } from '#/lib/currency'
import { monthBreakdown, monthHead } from '#/features/planning/view/yearView'
import { MonthBreakdownList } from './MonthBreakdownList'

type Props = {
  ahead: YearAhead
  bills: ReadonlyArray<LocalBill>
  goals: ReadonlyArray<LocalGoal>
  base: CurrencyCode
  onOpen: (kind: 'bill' | 'goal', id: string) => void
}

/** Year ahead as month cards (mobile, D22): each month's breakdown, one card a month. */
export function YearMonthCards({ ahead, bills, goals, base, onOpen }: Props) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
      {ahead.months.map((m, i) => {
        const head = monthHead(ahead.months, i)
        return (
          <section
            key={m.month}
            aria-label={head.year ? `${head.name} ${head.year}` : head.name}
            className="rounded-[16px] border border-fp-border bg-fp-surface p-4 shadow-fp"
          >
            <h3 className="text-[15px] font-extrabold">
              {head.name}
              {head.year ? (
                <span className="ms-1 text-fp-text-3">{head.year}</span>
              ) : null}
            </h3>
            <div className="mt-3">
              <MonthBreakdownList
                breakdown={monthBreakdown(ahead, i, bills, goals, base)}
                onOpen={onOpen}
              />
            </div>
          </section>
        )
      })}
    </div>
  )
}
