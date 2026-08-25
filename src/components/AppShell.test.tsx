import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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

    expect(accountButton).toHaveAttribute(
      'title',
      'largehaohaohao',
    )
    expect(accountButton.querySelector('.nav-avatar-image')).not.toBeNull()
    expect(accountButton.querySelector('.account-button-label')).toHaveTextContent(
      'largehaohaohao',
    )
  })
})
