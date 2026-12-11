import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { ChevronDown, X } from 'lucide-react'
import type { LocalBill, LocalGoal } from '#/db/types'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import type { PayCalendar } from '#/features/planning/data/payPeriods'
import type { BillStatus, GoalStatus } from '#/features/planning/data/status'
import type { YearAhead } from '#/features/planning/data/yearAhead'
import type { RatesMap } from '#/lib/config/rates'
import type { CurrencyCode } from '#/lib/currency'
import {
  figure,
  money,
  monthYear,
  plural,
} from '#/features/planning/view/format'
import {
  groupNotes,
  monthBreakdown,
  monthHead,
  monthlyBillLanes,
  laneWidths,
} from '#/features/planning/view/yearView'
import { TooltipProvider } from '#/components/ui/tooltip'
import { cn } from '#/lib/utils'
import { Dot } from '#/features/planning/components/kit/Spine'
import { billLanes, goalLanes } from '#/features/planning/view/yearLanes'
import type {
  LaneFill,
  LaneMonth,
  LaneStatus,
} from '#/features/planning/view/yearLanes'
import { LaneTip } from './LaneTip'
import { MonthBreakdownList } from './MonthBreakdownList'

type Props = {
  ahead: YearAhead
  bills: ReadonlyArray<LocalBill>
  goals: ReadonlyArray<LocalGoal>
  base: CurrencyCode
  rates: RatesMap
  calendar: PayCalendar
  goalStatus: Readonly<Record<string, GoalStatus | undefined>>
  billStatus: Readonly<Record<string, BillStatus | undefined>>
  onOpen: (kind: 'bill' | 'goal', id: string) => void
  onReview: () => void
  /** Narrower columns, so a phone shows a few months beside the labels. */
  compact?: boolean
  /** Sits above the grid, inside the card and outside its sideways scroll. */
  header?: ReactNode
}

const LABEL =
  'sticky start-0 z-[2] flex min-w-0 flex-col justify-center border-e border-fp-border bg-fp-surface py-2'

/**
 * Grid placement for month column `i` (0-based) spanning `span` columns, on grid row `row`.
 * Rows are explicit so a goal's target cell can sit on top of its bar.
 */
const at = (row: number, i: number, span = 1): CSSProperties => ({
  gridRow: row,
  gridColumn: `${i + 2} / span ${span}`,
})

/**
 * Year ahead as lanes (design §5.1): month columns, income, monthly bills, a lane per
 * bill saved up for (ramp, then a marker on its due month), a bar per goal to its finish, and
 * what is set aside each month. Scrolls sideways; the label column sticks.
 */
