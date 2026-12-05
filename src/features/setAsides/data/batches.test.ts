import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '#/db/db'
import type { LocalSetAside, LocalTransaction, OutboxEntry } from '#/db/types'
import type {
  MoveWire,
  ReleaseWire,
  SetAside,
} from '#/features/setAsides/api/types'
import { bill, m, setAside, wallet } from '#/features/planned/testing/fixtures'
import { ApiError } from '#/lib/apiError'
import { useAppConfigStore } from '#/lib/config/appConfig'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  del: vi.fn(),
  release: vi.fn(),
  move: vi.fn(),
}))
vi.mock('#/features/setAsides/api/setAsidesApi', () => ({
  setAsidesApi: api,
}))

const { flushOutbox } = await import('#/db/sync')
const { moveSetAsides, releaseSetAsides, SetAsideBatchError } =
  await import('./batches')
const { pushSetAsidesEntry } = await import('./sync')
const { updateSetAside } = await import('./mutations')

const asServer = (row: LocalSetAside, version = 'v2'): SetAside => {
  const { dirty, deleted, ...rest } = row
  void [dirty, deleted]
  return { ...rest, version }
}
const queued = () => db.outbox.toArray()
const onlyEntry = async (): Promise<OutboxEntry> => {
  const [entry] = await queued()
  return entry
}

beforeEach(async () => {
  vi.clearAllMocks()
  await Promise.all(
    [db.setAsides, db.bills, db.transactions, db.outbox].map((t) => t.clear()),
  )
  await db.setAsides.bulkPut([
    setAside({
      id: 'a1',
      goalId: 'g1',
      walletId: 'w1',
      amount: m(500),
      plannedId: 'p1',
      version: 'v1',
    }),
    setAside({ id: 'a2', goalId: 'g1', amount: m(300), version: 'v1' }),
  ])
})

describe('releaseSetAsides', () => {
  it('marks outside money spent, the split remainder staying live and unmarked', async () => {
    await db.setAsides.put(
      setAside({
        id: 'o1',
        goalId: 'g1',
        source: 'outside',
        walletId: null,
        externalLabel: 'Cash at home',
        amount: m(300),
        version: 'v1',
      }),
    )

    await releaseSetAsides([{ id: 'o1', amount: m(100) }], {
      releasedAt: '2026-11-01',
      spentOutside: true,
    })

    expect(await db.setAsides.get('o1')).toMatchObject({
      amount: m(100),
      releasedAt: '2026-11-01',
      releasedById: null,
      spentOutside: true,
    })
    const payload = (await onlyEntry()).payload as ReleaseWire
    const remainderId = payload.items[0].remainder_id as string
    expect(await db.setAsides.get(remainderId)).toMatchObject({
      amount: m(200),
      releasedAt: null,
      spentOutside: false,
    })
    expect(payload).toEqual({
      released_at: '2026-11-01',
      spent_outside: true,
      items: [{ id: 'o1', amount: m(100), remainder_id: remainderId }],
    })
  })

  it('sends no spent_outside on an ordinary release', async () => {
    await releaseSetAsides([{ id: 'a2' }], { releasedAt: '2026-11-01' })
    expect((await onlyEntry()).payload).not.toHaveProperty('spent_outside')
    expect(await db.setAsides.get('a2')).toMatchObject({ spentOutside: false })
  })

  it('releases whole rows and splits a part, queueing one batch over every row', async () => {
    await releaseSetAsides([{ id: 'a1', amount: m(200) }, { id: 'a2' }], {
      releasedAt: '2026-11-01',
      releasedById: 't1',
    })

    expect(await db.setAsides.get('a1')).toMatchObject({
      amount: m(200),
      releasedAt: '2026-11-01',
      releasedById: 't1',
      dirty: 1,
    })
    expect(await db.setAsides.get('a2')).toMatchObject({
      amount: m(300),
      releasedAt: '2026-11-01',
    })
    const entry = await onlyEntry()
    const payload = entry.payload as ReleaseWire
    const remainderId = payload.items[0].remainder_id as string
    expect(await db.setAsides.get(remainderId)).toMatchObject({
      goalId: 'g1',
      walletId: 'w1',
      amount: m(300),
      plannedId: 'p1',
      releasedAt: null,
      dirty: 1,
    })
    expect(payload).toEqual({
      released_at: '2026-11-01',
      released_by_id: 't1',
      items: [
        { id: 'a1', amount: m(200), remainder_id: remainderId },
        { id: 'a2' },
      ],
    })
    expect(entry).toMatchObject({ op: 'release', entity: 'setAside', id: 'a1' })
    expect(new Set(entry.alsoRows)).toEqual(new Set([remainderId, 'a2']))
  })

  it('keeps the transfer that brought the money, as the server does', async () => {
    await db.setAsides.update('a1', { movedByTransferId: 'tr0' })

    await releaseSetAsides([{ id: 'a1', amount: m(200) }])

    const [item] = ((await onlyEntry()).payload as ReleaseWire).items
    expect((await db.setAsides.get('a1'))?.movedByTransferId).toBe('tr0')
    expect(
      (await db.setAsides.get(item.remainder_id as string))?.movedByTransferId,
    ).toBe('tr0')
  })

  it('refuses a row that is not live, writing nothing', async () => {
    await db.setAsides.update('a2', { releasedAt: '2026-10-01' })
    await expect(
      releaseSetAsides([{ id: 'a1' }, { id: 'a2' }]),
    ).rejects.toBeInstanceOf(SetAsideBatchError)
    expect((await db.setAsides.get('a1'))?.releasedAt).toBeNull()
    expect(await queued()).toEqual([])
  })
})

