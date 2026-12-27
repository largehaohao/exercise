import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import type { CloudUser } from '../api/auth'
import * as cloudAuth from '../api/auth'
import { ApiError, getStoredToken } from '../api/client'
import { getSync } from '../api/sync'
import { ensureDbReady, getDb } from '../db/database'
import { activeUserId } from '../db/scopedDb'
import { normalizePhone } from '../lib/phone'
import { useModal } from '../lib/useModal'
import { Icon } from './Icon'
import { ModalPortal } from './ModalPortal'
import { ConfirmDialog } from './ConfirmDialog'
import { WechatAccess } from './account/WechatAccess'
import { WechatReturn } from './account/WechatReturn'
import { MembershipPanel } from './account/MembershipPanel'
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

/** Changes whenever the signed-out data does, so the question comes back for
 *  new local training but never twice for the same data. */
function snapshotFingerprint(data: TrainingSnapshotData): string {
  const latest = data.sessions.reduce((max, s) => Math.max(max, s.updatedAt), 0)
  return [
    data.categories.length,
    data.exercises.length,
    data.sessionItems.length,
    data.templates.length,
    latest,
  ].join(':')
}

function markMigrationDone(userId: number, data: TrainingSnapshotData): void {
  try {
    localStorage.setItem(migrationDoneKey(userId), snapshotFingerprint(data))
  } catch {
    // ignore quota / private mode
  }
}

function isMigrationDone(userId: number, data: TrainingSnapshotData): boolean {
  try {
    const done = localStorage.getItem(migrationDoneKey(userId))
    // '1' was stored before fingerprints existed.
    return done === '1' || done === snapshotFingerprint(data)
  } catch {
    return false
  }
}

