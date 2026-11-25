import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DatePickerPopover } from './DatePickerPopover'

describe('DatePickerPopover', () => {
  it('opens calendar dialog and selects a date', async () => {
    const user = userEvent.setup()
    const onDateChange = vi.fn()

    render(
      <DatePickerPopover
        date="2026-07-15"
        onDateChange={onDateChange}
        plan={{ '2026-07-20': { completed: 2, total: 2 } }}
      />,
    )

    await user.click(
      screen.getByRole('button', {
        name: '选择训练日期，当前为 2026年7月15日 周三',
      }),
    )
    expect(
      screen.getByRole('dialog', { name: '选择训练日期' }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: '2026年7月20日 周一' }),
    )
    expect(onDateChange).toHaveBeenCalledWith('2026-07-20')
    expect(
      screen.queryByRole('dialog', { name: '选择训练日期' }),
    ).not.toBeInTheDocument()
  })
})
