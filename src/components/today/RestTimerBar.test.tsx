import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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
})
