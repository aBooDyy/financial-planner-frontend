import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '#/db/db'
import type { LocalSetAside, OutboxEntry } from '#/db/types'
import { toSetAside } from '#/features/setAsides/api/types'
import type { SetAside, SetAsideWire } from '#/features/setAsides/api/types'
import { setAside } from '#/features/planned/testing/fixtures'
import { ApiError } from '#/lib/apiError'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  del: vi.fn(),
}))
vi.mock('#/features/setAsides/api/setAsidesApi', () => ({
  setAsidesApi: api,
}))
vi.mock('#/db/sync', () => ({ schedulePush: () => undefined }))

const { pullSetAsides, pushSetAsidesEntry } = await import('./sync')
const { unreleaseSetAside } = await import('./mutations')

const asServer = (row: LocalSetAside, version: string): SetAside => {
  const { dirty, deleted, ...rest } = row
  void [dirty, deleted]
  return { ...rest, version }
}

const queue = async (
  entry: Omit<OutboxEntry, 'seq' | 'createdAt'>,
): Promise<OutboxEntry> => {
  const seq = await db.outbox.add({ ...entry, createdAt: '' })
  return (await db.outbox.get(seq)) as OutboxEntry
}

beforeEach(async () => {
  vi.clearAllMocks()
  await Promise.all([db.setAsides.clear(), db.outbox.clear()])
})

