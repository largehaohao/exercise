import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AppShell } from './AppShell'

describe('AppShell account entry', () => {
  it('keeps the username accessible while using the avatar as the visible entry point', () => {
    render(
      <AppShell
        view="today"
        onNavigate={vi.fn()}
        accountLabel="账号 · largehaohaohao"
        accountName="largehaohaohao"
        accountAvatarUrl="https://example.com/avatar.png"
        onOpenAccount={vi.fn()}
      >
        <div>内容</div>
      </AppShell>,
    )

    const accountButton = screen.getByRole('button', {
      name: '账号 · largehaohaohao',
    })

    expect(accountButton).not.toHaveAttribute('title')
    expect(accountButton.querySelector('.nav-avatar-image')).not.toBeNull()
    expect(accountButton.querySelector('.account-button-label')).toHaveTextContent(
      'largehaohaohao',
    )
  })
})

  it('offers the sync status as a button into the account panel', async () => {
    const onOpenAccount = vi.fn()
    const user = userEvent.setup()
    render(
      <AppShell
        view="today"
        onNavigate={vi.fn()}
        onOpenAccount={onOpenAccount}
        syncState={{ status: 'idle', lastSyncedAt: Date.now() }}
      >
        <div>内容</div>
      </AppShell>,
    )

    const status = await screen.findByRole('button', { name: /已同步/ })
    expect(status).toHaveClass('sync-status-button')
    await user.click(status)
    expect(onOpenAccount).toHaveBeenCalled()
  })
