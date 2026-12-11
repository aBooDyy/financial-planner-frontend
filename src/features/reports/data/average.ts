import { formatMoneyRounded } from '#/lib/currency'
import type { CurrencyCode } from '#/lib/currency'
import { daysIn } from '#/features/transactions/data/planning'
import type { ReportWindow } from './range'

export type AverageUnit = 'day' | 'week' | 'month'

type Span = Pick<ReportWindow, 'start' | 'dataEnd'>

/** About a month or less reads per day, up to about a quarter per week, longer per month. */
export function averageUnitOf(span: Span): AverageUnit {
  const days = daysIn({ start: span.start, end: span.dataEnd })
  return days <= 45 ? 'day' : days <= 100 ? 'week' : 'month'
}

const daysInMonth = (y: number, m: number): number =>
  new Date(y, m + 1, 0).getDate()

/** Calendar months covered, each partly covered month counted by its share of days. */
export function monthsCovered(span: Span): number {
  let months = 0
  let y = span.start.getFullYear()
  let m = span.start.getMonth()
  while (new Date(y, m, 1) <= span.dataEnd) {
    const first = new Date(y, m, 1)
    const last = new Date(y, m, daysInMonth(y, m))
    const from = span.start > first ? span.start : first
    const to = span.dataEnd < last ? span.dataEnd : last
    months += daysIn({ start: from, end: to }) / daysInMonth(y, m)
    m += 1
    if (m === 12) {
      m = 0
      y += 1
    }
  }
  return months
}

function unitsIn(span: Span, unit: AverageUnit): number {
  if (unit === 'month') return monthsCovered(span)
  const days = daysIn({ start: span.start, end: span.dataEnd })
  return unit === 'week' ? days / 7 : days
}

/** "avg SR 43 / day" over the days that have data, so a running period isn't diluted. */
export function averageCaption(
  total: number,
  span: Span,
  base: CurrencyCode,
): string {
  const unit = averageUnitOf(span)
  const per = total / Math.max(unitsIn(span, unit), 1e-9)
  return `avg ${formatMoneyRounded(per, base)} / ${unit}`
}
