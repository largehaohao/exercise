import { useEffect, useRef, useState } from 'react'
import type { TrainingDB } from '../db/database'
import type { User } from '../db/types'
import {
  createUser,
  listUsers,
  setActiveUserId,
} from '../db/usersRepo'
import { Icon } from './Icon'

export function UserSwitcher(props: {
  db: TrainingDB
  activeUserId: number
  onUserChange: (userId: number) => void
  disabled?: boolean
}) {
  const [users, setUsers] = useState<User[]>([])
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)

  const activeUser = users.find((u) => u.id === props.activeUserId)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const list = await listUsers(props.db)
      if (!cancelled) setUsers(list)
    })()
    return () => {
      cancelled = true
    }
  }, [props.db, props.activeUserId])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  async function switchUser(userId: number) {
    if (userId === props.activeUserId) {
      setOpen(false)
      return
    }
    await setActiveUserId(props.db, userId)
    props.onUserChange(userId)
    setOpen(false)
  }

  async function submitNewUser() {
    const id = await createUser(props.db, newName)
    setUsers(await listUsers(props.db))
    setNewName('')
    setAdding(false)
    await switchUser(id)
  }

  return (
    <div className="user-switcher" ref={rootRef}>
      <button
        type="button"
        className="user-switcher-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={props.disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="user-switcher-icon" aria-hidden="true">
          <Icon name="user" size={14} />
        </span>
        <span className="user-switcher-label">{activeUser?.name ?? '用户'}</span>
        <span className="user-switcher-chevron" aria-hidden="true">
          <Icon name="chevronDown" size={12} />
        </span>
      </button>
      {open ? (
        <div className="user-switcher-menu" role="listbox" aria-label="选择用户">
          {users.map((user) => (
            <button
              key={user.id}
              type="button"
              role="option"
              aria-selected={user.id === props.activeUserId}
              className={
                user.id === props.activeUserId
                  ? 'user-switcher-option active'
                  : 'user-switcher-option'
              }
              onClick={() => switchUser(user.id!)}
            >
              {user.name}
            </button>
          ))}
          {adding ? (
            <form
              className="user-switcher-add-form"
              onSubmit={(event) => {
                event.preventDefault()
                void submitNewUser()
              }}
            >
              <input
                autoFocus
                className="user-switcher-input"
                value={newName}
                placeholder="用户名"
                aria-label="新用户名"
                onChange={(event) => setNewName(event.target.value)}
              />
              <button type="submit" className="user-switcher-add-confirm" disabled={!newName.trim()}>
                添加
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="user-switcher-add"
              onClick={() => setAdding(true)}
            >
              + 添加用户
            </button>
          )}
        </div>
      ) : null}
    </div>
  )
}
