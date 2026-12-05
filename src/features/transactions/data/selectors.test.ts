import { describe, expect, it } from 'vitest'
import type {
  LocalBalanceNode,
  LocalBill,
  LocalBudget,
  LocalCategory,
  LocalGoal,
  LocalSetAside,
  LocalTransaction,
} from '#/db/types'
import { buildCatalog } from '#/features/categories/data/catalog'
import { income } from '#/features/planned/testing/fixtures'
import { SPEND_CATEGORY_ICON } from '#/lib/icons/fallbacks'
import {
  buildActivityList,
  buildBreakdown,
  buildBudgetsView,
  budgetsLeft,
  buildCalendar,
  buildCashflow,
  calendarGridOf,
  CUSTOM_DAY_GRID_MAX_DAYS,
  periodCaption,
  txTagOf,
} from './selectors'
import type {
  ActivityRow,
  AdjustmentRow,
  CalendarView,
  MonthGridView,
  Scope,
  SetAsideRow,
  SpendingData,
  TransferRow,
  TxRow,
} from './selectors'
import { formatTimeOfDay } from '#/lib/date'
import { buildMonthlyFlow } from '#/features/wallets/data/monthlyFlow'
import { addDays, fmtK, parseISO, periodOf, ymd } from './planning'
import type { Period } from './planning'

const TODAY = new Date(2026, 5, 12)
const ANCHOR = new Date(2026, 5, 1) // June 2026
const RATES = { SAR: 1, USD: 3.75 }
const ALL = { type: 'all' as const }

let seq = 0
const tx = (over: Partial<LocalTransaction>): LocalTransaction => ({
  id: `t${seq++}`,
  type: 'spend',
  amount: 0,
  currency: 'SAR',
  categoryId: 'cat-groceries',
  walletId: 'w1',
  goalId: null,
  merchantId: null,
  date: '2026-06-10',
  note: null,
  source: null,
  transferId: null,
  plannedId: null,
  createdAt: '',
  updatedAt: '',
  version: '',
  dirty: 0,
  deleted: 0,
  ...over,
})

const wallet: LocalBalanceNode = {
  id: 'w1',
  kind: 'wallet',
  parentId: null,
  name: 'Main',
  color: '#1F9D6B',
  icon: null,
  note: null,
  position: 0,
  collapsed: false,
  archivedAt: null,
  amount: 1_000_000,
  currency: 'SAR',
  createdAt: '',
  updatedAt: '',
  version: '',
  dirty: 0,
  deleted: 0,
}

let catSeq = 0
const cat = (
  over: Partial<LocalCategory> & { slug: string },
): LocalCategory => {
  catSeq += 1
  return {
    id: `cat-${over.slug}`,
    parentId: null,
    name: over.slug,
    type: 'spend',
    color: '#64748B',
    icon: null,
    position: catSeq,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 'v1',
    dirty: 0,
    deleted: 0,
    ...over,
  }
}

/** The user's own two-level set, so every case resolves through real rows, not the built-ins. */
const CATALOG = buildCatalog([
  cat({ slug: 'groceries', name: 'Groceries', color: '#1F9D6B' }),
  cat({ slug: 'dining', name: 'Dining', color: '#F59E0B' }),
  cat({
    slug: 'cafes',
    id: 'dining-cafes',
    name: 'Cafés',
    parentId: 'cat-dining',
    icon: 'coffee',
  }),
  cat({ slug: 'housing', name: 'Housing', color: '#8B5CF6' }),
  cat({ slug: 'savings', name: 'Savings', color: '#0EA5E9' }),
  cat({ slug: 'salary', name: 'Salary', type: 'income', color: '#1F9D6B' }),
  // Deleted after transactions were filed under it — they must still render.
  cat({ slug: 'hobbies', name: 'Hobbies', deleted: 1 }),
])

const txRows = (rows: ActivityRow[]): TxRow[] =>
  rows.filter((r): r is TxRow => r.kind === 'tx')

const allocationRow = (over: Partial<LocalSetAside> = {}): LocalSetAside => ({
  id: `a${seq++}`,
  goalId: 'g1',
  billId: null,
  occurrence: null,
  source: 'wallet',
  walletId: 'w1',
  externalLabel: null,
  amount: 0,
  currency: 'SAR',
  note: null,
  position: 0,
  date: '2026-06-10',
  plannedId: null,
  releasedAt: null,
  releasedById: null,
  movedByTransferId: null,
  spentOutside: false,
  createdAt: '',
  updatedAt: '',
  version: '',
  dirty: 0,
  deleted: 0,
  ...over,
})

const data = (over: Partial<SpendingData>): SpendingData => ({
  txns: [],
  budgets: [],
  nodes: [wallet],
  base: 'SAR',
  rates: RATES,
  ...over,
})

