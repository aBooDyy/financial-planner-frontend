import { describe, expect, it } from 'vitest'
import type { YearAhead, YearMonth } from '#/features/planning/data/yearAhead'
import { bill, goal, m } from '#/features/planned/testing/fixtures'
import { billLanes, goalLanes } from './yearLanes'

const month = (key: string): YearMonth => ({
  month: key,
  income: 0,
  monthlyBills: { total: 0, items: [] },
  bigBills: [],
  goalTargets: [],
  setAside: { total: 0, byOwner: [] },
  fromPay: null,
})

const insurance = bill({
  id: 'ins',
  name: 'Insurance',
  amount: m(1200),
  frequency: 'annual',
})

/** Due in Dec 2026; the next year's ramp starts saving on a payday in that same month. */
const annual: YearAhead = {
  months: ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02'].map((k, i) =>
    i === 2
      ? {
          ...month(k),
          bigBills: [
            {
              billId: 'ins',
              occurrence: '2026-12-10',
              amount: m(1200),
              amountBase: m(1200),
            },
          ],
        }
      : month(k),
  ),
  ramps: [
    {
      billId: 'ins',
      occurrence: '2026-12-10',
      from: '2026-10-25',
      amount: m(1200),
      setAside: m(400),
      perPaycheck: m(400),
      byMonth: { '2026-10': m(400), '2026-11': m(400) },
      short: 0,
    },
    {
      billId: 'ins',
      occurrence: '2027-12-10',
      from: '2026-12-25',
      amount: m(1200),
      setAside: 0,
      perPaycheck: m(100),
      byMonth: { '2026-12': m(100), '2027-01': m(100), '2027-02': m(100) },
      short: 0,
    },
  ],
  goals: [],
}

describe('saved-up bill lanes', () => {
  const [lane] = billLanes(annual, [insurance], {
    ins: { state: 'saving_up', setAside: m(400), behindBy: 0, shortBy: 0 },
  })

  it("keeps a ramp out of a due marker's column and tells its amount there", () => {
    expect(lane.markers.map((mk) => mk.index)).toEqual([2])
    expect(lane.ramps.map((r) => [r.from, r.to])).toEqual([
      [0, 1],
      [3, 4],
    ])
    expect(lane.markers[0].tip).toEqual({
      title: 'Due Dec 10, 2026',
      lines: [
        'SR 1,200',
        'Fully set aside by then',
        'Also sets aside SR 100 toward Dec 10, 2027',
      ],
    })
  })

  it('fills a ramp with what is saved and what is planned', () => {
    expect(lane.ramps[0].fill).toEqual({ saved: 1 / 3, planned: 2 / 3 })
    expect(lane.ramps[0].months.map((x) => x.amount)).toEqual(['400', '400'])
    expect(lane.ramps[0].months[1].tip.lines).toEqual([
      'Sets aside SR 400',
      'SR 1,200 of SR 1,200 by month end',
    ])
  })

  it('says how far along the next payment is', () => {
    expect(lane.status).toEqual({
      text: 'SR 400 saved · on track',
      warn: false,
    })
  })

  it('warns on a marker the plan cannot cover', () => {
    const short = {
      ...annual,
      ramps: [{ ...annual.ramps[0], short: m(300) }, annual.ramps[1]],
    }
    const [l] = billLanes(short, [insurance], {})
    expect(l.markers[0].short).toBe(true)
    expect(l.markers[0].tip.lines[1]).toBe('SR 300 short by then')
    expect(l.status).toBeNull()
  })
})

describe('goal lanes', () => {
  const car = goal({ id: 'car', name: 'Car', target: m(3000) })
  const ahead: YearAhead = {
    months: ['2026-10', '2026-11', '2026-12'].map(month),
    ramps: [],
    goals: [
      {
        goalId: 'car',
        from: '2026-10-25',
        finish: '2026-12-25',
        target: '2026-12-31',
        slips: false,
        slipsTo: null,
        paused: false,
        perPaycheck: m(500),
        byMonth: { '2026-10': m(500), '2026-11': m(500), '2026-12': m(500) },
      },
    ],
  }

  it('marks the goal date on its bar instead of covering it', () => {
    const [g] = goalLanes(
      ahead,
      [car],
      { kind: 'month', perYear: 12 },
      { car: { progress: m(1500), state: 'saving_up' } },
    )
    expect(g.target).toBeNull()
    expect(g.months.map((x) => x.target)).toEqual([false, false, true])
    expect(g.months[2].tip.lines).toEqual([
      'Puts aside SR 500',
      'SR 3,000 of SR 3,000 by month end',
      'Goal date · SR 3,000',
    ])
    expect(g.fill).toEqual({ saved: 0.5, planned: 0.5 })
    expect(g.status).toEqual({ text: 'On track · SR 500 a month', warn: false })
  })

  it('warns when the goal is behind', () => {
    const [g] = goalLanes(
      ahead,
      [car],
      { kind: 'month', perYear: 12 },
      { car: { progress: 0, state: 'behind', behindBy: m(200) } },
    )
    expect(g.status).toEqual({
      text: 'SR 200 behind · SR 500 a month',
      warn: true,
    })
  })
})
