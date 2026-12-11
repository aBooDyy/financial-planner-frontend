import { MicroLabel } from '#/features/planning/components/kit/MicroLabel'
import type { OwnerKind } from '#/features/planning/data/funding'
import type { PayCalendar } from '#/features/planning/data/payPeriods'
import type { PaycheckOverrun } from '#/features/planning/data/shortfall'
import { eachPeriod, money } from '#/features/planning/view/format'
import type { CurrencyCode } from '#/lib/currency'
import { OwnerRow } from './OwnerRow'
import type { OwnerLook } from './ShortItemCard'

/** The plan asks more of a paycheck than it brings: the two totals and who asks what. */
export function OverrunCard({
  overrun,
  calendar,
  base,
  ownerOf,
  onOpenOwner,
  onIncome,
}: {
  overrun: PaycheckOverrun
  calendar: PayCalendar
  base: CurrencyCode
  ownerOf: (kind: OwnerKind, id: string) => OwnerLook
  onOpenOwner: (kind: OwnerKind, id: string) => void
  onIncome: () => void
}) {
  const over = overrun.planned - overrun.income
  const totals = [
    { label: 'You earn', value: money(overrun.income, base), danger: false },
    { label: 'Plan asks', value: money(overrun.planned, base), danger: false },
    { label: 'Too much', value: money(over, base), danger: true },
  ]
  return (
    <section className="flex flex-col gap-3 rounded-[16px] border border-fp-danger-line bg-fp-danger-soft px-[14px] py-3">
      <MicroLabel>{eachPeriod(calendar)}</MicroLabel>
      <dl className="grid grid-cols-3 gap-2">
        {totals.map((t) => (
          <div key={t.label}>
            <dt className="text-[12px] text-fp-text-2">{t.label}</dt>
            <dd
              className={`fp-sensitive text-[16px] font-extrabold tabular-nums ${t.danger ? 'text-fp-danger' : 'text-fp-text'}`}
            >
              {t.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="rounded-[12px] bg-fp-surface p-2">
        <p className="px-2 pt-1 pb-[6px] text-[12.5px] font-semibold text-fp-text-2">
          Where it goes. Lower or push out any of these, or update your income:
        </p>
        {overrun.asks.map((a) => {
          const o = ownerOf(a.kind, a.ownerId)
          return (
            <OwnerRow
              key={`${a.kind}:${a.ownerId}`}
              name={o.name}
              color={o.color}
              amount={money(a.amount, base)}
              note={a.kind === 'bill' ? 'Bill' : 'Goal'}
              onOpen={() => onOpenOwner(a.kind, a.ownerId)}
            />
          )
        })}
        {overrun.everyday > 0 ? (
          <OwnerRow
            name="Everyday spending"
            color="var(--fp-spend)"
            amount={money(overrun.everyday, base)}
            note="Budgets counted in your plan"
          />
        ) : null}
        <OwnerRow
          name="Your income"
          color="var(--fp-accent)"
          amount={money(overrun.income, base)}
          note="Update it if you earn more"
          onOpen={onIncome}
        />
      </div>
    </section>
  )
}
