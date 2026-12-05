/**
 * Local writes of planned rows and their outbox entries — the one place that knows how a
 * planned row is persisted. Deliberately free of any other feature's modules, so the
 * settlement slices (transactions, set-asides) can call back into it without a cycle.
 * Nothing here schedules a push; callers push once for the whole change.
 */
import { db } from '#/db/db'
import { requeued } from '#/db/syncFailure'
import type { LocalPlanned, LocalSetAside, LocalTransaction } from '#/db/types'
import { mergeRates } from '#/lib/config/rates'
import { localPlannedToCreateWire, localPlannedToUpdateWire } from './mappers'
import { hasSettlements, indexSettlements, settledOf } from './settle'

const now = () => new Date().toISOString()

export const pendingPlanned = (id: string) =>
  db.outbox.where('[entity+id]').equals(['planned', id])

/** Insert rows that do not exist yet, each with its outbox create. Returns how many. */
export async function insertPlanned(
  rows: ReadonlyArray<LocalPlanned>,
): Promise<number> {
  if (rows.length === 0) return 0
  return db.transaction('rw', db.plannedTransactions, db.outbox, async () => {
    const held = new Set(
      (await db.plannedTransactions.bulkGet(rows.map((r) => r.id)))
        .filter((r) => r !== undefined)
        .map((r) => r.id),
    )
    const fresh = rows.filter((r) => !held.has(r.id))
    await db.plannedTransactions.bulkPut(fresh)
    await db.outbox.bulkAdd(
      fresh.map((row) => ({
        op: 'create' as const,
        entity: 'planned' as const,
        id: row.id,
        payload: localPlannedToCreateWire(row),
        baseVersion: null,
        createdAt: row.createdAt,
      })),
    )
    return fresh.length
  })
}

/** Write a changed row and fold the change into its queued create/update, or queue one. */
export async function savePlanned(row: LocalPlanned): Promise<void> {
  const saved: LocalPlanned = { ...row, updatedAt: now(), dirty: 1 }
  await db.transaction('rw', db.plannedTransactions, db.outbox, async () => {
    await db.plannedTransactions.put(saved)
    const entries = await pendingPlanned(saved.id).toArray()
    const create = entries.find((e) => e.op === 'create')
    if (create) {
      create.payload = localPlannedToCreateWire(saved)
      await db.outbox.put(requeued(create))
      return
    }
    const update = entries.find((e) => e.op === 'update')
    if (update) {
      update.payload = localPlannedToUpdateWire(saved)
      update.baseVersion = saved.version
      await db.outbox.put(requeued(update))
      return
    }
    await db.outbox.add({
      op: 'update',
      entity: 'planned',
      id: saved.id,
      payload: localPlannedToUpdateWire(saved),
      baseVersion: saved.version,
      createdAt: saved.updatedAt,
    })
  })
}

/** Remove a row; the server only hears about it if it ever saw the row. */
export async function removePlanned(ids: ReadonlyArray<string>): Promise<void> {
  if (ids.length === 0) return
  await db.transaction('rw', db.plannedTransactions, db.outbox, async () => {
    for (const id of ids) {
      const entries = await pendingPlanned(id).toArray()
      const neverSynced = entries.some((e) => e.op === 'create')
      await pendingPlanned(id).delete()
      await db.plannedTransactions.delete(id)
      if (!neverSynced) {
        await db.outbox.add({
          op: 'delete',
          entity: 'planned',
          id,
          payload: null,
          baseVersion: null,
          createdAt: now(),
        })
      }
    }
  })
}

/**
 * The live transactions and set-asides that settle any of `plannedIds`: those pointing at them,
 * and — for a bill's payment row — the bill's set-asides whose outside money paid it.
 */
export async function settlementsOf(
  plannedIds: ReadonlyArray<string>,
): Promise<{
  txns: LocalTransaction[]
  setAsides: LocalSetAside[]
}> {
  const ids = [...plannedIds]
  const [txns, linked, rows] = await Promise.all([
    db.transactions.where('plannedId').anyOf(ids).toArray(),
    db.setAsides.where('plannedId').anyOf(ids).toArray(),
    db.plannedTransactions.bulkGet(ids),
  ])
  const billIds = [
    ...new Set(
      rows.flatMap((p) =>
        p?.role === 'payment' && p.billId ? [p.billId] : [],
      ),
    ),
  ]
  const spentOutside =
    billIds.length === 0
      ? []
      : (await db.setAsides.where('billId').anyOf(billIds).toArray()).filter(
          (a) => a.spentOutside === true && !linked.some((l) => l.id === a.id),
        )
  return {
    txns: txns.filter((t) => t.deleted === 0),
    setAsides: [...linked, ...spentOutside].filter((a) => a.deleted === 0),
  }
}

