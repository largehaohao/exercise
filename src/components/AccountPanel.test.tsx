import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AccountPanel } from './AccountPanel'

// The panel is a means to an end: once signed in, it should get out of the
// way instead of making the user dismiss it. It stays only for a conflict,
// which needs a decision.
describe('AccountPanel auto-close after sign-in', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) =>
        Promise.resolve(handler(String(url), init)),
      ),
    )
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })

  const authOk = {
    token: 't',
    user: { id: 42, username: 'someone', createdAt: Date.now() },
  }

  async function signIn() {
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/用户名/), 'someone')
    await user.type(screen.getByLabelText(/^密码/), 'secret123')
    await user.click(screen.getByRole('button', { name: /登录并同步/ }))
  }

  it('closes once a clean sync finishes', async () => {
    stubFetch((url, init) => {
      if (url.includes('/auth/login')) return json(authOk)
      if (url.includes('/sync') && init?.method === 'PUT')
        return json({ updatedAt: Date.now(), data: null })
      return json({ updatedAt: 0, data: null })
    })

    const onClose = vi.fn()
    render(<AccountPanel open onClose={onClose} />)
    await signIn()

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('stays open on a conflict so the user can choose', async () => {
    // Local must look newer than remote for the client to attempt a push,
    // which is what the server then rejects with a 409. Signing in swaps to
    // this account's own database, so seed the clock there.
    const { createDb } = await import('../db/database')
    const { dbNameForUser } = await import('../db/scopedDb')
    const { setLocalUpdatedAt } = await import('../sync/snapshot')
    const userDb = createDb(dbNameForUser(42))
    await userDb.open()
    await setLocalUpdatedAt(userDb, Date.now())
    userDb.close()

    stubFetch((url, init) => {
      if (url.includes('/auth/login')) return json(authOk)
      if (url.includes('/sync') && init?.method === 'PUT') {
        return json(
          { snapshot: { updatedAt: Date.now() + 60_000, data: null } },
          409,
        )
      }
      return json({
        updatedAt: 1,
        data: {
          categories: [],
          exercises: [],
          sessions: [],
          sessionItems: [],
          templates: [],
        },
      })
    })

    const onClose = vi.fn()
    render(<AccountPanel open onClose={onClose} />)
    await signIn()

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '保留云端（替换本机）' }),
      ).toBeTruthy(),
    )
    expect(onClose).not.toHaveBeenCalled()
  })

  it('still closes when the sync itself fails, since the app works offline', async () => {
    stubFetch((url) => {
      if (url.includes('/auth/login')) return json(authOk)
      return json({ error: 'boom' }, 500)
    })

    const onClose = vi.fn()
    render(<AccountPanel open onClose={onClose} />)
    await signIn()

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('signs in with sms verification', async () => {
    stubFetch((url, init) => {
      if (url.includes('/auth/sms/send')) {
        return json({ cooldownSeconds: 60 })
      }
      if (url.includes('/auth/sms/verify')) return json(authOk)
      if (url.includes('/sync') && init?.method === 'PUT')
        return json({ updatedAt: Date.now(), data: null })
      return json({ updatedAt: 0, data: null })
    })

    const onClose = vi.fn()
    render(<AccountPanel open onClose={onClose} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: '短信登录' }))
    await user.type(screen.getByLabelText(/手机号/), '13800138000')
    await user.click(screen.getByRole('button', { name: '获取验证码' }))
    await user.type(screen.getByLabelText(/验证码/), '123456')
    await user.click(screen.getByRole('button', { name: /登录并同步/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('switches to account creation from the compact form heading', async () => {
    render(<AccountPanel open onClose={vi.fn()} />)
    const user = userEvent.setup()

    expect(screen.getByRole('heading', { name: '欢迎回来' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '创建账号' }))

    expect(screen.getByRole('heading', { name: '创建新账号' })).toBeTruthy()
    expect(screen.getByLabelText(/确认密码/)).toBeTruthy()
    expect(
      screen.getByRole('button', { name: '返回登录' }),
    ).toBeTruthy()
  })

  it('reveals local backup tools only when requested', async () => {
    render(<AccountPanel open onClose={vi.fn()} />)
    const user = userEvent.setup()
    const disclosure = screen.getByText('本机备份').closest('details')

    expect(disclosure?.open).toBe(false)
    await user.click(screen.getByText('本机备份'))

    expect(disclosure?.open).toBe(true)
  })
})
