import { useState, type FormEvent } from 'react'
import type { UserProfile } from '../db/types'
import { useModal } from '../lib/useModal'
import { ModalPortal } from './ModalPortal'

export function UserMenu(props: {
  users: UserProfile[]
  activeUserId: string
  onLogout: () => void
  onCreateUser: (name: string, password: string) => Promise<void> | void
  onRenameUser: (userId: string, name: string) => Promise<void> | void
  onDeleteUser: (userId: string) => Promise<void> | void
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const modalRef = useModal(open, () => setOpen(false))
  const activeUser = props.users.find((user) => user.id === props.activeUserId)

  async function run(action: () => Promise<void> | void) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !name.trim()) return
    if (password.length < 6) {
      setError('密码至少需要 6 位')
      return
    }
    if (password !== passwordConfirmation) {
      setError('两次输入的密码不一致')
      return
    }
    await run(async () => {
      await props.onCreateUser(name, password)
      setName('')
      setPassword('')
      setPasswordConfirmation('')
    })
  }

  async function handleRename(userId: string) {
    if (!editingName.trim() || busy) return
    await run(async () => {
      await props.onRenameUser(userId, editingName)
      setEditingId(null)
      setEditingName('')
    })
  }

  async function handleDelete() {
    if (pendingDeleteId == null || busy) return
    const id = pendingDeleteId
    await run(async () => {
      await props.onDeleteUser(id)
      setPendingDeleteId(null)
    })
  }

  function logout() {
    setOpen(false)
    props.onLogout()
  }

  return (
    <div className="user-menu">
      <span className="user-menu-label">当前账号</span>
      <div className="user-menu-row">
        <strong className="user-menu-name">{activeUser?.name ?? '未登录'}</strong>
        <button type="button" className="user-manage-button" onClick={() => setOpen(true)}>
          管理
        </button>
        <button type="button" className="user-logout-button" onClick={logout}>
          退出
        </button>
      </div>

      {open ? (
        <ModalPortal>
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false)
          }}
        >
          <div
            ref={modalRef}
            className="modal user-manager-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-manager-title"
            tabIndex={-1}
          >
            <div className="modal-header">
              <h2 id="user-manager-title">账号管理</h2>
              <p className="modal-subtitle">每个账号拥有独立的动作库、模板、训练和历史记录。</p>
            </div>
            <div className="modal-body">
              {error ? <p className="notice user-manager-error" role="alert">{error}</p> : null}
              <form className="user-create-form" onSubmit={handleCreate}>
                <label htmlFor="new-user-name">新建账号</label>
                <input
                  id="new-user-name"
                  value={name}
                  maxLength={30}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="例如：爸爸"
                  disabled={busy}
                />
                <div className="user-password-fields">
                  <input
                    type="password"
                    aria-label="新账号密码"
                    value={password}
                    minLength={6}
                    maxLength={128}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="密码至少 6 位"
                    autoComplete="new-password"
                    disabled={busy}
                  />
                  <input
                    type="password"
                    aria-label="确认新账号密码"
                    value={passwordConfirmation}
                    minLength={6}
                    maxLength={128}
                    onChange={(event) => setPasswordConfirmation(event.target.value)}
                    placeholder="确认密码"
                    autoComplete="new-password"
                    disabled={busy}
                  />
                </div>
                <button type="submit" className="button-primary" disabled={busy || !name.trim()}>
                  添加账号
                </button>
              </form>

              <div className="user-list-heading">已有账号</div>
              <ul className="user-manager-list">
                {props.users.map((user) => (
                  <li key={user.id}>
                    {editingId === user.id ? (
                      <form
                        className="user-edit-form"
                        onSubmit={(event) => {
                          event.preventDefault()
                          void handleRename(user.id)
                        }}
                      >
                        <input
                          aria-label={`${user.name} 新名称`}
                          value={editingName}
                          maxLength={30}
                          onChange={(event) => setEditingName(event.target.value)}
                          disabled={busy}
                        />
                        <button type="submit" className="button-primary" disabled={busy || !editingName.trim()}>
                          保存
                        </button>
                        <button type="button" onClick={() => setEditingId(null)} disabled={busy}>
                          取消
                        </button>
                      </form>
                    ) : (
                      <>
                        <div className="user-manager-name">
                          <strong>{user.name}</strong>
                          {user.id === props.activeUserId ? <span>当前使用</span> : null}
                        </div>
                        <div className="user-manager-actions">
                          {user.id !== props.activeUserId ? (
                            <button type="button" onClick={logout} disabled={busy}>
                              切换
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(user.id)
                              setEditingName(user.name)
                              setError(undefined)
                            }}
                            disabled={busy}
                          >
                            重命名
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => {
                              setPendingDeleteId(user.id)
                              setError(undefined)
                            }}
                            disabled={busy || props.users.length <= 1}
                          >
                            删除
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>

              {pendingDeleteId ? (
                <div className="user-delete-confirm">
                  <p>
                    确定删除“{props.users.find((user) => user.id === pendingDeleteId)?.name}”？
                    该账号的本地训练数据也会被删除。
                  </p>
                  <div>
                    <button type="button" onClick={() => setPendingDeleteId(null)} disabled={busy}>
                      取消
                    </button>
                    <button type="button" className="danger" onClick={() => void handleDelete()} disabled={busy}>
                      确认删除
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            <div className="modal-actions">
              <span className="modal-actions-status">当前账号：{activeUser?.name ?? '未选择'}</span>
              <button type="button" onClick={() => setOpen(false)} disabled={busy}>
                完成
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      ) : null}
    </div>
  )
}
