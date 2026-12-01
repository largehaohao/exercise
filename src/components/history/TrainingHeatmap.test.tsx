import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TrainingHeatmap } from './TrainingHeatmap'

describe('TrainingHeatmap', () => {
  it('summarizes active and full days, previews hovered day, and fires onSelectDate', async () => {
    const user = userEvent.setup()
    const onSelectDate = vi.fn()

    render(
      <TrainingHeatmap
        asOfDate="2026-07-29"
        rows={[
          {
            session: { id: 1, date: '2026-07-28', createdAt: 1, updatedAt: 1 },
            completed: 4,
            total: 4,
            rate: 1,
          },
          {
            session: { id: 2, date: '2026-07-29', createdAt: 1, updatedAt: 1 },
            completed: 1,
            total: 3,
            rate: 1 / 3,
          },
        ]}
        onSelectDate={onSelectDate}
      />,
    )

    expect(screen.getByText(/近 84 天共训练/)).toBeInTheDocument()
    const fullCell = screen.getByRole('button', { name: /7月28日 完成 4\/4/ })
    await user.hover(fullCell)
    expect(screen.getByText(/100%/)).toBeInTheDocument()

    await user.click(fullCell)
    expect(onSelectDate).toHaveBeenCalledWith('2026-07-28')
  })
})
