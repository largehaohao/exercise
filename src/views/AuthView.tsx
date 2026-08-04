import { useEffect, useState, type FormEvent } from 'react'
import type { UserProfile } from '../db/types'

type AuthMode = 'login' | 'register'

export function AuthView(props: {
  users: UserProfile[]
  onLogin: (userId: string, password: string) => Promise<void>
  onSetPassword: (userId: string, password: string) => Promise<void>
  onRegister: (name: string, password: string) => Promise<void>
}) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [selectedUserId, setSelectedUserId] = useState(props.users[0]?.id ?? '')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!props.users.some((user) => user.id === selectedUserId)) {
      setSelectedUserId(props.users[0]?.id ?? '')
    }
  }, [props.users, selectedUserId])

  const selectedUser = props.users.find((user) => user.id === selectedUserId)
  const needsPasswordSetup = Boolean(selectedUser && !selectedUser.passwordHash)

  function switchMode(next: AuthMode) {
    setMode(next)
    setName('')
    setPassword('')
    setConfirmation('')
    setError(undefined)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError(undefined)
    if (password.length < 6) {
      setError('密码至少需要 6 位')
      return
    }
    const requiresConfirmation = mode === 'register' || needsPasswordSetup
    if (requiresConfirmation && password !== confirmation) {
      setError('两次输入的密码不一致')
      return
    }
    setBusy(true)
    try {
      if (mode === 'register') {
        await props.onRegister(name, password)
      } else if (selectedUserId) {
        if (needsPasswordSetup) await props.onSetPassword(selectedUserId, password)
        else await props.onLogin(selectedUserId, password)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <span className="app-mark" aria-hidden="true">✦</span>
          <div>
            <strong>每日训练</strong>
            <span>TRAINING LOG</span>
          </div>
        </div>
        <p className="eyebrow">LOCAL ACCOUNT</p>
        <h1 id="auth-title">{mode === 'login' ? '登录训练空间' : '创建新账号'}</h1>
        <p className="auth-description">
          {mode === 'login'
            ? '登录后继续管理你的训练、动作库和历史记录。'
            : '每个账号都有独立的本地训练数据。'}
        </p>

        {error ? <p className="notice auth-error" role="alert">{error}</p> : null}

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'register' ? (
            <label>
              账号名称
              <input
                value={name}
                maxLength={30}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如：小明"
                autoComplete="username"
                required
                disabled={busy}
              />
            </label>
          ) : (
            <label>
              选择账号
              <select
                value={selectedUserId}
                onChange={(event) => {
                  setSelectedUserId(event.target.value)
                  setPassword('')
                  setConfirmation('')
                  setError(undefined)
                }}
                disabled={busy || props.users.length === 0}
              >
                {props.users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}{!user.passwordHash ? '（首次设置密码）' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label>
            {needsPasswordSetup && mode === 'login' ? '设置密码' : '密码'}
            <input
              type="password"
              value={password}
              minLength={6}
              maxLength={128}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required
              disabled={busy}
            />
          </label>

          {mode === 'register' || needsPasswordSetup ? (
            <label>
              确认密码
              <input
                type="password"
                value={confirmation}
                minLength={6}
                maxLength={128}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="new-password"
                required
                disabled={busy}
              />
            </label>
          ) : null}

          <button type="submit" className="button-primary auth-submit" disabled={busy || (mode === 'login' && !selectedUserId)}>
            {busy ? '处理中…' : mode === 'register' ? '创建并登录' : needsPasswordSetup ? '设置密码并登录' : '登录'}
          </button>
        </form>

        <button
          type="button"
          className="linkish auth-mode-toggle"
          onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
          disabled={busy}
        >
          {mode === 'login' ? '创建新账号' : '返回登录'}
        </button>
        <p className="auth-footnote">密码仅保存在当前浏览器，不会上传到服务器。</p>
      </section>
    </main>
  )
}