/** The user's rate overrides over the shipped seed — what every settled sum converts with. */
export const currentRates = async () =>
  mergeRates(await db.exchangeRates.toArray())

/**
 * Status is re-derived when a settlement goes away: an item marked done whose settlements no
 * longer cover it opens again. Called by every path that deletes or re-points a settlement.
 */
export async function reopenUnderSettled(
  plannedIds: ReadonlyArray<string | null | undefined>,
): Promise<number> {
  const ids = [...new Set(plannedIds.filter((id): id is string => !!id))]
  if (ids.length === 0) return 0
  const items = (await db.plannedTransactions.bulkGet(ids)).filter(
    (p): p is LocalPlanned => !!p && p.status === 'done',
  )
  if (items.length === 0) return 0
  const { txns, setAsides } = await settlementsOf(items.map((p) => p.id))
  const index = indexSettlements(txns, setAsides)
  const rates = await currentRates()
  const reopen = items.filter(
    (item) => settledOf(item, index, rates) < item.amount,
  )
  for (const item of reopen) await savePlanned({ ...item, status: 'open' })
  return reopen.length
}

/**
 * The other half of the same rule: an open item whose settlements now cover it is done.
 * Called by every path that writes a settlement, so saving a transaction that settles a
 * planned item closes it exactly as confirming the item would.
 */
export async function closeCovered(
  plannedIds: ReadonlyArray<string | null | undefined>,
): Promise<number> {
  const ids = [...new Set(plannedIds.filter((id): id is string => !!id))]
  if (ids.length === 0) return 0
  const items = (await db.plannedTransactions.bulkGet(ids)).filter(
    (p): p is LocalPlanned => !!p && p.status === 'open',
  )
  if (items.length === 0) return 0
  const { txns, setAsides } = await settlementsOf(items.map((p) => p.id))
  const index = indexSettlements(txns, setAsides)
  const rates = await currentRates()
  const covered = items.filter(
    (item) => settledOf(item, index, rates) >= item.amount,
  )
  for (const item of covered) await savePlanned({ ...item, status: 'done' })
  return covered.length
}

/**
 * A paused goal sets nothing aside: its open set-aside rows already due (on or before
 * `through`) that nothing settles are skipped, so they never wait in Needs confirming. Later
 * ones are the planner's to remove.
 */
export async function skipDueSetAsides(
  goalId: string,
  through: string,
): Promise<string[]> {
  const rows = (
    await db.plannedTransactions.where('goalId').equals(goalId).toArray()
  ).filter(
    (p) =>
      p.deleted === 0 &&
      p.status === 'open' &&
      p.role === 'set_aside' &&
      p.date <= through,
  )
  if (rows.length === 0) return []
  const { txns, setAsides } = await settlementsOf(rows.map((p) => p.id))
  const index = indexSettlements(txns, setAsides)
  const skip = rows.filter((p) => !hasSettlements(p, index))
  for (const row of skip) await savePlanned({ ...row, status: 'skipped' })
  return skip.map((p) => p.id)
}

/**
 * A closed bill or goal stops planning: its open, unsettled rows dated after `after` go, as
 * the server deletes (and tombstones) them in the same close. Their queued writes go too; no
 * delete is queued — the close itself removes them server-side.
 */
export async function dropOpenPlannedAfter(
  link: 'billId' | 'goalId',
  ownerId: string,
  after: string,
): Promise<string[]> {
  const rows = (
    await db.plannedTransactions.where(link).equals(ownerId).toArray()
  ).filter((p) => p.deleted === 0 && p.status === 'open' && p.date > after)
  if (rows.length === 0) return []
  const { txns, setAsides } = await settlementsOf(rows.map((p) => p.id))
  const index = indexSettlements(txns, setAsides)
  const drop = rows.filter((p) => !hasSettlements(p, index)).map((p) => p.id)
  await db.transaction('rw', db.plannedTransactions, db.outbox, async () => {
    for (const id of drop) {
      await pendingPlanned(id).delete()
      await db.plannedTransactions.delete(id)
    }
  })
  return drop
}
