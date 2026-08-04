import { useEffect, useState, type FormEvent } from 'react'
import type { CloudUser } from '../api/auth'
import * as cloudAuth from '../api/auth'
import { getStoredToken } from '../api/client'
import { ensureDbReady, getDb } from '../db/database'
import { useModal } from '../lib/useModal'
import { ModalPortal } from './ModalPortal'
import { ConfirmDialog } from './ConfirmDialog'
import {
  resolveConflictOverwriteCloud,
  resolveConflictUseCloud,
  runSync,
} from '../sync/runSync'

export function AccountPanel(props: {
  open: boolean
  onClose: () => void
  onDataChanged?: () => void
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
  const [pendingOverwrite, setPendingOverwrite] = useState(false)

  useEffect(() => {
    if (!props.open) return
    setError(undefined)
    setMessage(undefined)
    setConflict(false)
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const me = await cloudAuth.fetchMe()
        if (!cancelled) setUser(me)
      } catch {
        cloudAuth.logout()
        if (!cancelled) setUser(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [props.open])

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
    setBusy(true)
    try {
      const res =
        mode === 'register'
          ? await cloudAuth.register(username, password)
          : await cloudAuth.login(username, password)
      setUser(res.user)
      setPassword('')
      setConfirmation('')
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

  async function overwriteCloud() {
    setBusy(true)
    setError(undefined)
    try {
      await resolveConflictOverwriteCloud(getDb())
      setConflict(false)
      setMessage('已用本地数据覆盖云端')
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
          <button type="button" className="ghost-btn" onClick={props.onClose}>
            关闭
          </button>
        </div>
        <div className="modal-body">
          {user ? (
            <div className="account-logged-in">
              <p>
                已登录：<strong>{user.username}</strong>
              </p>
              <p className="muted">
                本地优先：离线可继续使用；同步会按更新时间做整库覆盖。
              </p>
              {conflict ? (
                <div className="account-conflict">
                  <button type="button" disabled={busy} onClick={useCloud}>
                    使用云端
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={busy}
                    onClick={() => setPendingOverwrite(true)}
                  >
                    覆盖云端
                  </button>
                </div>
              ) : (
                <div className="account-actions">
                  <button type="button" disabled={busy} onClick={doSync}>
                    {busy ? '同步中…' : '立即同步'}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={busy}
                    onClick={handleLogout}
                  >
                    退出登录
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form className="account-form" onSubmit={handleAuth}>
              <div className="account-mode-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  className={mode === 'login' ? 'active' : undefined}
                  onClick={() => setMode('login')}
                >
                  登录
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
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
          {error ? <p className="account-error">{error}</p> : null}
          {message ? <p className="account-message">{message}</p> : null}
        </div>
      </div>

      {/* The only destructive, non-undoable action in the app: it discards
          whatever another device pushed. It gets an explicit gate. */}
      <ConfirmDialog
        open={pendingOverwrite}
        title="覆盖云端数据"
        message="将用本地数据覆盖云端。云端上由其他设备保存的训练记录会被永久替换，此操作不可恢复。"
        confirmLabel="覆盖云端"
        onConfirm={() => {
          setPendingOverwrite(false)
          void overwriteCloud()
        }}
        onCancel={() => setPendingOverwrite(false)}
      />
    </div>
    </ModalPortal>
  )
}
