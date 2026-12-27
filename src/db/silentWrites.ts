import type { Dexie, Table, Transaction } from 'dexie'

/**
 * Marks writes that are bookkeeping rather than user edits (seeding,
 * normalisation, importing a remote snapshot, creating the empty session row
 * behind Today), so they neither advance the sync clock nor schedule a push.
 *
 * The mark lives on the transaction, not in a module-level flag. A shared flag
 * breaks as soon as two silent operations overlap — the first to finish turns
 * bumping back on for the other — and it also swallows genuine edits that
 * happen to land while a silent write is in flight.
 */
const silentTransactions = new WeakSet<Transaction>()

export function runSilently<T>(
  db: Dexie,
  tables: Table[],
  fn: () => Promise<T>,
): Promise<T> {
  return db.transaction('rw', tables, async (tx) => {
    silentTransactions.add(tx)
    return fn()
  }) as Promise<T>
}

/** True when the write belongs to a silent transaction, at any nesting depth. */
export function isSilentWrite(tx: Transaction | undefined): boolean {
  let current = tx as (Transaction & { parent?: Transaction }) | undefined
  while (current) {
    if (silentTransactions.has(current)) return true
    current = current.parent as typeof current
  }
  return false
}
