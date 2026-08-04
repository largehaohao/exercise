import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserProfile } from '../db/types'
import { AuthView } from './AuthView'

const legacyUser: UserProfile = {
  id: 'legacy',
  name: '我的训练',
  createdAt: 0,
}

const passwordUser: UserProfile = {
  ...legacyUser,
  id: 'secured',
  name: '小明',
  passwordHash: 'hash',
  passwordSalt: 'salt',
}

describe('AuthView', () => {
  it('sets a password for a legacy user on first login', async () => {
    const user = userEvent.setup()
    const onSetPassword = vi.fn().mockResolvedValue(undefined)
    render(
      <AuthView
        users={[legacyUser]}
        onLogin={vi.fn().mockResolvedValue(undefined)}
        onSetPassword={onSetPassword}
        onRegister={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    await user.type(screen.getByLabelText('设置密码'), 'secret123')
    await user.type(screen.getByLabelText('确认密码'), 'secret123')
    await user.click(screen.getByRole('button', { name: '设置密码并登录' }))

    expect(onSetPassword).toHaveBeenCalledWith('legacy', 'secret123')
  })

  it('logs in a secured user with only the password', async () => {
    const user = userEvent.setup()
    const onLogin = vi.fn().mockResolvedValue(undefined)
    render(
      <AuthView
        users={[passwordUser]}
        onLogin={onLogin}
        onSetPassword={vi.fn().mockResolvedValue(undefined)}
        onRegister={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    await user.type(screen.getByLabelText('密码'), 'secret123')
    expect(screen.queryByLabelText('确认密码')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(onLogin).toHaveBeenCalledWith('secured', 'secret123')
  })

  it('registers a new account after confirming the password', async () => {
    const user = userEvent.setup()
    const onRegister = vi.fn().mockResolvedValue(undefined)
    render(
      <AuthView
        users={[legacyUser]}
        onLogin={vi.fn().mockResolvedValue(undefined)}
        onSetPassword={vi.fn().mockResolvedValue(undefined)}
        onRegister={onRegister}
      />,
    )

    await user.click(screen.getByRole('button', { name: '创建新账号' }))
    await user.type(screen.getByLabelText('账号名称'), '爸爸')
    await user.type(screen.getByLabelText('密码'), 'secret123')
    await user.type(screen.getByLabelText('确认密码'), 'secret123')
    await user.click(screen.getByRole('button', { name: '创建并登录' }))

    expect(onRegister).toHaveBeenCalledWith('爸爸', 'secret123')
  })

  it('shows a clear error when passwords do not match', async () => {
    const user = userEvent.setup()
    const onSetPassword = vi.fn().mockResolvedValue(undefined)
    render(
      <AuthView
        users={[legacyUser]}
        onLogin={vi.fn().mockResolvedValue(undefined)}
        onSetPassword={onSetPassword}
        onRegister={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    await user.type(screen.getByLabelText('设置密码'), 'secret123')
    await user.type(screen.getByLabelText('确认密码'), 'different')
    await user.click(screen.getByRole('button', { name: '设置密码并登录' }))

    expect(screen.getByRole('alert')).toHaveTextContent('两次输入的密码不一致')
    expect(onSetPassword).not.toHaveBeenCalled()
  })
})
