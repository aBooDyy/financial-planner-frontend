import type { ShortItem } from '#/features/planning/data/shortfall'
import { money } from '#/features/planning/view/format'
import type { CurrencyCode } from '#/lib/currency'

const HATCH =
  'bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--fp-danger-fill)_55%,transparent)_0_5px,color-mix(in_srgb,var(--fp-danger-fill)_25%,transparent)_5px_10px)]'

/** What it needs by its date as one bar: already set aside, still to come, missing. */
export function ShortBar({
  item,
  currency,
}: {
  item: ShortItem
  currency: CurrencyCode
}) {
  const scale = Math.max(item.total, 1)
  const pct = (v: number) => `${(Math.max(0, v) / scale) * 100}%`
  const parts = [
    {
      key: 'already',
      label: 'Set aside',
      value: item.already,
      swatch: 'bg-fp-accent',
    },
    {
      key: 'coming',
      label: 'Paydays will add',
      value: item.coming,
      swatch: 'bg-fp-chart-set-aside',
    },
    {
      key: 'short',
      label: 'Missing',
      value: item.shortBy,
      swatch: HATCH,
    },
  ]
  return (
    <div className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={`${money(item.total, currency)} needed: ${parts.map((p) => `${p.label.toLowerCase()} ${money(p.value, currency)}`).join(', ')}`}
        className="flex h-[12px] overflow-hidden rounded-full bg-fp-surface-2"
      >
        {parts.map((p) =>
          p.value > 0 ? (
            <span
              key={p.key}
              className={p.swatch}
              style={{ width: pct(p.value) }}
            />
          ) : null,
        )}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-[12px]">
        {parts.map((p) => (
          <div key={p.key} className="min-w-0">
            <dt className="flex items-center gap-[6px] text-fp-text-3">
              <span
                aria-hidden
                className={`size-[8px] flex-none rounded-full ${p.swatch}`}
              />
              <span className="truncate">{p.label}</span>
            </dt>
            <dd
              className={`fp-sensitive mt-[2px] text-[13.5px] font-bold tabular-nums ${p.key === 'short' ? 'text-fp-danger' : 'text-fp-text'}`}
            >
              {money(p.value, currency)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