describe('moveSetAsides', () => {
  it('moves part of a row to another wallet, keeping its owner and planned link', async () => {
    await moveSetAsides(
      [{ id: 'a1', amount: m(100), to: { walletId: 'w2' } }],
      {
        date: '2026-10-26',
        transferId: 'tr1',
      },
    )

    const payload = (await onlyEntry()).payload as MoveWire
    const [item] = payload.items
    expect(payload).toMatchObject({ date: '2026-10-26', transfer_id: 'tr1' })
    expect(item).toMatchObject({
      id: 'a1',
      amount: m(100),
      to: { wallet_id: 'w2' },
    })
    expect(await db.setAsides.get('a1')).toMatchObject({
      amount: m(100),
      releasedAt: '2026-10-26',
      movedByTransferId: 'tr1',
    })
    expect(await db.setAsides.get(item.new_id)).toMatchObject({
      goalId: 'g1',
      walletId: 'w2',
      source: 'wallet',
      amount: m(100),
      date: '2026-10-26',
      plannedId: 'p1',
      movedByTransferId: 'tr1',
      releasedAt: null,
    })
    expect((await db.setAsides.get(item.remainder_id as string))?.amount).toBe(
      m(400),
    )
  })

  it('keeps the source’s transfer on a move no transfer carried, as the server does', async () => {
    await db.setAsides.update('a1', { movedByTransferId: 'tr0' })

    await moveSetAsides([{ id: 'a1', to: { walletId: 'w2' } }])

    const [item] = ((await onlyEntry()).payload as MoveWire).items
    expect((await db.setAsides.get('a1'))?.movedByTransferId).toBe('tr0')
    expect((await db.setAsides.get(item.new_id))?.movedByTransferId).toBeNull()
  })

  it('sends a move within the same goal as a wallet move, keeping the planned link', async () => {
    await moveSetAsides([
      { id: 'a1', to: { walletId: 'w2', owner: { goalId: 'g1' } } },
    ])

    const [item] = ((await onlyEntry()).payload as MoveWire).items
    expect(item.to).toEqual({ wallet_id: 'w2' })
    expect(await db.setAsides.get(item.new_id)).toMatchObject({
      goalId: 'g1',
      walletId: 'w2',
      plannedId: 'p1',
    })
  })

  it('sends a move within the same bill occurrence as a wallet move, keeping the planned link', async () => {
    await db.setAsides.put(
      setAside({
        id: 'b-a',
        goalId: null,
        billId: 'rent',
        occurrence: '2026-11-01',
        plannedId: 'p9',
        version: 'v1',
      }),
    )

    await moveSetAsides([
      {
        id: 'b-a',
        to: {
          walletId: 'w2',
          owner: { billId: 'rent', occurrence: '2026-11-01' },
        },
      },
    ])

    const [item] = ((await onlyEntry()).payload as MoveWire).items
    expect(item.to).toEqual({ wallet_id: 'w2' })
    expect(await db.setAsides.get(item.new_id)).toMatchObject({
      billId: 'rent',
      occurrence: '2026-11-01',
      plannedId: 'p9',
    })
  })

  it('moves a row to another occurrence of its bill, dropping the planned link', async () => {
    await db.setAsides.put(
      setAside({
        id: 'b-a',
        goalId: null,
        billId: 'rent',
        occurrence: '2026-11-01',
        plannedId: 'p9',
        version: 'v1',
      }),
    )

    await moveSetAsides([
      {
        id: 'b-a',
        to: { owner: { billId: 'rent', occurrence: '2026-12-01' } },
      },
    ])

    const [item] = ((await onlyEntry()).payload as MoveWire).items
    expect(item.to).toEqual({ bill_id: 'rent', occurrence: '2026-12-01' })
    expect(await db.setAsides.get(item.new_id)).toMatchObject({
      billId: 'rent',
      occurrence: '2026-12-01',
      plannedId: null,
    })
  })

  it('moves a row to a bill, dropping the planned link and covering its next due', async () => {
    await db.bills.put(bill({ id: 'rent', nextDue: '2026-12-01' }))

    await moveSetAsides([{ id: 'a1', to: { owner: { billId: 'rent' } } }])

    const [item] = ((await onlyEntry()).payload as MoveWire).items
    expect(item.to).toEqual({ bill_id: 'rent' })
    expect(await db.setAsides.get(item.new_id)).toMatchObject({
      goalId: null,
      billId: 'rent',
      occurrence: '2026-12-01',
      plannedId: null,
      amount: m(500),
    })
  })
})

