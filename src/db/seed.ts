import type { TrainingDB } from './database'
import { SEED_CATALOG } from './seed-catalog'

export const SEED_FLAG = 'catalog-seeded'
/** Set when the library came from a cloud/backup snapshot, so seed repair
 *  must not re-insert categories the user (or another device) deleted. */
export const LIBRARY_FROM_SNAPSHOT = 'library-from-snapshot'
/** Set once this database's seed is known to be complete. From then on every
 *  difference from the catalog is something the user did on purpose. */
export const SEED_VERIFIED = 'catalog-verified'
/** Cloud revision the local rows were last in agreement with; 0 = never. */
export const META_SYNC_BASE = 'syncBaseAt'

/**
 * Writes the preset catalog on first run, and repairs a seed that never
 * finished.
 *
 * The flag alone used to be the whole check, so a seed interrupted partway —
 * a refresh or a closed tab mid-transaction — left the flag set over a
 * half-written library that nothing ever repaired. Instead we compare what is
 * present against the catalog and add back only the missing categories.
 *
 * That comparison runs once per database. Repeating it on every load would
 * bring back each preset category the user deletes, renames or empties.
 *
 * An entirely empty library is treated as a deliberate wipe, not damage: the
 * user is allowed to delete everything and must not have it grow back.
 */
export async function seedIfEmpty(
  db: TrainingDB,
): Promise<{ seeded: boolean }> {
  return db.transaction('rw', db.categories, db.exercises, db.meta, async () => {
    const flagged = await db.meta.get(SEED_FLAG)
    const fromSnapshot = await db.meta.get(LIBRARY_FROM_SNAPSHOT)
    const existing = await db.categories.toArray()

    if (fromSnapshot || (await db.meta.get(SEED_VERIFIED))) {
      return { seeded: false }
    }
    const markVerified = () => db.meta.put({ key: SEED_VERIFIED, value: '1' })

    if (flagged) {
      // Nothing left at all: the user cleared the library on purpose.
      if (existing.length === 0) {
        await markVerified()
        return { seeded: false }
      }

      const byName = new Map(existing.map((c) => [c.name, c]))
      let repaired = false
      let sortOrder = existing.reduce(
        (max, c) => Math.max(max, c.sortOrder ?? 0),
        -1,
      )

      for (const cat of SEED_CATALOG) {
        const found = byName.get(cat.name)
        if (!found) {
          // Never renumber what the user may have already reordered.
          await insertCategory(db, cat, ++sortOrder)
          repaired = true
          continue
        }
        // The category row can outlive its exercises when the transaction
        // died between the two writes; that renders as an empty category.
        // Only a fully empty one is refilled — a category the user has
        // pruned down to a few exercises is left alone.
        const count = await db.exercises
          .where('categoryId')
          .equals(found.id!)
          .count()
        if (count === 0) {
          await insertExercises(db, cat, found.id!)
          repaired = true
        }
      }
      await markVerified()
      return { seeded: repaired }
    }

    if (existing.length > 0) {
      await db.meta.put({ key: SEED_FLAG, value: '1' })
      await markVerified()
      return { seeded: false }
    }

    for (let ci = 0; ci < SEED_CATALOG.length; ci++) {
      await insertCategory(db, SEED_CATALOG[ci], ci)
    }
    await db.meta.put({ key: SEED_FLAG, value: '1' })
    await markVerified()
    // A brand-new store shares no history with the cloud. Recording that lets
    // sync ask before a few offline edits replace an existing cloud snapshot.
    if (!(await db.meta.get(META_SYNC_BASE))) {
      await db.meta.put({ key: META_SYNC_BASE, value: '0' })
    }
    return { seeded: true }
  })
}

async function insertCategory(
  db: TrainingDB,
  cat: (typeof SEED_CATALOG)[number],
  sortOrder: number,
): Promise<void> {
  const categoryId = (await db.categories.add({
    name: cat.name,
    emoji: cat.emoji,
    sortOrder,
  })) as number
  await insertExercises(db, cat, categoryId)
}

async function insertExercises(
  db: TrainingDB,
  cat: (typeof SEED_CATALOG)[number],
  categoryId: number,
): Promise<void> {
  let sortOrder = 0
  for (const [groupLabel, names] of Object.entries(cat.groups)) {
    for (const name of names) {
      await db.exercises.add({
        categoryId,
        name,
        groupLabel,
        sortOrder: sortOrder++,
      })
    }
  }
}