export function YearLanes({
  ahead,
  bills,
  goals,
  base,
  rates,
  calendar,
  goalStatus,
  billStatus,
  onOpen,
  onReview,
  compact = false,
  header,
}: Props) {
  const [openMonth, setOpenMonth] = useState<number | null>(null)
  const [monthlyOpen, setMonthlyOpen] = useState(false)
  const { months } = ahead
  const n = months.length
  const { label: labelWidth, month: monthWidth } = laneWidths(compact)
  const grid: CSSProperties = {
    gridTemplateColumns: `${labelWidth}px repeat(${n}, minmax(${monthWidth}px, 1fr))`,
    minWidth: labelWidth + n * monthWidth,
  }
  const bigLanes = billLanes(ahead, bills, billStatus)
  const monthlyLanes = monthlyBillLanes(ahead, bills)
  const notes = groupNotes(ahead, bills, goals, base, rates, calendar)
  const goalRows = goalLanes(ahead, goals, calendar, goalStatus)
  const maxSet = Math.max(1, ...months.map((m) => m.setAside.total))
  const range = `${monthYear(`${months[0].month}-01`)} – ${monthYear(`${months[n - 1].month}-01`)}`

  let next = 1
  const row = (
    label: ReactNode,
    cells: (col: (i: number, span?: number) => CSSProperties) => ReactNode,
    key: string,
  ) => {
    const r = next++
    return (
      <div key={key} className="contents">
        <div
          className={cn(LABEL, compact ? 'px-[10px]' : 'px-3')}
          style={{ gridRow: r, gridColumn: 1 }}
        >
          {label}
        </div>
        {cells((i, span) => at(r, i, span))}
      </div>
    )
  }
  const group = (title: string, note: string | null = null) => (
    <div
      className="flex border-t border-fp-border pt-[14px] pb-[6px]"
      style={{ gridRow: next++, gridColumn: `1 / span ${n + 1}` }}
    >
      <span className="sticky start-[14px] ms-[14px] flex items-baseline gap-[10px] whitespace-nowrap">
        <span className="text-[11px] font-extrabold tracking-[0.07em] text-fp-text-3 uppercase">
          {title}
        </span>
        {note ? (
          <span className="fp-sensitive text-[11.5px] text-fp-text-3">
            {note}
          </span>
        ) : null}
      </span>
    </div>
  )

  return (
    <TooltipProvider delayDuration={150}>
      <div className="overflow-hidden rounded-[16px] border border-fp-border bg-fp-surface shadow-fp">
        {header}
        <div className="overflow-x-auto overscroll-x-contain">
          <div className="isolate grid" style={grid}>
            {row(
              <span className="text-[11px] font-extrabold text-fp-text-3 uppercase">
                {range}
              </span>,
              (col) =>
                months.map((m, i) => {
                  const head = monthHead(months, i)
                  return (
                    <Popover
                      key={m.month}
                      open={openMonth === i}
                      onOpenChange={(open) =>
                        setOpenMonth((cur) =>
                          open ? i : cur === i ? null : cur,
                        )
                      }
                    >
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          className={cn(
                            'flex flex-col items-center justify-center py-2 text-[13px] font-extrabold',
                            i === 0 && 'text-fp-accent-ink',
                            openMonth === i
                              ? 'bg-fp-accent-soft'
                              : 'hover:bg-fp-surface-2',
                          )}
                          style={col(i)}
                        >
                          {head.name}
                          {head.year ? (
                            <span className="text-[10.5px] font-bold text-fp-text-3">
                              {head.year}
                            </span>
                          ) : null}
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-[320px] p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <p className="text-[14px] font-extrabold">
                            {monthYear(`${m.month}-01`)}
                          </p>
                          <button
                            type="button"
                            onClick={() => setOpenMonth(null)}
                            aria-label="Close"
                            className="flex size-[26px] flex-none items-center justify-center rounded-[8px] bg-fp-surface-2 text-fp-text-2 transition hover:text-fp-text"
                          >
                            <X size={15} strokeWidth={2} />
                          </button>
                        </div>
                        <MonthBreakdownList
                          breakdown={monthBreakdown(
                            ahead,
                            i,
                            bills,
                            goals,
                            base,
                          )}
                          onOpen={(kind, id) => {
                            setOpenMonth(null)
                            onOpen(kind, id)
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                  )
                }),
              'head',
            )}

            {/* Income */}
            {group('Income')}
            {row(
              <span className="text-[13px] font-bold">Coming in</span>,
              (col) =>
                months.map((m, i) => (
                  <span
                    key={m.month}
                    className="fp-sensitive flex items-center justify-center py-2 text-[12px] font-bold text-fp-accent-ink tabular-nums"
                    style={col(i)}
                  >
                    {m.income > 0 ? `+${figure(m.income, base)}` : '—'}
                  </span>
                )),
              'income',
            )}

            {/* Bills */}
            {group('Bills', notes.bills)}
            {row(
              <button
                type="button"
                aria-expanded={monthlyOpen}
                onClick={() => setMonthlyOpen((o) => !o)}
                className="flex min-w-0 items-center gap-2 text-start"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[13px] font-bold">Monthly bills</span>
                  <span className="text-[11px] text-fp-text-3">
                    {plural(monthlyLanes.length, 'bill')}
                  </span>
                </span>
                <ChevronDown
                  aria-hidden
                  size={15}
                  className={cn(
                    'flex-none text-fp-text-3 transition-transform',
                    monthlyOpen && 'rotate-180',
                  )}
                />
              </button>,
              (col) =>
                months.map((m, i) => (
                  <span
                    key={m.month}
                    className="fp-sensitive flex items-center justify-center py-2 text-[12px] font-bold text-fp-text-2 tabular-nums"
                    style={col(i)}
                  >
                    {m.monthlyBills.total > 0
                      ? figure(m.monthlyBills.total, base)
                      : '—'}
                  </span>
                )),
              'monthly',
            )}
            {monthlyOpen
              ? monthlyLanes.map((lane) =>
                  row(
                    <button
                      type="button"
                      onClick={() => onOpen('bill', lane.billId)}
                      className="flex min-w-0 flex-col text-start"
                    >
                      <span className="flex items-center gap-[6px] text-[13px] font-bold">
                        <Dot color={lane.color} />
                        <span className="truncate">{lane.name}</span>
                      </span>
                      <span className="truncate text-[11px] text-fp-text-3">
                        {lane.sub}
                      </span>
                    </button>,
                    (col) =>
                      lane.dates.map((dates, i) =>
                        dates.length > 0 ? (
                          <span
                            key={months[i].month}
                            title={dates.join(', ')}
                            className="flex items-center justify-center py-2 text-[11px] font-semibold text-fp-text-3"
                            style={col(i)}
                          >
                            {dates.length > 1
                              ? `${dates[0]} +${dates.length - 1}`
                              : dates[0]}
                          </span>
                        ) : null,
                      ),
                    `monthly-${lane.billId}`,
                  ),
                )
              : null}
            {bigLanes.map((lane) =>
              row(
                <LaneLabel
                  name={lane.name}
                  color={lane.color}
                  sub={lane.sub}
                  status={lane.status}
                  onClick={() => onOpen('bill', lane.billId)}
                />,
                (col) => (
                  <>
                    {lane.ramps.map((r) => (
                      <span
                        key={`r${r.from}`}
                        className="flex flex-col justify-center gap-1 px-1"
                        style={col(r.from, r.to - r.from + 1)}
                      >
                        <FillBar fill={r.fill} short={r.short} />
                        <MonthCells
                          months={r.months}
                          color={lane.color}
                          className="text-fp-transfer"
                          onActivate={() => onOpen('bill', lane.billId)}
                        />
                      </span>
                    ))}
                    {lane.markers.map((mk) => (
                      <LaneTip
                        key={`m${mk.index}`}
                        tip={mk.tip}
                        onActivate={() => onOpen('bill', lane.billId)}
                        className="flex flex-col items-center justify-center py-2 hover:bg-fp-surface-2"
                        style={col(mk.index)}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            'size-[10px] rotate-45 rounded-[2px]',
                            mk.short && 'ring-2 ring-fp-warn',
                          )}
                          style={{ background: lane.color }}
                        />
                        <span
                          className={cn(
                            'fp-sensitive mt-1 text-[12px] font-extrabold tabular-nums',
                            mk.short && 'text-fp-warn',
                          )}
                        >
                          {mk.amount}
                        </span>
                        <span className="text-[10.5px] text-fp-text-3">
                          {mk.date}
                        </span>
                      </LaneTip>
                    ))}
                  </>
                ),
                `bill-${lane.billId}`,
              ),
            )}

            {/* Goals */}
            {goalRows.length > 0 ? group('Goals', notes.goals) : null}
            {goalRows.map((g) =>
              row(
                <LaneLabel
                  name={g.name}
                  color={g.color}
                  sub={g.sub}
                  status={g.span ? g.status : null}
                  onClick={() => onOpen('goal', g.goalId)}
                />,
                (col) => (
                  <>
                    {g.span ? (
                      <span
                        role="group"
                        aria-label={`${g.name}: ${g.status.text}`}
                        className={cn(
                          'my-2 flex flex-col justify-center gap-[3px] rounded-[8px] px-1 py-[5px] text-[11.5px] font-bold',
                          g.paused && 'opacity-50',
                          g.status.warn && 'text-fp-warn',
                        )}
                        style={{
                          ...col(g.span.from, g.span.to - g.span.from + 1),
                          background: g.status.warn
                            ? 'color-mix(in srgb, var(--fp-warn) 15%, transparent)'
                            : `color-mix(in srgb, ${g.color} 15%, transparent)`,
                        }}
                      >
                        <MonthCells
                          months={g.months}
                          color={g.color}
                          onActivate={() => onOpen('goal', g.goalId)}
                        />
                        {g.fill ? (
                          <FillBar
                            fill={g.fill}
                            short={g.slips}
                            color={g.color}
                            thin
                          />
                        ) : null}
                      </span>
                    ) : (
                      <span
                        className="flex items-center px-2 text-[11.5px] text-fp-text-3"
                        style={col(0, n)}
                      >
                        {g.status.text}
                      </span>
                    )}
                    {g.target ? (
                      <span
                        className="fp-sensitive pointer-events-none z-[1] my-2 flex items-center justify-center rounded-[8px] border-[1.5px] text-[11px] font-extrabold"
                        style={{ ...col(g.target.index), borderColor: g.color }}
                      >
                        {g.target.amount}
                      </span>
                    ) : null}
                  </>
                ),
                `goal-${g.goalId}`,
              ),
            )}

            {/* Set aside */}
            {group('Set aside each month')}
            {row(
              <button
                type="button"
                onClick={onReview}
                className="flex flex-col text-start"
              >
                <span className="text-[13px] font-bold">Total set aside</span>
                <span className="text-[11px] text-fp-text-3">
                  bills + goals
                </span>
              </button>,
              (col) =>
                months.map((m, i) => (
                  <button
                    key={m.month}
                    type="button"
                    onClick={() => setOpenMonth(i)}
                    aria-label={`${monthYear(`${m.month}-01`)}: ${money(m.setAside.total, base)} set aside`}
                    className="flex flex-col items-center justify-center gap-1 px-2 py-2 hover:bg-fp-surface-2"
                    style={col(i)}
                  >
                    <span className="fp-sensitive text-[11.5px] font-extrabold text-fp-transfer tabular-nums">
                      {m.setAside.total > 0
                        ? figure(m.setAside.total, base)
                        : '—'}
                    </span>
                    <span
                      className="flex h-[6px] gap-px self-start overflow-hidden rounded-full"
                      style={{ width: `${(m.setAside.total / maxSet) * 100}%` }}
                    >
                      {m.setAside.byOwner.map((o) => (
                        <span
                          key={`${o.kind}${o.ownerId}`}
                          style={{
                            flexGrow: o.amount,
                            background: o.color || 'var(--fp-chart-set-aside)',
                          }}
                        />
                      ))}
                    </span>
                  </button>
                )),
              'setaside',
            )}
            <div
              aria-hidden
              className="pointer-events-none -z-1 bg-fp-accent-soft opacity-60"
              style={{ gridRow: `1 / ${next}`, gridColumn: 2 }}
            />
          </div>
        </div>
        <p className="border-t border-fp-border px-4 py-2 text-[12px] text-fp-text-3">
          Tap a month to see everything in it. Tap a bill or goal to open it.
        </p>
      </div>
    </TooltipProvider>
  )
}