describe('buildCashflow', () => {
  // A set-aside labels money that stays in its wallet, so it is never an outflow: net is
  // income − spent (F3), and the period's wallet set-asides are only a caption.
  it('leaves set-asides out of net and names them in a caption', () => {
    const txns = [
      tx({ type: 'income', amount: 1_200_000, categoryId: 'cat-salary' }),
      tx({ type: 'spend', amount: 240_000, categoryId: 'cat-groceries' }),
    ]
    const allocations = [
      allocationRow({ amount: 60_000, date: '2026-06-05' }),
      allocationRow({ amount: 99_000, date: '2026-05-31' }), // outside June
      allocationRow({
        amount: 50_000,
        source: 'outside',
        walletId: null,
        externalLabel: 'Dad',
      }), // not held in a wallet
    ]
    const view = buildCashflow(
      data({ txns, setAsides: allocations }),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    expect(view.incomeStr).toBe('SR 12,000')
    expect(view.spentStr).toBe('SR 2,400')
    expect(view.hasSaved).toBe(true)
    expect(view.savedStr).toBe('SR 600')
    expect(view.setAsideNote).toBe('SR 600 set aside — still in your wallets')
    // net = 12,000 − 2,400 = +9,600; the set-aside never left the wallet
    expect(view.netStr).toBe('+SR 9,600')
    expect(view.netPositive).toBe(true)
    expect(view.txCount).toBe(2)
    expect(view.segments.map((s) => s.label)).toEqual(['Groceries'])
  })

  it('agrees with Wallets’ Money in & out on the month’s net', () => {
    const txns = [
      tx({ type: 'income', amount: 1_200_000, categoryId: 'cat-salary' }),
      tx({ type: 'spend', amount: 240_000, categoryId: 'cat-groceries' }),
      tx({
        type: 'spend',
        amount: 10_000,
        currency: 'USD',
        categoryId: 'cat-dining',
      }),
    ]
    const cashflow = buildCashflow(
      data({ txns, setAsides: [allocationRow({ amount: 60_000 })] }),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    const june = buildMonthlyFlow(
      txns,
      'SAR',
      RATES,
      new Date(2026, 5, 30),
    ).months.at(-1)
    expect(cashflow.netStr).toBe('+SR 9,225')
    expect(june?.netStr).toBe(cashflow.netStr)
  })

  it('counts a goal-linked payment as Spent, not Saved', () => {
    const txns = [
      tx({
        type: 'spend',
        amount: 350_000,
        categoryId: 'cat-groceries',
        goalId: 'rent',
      }),
    ]
    const view = buildCashflow(
      data({ txns }),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    expect(view.spentStr).toBe('SR 3,500')
    expect(view.hasSaved).toBe(false)
    expect(view.setAsideNote).toBeNull()
    expect(view.netStr).toBe('−SR 3,500')
  })

  it('takes set-asides only from wallets in scope', () => {
    const allocations = [allocationRow({ amount: 60_000, walletId: 'w1' })]
    const scoped = buildCashflow(
      data({ setAsides: allocations }),
      CATALOG,
      { type: 'wallet', id: 'elsewhere' },
      periodOf(ANCHOR, 'month'),
    )
    expect(scoped.hasSaved).toBe(false)
  })

  it('only counts transactions inside the window', () => {
    const txns = [
      tx({ type: 'spend', amount: 100_000, date: '2026-06-10' }),
      tx({ type: 'spend', amount: 999_000, date: '2026-05-30' }), // outside June
    ]
    const view = buildCashflow(
      data({ txns }),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    expect(view.spentStr).toBe('SR 1,000')
    expect(view.txCount).toBe(1)
  })
})

describe('buildBudgetsView', () => {
  const budget = (over: Partial<LocalBudget>): LocalBudget => ({
    id: 'b1',
    scopeType: 'category',
    categoryId: 'cat-groceries',
    walletId: null,
    period: 'monthly',
    customDays: null,
    limit: 150_000,
    currency: 'SAR',
    createdAt: '',
    updatedAt: '',
    version: '',
    dirty: 0,
    deleted: 0,
    ...over,
  })

  it('measures burn against the cap and flags over-limit', () => {
    const txns = [
      tx({ categoryId: 'cat-groceries', amount: 90_000, date: '2026-06-05' }),
      tx({ categoryId: 'cat-groceries', amount: 30_000, date: '2026-06-10' }),
      tx({ categoryId: 'cat-dining', amount: 50_000, date: '2026-06-10' }), // different category
    ]
    const view = buildBudgetsView(
      data({ txns, budgets: [budget({})] }),
      CATALOG,
      ALL,
      TODAY,
    )
    const row = view.rows[0]
    expect(row.spentStr).toBe('SR 1,200') // 120,000 of the 150,000 cap
    expect(row.over).toBe(false)
    expect(row.pctStr).toBe('80%')
  })

  // Goal-linked spends used to be skipped as "contributions". A goal payment (rent) is money
  // that left the wallet under its own category (ADR-7), so it burns the budget like any spend;
  // money put aside is a reservation and never reaches a budget.
  it('counts goal-linked payments against the budget, not set-asides', () => {
    const txns = [
      tx({ categoryId: 'cat-groceries', amount: 90_000 }),
      tx({ categoryId: 'cat-groceries', amount: 80_000, goalId: 'g1' }),
    ]
    const view = buildBudgetsView(
      data({
        txns,
        budgets: [budget({})],
        setAsides: [allocationRow({ amount: 500_000 })],
      }),
      CATALOG,
      ALL,
      TODAY,
    )
    expect(view.rows[0].spentStr).toBe('SR 1,700')
  })

  it('leaves bill payments out of a budget that excludes planned bills', () => {
    const txns = [
      tx({ categoryId: 'cat-groceries', amount: 90_000 }),
      tx({ categoryId: 'cat-groceries', amount: 40_000, billId: 'b-rent' }),
    ]
    const view = buildBudgetsView(
      data({
        txns,
        budgets: [
          budget({ id: 'leaves-out', excludesBills: true }),
          budget({ id: 'counts-all' }),
        ],
      }),
      CATALOG,
      ALL,
      TODAY,
    )
    expect(view.rows.map((r) => r.spentStr)).toEqual(['SR 900', 'SR 1,300'])
    expect(view.health.spentStr).toBe('SR 2,200')
  })

  it('adds budgets in other currencies to the health rail in base currency', () => {
    const txns = [
      tx({ categoryId: 'cat-groceries', amount: 90_000 }),
      tx({ categoryId: 'cat-dining', amount: 37_500 }),
    ]
    const view = buildBudgetsView(
      data({
        txns,
        budgets: [
          budget({ id: 'sar' }),
          budget({
            id: 'usd',
            categoryId: 'cat-dining',
            currency: 'USD',
            limit: 20_000,
          }),
        ],
      }),
      CATALOG,
      ALL,
      TODAY,
    )
    expect(view.rows.map((r) => r.spentStr)).toEqual(['SR 900', '$100'])
    // SR 900 + $100 (SR 375), not SR 900 + 10,000 USD minor units read as riyals
    expect(view.health.spentStr).toBe('SR 1,275')
    expect(view.health.totalStr).toBe('SR 2,250')
  })

  it('tells what each budget still allows, across every account', () => {
    const txns = [
      tx({ categoryId: 'cat-groceries', amount: 90_000 }),
      tx({ categoryId: 'cat-dining', amount: 60_000 }),
    ]
    const left = budgetsLeft(
      data({
        txns,
        budgets: [
          budget({ id: 'g' }),
          budget({ id: 'd', categoryId: 'cat-dining', limit: 50_000 }),
        ],
      }),
      CATALOG,
      TODAY,
    )
    expect(left.map((b) => [b.name, b.left, b.windowLabel])).toEqual([
      ['Groceries', 60_000, 'this month'],
      ['Dining', -10_000, 'this month'],
    ])
  })

  it('measures a per-paycheck budget over the pay period, and says so', () => {
    const txns = [
      tx({ categoryId: 'cat-groceries', amount: 10_000, date: '2026-05-24' }),
      tx({ categoryId: 'cat-groceries', amount: 20_000, date: '2026-05-25' }),
      tx({ categoryId: 'cat-groceries', amount: 30_000, date: '2026-06-12' }),
    ]
    const view = buildBudgetsView(
      data({
        txns,
        budgets: [budget({ period: 'paycheck' })],
        payCalendar: {
          kind: 'paycheck',
          stream: income({ day: 25 }),
          perYear: 12,
        },
      }),
      CATALOG,
      ALL,
      TODAY,
    )
    expect(view.rows[0]).toMatchObject({
      spentStr: 'SR 500',
      periodLabel: 'This paycheck',
      windowStr: 'May 25 – Jun 24',
    })
    expect(view.health.periodStr).toBe('this paycheck')
    expect(view.health.leftStr).toBe('SR 1,000 still spendable this paycheck')
  })

  it('labels each budget with the window it is measured over', () => {
    const view = buildBudgetsView(
      data({
        txns: [],
        budgets: [
          budget({ id: 'w', period: 'weekly' }),
          budget({ id: 'm' }),
          budget({ id: 'c', period: 'custom', customDays: 14 }),
        ],
      }),
      CATALOG,
      ALL,
      TODAY,
    )
    expect(view.rows.map((r) => r.periodLabel)).toEqual([
      'This week',
      'This month',
      'Last 14 days',
    ])
    expect(view.health.periodStr).toBe('across their periods')
  })
})

describe('buildCalendar — day grid', () => {
  const dayGrid = (anchor: Date, mode: 'month' | 'week' | 'day') => {
    const view = buildCalendar(
      data({}),
      ALL,
      periodOf(anchor, mode),
      false,
      TODAY,
    )
    if (view.grid !== 'days') throw new Error('expected a day grid')
    return view
  }

  it('marks today as current in every mode, so it highlights like a focused week day', () => {
    const todayKey = ymd(TODAY)
    for (const mode of ['month', 'week', 'day'] as const) {
      const cells = dayGrid(TODAY, mode).pivotRow
      expect(cells.find((c) => c.key === todayKey)?.isCurrent).toBe(true)
    }
  })

  it('activates only the day you picked, and only in day mode', () => {
    const picked = new Date(2026, 5, 10)
    expect(
      dayGrid(picked, 'day')
        .pivotRow.filter((c) => c.isActive)
        .map((c) => c.key),
    ).toEqual([ymd(picked)])
    // Week and month view highlight nothing but today.
    for (const mode of ['week', 'month'] as const)
      expect(dayGrid(picked, mode).pivotRow.some((c) => c.isActive)).toBe(false)
  })

  it('marks every day outside the selected period as outside', () => {
    const picked = new Date(2026, 5, 10) // Wed 10 June
    const outsideKeys = (mode: 'month' | 'week' | 'day') => {
      const g = dayGrid(picked, mode)
      return [...g.rowsBefore, g.pivotRow, ...g.rowsAfter]
        .flat()
        .filter((c) => !c.outside)
        .map((c) => c.key)
    }
    expect(outsideKeys('day')).toEqual([ymd(picked)])
    expect(outsideKeys('week')).toEqual(
      [7, 8, 9, 10, 11, 12, 13].map((d) => ymd(new Date(2026, 5, d))),
    )
    expect(outsideKeys('month')).toHaveLength(30)
  })

  it('builds the unfoldable month around the pivot week in week and day mode too', () => {
    for (const mode of ['month', 'week', 'day'] as const) {
      const g = dayGrid(new Date(2026, 5, 10), mode)
      const total = g.rowsBefore.length + g.rowsAfter.length + 1 /* pivot */
      expect(total).toBe(5) // June 2026 spans five Sun-start weeks
      expect(g.pivotRow).toHaveLength(7)
    }
  })
})

describe('custom periods', () => {
  const custom = (start: string, end: string): Period => ({
    mode: 'custom',
    start: parseISO(start),
    end: parseISO(end),
  })
  const JUN3_JUL14 = custom('2026-06-03', '2026-07-14')
  const cellsOf = (g: CalendarView) =>
    [...g.rowsBefore, g.pivotRow, ...g.rowsAfter].flat()

  it('captions a span with its year, both years across a year edge, a lone day as a date', () => {
    expect(periodCaption(JUN3_JUL14)).toBe('Jun 3 – Jul 14, 2026')
    expect(periodCaption(custom('2025-12-20', '2026-01-05'))).toBe(
      'Dec 20, 2025 – Jan 5, 2026',
    )
    expect(periodCaption(custom('2026-06-03', '2026-06-03'), 'ymd')).toBe(
      '2026-06-03',
    )
  })

  it('totals only the days inside the span, both ends included', () => {
    const txns = ['2026-06-02', '2026-06-03', '2026-07-14', '2026-07-15'].map(
      (date) => tx({ date, amount: 100_00 }),
    )
    const view = buildCashflow(data({ txns }), CATALOG, ALL, JUN3_JUL14)
    expect(view.spentStr).toBe('SR 200')
    expect(view.sub).toBe('Jun 3 – Jul 14, 2026')
  })

  it('draws a span of up to two months as the whole weeks it touches, folded on today', () => {
    const g = buildCalendar(data({}), ALL, JUN3_JUL14, false, TODAY)
    if (g.grid !== 'days') throw new Error('expected a day grid')
    const cells = cellsOf(g)
    expect(cells).toHaveLength(7 * 7) // Sun May 31 … Sat Jul 18
    expect(cells.filter((c) => !c.outside)).toHaveLength(42)
    expect(cells.some((c) => c.isActive)).toBe(false)
    expect(g.pivotRow[0].key).toBe('2026-06-07')
    expect(g.caption).toBe(
      'Week of Jun 7 – Jun 13 — unfold for Jun 3 – Jul 14, 2026.',
    )
  })

  it('folds a span that misses today on its first week', () => {
    const g = buildCalendar(
      data({}),
      ALL,
      custom('2026-08-05', '2026-08-20'),
      false,
      TODAY,
    )
    expect(g.pivotRow[0].key).toBe('2026-08-02')
  })

  it('draws a longer span as its months, labelled with years across a year edge', () => {
    const txns = [
      tx({ date: '2025-11-10', amount: 50_00 }),
      tx({ date: '2025-11-20', amount: 70_00 }),
    ]
    const span = custom('2025-11-15', '2026-02-10')
    const g = buildCalendar(data({ txns }), ALL, span, true, TODAY)
    if (g.grid !== 'months') throw new Error('expected a month grid')
    const months = cellsOf(g)
    expect(months.map((m) => m.label)).toEqual([
      'Nov ’25',
      'Dec ’25',
      'Jan ’26',
      'Feb ’26',
    ])
    expect(months[0].spendStr).toBe(`−${fmtK(70_00, 'SAR')}`)
    expect(g.caption).toBe(
      'Nov 15, 2025 – Feb 10, 2026 — tap a month to open it.',
    )
  })

  it('switches from days to months past the day-grid limit', () => {
    const start = parseISO('2026-01-01')
    const spanOf = (days: number): Period => ({
      mode: 'custom',
      start,
      end: addDays(start, days - 1),
    })
    expect(calendarGridOf(spanOf(CUSTOM_DAY_GRID_MAX_DAYS))).toBe('days')
    expect(calendarGridOf(spanOf(CUSTOM_DAY_GRID_MAX_DAYS + 1))).toBe('months')
  })
})

describe('buildCalendar — year grid', () => {
  const yearGrid = (txns: LocalTransaction[] = [], open = false) => {
    const view = buildCalendar(
      data({ txns }),
      ALL,
      periodOf(ANCHOR, 'year'),
      open,
      TODAY,
    )
    if (view.grid !== 'months') throw new Error('expected a month grid')
    return view
  }
  const allMonths = (g: MonthGridView) =>
    [...g.rowsBefore, g.pivotRow, ...g.rowsAfter].flat()

  it('returns all twelve months of the anchor year, flagging the running one', () => {
    const months = allMonths(yearGrid())
    expect(months).toHaveLength(12)
    expect(months.map((m) => m.label)).toEqual([
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ])
    expect(months.filter((m) => m.isCurrent).map((m) => m.key)).toEqual([
      '2026-06',
    ])
  })

  it('folds shut to the single row holding the running month', () => {
    const g = yearGrid()
    expect(g.pivotRow.map((m) => m.label)).toEqual(['May', 'Jun', 'Jul', 'Aug'])
    expect(g.rowsBefore).toHaveLength(1)
    expect(g.rowsAfter).toHaveLength(1)
    expect(g.caption).toContain('May – Aug 2026')
    expect(yearGrid([], true).caption).toBe('2026 — tap a month to open it.')
  })

  it('folds around January when the year on screen is not the current one', () => {
    const view = buildCalendar(
      data({}),
      ALL,
      periodOf(new Date(2030, 7, 1), 'year'),
      false,
      TODAY,
    )
    if (view.grid !== 'months') throw new Error('expected a month grid')
    expect(view.pivotRow.map((m) => m.label)).toEqual([
      'Jan',
      'Feb',
      'Mar',
      'Apr',
    ])
    expect(view.rowsBefore).toHaveLength(0)
    expect(view.rowsAfter).toHaveLength(2)
  })

  it('totals each month and scales each shade against the year’s biggest net of its sign', () => {
    const months = allMonths(
      yearGrid([
        tx({ type: 'income', amount: 1_000_000, date: '2026-03-04' }),
        tx({ type: 'spend', amount: 400_000, date: '2026-03-09' }),
        tx({ type: 'spend', amount: 800_000, date: '2026-07-09' }),
        tx({ type: 'spend', amount: 500_000, date: '2025-03-09' }), // other year
      ]),
    )
    const march = months[2]
    const july = months[6]
    expect(march.netStr).toBe('+6k') // SR 10,000 in − SR 4,000 out
    expect(march.hasBoth).toBe(true)
    expect(july.netStr).toBe('−8k')
    expect(july.tone).toBe('neg')
    expect(july.intensity).toBe(1)
    expect(march.tone).toBe('pos')
    expect(march.intensity).toBe(1) // the year's only gain
    expect(months[0].hasActivity).toBe(false)
    expect(months[0].tone).toBe('zero')
  })
})

describe('resolving through the catalog', () => {
  const list = (txns: LocalTransaction[]) =>
    buildActivityList(
      data({ txns }),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
      TODAY,
    )

  it('rolls a subcategory into its parent’s donut segment and its parent’s budget', () => {
    const txns = [
      tx({ categoryId: 'dining-cafes', amount: 40_000 }),
      tx({ categoryId: 'cat-dining', amount: 60_000 }),
    ]

    const donut = buildBreakdown(
      data({ txns }),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    expect(donut.items).toHaveLength(1)
    expect(donut.items[0].name).toBe('Dining')
    expect(donut.items[0].pctStr).toBe('100%')

    const budgets = buildBudgetsView(
      data({
        txns,
        budgets: [
          {
            id: 'b1',
            scopeType: 'category',
            categoryId: 'cat-dining',
            walletId: null,
            period: 'monthly',
            customDays: null,
            limit: 200_000,
            currency: 'SAR',
            createdAt: '',
            updatedAt: '',
            version: '',
            dirty: 0,
            deleted: 0,
          },
        ],
      }),
      CATALOG,
      ALL,
      TODAY,
    )
    expect(budgets.rows[0].spentStr).toBe('SR 1,000')
  })

  it('names the pair on the row a subcategory was filed under', () => {
    const rows = txRows(
      list([tx({ categoryId: 'dining-cafes' })]).groups[0].rows,
    )
    expect(rows[0].catPath).toEqual(['Dining', 'Cafés'])
    expect(rows[0].categoryId).toBe('dining-cafes')
  })

  it('shows the time an imported entry arrived, and none for a manual one', () => {
    const arrived = '2026-06-10T11:30:00Z'
    const rows = txRows(
      list([tx({ id: 'imported', occurredAt: arrived }), tx({ id: 'manual' })])
        .groups[0].rows,
    )
    const time = (id: string) => rows.find((r) => r.id === id)?.time
    expect(time('imported')).toBe(formatTimeOfDay(arrived))
    expect(time('manual')).toBeNull()
  })

  it('titles a note-less row with its subcategory, not the parent', () => {
    const rows = txRows(
      list([tx({ categoryId: 'dining-cafes', note: null })]).groups[0].rows,
    )
    expect(rows[0].name).toBe('Cafés')
  })

  it('titles a row with a multi-line note on one line', () => {
    const note = ['Rent', 'From: AHMED ALI'].join(String.fromCharCode(10))
    const rows = txRows(list([tx({ note })]).groups[0].rows)
    expect(rows[0].name).toBe('Rent · From: AHMED ALI')
  })

  it('falls back to a generic name and icon when the category was deleted', () => {
    const rows = txRows(
      list([tx({ categoryId: 'cat-hobbies', amount: 10_000 })]).groups[0].rows,
    )
    expect(rows[0].catPath).toEqual(['Deleted category'])
    expect(CATALOG.get('cat-hobbies').icon).toBe(SPEND_CATEGORY_ICON)
  })

  it('keeps a row filed under another root out of the budget', () => {
    const budget: LocalBudget = {
      id: 'b1',
      scopeType: 'category',
      categoryId: 'cat-dining',
      walletId: null,
      period: 'monthly',
      customDays: null,
      limit: 200_000,
      currency: 'SAR',
      createdAt: '',
      updatedAt: '',
      version: '',
      dirty: 0,
      deleted: 0,
    }
    const view = buildBudgetsView(
      data({
        txns: [
          tx({ categoryId: 'dining-cafes', amount: 10_000 }),
          tx({ categoryId: 'cat-groceries', amount: 50_000 }),
          tx({ categoryId: 'cat-hobbies', amount: 70_000 }),
        ],
        budgets: [budget],
      }),
      CATALOG,
      ALL,
      TODAY,
    )
    expect(view.rows[0]).toMatchObject({
      name: 'Dining',
      categoryId: 'cat-dining',
      spentStr: 'SR 100',
    })
  })
})

describe('transfers', () => {
  const group: LocalBalanceNode = {
    ...wallet,
    id: 'g1',
    kind: 'group',
    name: 'Everyday',
    amount: null,
    currency: null,
  }
  const main: LocalBalanceNode = { ...wallet, parentId: 'g1' }
  const savings: LocalBalanceNode = {
    ...wallet,
    id: 'w2',
    name: 'Savings',
    color: '#0EA5E9',
    parentId: 'g1',
  }
  const cash: LocalBalanceNode = { ...wallet, id: 'w3', name: 'Cash' }
  const nodes = [group, main, savings, cash]

  const legs = (transferId: string, note: string | null = null) => [
    tx({
      type: 'transfer_out',
      categoryId: null,
      walletId: 'w1',
      amount: 50_000,
      transferId,
      note,
    }),
    tx({
      type: 'transfer_in',
      categoryId: null,
      walletId: 'w2',
      amount: 50_000,
      transferId,
      note,
    }),
  ]
  const spend = tx({
    type: 'spend',
    amount: 10_000,
    categoryId: 'cat-groceries',
  })
  const withTransfer = (scopeTxns = [spend, ...legs('tr1')]) =>
    data({ nodes, txns: scopeTxns })

  const activity = (d: SpendingData, scope: Scope = ALL) =>
    buildActivityList(d, CATALOG, scope, periodOf(ANCHOR, 'month'), TODAY)
  const transferRows = (d: SpendingData, scope: Scope = ALL) =>
    activity(d, scope).groups.flatMap((g) =>
      g.rows.filter((r): r is TransferRow => r.kind === 'transfer'),
    )

  it('prefixes a wallet with its group across wallets, and drops it inside one', () => {
    const walletOf = (scope: Scope) =>
      activity(withTransfer([spend]), scope)
        .groups.flatMap((g) => g.rows)
        .map((r) => (r.kind === 'tx' ? r.walletPath : null))
    expect(walletOf(ALL)).toEqual([['Everyday', 'Main']])
    expect(walletOf({ type: 'group', id: 'g1' })).toEqual([
      ['Everyday', 'Main'],
    ])
    expect(walletOf({ type: 'wallet', id: 'w1' })).toEqual([['Main']])
  })

  it('leaves the cashflow hero to spend and income', () => {
    const view = buildCashflow(
      withTransfer(),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    expect(view.spentStr).toBe('SR 100')
    expect(view.incomeStr).toBe('SR 0')
    expect(view.txCount).toBe(1)
    expect(view.segments.map((s) => s.key)).toEqual(['cat-groceries'])
  })

  it('keeps transfers out of the breakdown donut', () => {
    const view = buildBreakdown(
      withTransfer(legs('tr1')),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    expect(view.hasData).toBe(false)
  })

  it('never counts a transfer as budget spend', () => {
    const budget: LocalBudget = {
      id: 'b1',
      scopeType: 'wallet',
      categoryId: null,
      walletId: 'w1',
      period: 'monthly',
      customDays: null,
      limit: 100_000,
      currency: 'SAR',
      createdAt: '',
      updatedAt: '',
      version: '',
      dirty: 0,
      deleted: 0,
    }
    const view = buildBudgetsView(
      { ...withTransfer(), budgets: [budget] },
      CATALOG,
      ALL,
      TODAY,
    )
    expect(view.rows[0].spentStr).toBe('SR 100')
  })

  it('leaves a transfer-only day cold on the calendar', () => {
    const view = buildCalendar(
      withTransfer(legs('tr1')),
      ALL,
      periodOf(ANCHOR, 'month'),
      true,
      TODAY,
    )
    const cells = [view.pivotRow, ...view.rowsBefore, ...view.rowsAfter].flat()
    expect(cells.some((c) => c.hasActivity)).toBe(false)
  })

  it('collapses both legs into one neutral row when the scope holds both sides', () => {
    const view = activity(withTransfer())
    const rows = view.groups[0].rows
    expect(rows).toHaveLength(2)
    const [transfer] = transferRows(withTransfer())
    expect(transfer).toMatchObject({
      id: 'tr1',
      name: 'Transfer',
      fromName: 'Everyday · Main',
      toName: 'Everyday · Savings',
      direction: 'neutral',
      amountStr: 'SR 500.00',
    })
    expect(view.groups[0].totalStr).toBe('−SR 100.00')
    expect(view.countStr).toBe('2 in June 2026')
  })

  it('treats a transfer between two ticked wallets as internal, and one leaving them as out', () => {
    const both: Scope = {
      type: 'accounts',
      picks: [
        { type: 'wallet', id: 'w1' },
        { type: 'wallet', id: 'w2' },
      ],
    }
    const mainAndCash: Scope = {
      type: 'accounts',
      picks: [
        { type: 'wallet', id: 'w1' },
        { type: 'wallet', id: 'w3' },
      ],
    }
    expect(transferRows(withTransfer(), both)[0].direction).toBe('neutral')
    expect(transferRows(withTransfer(), mainAndCash)[0].direction).toBe('out')
    expect(activity(withTransfer(), mainAndCash).groups[0].rows).toHaveLength(2)
  })

  it('titles a neutral transfer by its note', () => {
    const [row] = transferRows(withTransfer(legs('tr1', 'Rainy day')))
    expect(row.name).toBe('Rainy day')
  })

  it('treats a group holding both wallets as both sides', () => {
    const [row] = transferRows(withTransfer(), {
      type: 'group',
      id: 'g1',
    })
    expect(row.direction).toBe('neutral')
  })

  it('shows money leaving when only the source is in scope', () => {
    const [row] = transferRows(withTransfer(), {
      type: 'wallet',
      id: 'w1',
    })
    expect(row).toMatchObject({
      name: 'Transfer to Savings',
      direction: 'out',
      amountStr: '−SR 500.00',
    })
  })

  it('shows money arriving when only the destination is in scope', () => {
    const [row] = transferRows(withTransfer(), {
      type: 'wallet',
      id: 'w2',
    })
    expect(row).toMatchObject({
      name: 'Transfer from Main',
      direction: 'in',
      amountStr: '+SR 500.00',
    })
  })

  it('omits a transfer neither of whose wallets is in scope', () => {
    const view = activity(withTransfer(legs('tr1')), {
      type: 'wallet',
      id: 'w3',
    })
    expect(view.empty).toBe(true)
    expect(view.emptyTitle).toBe('Nothing for this account')
  })

  it('shows a dash for a day that holds only transfers', () => {
    const view = activity(withTransfer(legs('tr1')))
    expect(view.groups[0].totalStr).toBe('—')
  })

  it('keeps the quick-add hint as the empty text across all accounts', () => {
    const view = activity(withTransfer([]))
    expect(view.empty).toBe(true)
    expect(view.emptyTitle).toBe('No transactions in this period')
  })

  it('shows a leg whose partner is gone as a transfer to a deleted account', () => {
    const [out] = legs('tr1')
    const [row] = transferRows(withTransfer([out]))
    expect(row).toMatchObject({
      name: 'Transfer to Deleted account',
      toName: 'Deleted account',
      direction: 'out',
      amountStr: '−SR 500.00',
    })
  })
})

describe('balance adjustments', () => {
  const other: LocalBalanceNode = {
    ...wallet,
    id: 'w2',
    name: 'Cash',
    color: '#0EA5E9',
  }
  const up = tx({
    type: 'adjustment_in',
    categoryId: null,
    amount: 30_000,
  })
  const down = tx({
    type: 'adjustment_out',
    categoryId: null,
    amount: 5_000,
    note: 'Matched statement',
  })
  const spend = tx({
    type: 'spend',
    amount: 10_000,
    categoryId: 'cat-groceries',
  })
  const withAdjustments = (txns = [spend, up, down]) =>
    data({ nodes: [wallet, other], txns })

  const activity = (d: SpendingData, scope: Scope = ALL) =>
    buildActivityList(d, CATALOG, scope, periodOf(ANCHOR, 'month'), TODAY)
  const adjustmentRows = (d: SpendingData, scope: Scope = ALL) =>
    activity(d, scope).groups.flatMap((g) =>
      g.rows.filter((r): r is AdjustmentRow => r.kind === 'adjustment'),
    )

  it('leaves the cashflow hero to spend and income', () => {
    const view = buildCashflow(
      withAdjustments(),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    expect(view.spentStr).toBe('SR 100')
    expect(view.incomeStr).toBe('SR 0')
    expect(view.txCount).toBe(1)
  })

  it('keeps adjustments out of the breakdown donut', () => {
    const view = buildBreakdown(
      withAdjustments([up, down]),
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
    )
    expect(view.hasData).toBe(false)
  })

  it('never counts an adjustment as budget spend', () => {
    const budget: LocalBudget = {
      id: 'b1',
      scopeType: 'wallet',
      categoryId: null,
      walletId: 'w1',
      period: 'monthly',
      customDays: null,
      limit: 100_000,
      currency: 'SAR',
      createdAt: '',
      updatedAt: '',
      version: '',
      dirty: 0,
      deleted: 0,
    }
    const view = buildBudgetsView(
      { ...withAdjustments(), budgets: [budget] },
      CATALOG,
      ALL,
      TODAY,
    )
    expect(view.rows[0].spentStr).toBe('SR 100')
  })

  it('leaves an adjustment-only day cold on the calendar', () => {
    const view = buildCalendar(
      withAdjustments([up, down]),
      ALL,
      periodOf(ANCHOR, 'month'),
      true,
      TODAY,
    )
    const cells = [view.pivotRow, ...view.rowsBefore, ...view.rowsAfter].flat()
    expect(cells.some((c) => c.hasActivity)).toBe(false)
  })

  it('lists each adjustment as its own signed row, out of the day total', () => {
    const view = activity(withAdjustments())
    expect(view.groups[0].rows).toHaveLength(3)
    expect(view.groups[0].totalStr).toBe('−SR 100.00')
    expect(adjustmentRows(withAdjustments())).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: up.id,
          name: 'Balance adjustment',
          walletName: 'Main',
          direction: 'in',
          amountStr: '+SR 300.00',
        }),
        expect.objectContaining({
          id: down.id,
          name: 'Matched statement',
          direction: 'out',
          amountStr: '−SR 50.00',
        }),
      ]),
    )
  })

  it('shows a dash for a day that holds only adjustments', () => {
    const view = activity(withAdjustments([up]))
    expect(view.groups[0].totalStr).toBe('—')
  })

  it('shows an adjustment only while its wallet is in scope', () => {
    expect(
      adjustmentRows(withAdjustments(), { type: 'wallet', id: 'w1' }),
    ).toHaveLength(2)
    expect(
      activity(withAdjustments([up]), { type: 'wallet', id: 'w2' }).empty,
    ).toBe(true)
  })
})

describe('confirmed planned items in Activity', () => {
  const allocation = (over: Partial<LocalSetAside> = {}): LocalSetAside => ({
    id: `a${seq++}`,
    goalId: 'umrah',
    billId: null,
    occurrence: null,
    source: 'wallet',
    walletId: 'w1',
    externalLabel: null,
    amount: 150_000,
    currency: 'SAR',
    note: null,
    position: 0,
    date: '2026-06-10',
    plannedId: null,
    releasedAt: null,
    releasedById: null,
    movedByTransferId: null,
    spentOutside: false,
    createdAt: '',
    updatedAt: '',
    version: '',
    dirty: 0,
    deleted: 0,
    ...over,
  })
  const umrah = { id: 'umrah', name: 'Umrah trip' } as LocalGoal
  const list = (over: Partial<SpendingData>, scope: Scope = ALL) =>
    buildActivityList(
      data({ goals: [umrah], ...over }),
      CATALOG,
      scope,
      periodOf(ANCHOR, 'month'),
      TODAY,
    )

  it('lists a set-aside as its own row, kept out of the day total', () => {
    const view = list({
      txns: [tx({ type: 'spend', amount: 5_000, date: '2026-06-10' })],
      setAsides: [allocation({ date: '2026-06-10' })],
    })
    expect(view.groups).toHaveLength(1)
    const [day] = view.groups
    expect(day.totalStr).toBe('−SR 50.00')
    const setAside = day.rows.find((r) => r.kind === 'set_aside') as SetAsideRow
    expect(setAside).toMatchObject({
      name: 'Umrah trip',
      sourceName: 'Main',
      amountStr: 'SR 1,500.00',
      owner: { kind: 'goal', id: 'umrah' },
    })
  })

  it('names a bill’s set-aside after the bill and points at it', () => {
    const rent = { id: 'rent', name: 'Rent' } as LocalBill
    const view = list({
      bills: [rent],
      setAsides: [allocation({ goalId: null, billId: 'rent' })],
    })
    expect(view.groups[0].rows[0]).toMatchObject({
      kind: 'set_aside',
      name: 'Rent',
      owner: { kind: 'bill', id: 'rent' },
    })
  })

  it('gives a day holding only set-asides no total; they are captioned, not Spent', () => {
    const d = data({
      goals: [umrah],
      setAsides: [allocation({ date: '2026-06-03' })],
    })
    const view = buildActivityList(
      d,
      CATALOG,
      ALL,
      periodOf(ANCHOR, 'month'),
      TODAY,
    )
    expect(view.groups[0].totalStr).toBe('—')
    const hero = buildCashflow(d, CATALOG, ALL, periodOf(ANCHOR, 'month'))
    expect(hero.spentStr).toBe('SR 0')
    expect(hero.txCount).toBe(0)
    expect(hero.savedStr).toBe('SR 1,500')
    expect(hero.netStr).toBe('+SR 0')
  })

  it('shows an external set-aside only when no account scope is set', () => {
    const allocations = [
      allocation({
        source: 'outside',
        walletId: null,
        externalLabel: 'Dad’s help',
      }),
    ]
    expect(list({ setAsides: allocations }).groups[0].rows[0]).toMatchObject({
      kind: 'set_aside',
      sourceName: 'Dad’s help',
    })
    expect(
      list({ setAsides: allocations }, { type: 'wallet', id: 'w1' }).empty,
    ).toBe(true)
  })

  it('skips deleted and out-of-window set-asides', () => {
    const view = list({
      setAsides: [
        allocation({ deleted: 1 }),
        allocation({ date: '2026-05-31' }),
      ],
    })
    expect(view.empty).toBe(true)
  })

  it('tags a confirmed payday, a bill payment and a spend from a goal', () => {
    expect(txTagOf(tx({ type: 'income', plannedId: 'p1' }))).toBe('income')
    expect(txTagOf(tx({ type: 'spend', plannedId: 'p2', billId: 'b' }))).toBe(
      'bill',
    )
    expect(txTagOf(tx({ type: 'spend', billId: 'b' }))).toBe('bill')
    expect(txTagOf(tx({ type: 'spend', goalId: 'g' }))).toBe('goal')
    expect(txTagOf(tx({ type: 'spend' }))).toBeNull()
    const row = list({
      txns: [
        tx({
          type: 'income',
          categoryId: 'cat-salary',
          plannedId: 'p1',
          amount: 100,
        }),
      ],
    }).groups[0].rows[0] as TxRow
    expect(row.tag).toBe('income')
  })
})

describe('set-asides moved between wallets', () => {
  const w2 = { ...wallet, id: 'w2', name: 'Savings' }
  const w3 = { ...wallet, id: 'w3', name: 'Travel', currency: 'USD' as const }
  const nodes = [wallet, w2, w3]
  const JUNE = periodOf(ANCHOR, 'month')

  const source = (over: Partial<LocalSetAside> = {}) =>
    allocationRow({
      amount: 60_000,
      date: '2026-05-05',
      releasedAt: '2026-06-10T09:00:00.000Z',
      movedByTransferId: 'm1',
      createdAt: '2026-05-05T09:00:00.000Z',
      ...over,
    })
  const arrival = (over: Partial<LocalSetAside> = {}) =>
    allocationRow({
      amount: 60_000,
      walletId: 'w2',
      date: '2026-06-10',
      movedByTransferId: 'm1',
      createdAt: '2026-06-10T09:00:00.000Z',
      ...over,
    })

  const caption = (setAsides: LocalSetAside[], scope: Scope = ALL) =>
    buildCashflow(data({ nodes, setAsides }), CATALOG, scope, JUNE).setAsideNote
  const activityAmounts = (setAsides: LocalSetAside[], scope: Scope = ALL) =>
    buildActivityList(data({ nodes, setAsides }), CATALOG, scope, JUNE, TODAY)
      .groups.flatMap((g) => g.rows)
      .filter((r): r is SetAsideRow => r.kind === 'set_aside')
      .map((r) => r.amountStr)

  it('adds nothing for a move whose source is dated before the window', () => {
    const rows = [source(), arrival()]
    expect(caption(rows)).toBeNull()
    expect(activityAmounts(rows)).toEqual([])
    expect(caption(rows, { type: 'wallet', id: 'w2' })).toBeNull()
    expect(activityAmounts(rows, { type: 'wallet', id: 'w2' })).toEqual([])
  })

  it('keeps a moved source counting on the day it was set aside', () => {
    const rows = [source({ date: '2026-06-05' }), arrival()]
    expect(caption(rows)).toBe('SR 600 set aside — still in your wallets')
    expect(activityAmounts(rows)).toEqual(['SR 600.00'])
  })

  it('counts a real set-aside beside a move', () => {
    const rows = [
      source(),
      arrival(),
      allocationRow({ amount: 10_000, walletId: 'w2', date: '2026-06-10' }),
    ]
    expect(caption(rows)).toBe('SR 100 set aside — still in your wallets')
    expect(activityAmounts(rows)).toEqual(['SR 100.00'])
  })

  it('leaves out what is split off a moved row, and keeps what a partial move left', () => {
    const rows = [
      source({ amount: 20_000, date: '2026-06-05' }),
      allocationRow({ amount: 40_000, date: '2026-06-05' }),
      arrival({
        amount: 5_000,
        releasedAt: '2026-06-11T09:00:00.000Z',
        releasedById: 'tx1',
      }),
      arrival({ amount: 15_000 }),
    ]
    expect(caption(rows)).toBe('SR 600 set aside — still in your wallets')
  })

  it('follows a row moved on again, each move re-stamping it', () => {
    const rows = [
      source(),
      arrival({
        releasedAt: '2026-06-12T09:00:00.000Z',
        movedByTransferId: 'm2',
      }),
      allocationRow({
        amount: 60_000,
        walletId: 'w1',
        date: '2026-06-12',
        movedByTransferId: 'm2',
        createdAt: '2026-06-12T09:00:00.000Z',
      }),
    ]
    expect(caption(rows)).toBeNull()
    expect(activityAmounts(rows)).toEqual([])
  })

  it('treats a move across currencies the same way', () => {
    const usdSource = (over: Partial<LocalSetAside> = {}) =>
      source({
        walletId: 'w3',
        amount: 10_000,
        currency: 'USD',
        ...over,
      })
    const sarArrival = arrival({ amount: 37_500 })

    const before = [usdSource(), sarArrival]
    expect(caption(before)).toBeNull()
    expect(activityAmounts(before)).toEqual([])

    const inWindow = [usdSource({ date: '2026-06-05' }), sarArrival]
    expect(caption(inWindow)).toBe('SR 375 set aside — still in your wallets')
    expect(activityAmounts(inWindow)).toEqual(['SR 375.00'])
  })

  it('pairs within one owner when a transfer carried several', () => {
    const rows = [
      source(),
      arrival(),
      source({ goalId: null, billId: 'rent', amount: 20_000 }),
      arrival({ goalId: null, billId: 'rent', amount: 20_000 }),
    ]
    expect(caption(rows)).toBeNull()
  })

  it('counts the new row once its source was deleted as a mistake', () => {
    const rows = [source({ deleted: 1 }), arrival()]
    expect(caption(rows)).toBe('SR 600 set aside — still in your wallets')
  })
})