describe('moving into a wallet in another currency', () => {
  beforeEach(async () => {
    await db.balanceNodes.clear()
    await db.balanceNodes.bulkPut([
      wallet({ id: 'dollars', currency: 'USD' }),
      wallet({ id: 'riyals', currency: 'SAR' }),
    ])
    await db.exchangeRates.clear()
    await db.exchangeRates.bulkPut(
      [
        { currency: 'SAR', rate: 1 },
        { currency: 'USD', rate: 3.75 },
      ].map((r) => ({ ...r, version: 'v', updatedAt: '', dirty: 0 })),
    )
  })

  it('holds the new row in the wallet’s currency and queues its update behind the batch', async () => {
    await moveSetAsides([
      { id: 'a1', amount: m(300), to: { walletId: 'dollars' } },
    ])

    const [batch, update] = await queued()
    const item = (batch.payload as MoveWire).items[0]
    expect(item.to).toEqual({ wallet_id: 'dollars' })
    expect(await db.setAsides.get(item.new_id)).toMatchObject({
      amount: m(80),
      currency: 'USD',
      plannedId: 'p1',
    })
    expect(await db.setAsides.get('a1')).toMatchObject({
      amount: m(300),
      currency: 'SAR',
    })
    expect(update).toMatchObject({ op: 'update', id: item.new_id })
    expect(update.payload).toMatchObject({ amount: m(80), currency: 'USD' })
  })

  it('leaves a same-currency move to the batch alone', async () => {
    await moveSetAsides([{ id: 'a1', to: { walletId: 'riyals' } }])
    expect((await queued()).map((e) => e.op)).toEqual(['move'])
  })

  it('keeps the row as it was with no rate to convert by', async () => {
    await db.balanceNodes.put(wallet({ id: 'odd', currency: 'XYZ' }))
    await moveSetAsides([{ id: 'a1', to: { walletId: 'odd' } }])

    const [batch] = await queued()
    const item = (batch.payload as MoveWire).items[0]
    expect(await db.setAsides.get(item.new_id)).toMatchObject({
      amount: m(500),
      currency: 'SAR',
    })
    expect((await queued()).map((e) => e.op)).toEqual(['move'])
  })

  it('reaches the server converted, past what its move wrote', async () => {
    await moveSetAsides([{ id: 'a1', to: { walletId: 'dollars' } }])
    const [batch, update] = await queued()
    const newId = (batch.payload as MoveWire).items[0].new_id
    const local = (await db.setAsides.get(newId)) as LocalSetAside
    const asWritten = asServer({ ...local, amount: m(500), currency: 'SAR' })
    api.move.mockResolvedValue({
      released: [asServer((await db.setAsides.get('a1')) as LocalSetAside)],
      created: [asWritten],
    })

    await pushSetAsidesEntry(batch)
    expect(await db.setAsides.get(newId)).toMatchObject({
      amount: m(133) + 33,
      currency: 'USD',
      version: 'v2',
      dirty: 1,
    })

    api.update.mockRejectedValueOnce(
      new ApiError({ status: 409, code: 'conflict', message: '' }),
    )
    api.list.mockResolvedValue([asWritten])
    api.update.mockResolvedValueOnce(
      asServer({ ...local, amount: m(133) + 33 }, 'v3'),
    )
    await pushSetAsidesEntry(update)

    expect(api.update).toHaveBeenLastCalledWith(
      newId,
      expect.objectContaining({
        version: 'v2',
        amount: m(133) + 33,
        currency: 'USD',
        wallet_id: 'dollars',
      }),
    )
    expect(await db.setAsides.get(newId)).toMatchObject({
      currency: 'USD',
      version: 'v3',
      dirty: 0,
    })
    expect(await queued()).toEqual([])
  })
})

