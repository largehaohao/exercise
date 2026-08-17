import { useEffect, useState, type FormEvent } from 'react'
import type { CloudUser } from '../api/auth'
import * as cloudAuth from '../api/auth'
import { ApiError, getStoredToken } from '../api/client'
import { ensureDbReady, getDb } from '../db/database'
import { activeUserId } from '../db/scopedDb'
import { useModal } from '../lib/useModal'
import { ModalPortal } from './ModalPortal'
import { ConfirmDialog } from './ConfirmDialog'
import {
  downloadSnapshot,
  hasMeaningfulData,
  parseSnapshot,
  readAnonymousSnapshot,
  restoreSnapshot,
} from '../sync/backup'
import { exportSnapshot } from '../sync/snapshot'
import type { TrainingSnapshotData } from '../sync/types'
import {
  resolveConflictOverwriteCloud,
  resolveConflictUseCloud,
  runSync,
} from '../sync/runSync'

function migrationDoneKey(userId: number): string {
  return `daily-training-migration-done-${userId}`
}

function markMigrationDone(userId: number): void {
  try {
    localStorage.setItem(migrationDoneKey(userId), '1')
  } catch {
    // ignore quota / private mode
  }
}

function isMigrationDone(userId: number): boolean {
  try {
    return localStorage.getItem(migrationDoneKey(userId)) === '1'
  } catch {
    return false
  }
}

