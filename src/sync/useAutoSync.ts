import { useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken } from '../api/client'
import { ensureDbReady, getDb } from '../db/database'
import { onLocalDataChange } from '../db/changeNotifier'
import { getLocalUpdatedAt } from './snapshot'
import { runSync } from './runSync'

export type SyncState =
  | { status: 'offline' }
  | { status: 'idle'; lastSyncedAt: number | null }
  | { status: 'syncing' }
  | { status: 'conflict' }
  | { status: 'error'; message: string }

/** Settle window after a local edit so a burst of changes pushes once. */
const PUSH_SETTLE_MS = 1000

/** Backoff before retrying after a failed push, so a down server is not hammered. */
const RETRY_MS = 30_000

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
  // An edit that arrived mid-sync, or a push that failed, still needs sending.
  const dirty = useRef(false)

  const sync = useCallback(async () => {
    if (!getStoredToken()) {
      setState({ status: 'offline' })
      return
    }
    if (running.current) {
      // Re-run once the in-flight sync finishes rather than dropping this edit.
      dirty.current = true
      return
    }
    running.current = true
    dirty.current = false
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
      // Sync failing must never interrupt local work: the app stays fully
      // usable offline and the edit is kept for the next attempt.
      dirty.current = true
      setState({
        status: 'error',
        message: err instanceof Error ? err.message : '同步失败',
      })
    } finally {
      running.current = false
    }
  }, [])

  // Stable handle so the subscription below never has to re-subscribe.
  const syncRef = useRef(sync)
  syncRef.current = sync

  // Startup + whenever the account or data generation changes.
  useEffect(() => {
    void sync()
  }, [sync, dataEpoch, dbName])

  // Drains anything left pending — an edit made during a sync, or a push that
  // failed because the server was unreachable. Retries stay quiet and spaced
  // out; the user keeps working either way.
  useEffect(() => {
    if (!getStoredToken()) return undefined
    const timer = window.setInterval(() => {
      if (!dirty.current || running.current) return
      void syncRef.current()
    }, RETRY_MS)
    return () => window.clearInterval(timer)
  }, [dbName])

  // A tab that comes back to the foreground, or a device that regains its
  // connection, should reconcile immediately rather than wait for the retry.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onWake = () => {
      if (document.visibilityState === 'hidden') return
      void syncRef.current()
    }
    window.addEventListener('online', onWake)
    document.addEventListener('visibilitychange', onWake)
    return () => {
      window.removeEventListener('online', onWake)
      document.removeEventListener('visibilitychange', onWake)
    }
  }, [])

  // Every local edit schedules a push. The database announces changes as they
  // happen, so an edit reaches the cloud about a second later rather than
  // waiting on a polling interval — and an idle app does no work at all.
  useEffect(() => {
    if (!getStoredToken()) return undefined
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const off = onLocalDataChange(() => {
      if (cancelled) return
      // Settle briefly so a burst of edits pushes once, and so a sync already
      // in flight finishes before the next one starts.
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        if (cancelled) return
        void syncRef.current()
      }, PUSH_SETTLE_MS)
    })

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      off()
    }
  }, [dbName])

  return { state, sync }
}
