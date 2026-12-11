import { describe, expect, it } from 'vitest'
import { averageCaption, averageUnitOf, monthsCovered } from './average'

const span = (start: Date, dataEnd: Date) => ({ start, dataEnd })

describe('averageUnitOf', () => {
  it('reads a month per day, a quarter per week and longer per month', () => {
    expect(
      averageUnitOf(span(new Date(2026, 9, 1), new Date(2026, 9, 31))),
    ).toBe('day')
    expect(
      averageUnitOf(span(new Date(2026, 6, 1), new Date(2026, 8, 30))),
    ).toBe('week')
    expect(
      averageUnitOf(span(new Date(2026, 3, 1), new Date(2026, 8, 30))),
    ).toBe('month')
  })
})

describe('monthsCovered', () => {
  it('counts whole calendar months exactly', () => {
    expect(
      monthsCovered(span(new Date(2026, 3, 1), new Date(2026, 8, 30))),
    ).toBe(6)
  })

  it('counts a running month by its share of days', () => {
    expect(
      monthsCovered(span(new Date(2026, 0, 1), new Date(2026, 11, 11))),
    ).toBeCloseTo(11 + 11 / 31)
  })
})

describe('averageCaption', () => {
  it('divides by the days that have data, not the whole period', () => {
    expect(
      averageCaption(
        1000_00,
        span(new Date(2026, 11, 1), new Date(2026, 11, 10)),
        'SAR',
      ),
    ).toBe('avg SR 100 / day')
  })

  it('reads per week and per month', () => {
    expect(
      averageCaption(
        910_00,
        span(new Date(2026, 6, 1), new Date(2026, 8, 29)),
        'SAR',
      ),
    ).toBe('avg SR 70 / week')
    expect(
      averageCaption(
        6000_00,
        span(new Date(2026, 3, 1), new Date(2026, 8, 30)),
        'SAR',
      ),
    ).toBe('avg SR 1,000 / month')
  })
})
