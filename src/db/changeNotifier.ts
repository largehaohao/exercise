/**
 * Broadcasts "the local database changed" to interested subscribers.
 *
 * Auto-sync used to discover edits by polling the sync clock on an interval,
 * which meant an edit could wait a full poll (or two, on the first one) before
 * reaching the cloud, and the app hit IndexedDB on a timer forever even while
 * completely idle. The write hooks already know the exact moment data changes,
 * so they announce it instead.
 *
 * Notifications are coalesced: a burst of writes — adding twenty exercises to
 * a session, reordering a list — produces one notification, not twenty.
 * Suppressed writes (importing a remote snapshot, seeding) are silent, so
 * pulling from the cloud never schedules a push of what was just pulled.
 */

type Listener = () => void

const listeners = new Set<Listener>()

/** Matches the sync-clock bump debounce so both settle together. */
const COALESCE_MS = 60

let pending: ReturnType<typeof setTimeout> | undefined

/** Subscribe to local data changes. Returns an unsubscribe function. */
export function onLocalDataChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Called by the database write hooks. Not part of the public surface. */
export function notifyLocalDataChanged(): void {
  if (listeners.size === 0) return
  if (pending) clearTimeout(pending)
  pending = setTimeout(() => {
    pending = undefined
    for (const listener of [...listeners]) listener()
  }, COALESCE_MS)
}
