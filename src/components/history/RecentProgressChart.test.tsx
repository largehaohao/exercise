import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RecentProgressChart } from './RecentProgressChart'

describe('RecentProgressChart', () => {
  it('scales bar height by what was scheduled and the fill by what was done', () => {
    render(
      <RecentProgressChart
        points={[
          { date: '2026-07-23', rate: null, planned: 0, completed: 0 },
          { date: '2026-07-24', rate: 0.5, planned: 8, completed: 4 },
          { date: '2026-07-25', rate: 1, planned: 2, completed: 2 },
        ]}
      />,
    )

    // The 8-item day is the tallest bar; the 2-item day is a third of it,
    // which is the whole point of encoding the schedule in the height.
    const busy = screen.getByRole('img', { name: '7月24日 计划 8 项 · 完成 4 项' })
    expect(busy).toHaveStyle({ height: '100%' })
    expect(busy.querySelector('.recent-progress-fill')).toHaveStyle({
      height: '50%',
    })

    const small = screen.getByRole('img', { name: '7月25日 计划 2 项 · 完成 2 项' })
    expect(small).toHaveStyle({ height: '25%' })
    expect(small).toHaveClass('complete')
    expect(small.querySelector('.recent-progress-fill')).toHaveStyle({
      height: '100%',
    })

    // Nothing scheduled reads as "no data", never as a 0% result.
    const none = screen.getByRole('img', { name: '7月23日 未安排训练' })
    expect(none).toHaveClass('recent-progress-bar', 'empty')

    expect(
      screen.getByRole('list', { name: '图表图例' }).querySelectorAll('li'),
    ).toHaveLength(4)
  })

  it('calls onSelectDate when clicking a day bar', async () => {
    const user = userEvent.setup()
    const onSelectDate = vi.fn()
    render(
      <RecentProgressChart
        points={[
          { date: '2026-07-24', rate: 0.5, planned: 4, completed: 2 },
        ]}
        onSelectDate={onSelectDate}
      />,
    )

    await user.click(
      screen.getByRole('img', { name: '7月24日 计划 4 项 · 完成 2 项' }),
    )
    expect(onSelectDate).toHaveBeenCalledWith('2026-07-24')
  })
})
