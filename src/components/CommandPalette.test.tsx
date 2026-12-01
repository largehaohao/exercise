import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CommandPalette } from './CommandPalette'

describe('CommandPalette', () => {
  it('filters commands and executes selected navigation & shortcut actions', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onNavigate = vi.fn()
    const onToggleTheme = vi.fn()
    const onOpenShortcuts = vi.fn()

    render(
      <CommandPalette
        open={true}
        theme="dark"
        onClose={onClose}
        onNavigate={onNavigate}
        onSelectDate={() => {}}
        onToggleTheme={onToggleTheme}
        onOpenAccount={() => {}}
        onOpenShortcuts={onOpenShortcuts}
        onDataChanged={() => {}}
      />,
    )

    const input = screen.getByRole('textbox')
    await user.type(input, '快捷键')

    const option = screen.getByRole('option', { name: /查看键盘快捷键指南/ })
    await user.click(option)

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpenShortcuts).toHaveBeenCalledTimes(1)
  })
})