export function AccountPanel(props: {
  open: boolean
  onClose: () => void
  onDataChanged?: () => void
  syncConflict?: boolean
}) {
  const modalRef = useModal(props.open, props.onClose)
  const [user, setUser] = useState<CloudUser | null>(null)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | undefined>()
  const [error, setError] = useState<string | undefined>()
  const [conflict, setConflict] = useState(false)
  const [pendingConflictAction, setPendingConflictAction] = useState<
    'use-cloud' | 'overwrite-cloud' | null
  >(null)
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null)
  const [anonymousSnapshot, setAnonymousSnapshot] =
    useState<TrainingSnapshotData | null>(null)
  const [migrationPending, setMigrationPending] = useState(false)

  useEffect(() => {
    if (!props.open) return
    setError(undefined)
    setMessage(undefined)
    setConflict(Boolean(props.syncConflict))
    setMigrationPending(false)
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      void readAnonymousSnapshot()
        .then((snapshot) => setAnonymousSnapshot(snapshot))
        .catch(() => setAnonymousSnapshot(null))
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const me = await cloudAuth.fetchMe()
        if (cancelled) return
        setUser(me)
        const snapshot = await readAnonymousSnapshot().catch(() => null)
        if (
          snapshot &&
          hasMeaningfulData(snapshot) &&
          !isMigrationDone(me.id)
        ) {
          setAnonymousSnapshot(snapshot)
          setMigrationPending(true)
        }
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          cloudAuth.logout()
          if (!cancelled) setUser(null)
          return
        }
        if (!cancelled) {
          setUser((prev) => prev ?? { id: -1, username: '已登录', createdAt: 0 })
          setError('无法连接服务器，本地数据仍可用')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [props.open, props.syncConflict])

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError(undefined)
    setMessage(undefined)
    if (password.length < 6) {
      setError('密码至少需要 6 位')
      return
    }
    if (mode === 'register' && password !== confirmation) {
      setError('两次输入的密码不一致')
      return
    }
    const localSnapshot = await readAnonymousSnapshot().catch(() => null)
    setBusy(true)
    try {
      const res =
        mode === 'register'
          ? await cloudAuth.register(username, password)
          : await cloudAuth.login(username, password)
      setUser(res.user)
      setPassword('')
      setConfirmation('')
      if (localSnapshot && hasMeaningfulData(localSnapshot)) {
        setAnonymousSnapshot(localSnapshot)
        setMigrationPending(true)
        setMessage('登录成功。请选择如何处理当前本地训练数据。')
        return
      }
      setMessage('登录成功，正在同步…')
      const outcome = await doSync()
      // Signing in is done — get out of the way rather than making the user
      // dismiss the panel. Only a conflict keeps it open, because that needs
      // a decision. A failed sync does not: the account is signed in, the app
      // works offline, and the shell already shows the pending state.
      if (outcome !== 'conflict') props.onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败')
    } finally {
      setBusy(false)
    }
  }

  /** Returns whether the sync finished cleanly, so callers can decide to close. */
  async function doSync(): Promise<'ok' | 'conflict' | 'error'> {
    setBusy(true)
    setError(undefined)
    setMessage(undefined)
    setConflict(false)
    try {
      // Signing in points getDb() at this account's own database, which on a
      // first sign-in has never been opened or seeded.
      const db = getDb()
      await ensureDbReady(db)
      const result = await runSync(db)
      if (result.status === 'conflict') {
        setConflict(true)
        setMessage('云端数据较新，请选择保留哪一侧')
        return 'conflict'
      }
      if (result.status === 'pushed') {
        setMessage('已上传本地数据到云端')
        props.onDataChanged?.()
      } else if (result.status === 'pulled') {
        setMessage('已从云端拉取数据')
        props.onDataChanged?.()
      } else {
        setMessage('已是最新')
      }
      return 'ok'
    } catch (err) {
      setError(err instanceof Error ? err.message : '同步失败')
      return 'error'
    } finally {
      setBusy(false)
    }
  }

  async function useCloud() {
    setBusy(true)
    setError(undefined)
    try {
      await resolveConflictUseCloud(getDb())
      setConflict(false)
      setMessage('已使用云端数据')
      props.onDataChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '拉取失败')
    } finally {
      setBusy(false)
    }
  }

  async function keepAccountData() {
    const id = user?.id ?? activeUserId()
    if (id != null && id > 0) markMigrationDone(id)
    setMigrationPending(false)
    setMessage('保留账号数据，正在同步…')
    await doSync()
  }

  async function migrateAnonymousData() {
    if (!anonymousSnapshot) return
    setBusy(true)
    setError(undefined)
    try {
      await restoreSnapshot(getDb(), anonymousSnapshot)
      const id = user?.id ?? activeUserId()
      if (id != null && id > 0) markMigrationDone(id)
      setMigrationPending(false)
      await resolveConflictOverwriteCloud(getDb())
      props.onDataChanged?.()
      setMessage('已迁移本地数据并上传到云端')
    } catch (err) {
      setError(err instanceof Error ? err.message : '迁移失败')
    } finally {
      setBusy(false)
    }
  }

  async function exportCurrentData() {
    try {
      downloadSnapshot(await exportSnapshot(getDb()))
      setMessage('已导出本机备份')
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出失败')
    }
  }

  async function confirmImportBackup() {
    const file = pendingImportFile
    setPendingImportFile(null)
    if (!file) return
    setBusy(true)
    setError(undefined)
    try {
      const data = parseSnapshot(await file.text())
      await restoreSnapshot(getDb(), data)
      setAnonymousSnapshot(data)
      props.onDataChanged?.()
      setMessage('已恢复备份')
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败')
    } finally {
      setBusy(false)
    }
  }

  function requestConflictAction(action: 'use-cloud' | 'overwrite-cloud') {
    if (busy) return
    setPendingConflictAction(action)
  }

  function confirmConflictAction() {
    const action = pendingConflictAction
    setPendingConflictAction(null)
    if (action === 'use-cloud') void useCloud()
    if (action === 'overwrite-cloud') void overwriteCloud()
  }

  async function overwriteCloud() {
    setBusy(true)
    setError(undefined)
    try {
      await resolveConflictOverwriteCloud(getDb())
      setConflict(false)
      setMessage('已用本地数据覆盖云端')
      props.onDataChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传失败')
    } finally {
      setBusy(false)
    }
  }

  function handleLogout() {
    cloudAuth.logout()
    setUser(null)
    setMessage('已退出登录（本地数据仍保留）')
  }

  if (!props.open) return null

  return (
    <ModalPortal>
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal account-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-title"
        tabIndex={-1}
        ref={modalRef}
      >
        <div className="modal-header">
          <h2 id="account-title">账号与同步</h2>
          <button type="button" className="modal-close" onClick={props.onClose}>
            关闭
          </button>
        </div>
        <div className="modal-body">
          {user ? (
            <div className="account-logged-in">
              {migrationPending && anonymousSnapshot ? (
                <div className="account-migration">
                  <p>
                    检测到本机已有 {anonymousSnapshot.sessionItems.length} 项训练记录。
                  </p>
                  <p className="muted">
                    账号数据和本机数据是两套空间，请先选择保留哪一份。
                  </p>
                  <div className="account-conflict">
                    <button type="button" disabled={busy} onClick={keepAccountData}>
                      保留账号数据
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={busy}
                      onClick={migrateAnonymousData}
                    >
                      迁移本机数据
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="account-identity">
                    <span className="account-avatar" aria-hidden>
                      {user.username.slice(0, 1)}
                    </span>
                    <div className="account-identity-copy">
                      <p className="account-username">{user.username}</p>
                      <p className="muted">离线可用 · 同步按更新时间整库覆盖</p>
                    </div>
                  </div>
                  {conflict ? (
                    <div className="account-conflict">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => requestConflictAction('use-cloud')}
                      >
                        保留云端（替换本机）
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={busy}
                        onClick={() => requestConflictAction('overwrite-cloud')}
                      >
                        保留本机（覆盖云端）
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="button-primary account-sync-btn"
                      disabled={busy}
                      onClick={() => void doSync()}
                    >
                      {busy ? '同步中…' : '立即同步'}
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <form
              className="account-form"
              onSubmit={handleAuth}
              role="tabpanel"
              id="account-panel-form"
              aria-labelledby={`account-tab-${mode}`}
            >
              <div
                className="account-mode-tabs"
                role="tablist"
                aria-label="账号操作"
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault()
                    setMode(mode === 'login' ? 'register' : 'login')
                  }
                }}
              >
                <button
                  type="button"
                  role="tab"
                  id="account-tab-login"
                  aria-controls="account-panel-form"
                  aria-selected={mode === 'login'}
                  tabIndex={mode === 'login' ? 0 : -1}
                  className={mode === 'login' ? 'active' : undefined}
                  onClick={() => setMode('login')}
                >
                  登录
                </button>
                <button
                  type="button"
                  role="tab"
                  id="account-tab-register"
                  aria-controls="account-panel-form"
                  aria-selected={mode === 'register'}
                  tabIndex={mode === 'register' ? 0 : -1}
                  className={mode === 'register' ? 'active' : undefined}
                  onClick={() => setMode('register')}
                >
                  注册
                </button>
              </div>
              <label>
                用户名
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                  minLength={2}
                />
              </label>
              <label>
                密码
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={
                    mode === 'register' ? 'new-password' : 'current-password'
                  }
                  required
                  minLength={6}
                />
              </label>
              {mode === 'register' ? (
                <label>
                  确认密码
                  <input
                    type="password"
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={6}
                  />
                </label>
              ) : null}
              <button type="submit" disabled={busy}>
                {busy ? '请稍候…' : mode === 'register' ? '注册并同步' : '登录并同步'}
              </button>
            </form>
          )}
          <section className="account-backup" aria-label="本机备份">
            <p className="account-section-label">本机备份</p>
            <div className="account-backup-actions">
              <button
                type="button"
                className="secondary-btn"
                disabled={busy}
                onClick={exportCurrentData}
              >
                导出备份
              </button>
              <label className="file-button secondary-btn">
                导入备份
                <input
                  type="file"
                  accept="application/json,.json"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) setPendingImportFile(file)
                  }}
                />
              </label>
            </div>
          </section>
          {error ? <p className="account-error">{error}</p> : null}
          {message ? <p className="account-message">{message}</p> : null}
          {user ? (
            <button
              type="button"
              className="account-logout"
              disabled={busy}
              onClick={handleLogout}
            >
              退出登录
            </button>
          ) : null}
        </div>
      </div>

      {/* Both sync conflict directions replace one side's snapshot, so each
          gets an explicit gate before the irreversible write. */}
      <ConfirmDialog
        open={pendingConflictAction != null}
        title={
          pendingConflictAction === 'use-cloud'
            ? '替换本机数据'
            : '覆盖云端数据'
        }
        message={
          pendingConflictAction === 'use-cloud'
            ? '将用云端快照替换本机的分类、动作、训练记录和模板。本机未同步的内容会被移除。'
            : '将用本机快照覆盖云端。其他设备保存的训练记录会被替换，此操作不可恢复。'
        }
        confirmLabel={pendingConflictAction === 'use-cloud' ? '替换本机' : '覆盖云端'}
        onConfirm={confirmConflictAction}
        onCancel={() => setPendingConflictAction(null)}
      />
      <ConfirmDialog
        open={pendingImportFile != null}
        title="导入备份"
        message="将用该备份替换本机的分类、动作、训练记录和模板。当前本机数据会被覆盖，此操作不可恢复。"
        confirmLabel="导入并覆盖"
        onConfirm={() => void confirmImportBackup()}
        onCancel={() => setPendingImportFile(null)}
      />
    </div>
    </ModalPortal>
  )
}