function LaneLabel({
  name,
  color,
  sub,
  status,
  onClick,
}: {
  name: string
  color: string
  sub: string
  status: LaneStatus | null
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 flex-col text-start"
    >
      <span className="flex items-center gap-[6px] text-[13px] font-bold">
        <Dot color={color} />
        <span className="truncate">{name}</span>
      </span>
      <span className="fp-sensitive truncate text-[11px] text-fp-text-3">
        {sub}
      </span>
      {status ? (
        <span
          title={status.text}
          className={cn(
            'fp-sensitive truncate text-[11px] font-semibold',
            status.warn ? 'text-fp-warn' : 'text-fp-text-2',
          )}
        >
          {status.text}
        </span>
      ) : null}
    </button>
  )
}

/** Set aside already (solid), still planned (light), and any shortfall (warn) of the whole. */
function FillBar({
  fill,
  short,
  color,
  thin = false,
}: {
  fill: LaneFill
  short: boolean
  color?: string
  thin?: boolean
}) {
  const solid = color ?? 'var(--fp-chart-set-aside)'
  return (
    <span
      aria-hidden
      className={cn(
        'flex w-full overflow-hidden rounded-full',
        thin ? 'h-[3px]' : 'h-2',
        short ? 'bg-fp-warn/30' : 'bg-fp-transfer-soft',
      )}
    >
      <span style={{ width: `${fill.saved * 100}%`, background: solid }} />
      <span
        style={{
          width: `${fill.planned * 100}%`,
          background: `color-mix(in srgb, ${solid} 40%, transparent)`,
        }}
      />
    </span>
  )
}

/** One figure per month column of a span, each explaining itself on hover or tap. */
function MonthCells({
  months,
  color,
  className,
  onActivate,
}: {
  months: LaneMonth[]
  color: string
  className?: string
  onActivate: () => void
}) {
  return (
    <span
      className={cn(
        'fp-sensitive grid w-full text-center text-[11px] font-bold tabular-nums',
        className,
      )}
      style={{
        gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))`,
      }}
    >
      {months.map((m) => (
        <LaneTip
          key={m.tip.title}
          tip={m.tip}
          onActivate={onActivate}
          className={cn(
            'min-h-[18px] truncate rounded-[6px] hover:bg-fp-surface/60',
            m.target && 'ring-[1.5px]',
          )}
          style={
            m.target ? { ['--tw-ring-color' as string]: color } : undefined
          }
        >
          {m.amount ? `+${m.amount}` : ''}
        </LaneTip>
      ))}
    </span>
  )
}
