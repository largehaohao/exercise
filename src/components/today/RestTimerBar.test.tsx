import { describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RestTimerBar } from './RestTimerBar'

describe('RestTimerBar', () => {
  it('renders nothing when closed', () => {
    const { container } = render(
      <RestTimerBar open={false} triggerKey={0} onClose={() => {}} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('switches presets, adds 15 seconds, toggles pause, and closes', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()

    render(<RestTimerBar open={true} triggerKey={1} onClose={onClose} />)

    expect(screen.getByRole('region', { name: '组间休息计时器' })).toBeInTheDocument()
    expect(screen.getByText('01:30')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '30s' }))
    expect(screen.getByText('00:30')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '60s' }))
    expect(screen.getByText('01:00')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '+15s' }))
    expect(screen.getByText('01:15')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '静音提示音' }))
    expect(screen.getByRole('button', { name: '开启提示音' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '暂停' }))
    expect(screen.getByRole('button', { name: '继续' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '关闭休息计时器' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows the right time after the browser paused its timers', () => {
    vi.useFakeTimers()
    try {
      render(<RestTimerBar open triggerKey={1} onClose={() => {}} />)
      const total = 60 * Number(screen.getByText(/^\d\d:\d\d$/).textContent!.slice(0, 2)) +
        Number(screen.getByText(/^\d\d:\d\d$/).textContent!.slice(3))
      // A locked phone: 20 seconds pass, but only one tick is delivered.
      vi.setSystemTime(Date.now() + 20_000)
      act(() => vi.advanceTimersByTime(1000))
      const left = total - 21
      expect(
        screen.getByText(
          `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`,
        ),
      ).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})