describe('pushSetAsidesEntry', () => {
  it('adopts the server row, clean, when a create’s id is already taken', async () => {
    const local = setAside({ id: 'a1', dirty: 1, version: '' })
    await db.setAsides.put(local)
    api.create.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'planning.set_aside.id_taken',
        message: '',
      }),
    )
    api.list.mockResolvedValue([asServer(local, 'v1')])
    const entry = await queue({
      op: 'create',
      entity: 'setAside',
      id: 'a1',
      payload: {},
      baseVersion: null,
    })

    await pushSetAsidesEntry(entry)

    expect(await db.outbox.count()).toBe(0)
    expect(api.update).not.toHaveBeenCalled()
    expect(await db.setAsides.get('a1')).toMatchObject({
      version: 'v1',
      dirty: 0,
    })
  })

  it('re-applies a taken create’s edits on the server row, keeping its release', async () => {
    const local = setAside({ id: 'a1', note: 'mine', dirty: 1, version: '' })
    await db.setAsides.put(local)
    const server = asServer(
      { ...local, note: null, releasedAt: '2026-10-01', releasedById: 't9' },
      'v1',
    )
    api.create.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'planning.set_aside.id_taken',
        message: '',
      }),
    )
    api.list.mockResolvedValue([server])
    api.update.mockImplementation(
      (_id: string, body: Record<string, unknown>) =>
        Promise.resolve({ ...server, note: body.note, version: 'v2' }),
    )
    const entry = await queue({
      op: 'create',
      entity: 'setAside',
      id: 'a1',
      payload: {},
      baseVersion: null,
    })

    await pushSetAsidesEntry(entry)

    expect(api.update).toHaveBeenCalledWith(
      'a1',
      expect.objectContaining({
        version: 'v1',
        note: 'mine',
        released_at: '2026-10-01',
        released_by_id: 't9',
      }),
    )
    expect(await db.setAsides.get('a1')).toMatchObject({
      note: 'mine',
      releasedAt: '2026-10-01',
      dirty: 0,
    })
  })

  it('drops a taken create’s row when the server no longer has it', async () => {
    await db.setAsides.put(setAside({ id: 'a1', dirty: 1, version: '' }))
    api.create.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'planning.set_aside.id_taken',
        message: '',
      }),
    )
    api.list.mockResolvedValue([])
    const entry = await queue({
      op: 'create',
      entity: 'setAside',
      id: 'a1',
      payload: {},
      baseVersion: null,
    })

    await pushSetAsidesEntry(entry)

    expect(await db.setAsides.get('a1')).toBeUndefined()
    expect(await db.outbox.count()).toBe(0)
  })

  it('never un-releases a row another device released while rebasing an edit', async () => {
    const local = setAside({ id: 'a1', dirty: 1, version: 'v1', note: 'mine' })
    await db.setAsides.put(local)
    const fresh = asServer(
      {
        ...local,
        note: null,
        releasedAt: '2026-10-01',
        releasedById: 't9',
        movedByTransferId: 'x1',
      },
      'v2',
    )
    api.update
      .mockRejectedValueOnce(
        new ApiError({ status: 409, code: 'common.conflict', message: '' }),
      )
      .mockImplementationOnce((_id: string, body: Record<string, unknown>) =>
        Promise.resolve({ ...fresh, note: body.note, version: 'v3' }),
      )
    api.list.mockResolvedValue([fresh])
    const entry = await queue({
      op: 'update',
      entity: 'setAside',
      id: 'a1',
      payload: {},
      baseVersion: 'v1',
    })

    await pushSetAsidesEntry(entry)

    expect(api.update.mock.calls[1][1]).toMatchObject({
      version: 'v2',
      note: 'mine',
      released_at: '2026-10-01',
      released_by_id: 't9',
      moved_by_transfer_id: 'x1',
    })
    expect(await db.setAsides.get('a1')).toMatchObject({
      releasedAt: '2026-10-01',
      dirty: 0,
    })
  })

  it('keeps this device’s un-release while rebasing it onto another device’s edit', async () => {
    const released = setAside({
      id: 'a1',
      releasedAt: '2026-10-01',
      releasedById: 't9',
    })
    api.list.mockResolvedValueOnce([asServer(released, 'v1')])
    await pullSetAsides()
    await unreleaseSetAside('a1')
    const [entry] = await db.outbox.toArray()
    const fresh = asServer({ ...released, note: 'theirs' }, 'v2')
    api.list.mockResolvedValue([fresh])
    api.update
      .mockRejectedValueOnce(
        new ApiError({ status: 409, code: 'common.conflict', message: '' }),
      )
      .mockImplementationOnce((_id: string, body: Record<string, unknown>) =>
        Promise.resolve({
          ...fresh,
          releasedAt: body.released_at,
          releasedById: body.released_by_id,
          version: 'v3',
        }),
      )

    await pushSetAsidesEntry(entry)

    expect(api.update.mock.calls[1][1]).toMatchObject({
      version: 'v2',
      released_at: null,
      released_by_id: null,
    })
    expect(await db.setAsides.get('a1')).toMatchObject({
      releasedAt: null,
      dirty: 0,
    })
  })

  it('takes spent_outside from the server while rebasing an edit', async () => {
    const local = setAside({
      id: 'a1',
      source: 'outside',
      walletId: null,
      externalLabel: 'Cash',
      dirty: 1,
      version: 'v1',
      note: 'mine',
    })
    await db.setAsides.put(local)
    const fresh = asServer(
      { ...local, releasedAt: '2026-10-01', spentOutside: true },
      'v2',
    )
    api.update
      .mockRejectedValueOnce(
        new ApiError({ status: 409, code: 'common.conflict', message: '' }),
      )
      .mockImplementationOnce(() =>
        Promise.resolve({ ...fresh, version: 'v3' }),
      )
    api.list.mockResolvedValue([fresh])
    const entry = await queue({
      op: 'update',
      entity: 'setAside',
      id: 'a1',
      payload: {},
      baseVersion: 'v1',
    })

    await pushSetAsidesEntry(entry)

    expect(api.update.mock.calls[1][1]).toMatchObject({
      note: 'mine',
      released_at: '2026-10-01',
      released_by_id: null,
      spent_outside: true,
    })
    expect(await db.setAsides.get('a1')).toMatchObject({ spentOutside: true })
  })

  it('sends spent_outside false when un-releasing outside money that paid', async () => {
    const spent = setAside({
      id: 'a1',
      source: 'outside',
      walletId: null,
      externalLabel: 'Cash',
      releasedAt: '2026-10-01',
      spentOutside: true,
    })
    api.list.mockResolvedValueOnce([asServer(spent, 'v1')])
    await pullSetAsides()
    await unreleaseSetAside('a1')

    const [entry] = await db.outbox.toArray()
    expect(entry.payload).toMatchObject({
      released_at: null,
      spent_outside: false,
    })
    expect(await db.setAsides.get('a1')).toMatchObject({
      releasedAt: null,
      spentOutside: false,
    })
  })

  it('reads a wire row without spent_outside as not spent', () => {
    const wire: SetAsideWire = {
      id: 'a1',
      goal_id: 'g',
      bill_id: null,
      occurrence: null,
      source: 'OUTSIDE',
      wallet_id: null,
      external_label: 'Cash',
      amount: 100,
      currency: 'SAR',
      note: null,
      position: 0,
      date: '2026-10-01',
      planned_id: null,
      released_at: '2026-10-02',
      released_by_id: null,
      moved_by_transfer_id: null,
      created_at: '',
      updated_at: '',
      version: 'v1',
    }
    expect(toSetAside(wire).spentOutside).toBe(false)
    expect(toSetAside({ ...wire, spent_outside: true }).spentOutside).toBe(true)
  })

  it('settles an un-release the server refuses because the owner closed', async () => {
    const released = setAside({ id: 'a1', releasedAt: '2026-10-01' })
    await db.setAsides.put({ ...released, releasedAt: null, dirty: 1 })
    api.update.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'planning.set_aside.owner_closed',
        message: '',
      }),
    )
    api.list.mockResolvedValue([asServer(released, 'v2')])
    const entry = await queue({
      op: 'update',
      entity: 'setAside',
      id: 'a1',
      payload: {},
      baseVersion: 'v1',
    })

    await pushSetAsidesEntry(entry)

    expect(await db.outbox.count()).toBe(0)
    expect(await db.setAsides.get('a1')).toMatchObject({
      releasedAt: '2026-10-01',
      dirty: 0,
    })
  })

  it('keeps a release queued behind an edit on the row when the edit lands', async () => {
    const local = setAside({
      id: 'a1',
      note: 'mine',
      releasedAt: '2026-10-01',
      dirty: 1,
      version: 'v1',
    })
    await db.setAsides.put(local)
    api.update.mockResolvedValue(asServer({ ...local, releasedAt: null }, 'v2'))
    const edit = await queue({
      op: 'update',
      entity: 'setAside',
      id: 'a1',
      payload: {},
      baseVersion: 'v1',
    })
    await queue({
      op: 'release',
      entity: 'setAside',
      id: 'a1',
      alsoRows: [],
      payload: { items: [{ id: 'a1' }] },
      baseVersion: null,
    })

    await pushSetAsidesEntry(edit)

    expect(await db.setAsides.get('a1')).toMatchObject({
      releasedAt: '2026-10-01',
      version: 'v2',
      dirty: 1,
    })
  })

  it('treats a delete the server already applied as done', async () => {
    await db.setAsides.put(setAside({ id: 'a1' }))
    api.del.mockRejectedValue(
      new ApiError({
        status: 404,
        code: 'planning.set_aside.not_found',
        message: '',
      }),
    )
    const entry = await queue({
      op: 'delete',
      entity: 'setAside',
      id: 'a1',
      payload: null,
      baseVersion: null,
    })

    await pushSetAsidesEntry(entry)

    expect(await db.setAsides.get('a1')).toBeUndefined()
    expect(await db.outbox.count()).toBe(0)
  })
})

describe('pullSetAsides', () => {
  it('keeps released rows as history and drops what the server no longer lists', async () => {
    await db.setAsides.bulkPut([
      setAside({ id: 'gone', version: 'v1' }),
      setAside({ id: 'mine', dirty: 1, amount: 1 }),
    ])
    api.list.mockResolvedValue([
      asServer(setAside({ id: 'released', releasedAt: '2026-10-01' }), 'v1'),
      asServer(setAside({ id: 'mine', amount: 2 }), 'v2'),
    ])

    await pullSetAsides()

    expect(await db.setAsides.get('gone')).toBeUndefined()
    expect((await db.setAsides.get('released'))?.releasedAt).toBe('2026-10-01')
    expect((await db.setAsides.get('mine'))?.amount).toBe(1)
  })
})