export function AccountPanel(props: {
  open: boolean
  onClose: () => void
  onDataChanged?: () => void
  onUserUpdated?: (user: CloudUser) => void
  syncConflict?: boolean
  wechatTicket?: string | null
  onWechatConsumed?: () => void
}) {
  const modalRef = useModal(props.open, props.onClose)
  const [user, setUser] = useState<CloudUser | null>(null)
  const [authMethod, setAuthMethod] = useState<'password' | 'sms'>('password')
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [phone, setPhone] = useState('')
  const [smsCode, setSmsCode] = useState('')
  const [smsCooldown, setSmsCooldown] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | undefined>()
  const [error, setError] = useState<string | undefined>()
  const [conflict, setConflict] = useState(false)
  const [conflictDiff, setConflictDiff] = useState<{
    localSessions: number
    localItems: number
    remoteSessions: number
    remoteItems: number
    remoteUpdatedAt: number
  } | null>(null)
  const [pendingConflictAction, setPendingConflictAction] = useState<
    'use-cloud' | 'overwrite-cloud' | null
  >(null)
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null)
  const [anonymousSnapshot, setAnonymousSnapshot] =
    useState<TrainingSnapshotData | null>(null)
  const [migrationPending, setMigrationPending] = useState(false)
  const [migrationConfirm, setMigrationConfirm] = useState(false)
  const [profileNickname, setProfileNickname] = useState('')
  const [profileEditing, setProfileEditing] = useState(false)
  const [avatarVersion, setAvatarVersion] = useState(0)

  useEffect(() => {
    if (!props.open) return
    if (props.wechatTicket) return
    setError(undefined)
    setMessage(undefined)
    setShowPassword(false)
    setShowConfirmation(false)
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
        setProfileNickname(me.nickname ?? '')
        setAvatarVersion((v) => v + 1)
        const snapshot = await readAnonymousSnapshot().catch(() => null)
        if (
          snapshot &&
          hasMeaningfulData(snapshot) &&
          !isMigrationDone(me.id, snapshot)
        ) {
          setAnonymousSnapshot(snapshot)
          setMigrationPending(true)
        }
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          cloudAuth.logout()
          if (!cancelled) {
            setUser(null)
            setMessage('登录已过期，请重新登录。本机数据仍保留。')
          }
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
  }, [props.open, props.syncConflict, props.wechatTicket])

  useEffect(() => {
    if (smsCooldown <= 0) return
    const timer = window.setInterval(() => {
      setSmsCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [smsCooldown])

  useEffect(() => {
    if (!props.open || !conflict || !user || user.id <= 0) {
      setConflictDiff(null)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const [local, remote] = await Promise.all([
          exportSnapshot(getDb()),
          getSync(),
        ])
        if (cancelled) return
        setConflictDiff({
          localSessions: local.sessions.length,
          localItems: local.sessionItems.length,
          remoteSessions: remote.data?.sessions.length ?? 0,
          remoteItems: remote.data?.sessionItems.length ?? 0,
          remoteUpdatedAt: remote.updatedAt,
        })
      } catch {
        if (!cancelled) setConflictDiff(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [props.open, conflict, user])

  async function completeSignIn(res: { user: CloudUser }) {
    const localSnapshot = await readAnonymousSnapshot().catch(() => null)
    setUser(res.user)
    setPassword('')
    setConfirmation('')
    setSmsCode('')
    if (
      localSnapshot &&
      hasMeaningfulData(localSnapshot) &&
      !isMigrationDone(res.user.id, localSnapshot)
    ) {
      setAnonymousSnapshot(localSnapshot)
      setMigrationPending(true)
      setMessage('登录成功。请选择如何处理当前本地训练数据。')
      return
    }
    setMessage('登录成功，正在同步…')
    const outcome = await doSync()
    if (outcome !== 'conflict') props.onClose()
  }

  function switchAuthMethod(method: 'password' | 'sms') {
    setAuthMethod(method)
    setError(undefined)
    setMessage(undefined)
  }

  function handleAuthTabKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = authMethod === 'sms' ? 'password' : 'sms'
    // The two methods are separate forms, so the tab has to exist first.
    flushSync(() => switchAuthMethod(next))
    document.getElementById(`account-tab-${next}`)?.focus()
  }

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError(undefined)
    setMessage(undefined)
    if (username.trim().length < 2) {
      setError('请输入用户名（至少 2 个字符）')
      return
    }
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
      await completeSignIn(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleSendSmsCode() {
    if (busy || smsCooldown > 0) return
    setError(undefined)
    setMessage(undefined)
    if (!normalizePhone(phone)) {
      setError('请输入有效的手机号')
      return
    }
    setBusy(true)
    try {
      const res = await cloudAuth.sendSmsCode(normalizePhone(phone)!)
      setSmsCooldown(res.cooldownSeconds)
      setMessage('验证码已发送')
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleSmsAuth(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError(undefined)
    setMessage(undefined)
    const normalized = normalizePhone(phone)
    if (!normalized) {
      setError('请输入有效的手机号')
      return
    }
    if (!/^\d{6}$/.test(smsCode.trim())) {
      setError('请输入 6 位验证码')
      return
    }
    setBusy(true)
    try {
      const res = await cloudAuth.loginWithSms(normalized, smsCode.trim())
      await completeSignIn(res)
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
        setMessage(undefined)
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
    if (id != null && id > 0 && anonymousSnapshot) {
      markMigrationDone(id, anonymousSnapshot)
    }
    setMigrationPending(false)
    setMessage('保留账号数据，正在同步…')
    await doSync()
  }

  async function migrateAnonymousData() {
    setMigrationConfirm(false)
    if (!anonymousSnapshot) return
    setBusy(true)
    setError(undefined)
    try {
      await restoreSnapshot(getDb(), anonymousSnapshot)
      const id = user?.id ?? activeUserId()
      if (id != null && id > 0) markMigrationDone(id, anonymousSnapshot)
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
    setProfileEditing(false)
    setMessage('已退出登录（本地数据仍保留）')
  }

  async function saveProfile() {
    if (busy || !user) return
    setBusy(true)
    setError(undefined)
    setMessage(undefined)
    try {
      const updated = await cloudAuth.updateProfile({
        nickname: profileNickname.trim(),
      })
      setUser(updated)
      setProfileNickname(updated.nickname ?? '')
      setProfileEditing(false)
      props.onUserUpdated?.(updated)
      setMessage('资料已保存')
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleAvatarUpload(file: File) {
    if (busy || !user) return
    setBusy(true)
    setError(undefined)
    setMessage(undefined)
    try {
      const updated = await cloudAuth.uploadAvatar(file)
      setUser(updated)
      setAvatarVersion((v) => v + 1)
      props.onUserUpdated?.(updated)
      setMessage('头像已更新')
    } catch (err) {
      setError(err instanceof Error ? err.message : '头像上传失败')
    } finally {
      setBusy(false)
    }
  }

  function renderAvatar(sizeClass = 'account-avatar') {
    const src = user
      ? cloudAuth.resolveAvatarUrl(user.avatarUrl, avatarVersion)
      : undefined
    if (src) {
      return (
        <img className={`${sizeClass} account-avatar-image`} src={src} alt="" />
      )
    }
    if (!user) return null
    return (
      <span className={sizeClass} aria-hidden>
        {cloudAuth.displayName(user).slice(0, 1)}
      </span>
    )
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
        aria-describedby="account-description"
        tabIndex={-1}
        ref={modalRef}
      >
        <div className="modal-header">
          <div>
            <h2 id="account-title">账号与同步</h2>
            <p id="account-description" className="modal-subtitle">
              安全保存训练记录，并在不同设备间保持同步
            </p>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label="关闭"
            onClick={props.onClose}
          >
            <span aria-hidden>×</span>
          </button>
        </div>
        <div className="modal-body">
          {props.wechatTicket ? <WechatReturn
            key={props.wechatTicket}
            ticket={props.wechatTicket}
            onCancel={() => props.onWechatConsumed?.()}
            onComplete={(result) => {
              props.onWechatConsumed?.()
              if (result.intent === 'login') void completeSignIn(result)
              else { setUser(result.user); setMessage('微信绑定成功'); props.onUserUpdated?.(result.user) }
            }}
          /> : <>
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
                      onClick={() => setMigrationConfirm(true)}
                    >
                      迁移本机数据
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="account-profile-card">
                    <div className="account-profile-row">
                      <label
                        className="account-avatar-upload"
                        title={profileEditing ? '更换头像' : undefined}
                      >
                        {renderAvatar()}
                        {profileEditing ? (
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={busy}
                            onChange={(event) => {
                              const file = event.target.files?.[0]
                              event.target.value = ''
                              if (file) void handleAvatarUpload(file)
                            }}
                          />
                        ) : null}
                      </label>
                      <p className="account-profile-name">
                        {cloudAuth.displayName(user)}
                      </p>
                      <button
                        type="button"
                        className="account-profile-settings"
                        disabled={busy}
                        aria-label={profileEditing ? '取消编辑' : '编辑资料'}
                        onClick={() => setProfileEditing((v) => !v)}
                      >
                        <Icon name="settings" size={20} />
                      </button>
                    </div>
                    {profileEditing ? (
                      <div className="account-profile-form">
                        <label>
                          昵称
                          <input
                            value={profileNickname}
                            onChange={(e) => setProfileNickname(e.target.value)}
                            placeholder="2-32 个字符"
                            maxLength={32}
                          />
                        </label>
                        <p className="muted account-profile-hint">
                          点击头像可从本机选择 JPEG、PNG 或 WebP 图片（最大 2MB）
                        </p>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void saveProfile()}
                        >
                          {busy ? '保存中…' : '保存资料'}
                        </button>
                      </div>
                    ) : (
                      <p className="muted account-profile-meta">
                        {user.phone ? `手机 ${user.phone}` : user.username}
                        {' · '}离线可用 · 修改后自动同步
                      </p>
                    )}
                  </div>
                  {conflict ? (
                    <div className="account-conflict-wrap">
                      <p className="account-conflict-reason" role="status">
                        本机和云端都有新的改动，无法自动合并，请选择保留哪一份。
                      </p>
                      {conflictDiff ? (
                        <div className="conflict-diff-grid" aria-label="本机与云端数据对比">
                          <div className="conflict-diff-col">
                            <span className="conflict-diff-label">本机数据</span>
                            <strong>{conflictDiff.localSessions} 天 · {conflictDiff.localItems} 项</strong>
                          </div>
                          <div className="conflict-diff-col">
                            <span className="conflict-diff-label">云端数据</span>
                            <strong>{conflictDiff.remoteSessions} 天 · {conflictDiff.remoteItems} 项</strong>
                            {conflictDiff.remoteUpdatedAt > 0 ? (
                              <small>
                                更新于 {new Date(conflictDiff.remoteUpdatedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </small>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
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
          ) : authMethod === 'sms' ? (
            <form
              className="account-form"
              onSubmit={handleSmsAuth}
              noValidate
              aria-busy={busy}
              role="tabpanel"
              id="account-panel-form"
              aria-labelledby="account-tab-sms"
            >
              <div className="account-form-heading">
                <div>
                  <h3>验证码登录</h3>
                  <p>无需记住密码，使用手机号快速登录</p>
                </div>
              </div>
              <div
                className="account-mode-tabs"
                role="tablist"
                aria-label="登录方式"
                onKeyDown={handleAuthTabKeyDown}
              >
                <button
                  type="button"
                  role="tab"
                  id="account-tab-password"
                  aria-controls="account-panel-form"
                  aria-selected={false}
                  tabIndex={-1}
                  onClick={() => switchAuthMethod('password')}
                >
                  密码登录
                </button>
                <button
                  type="button"
                  role="tab"
                  id="account-tab-sms"
                  aria-controls="account-panel-form"
                  aria-selected
                  tabIndex={0}
                  className="active"
                  onClick={() => switchAuthMethod('sms')}
                >
                  短信登录
                </button>
              </div>
              <div className="account-field">
                <label htmlFor="account-phone">手机号</label>
                <input
                  id="account-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="请输入手机号"
                  autoComplete="tel"
                  inputMode="tel"
                  required
                />
              </div>
              <div className="account-field">
                <label htmlFor="account-sms-code">验证码</label>
                <div className="account-sms-row">
                  <input
                    id="account-sms-code"
                    value={smsCode}
                    onChange={(e) =>
                      setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="6 位验证码"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="\d{6}"
                    required
                  />
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={busy || smsCooldown > 0}
                    onClick={() => void handleSendSmsCode()}
                  >
                    {smsCooldown > 0 ? `${smsCooldown}s` : '获取验证码'}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                className="button-primary account-submit"
                disabled={busy}
              >
                {busy ? '请稍候…' : '登录并同步'}
              </button>
            </form>
          ) : (
            <form
              className="account-form"
              onSubmit={handleAuth}
              noValidate
              aria-busy={busy}
              role="tabpanel"
              id="account-panel-form"
              aria-labelledby="account-form-title"
            >
              <div className="account-form-heading">
                <div>
                  <h3 id="account-form-title">
                    {mode === 'register' ? '创建新账号' : '欢迎回来'}
                  </h3>
                  <p>
                    {mode === 'register'
                      ? '注册后即可自动备份训练数据'
                      : '登录后继续你的训练计划'}
                  </p>
                </div>
                <button
                  type="button"
                  className="account-mode-switch"
                  onClick={() => {
                    setMode(mode === 'login' ? 'register' : 'login')
                    setError(undefined)
                    setMessage(undefined)
                  }}
                >
                  {mode === 'login' ? '创建账号' : '返回登录'}
                </button>
              </div>
              <div
                className="account-mode-tabs"
                role="tablist"
                aria-label="登录方式"
                onKeyDown={handleAuthTabKeyDown}
              >
                <button
                  type="button"
                  role="tab"
                  id="account-tab-password"
                  aria-controls="account-panel-form"
                  aria-selected
                  tabIndex={0}
                  className="active"
                  onClick={() => switchAuthMethod('password')}
                >
                  密码登录
                </button>
                <button
                  type="button"
                  role="tab"
                  id="account-tab-sms"
                  aria-controls="account-panel-form"
                  aria-selected={false}
                  tabIndex={-1}
                  onClick={() => switchAuthMethod('sms')}
                >
                  短信登录
                </button>
              </div>
              <div className="account-field">
                <label htmlFor="account-username">用户名</label>
                <input
                  id="account-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="请输入用户名"
                  autoComplete="username"
                  required
                  minLength={2}
                />
              </div>
              <div className="account-field">
                <label htmlFor="account-password">密码</label>
                <div className="secret-field">
                  <input
                    id="account-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="至少 6 位密码"
                    autoComplete={
                      mode === 'register' ? 'new-password' : 'current-password'
                    }
                    required
                    minLength={6}
                  />
                  <button
                    type="button"
                    className="secret-toggle"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    <Icon name={showPassword ? 'eyeOff' : 'eye'} size={17} />
                  </button>
                </div>
              </div>
              {mode === 'register' ? (
                <div className="account-field">
                  <label htmlFor="account-confirmation">确认密码</label>
                  <div className="secret-field">
                    <input
                      id="account-confirmation"
                      type={showConfirmation ? 'text' : 'password'}
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                      placeholder="再次输入密码"
                      autoComplete="new-password"
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      className="secret-toggle"
                      aria-label={showConfirmation ? '隐藏密码' : '显示密码'}
                      aria-pressed={showConfirmation}
                      onClick={() => setShowConfirmation((visible) => !visible)}
                    >
                      <Icon
                        name={showConfirmation ? 'eyeOff' : 'eye'}
                        size={17}
                      />
                    </button>
                  </div>
                </div>
              ) : null}
              <button
                type="submit"
                className="button-primary account-submit"
                disabled={busy}
              >
                {busy ? '请稍候…' : mode === 'register' ? '注册并同步' : '登录并同步'}
              </button>
            </form>
          )}
          <WechatAccess user={user} disabled={busy} />
          {user && user.id > 0 && !migrationPending && <MembershipPanel userID={user.id} />}
          <details className="account-backup">
            <summary>
              <span>本机备份</span>
              <small>导入或导出 JSON 文件</small>
            </summary>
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
          </details>
          {error ? (
            <p className="account-error" role="alert" aria-live="assertive">
              {error}
            </p>
          ) : null}
          {message ? (
            <p className="account-message" role="status" aria-live="polite">
              {message}
            </p>
          ) : null}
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
          </>}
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
        open={migrationConfirm}
        title="迁移本机数据"
        message={`将用本机的 ${anonymousSnapshot?.sessionItems.length ?? 0} 项训练记录替换这个账号的全部数据。如果账号在云端已有记录，会被覆盖且不可恢复。`}
        confirmLabel="迁移并覆盖"
        onConfirm={() => void migrateAnonymousData()}
        onCancel={() => setMigrationConfirm(false)}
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