describe('pushing a batch', () => {
  it('stores what the server wrote, but not over a newer queued edit', async () => {
    await releaseSetAsides([{ id: 'a1' }, { id: 'a2' }], {
      releasedAt: '2026-11-01',
    })
    await updateSetAside('a2', { note: 'later edit' })
    const a1 = (await db.setAsides.get('a1')) as LocalSetAside
    const a2 = (await db.setAsides.get('a2')) as LocalSetAside
    api.release.mockResolvedValue({
      released: [asServer(a1), asServer({ ...a2, note: null })],
      created: [],
    })

    const batch = (await queued()).find(
      (e) => e.op === 'release',
    ) as OutboxEntry
    await pushSetAsidesEntry(batch)

    expect(await db.setAsides.get('a1')).toMatchObject({
      version: 'v2',
      dirty: 0,
    })
    // The edit queued after the batch is kept, and goes out on its own.
    expect((await db.setAsides.get('a2'))?.note).toBe('later edit')
    expect((await queued()).map((e) => [e.id, e.op])).toEqual([
      ['a2', 'update'],
    ])
  })

  it('takes the server’s rows when a source was already released elsewhere', async () => {
    await releaseSetAsides([{ id: 'a1', amount: m(200) }])
    const entry = await onlyEntry()
    const remainderId = (entry.payload as ReleaseWire).items[0]
      .remainder_id as string
    api.release.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'planning.set_aside.already_released',
        message: '',
      }),
    )
    const serverA1 = setAside({
      id: 'a1',
      goalId: 'g1',
      amount: m(500),
      releasedAt: '2026-10-30',
    })
    api.list.mockResolvedValue([
      asServer(serverA1, 'v9'),
      asServer((await db.setAsides.get('a2')) as LocalSetAside, 'v1'),
    ])

    await pushSetAsidesEntry(entry)

    expect(await queued()).toEqual([])
    expect(await db.setAsides.get('a1')).toMatchObject({
      amount: m(500),
      releasedAt: '2026-10-30',
      dirty: 0,
    })
    expect(await db.setAsides.get(remainderId)).toBeUndefined()
  })

  it('sends the rest of the batch again when only some sources were released elsewhere', async () => {
    await releaseSetAsides([{ id: 'a1', amount: m(200) }, { id: 'a2' }], {
      releasedAt: '2026-11-01',
    })
    const entry = await onlyEntry()
    const remainderId = (entry.payload as ReleaseWire).items[0]
      .remainder_id as string
    api.release.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'planning.set_aside.already_released',
        message: '',
      }),
    )
    const serverA2 = setAside({
      id: 'a2',
      goalId: 'g1',
      amount: m(300),
      releasedAt: '2026-10-30',
    })
    const a1Before = setAside({
      id: 'a1',
      goalId: 'g1',
      walletId: 'w1',
      amount: m(500),
      plannedId: 'p1',
    })
    api.list.mockResolvedValue([
      asServer(a1Before, 'v1'),
      asServer(serverA2, 'v9'),
    ])
    const a1 = (await db.setAsides.get('a1')) as LocalSetAside
    const remainder = (await db.setAsides.get(remainderId)) as LocalSetAside
    api.release.mockResolvedValueOnce({
      released: [asServer(a1)],
      created: [asServer(remainder)],
    })

    await pushSetAsidesEntry(entry)

    expect(api.release).toHaveBeenCalledTimes(2)
    const resent = api.release.mock.calls[1][0] as ReleaseWire
    expect(resent.items.map((i) => i.id)).toEqual(['a1'])
    expect(await queued()).toEqual([])
    // The user's own release of a1 still lands; a2 takes the other device's release.
    expect(await db.setAsides.get('a1')).toMatchObject({
      amount: m(200),
      releasedAt: '2026-11-01',
      dirty: 0,
    })
    expect(await db.setAsides.get(remainderId)).toMatchObject({
      amount: m(300),
      releasedAt: null,
      dirty: 0,
    })
    expect(await db.setAsides.get('a2')).toMatchObject({
      releasedAt: '2026-10-30',
      dirty: 0,
    })
  })

  it('sends the rest of the batch again when a source is gone from the server', async () => {
    await releaseSetAsides([{ id: 'a1' }, { id: 'a2' }], {
      releasedAt: '2026-11-01',
    })
    const entry = await onlyEntry()
    api.release.mockRejectedValueOnce(
      new ApiError({
        status: 404,
        code: 'planning.set_aside.not_found',
        message: '',
      }),
    )
    const a1Before = setAside({ id: 'a1', goalId: 'g1', amount: m(500) })
    api.list.mockResolvedValue([asServer(a1Before, 'v1')])
    const a1 = (await db.setAsides.get('a1')) as LocalSetAside
    api.release.mockResolvedValueOnce({ released: [asServer(a1)], created: [] })

    await pushSetAsidesEntry(entry)

    expect(api.release).toHaveBeenCalledTimes(2)
    const resent = api.release.mock.calls[1][0] as ReleaseWire
    expect(resent.items.map((i) => i.id)).toEqual(['a1'])
    expect(await queued()).toEqual([])
    expect(await db.setAsides.get('a1')).toMatchObject({
      releasedAt: '2026-11-01',
      dirty: 0,
    })
    expect(await db.setAsides.get('a2')).toBeUndefined()
  })

  it('releases without the payment when the server no longer has it', async () => {
    await releaseSetAsides([{ id: 'a1' }], {
      releasedAt: '2026-11-01',
      releasedById: 't1',
    })
    const a1 = (await db.setAsides.get('a1')) as LocalSetAside
    api.release
      .mockRejectedValueOnce(
        new ApiError({
          status: 422,
          code: 'planning.set_aside.released_by_invalid',
          message: '',
        }),
      )
      .mockResolvedValueOnce({
        released: [asServer({ ...a1, releasedById: null })],
        created: [],
      })

    await pushSetAsidesEntry(await onlyEntry())

    const resent = api.release.mock.calls[1][0] as ReleaseWire
    expect(resent).not.toHaveProperty('released_by_id')
    expect(await queued()).toEqual([])
    expect(await db.setAsides.get('a1')).toMatchObject({
      releasedAt: '2026-11-01',
      releasedById: null,
      dirty: 0,
    })
  })

  it('keeps a release whose payment is still waiting to be created', async () => {
    await db.outbox.add({
      op: 'create',
      entity: 'transaction',
      id: 't1',
      payload: {},
      baseVersion: null,
      createdAt: '',
    })
    await releaseSetAsides([{ id: 'a1' }], { releasedById: 't1' })
    api.release.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'planning.set_aside.released_by_invalid',
        message: '',
      }),
    )
    const batch = (await queued()).find(
      (e) => e.op === 'release',
    ) as OutboxEntry

    await expect(pushSetAsidesEntry(batch)).rejects.toBeInstanceOf(ApiError)
    expect(api.release).toHaveBeenCalledTimes(1)
  })

  it('keeps a release whose transfer leg is still waiting to be created', async () => {
    await db.transactions.put({
      id: 'leg',
      transferId: 'tr',
    } as LocalTransaction)
    await db.outbox.add({
      op: 'create',
      entity: 'transfer',
      id: 'tr',
      payload: {},
      baseVersion: null,
      createdAt: '',
    })
    await releaseSetAsides([{ id: 'a1' }], { releasedById: 'leg' })
    api.release.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'planning.set_aside.released_by_invalid',
        message: '',
      }),
    )
    const batch = (await queued()).find(
      (e) => e.op === 'release',
    ) as OutboxEntry

    await expect(pushSetAsidesEntry(batch)).rejects.toBeInstanceOf(ApiError)
    expect(api.release).toHaveBeenCalledTimes(1)
  })

  it('gives up a batch the server keeps refusing and takes its rows', async () => {
    await releaseSetAsides([{ id: 'a1' }], { releasedAt: '2026-11-01' })
    const entry = await onlyEntry()
    await db.outbox.update(entry.seq, { attempts: 3 })
    api.release.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'planning.set_aside.date_invalid',
        message: '',
      }),
    )
    api.list.mockResolvedValue([
      asServer(setAside({ id: 'a1', goalId: 'g1', amount: m(500) }), 'v1'),
    ])

    await flushOutbox()

    expect(await queued()).toEqual([])
    expect(await db.setAsides.get('a1')).toMatchObject({
      releasedAt: null,
      dirty: 0,
    })
  })

  it('waits behind a failed write of any row it touches', async () => {
    await db.outbox.add({
      op: 'update',
      entity: 'setAside',
      id: 'a2',
      payload: { version: 'v1' },
      baseVersion: 'v1',
      createdAt: '',
    })
    await releaseSetAsides([{ id: 'a1' }, { id: 'a2' }])
    api.update.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'planning.set_aside.amount_invalid',
        message: '',
      }),
    )

    await flushOutbox()

    expect(api.update).toHaveBeenCalled()
    expect(api.release).not.toHaveBeenCalled()
    expect((await queued()).map((e) => e.op)).toEqual(['update', 'release'])
  })
})

describe('batch size', () => {
  it('queues more parts than the server takes as several batches', async () => {
    const limits = useAppConfigStore.getState().config.limits
    useAppConfigStore.setState((st) => ({
      config: { ...st.config, limits: { ...limits, setAsideBatchMax: 1 } },
    }))
    try {
      await releaseSetAsides([{ id: 'a1' }, { id: 'a2' }])
    } finally {
      useAppConfigStore.setState((st) => ({ config: { ...st.config, limits } }))
    }

    const entries = await queued()
    expect(entries.map((e) => [e.op, e.id])).toEqual([
      ['release', 'a1'],
      ['release', 'a2'],
    ])
    expect(
      entries.map((e) => (e.payload as ReleaseWire).items.map((i) => i.id)),
    ).toEqual([['a1'], ['a2']])
  })
})
