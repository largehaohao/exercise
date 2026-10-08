import { useState } from 'react'
import { expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WeekDateStrip } from './WeekDateStrip'

it('keeps a Monday-first week across a year boundary and selects a calendar date', async () => {
  function Calendar() {
    const [date, setDate] = useState('2026-01-01')
    return <WeekDateStrip date={date} onDateChange={setDate} />
  }
  const user = userEvent.setup()
  render(<Calendar />)
  const week = within(screen.getByRole('group', { name: '本周训练日期' }))
  expect(week.getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual([
    '2025年12月29日 周一', '2025年12月30日 周二', '2025年12月31日 周三',
    '2026年1月1日 周四', '2026年1月2日 周五', '2026年1月3日 周六', '2026年1月4日 周日',
  ])
  const december = week.getByRole('button', { name: '2025年12月31日 周三' })
  await user.click(december)
  expect(december).toHaveAttribute('aria-pressed', 'true')
  expect(week.getByRole('button', { name: '2026年1月1日 周四' })).toHaveAttribute('aria-pressed', 'false')
  await user.tab()
  await user.keyboard('{Enter}')
  expect(week.getByRole('button', { name: '2026年1月1日 周四' })).toHaveAttribute('aria-pressed', 'true')
})
