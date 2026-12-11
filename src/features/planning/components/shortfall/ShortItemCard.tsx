import { ChevronDown } from 'lucide-react'
import { MicroLabel } from '#/features/planning/components/kit/MicroLabel'
import { Spine } from '#/features/planning/components/kit/Spine'
import type { OwnerKind } from '#/features/planning/data/funding'
import type { ShortItem } from '#/features/planning/data/shortfall'
import { money, plural } from '#/features/planning/view/format'
import {
  ORDER_NOTE,
  causeText,
  changeOptions,
  itemWhen,
} from '#/features/planning/view/shortfall'
import type { ChangeTarget } from '#/features/planning/view/shortfall'
import type { CurrencyCode } from '#/lib/currency'
import { cn } from '#/lib/utils'
import { OwnerRow } from './OwnerRow'
import { ShortBar } from './ShortBar'

export type OwnerLook = { name: string; color: string; currency: CurrencyCode }

const SHOWN = 4

type Props = {
  item: ShortItem
  ownerOf: (kind: OwnerKind, id: string) => OwnerLook
  base: CurrencyCode
  /** Money in the wallets not set aside yet, base currency. */
  free: number
  today: string
  open: boolean
  onToggle: () => void
  onOpenOwner: (kind: OwnerKind, id: string) => void
  onChange: (target: ChangeTarget) => void
}

/** One bill or goal that won't be ready: when, how far off, why, and what can change. */
export function ShortItemCard({
  item,
  ownerOf,
  base,
  free,
  today,
  open,
  onToggle,
  onOpenOwner,
  onChange,
}: Props) {
  const owner = ownerOf(item.kind, item.ownerId)
  return (
    <li className="rounded-[16px] border border-fp-border bg-fp-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-stretch gap-3 px-[14px] py-3 text-start"
      >
        <Spine color={owner.color} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-extrabold">
            {owner.name}
          </span>
          <span className="block text-[12.5px] text-fp-text-2">
            {itemWhen(item, today)}
          </span>
        </span>
        <span className="flex flex-none items-center gap-2">
          <span className="fp-sensitive text-[14px] font-extrabold text-fp-danger tabular-nums">
            {money(item.shortBy, owner.currency)} short
          </span>
          <ChevronDown
            aria-hidden
            size={17}
            className={cn(
              'text-fp-text-3 transition-transform',
              open && 'rotate-180',
            )}
          />
        </span>
      </button>

      {open ? (
        <div className="flex flex-col gap-4 border-t border-fp-border px-[14px] pt-3 pb-[14px]">
          <section className="flex flex-col gap-2">
            <MicroLabel>
              Needs {money(item.total, owner.currency)} by then
            </MicroLabel>
            <ShortBar item={item} currency={owner.currency} />
          </section>

          <section className="flex flex-col gap-2">
            <MicroLabel>Why</MicroLabel>
            <p className="fp-sensitive text-[13.5px] leading-[1.5] text-fp-text">
              {causeText(item, owner.currency, today)}
            </p>
            {item.cause.kind === 'crowded' ? (
              <PaidFirstList
                item={item}
                cause={item.cause}
                ownerOf={ownerOf}
                base={base}
                onOpenOwner={onOpenOwner}
              />
            ) : null}
          </section>

          <section className="flex flex-col gap-2">
            <MicroLabel>What you can change</MicroLabel>
            <ul className="flex flex-col gap-[6px]">
              {changeOptions({ item, name: owner.name, free, base }).map(
                (o) => (
                  <li key={o.key}>
                    <button
                      type="button"
                      onClick={() => onChange(o.key)}
                      className="flex w-full flex-col rounded-[12px] border border-fp-border-strong px-3 py-[9px] text-start hover:bg-fp-surface-2"
                    >
                      <span className="text-[13.5px] font-bold">{o.label}</span>
                      <span className="fp-sensitive text-[12.5px] text-fp-text-2">
                        {o.hint}
                      </span>
                    </button>
                  </li>
                ),
              )}
            </ul>
          </section>
        </div>
      ) : null}
    </li>
  )
}

function PaidFirstList({
  item,
  cause,
  ownerOf,
  base,
  onOpenOwner,
}: {
  item: ShortItem
  cause: Extract<ShortItem['cause'], { kind: 'crowded' }>
  ownerOf: (kind: OwnerKind, id: string) => OwnerLook
  base: CurrencyCode
  onOpenOwner: (kind: OwnerKind, id: string) => void
}) {
  const shown = cause.paidFirst.slice(0, SHOWN)
  const hidden = cause.paidFirst.slice(SHOWN)
  const paydays = item.paydays === 1 ? 'that payday' : 'those paydays'
  return (
    <div className="rounded-[12px] bg-fp-surface-2 p-2">
      <p className="px-2 pt-1 pb-[6px] text-[12.5px] font-semibold text-fp-text-2">
        Paid first from {paydays}. Lower one, push it later or make it
        nice-to-have to free up room:
      </p>
      {shown.map((p) => {
        const o = ownerOf(p.kind, p.ownerId)
        return (
          <OwnerRow
            key={`${p.kind}:${p.ownerId}`}
            name={o.name}
            color={o.color}
            amount={money(p.amount, base)}
            note={p.kind === 'bill' ? 'Bill' : 'Goal'}
            onOpen={() => onOpenOwner(p.kind, p.ownerId)}
          />
        )
      })}
      {cause.everyday > 0 ? (
        <OwnerRow
          name="Everyday spending"
          color="var(--fp-spend)"
          amount={money(cause.everyday, base)}
          note="Budgets counted in your plan"
        />
      ) : null}
      {hidden.length > 0 ? (
        <p className="fp-sensitive px-2 pt-1 text-[12px] text-fp-text-3">
          and {plural(hidden.length, 'other')} (
          {money(
            hidden.reduce((s, p) => s + p.amount, 0),
            base,
          )}
          )
        </p>
      ) : null}
      <p className="px-2 pt-2 pb-1 text-[12px] text-fp-text-3">{ORDER_NOTE}</p>
    </div>
  )
}
