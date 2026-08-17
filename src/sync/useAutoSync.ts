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

export function shouldHoldAutoSync(status: SyncState['status']): boolean {
  return status === 'conflict'
}

/**
 * Keeps the cloud copy current without the user having to remember to sync.
 *
 * Runs a sync on startup and after local edits settle. Conflicts freeze
 * further automatic pull/push until the user resolves them (or the account
 * / data generation changes).
 */
export function useAutoSync(
  dataEpoch: number,
  dbName?: string,
  onPulled?: () => void,
) {
  const [state, setState] = useState<SyncState>(
    getStoredToken() ? { status: 'idle', lastSyncedAt: null } : { status: 'offline' },
  )
  const running = useRef(false)
  const dirty = useRef(false)
  const holdConflict = useRef(false)
  const onPulledRef = useRef(onPulled)
  onPulledRef.current = onPulled

  const sync = useCallback(async (opts?: { ignoreHold?: boolean }) => {
    if (!getStoredToken()) {
      holdConflict.current = false
      setState({ status: 'offline' })
      return
    }
    if (holdConflict.current && !opts?.ignoreHold) return
    if (running.current) {
      dirty.current = true
      return
    }
    running.current = true
    dirty.current = false
    setState({ status: 'syncing' })
    let outcome: 'ok' | 'conflict' | 'error' = 'ok'
    try {
      const db = getDb()
      await ensureDbReady(db)
      const result = await runSync(db)
      if (result.status === 'conflict') {
        holdConflict.current = true
        outcome = 'conflict'
        setState({ status: 'conflict' })
      } else {
        holdConflict.current = false
        if (result.status === 'pulled') onPulledRef.current?.()
        setState({
          status: 'idle',
          lastSyncedAt: await getLocalUpdatedAt(db),
        })
      }
    } catch (err) {
      dirty.current = true
      outcome = 'error'
      setState({
        status: 'error',
        message: err instanceof Error ? err.message : '同步失败',
      })
    } finally {
      running.current = false
    }
    if (outcome === 'ok' && dirty.current) void sync()
  }, [])

  const syncRef = useRef(sync)
  syncRef.current = sync

  useEffect(() => {
    holdConflict.current = false
    void sync({ ignoreHold: true })
  }, [sync, dataEpoch, dbName])

  useEffect(() => {
    if (!getStoredToken()) return undefined
    const timer = window.setInterval(() => {
      if (!dirty.current || running.current) return
      void syncRef.current()
    }, RETRY_MS)
    return () => window.clearInterval(timer)
  }, [dbName])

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

  useEffect(() => {
    if (!getStoredToken()) return undefined
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const off = onLocalDataChange(() => {
      if (cancelled) return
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
