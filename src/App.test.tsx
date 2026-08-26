import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('./db/database', () => ({
  getDb: () => ({}),
  ensureDbReady: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./views/TodayView', () => ({
  TodayView: (props: { date: string }) => (
    <>
      <h1>今日训练</h1>
      <div data-testid="selected-date">{props.date}</div>
    </>
  ),
}))

vi.mock('./views/LibraryView', () => ({
  LibraryView: () => <h1>动作库</h1>,
}))

vi.mock('./views/HistoryView', () => ({
  HistoryView: (props: { onOpenDate: (date: string) => void }) => (
    <>
      <h1>历史统计</h1>
      <button type="button" onClick={() => props.onOpenDate('2020-01-15')}>
        打开历史日
      </button>
    </>
  ),
}))

vi.mock('./lib/dates', () => ({
  todayYmd: () => '2026-07-29',
}))

import App from './App'

describe('App shell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('opens the WeChat return flow and immediately removes the ticket from the URL', async () => {
    window.history.replaceState(null, '', '/#wechat_ticket=' + 'a'.repeat(64))
    render(<App />)
    expect(await screen.findByText('授权已失效，请重新发起微信登录')).toBeInTheDocument()
    expect(window.location.hash).toBe('')
  })

  it('switches views from sidebar', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByRole('heading', { name: '今日训练' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '动作库' }))
    expect(screen.getByRole('heading', { name: '动作库' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '历史' }))
    expect(screen.getByRole('heading', { name: '历史统计' })).toBeInTheDocument()
  })

  it('keeps a past date when returning from 动作库, and resets only on a second 今日 click', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByTestId('selected-date')).toHaveTextContent('2026-07-29')

    await user.click(screen.getByRole('button', { name: '历史' }))
    await user.click(screen.getByRole('button', { name: '打开历史日' }))
    expect(screen.getByTestId('selected-date')).toHaveTextContent('2020-01-15')

    await user.click(screen.getByRole('button', { name: '动作库' }))
    await user.click(screen.getByRole('button', { name: '今日' }))
    expect(screen.getByTestId('selected-date')).toHaveTextContent('2020-01-15')

    await user.click(screen.getByRole('button', { name: '今日' }))
    expect(screen.getByTestId('selected-date')).toHaveTextContent('2026-07-29')
  })
})
