import { describe, expect, it } from 'vitest'
import type { ShortItem } from '#/features/planning/data/shortfall'
import { causeText, changeOptions, itemWhen } from './shortfall'

const m = (whole: number) => whole * 100
const TODAY = '2026-10-02'

const item = (over: Partial<ShortItem> = {}): ShortItem => ({
  kind: 'goal',
  ownerId: 'trip',
  occurrence: null,
  deadline: '2026-11-20',
  tier: 3,
  total: m(5000),
  already: 0,
  coming: m(3000),
  shortBy: m(2000),
  paydays: 1,
  firstPayday: '2026-10-25',
  lastPayday: '2026-10-25',
  laterShort: 0,
  cause: { kind: 'crowded', paidFirst: [], everyday: 0 },
  ...over,
})

describe('shortfall copy', () => {
  it('says when it bites and how many later dates are short too', () => {
    expect(itemWhen(item({ kind: 'bill', laterShort: 2 }), TODAY)).toBe(
      'Due Nov 20 · in 49 days · 2 later dates short too',
    )
  })

  it('explains too few paydays with what they could bring', () => {
    expect(
      causeText(
        item({
          paydays: 2,
          total: m(40000),
          cause: { kind: 'too_soon', room: m(24000) },
        }),
        'SAR',
        TODAY,
      ),
    ).toContain('Even if all of that pay went to it')
  })

  it('explains pay taken first by what ranks ahead', () => {
    expect(causeText(item(), 'SAR', TODAY)).toContain(
      'other things are paid from them first',
    )
  })

  it('offers income only when the paydays could never cover it', () => {
    const keys = (i: ShortItem) =>
      changeOptions({ item: i, name: 'Trip', free: 0, base: 'SAR' }).map(
        (o) => o.key,
      )
    expect(keys(item())).toEqual(['addMoney', 'edit'])
    expect(keys(item({ cause: { kind: 'too_soon', room: 0 } }))).toEqual([
      'addMoney',
      'edit',
      'income',
    ])
  })
})
