import { useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken } from '../api/client'
import { ensureDbReady, getDb } from '../db/database'
import { getLocalUpdatedAt } from './snapshot'
import { runSync } from './runSync'

export type SyncState =
  | { status: 'offline' }
  | { status: 'idle'; lastSyncedAt: number | null }
  | { status: 'syncing' }
  | { status: 'conflict' }
  | { status: 'error'; message: string }

/** Debounce after a local edit so a burst of changes pushes once. */
const CHANGE_DEBOUNCE_MS = 4000

/**
 * Keeps the cloud copy current without the user having to remember to sync.
 *
 * Sync used to be reachable only by opening the account panel and pressing a
 * button, so a second device would quietly show stale data. This runs a sync
 * on startup and after local edits settle, and reports enough state for the
 * shell to show what happened.
 *
 * Conflicts are never auto-resolved — that stays an explicit user choice in
 * the account panel.
 */
export function useAutoSync(dataEpoch: number, dbName?: string) {
  const [state, setState] = useState<SyncState>(
    getStoredToken() ? { status: 'idle', lastSyncedAt: null } : { status: 'offline' },
  )
  // Guards against overlapping runs: a startup sync and a change-triggered one
  // must not both push a snapshot.
  const running = useRef(false)

  const sync = useCallback(async () => {
    if (!getStoredToken()) {
      setState({ status: 'offline' })
      return
    }
    if (running.current) return
    running.current = true
    setState({ status: 'syncing' })
    try {
      // A freshly-claimed account database may not be open yet.
      const db = getDb()
      await ensureDbReady(db)
      const result = await runSync(db)
      if (result.status === 'conflict') {
        setState({ status: 'conflict' })
      } else {
        setState({
          status: 'idle',
          lastSyncedAt: await getLocalUpdatedAt(db),
        })
      }
    } catch (err) {
      setState({
        status: 'error',
        message: err instanceof Error ? err.message : '同步失败',
      })
    } finally {
      running.current = false
    }
  }, [])

  // Startup + whenever the account or data generation changes.
  useEffect(() => {
    void sync()
  }, [sync, dataEpoch, dbName])

  // Local edits bump the sync clock; push once the burst settles.
  useEffect(() => {
    if (!getStoredToken()) return
    let cancelled = false
    let last = 0
    const timer = window.setInterval(async () => {
      if (cancelled || running.current) return
      const updatedAt = await getLocalUpdatedAt(getDb())
      if (last === 0) {
        last = updatedAt
        return
      }
      if (updatedAt !== last) {
        last = updatedAt
        void sync()
      }
    }, CHANGE_DEBOUNCE_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [sync, dataEpoch, dbName])

  return { state, sync }
}
