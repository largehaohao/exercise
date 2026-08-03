import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('./db/database', () => ({
  getDb: () => ({}),
  ensureDbReady: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./db/usersRepo', () => ({
  getActiveUserId: vi.fn().mockResolvedValue(1),
  setActiveUserId: vi.fn().mockResolvedValue(undefined),
  listUsers: vi.fn().mockResolvedValue([{ id: 1, name: '默认用户', createdAt: 0 }]),
  createUser: vi.fn(),
}))

vi.mock('./db/seed', () => ({
  seedIfEmpty: vi.fn().mockResolvedValue({ seeded: false }),
}))

vi.mock('./db/categoriesRepo', () => ({
  normalizeCategories: vi.fn().mockResolvedValue(undefined),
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

  it('switches views from sidebar', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByRole('heading', { name: '今日训练' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '动作库' }))
    expect(screen.getByRole('heading', { name: '动作库' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '历史' }))
    expect(screen.getByRole('heading', { name: '历史统计' })).toBeInTheDocument()
  })

  it('resets to today when navigating to 今日 after opening a past date', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByTestId('selected-date')).toHaveTextContent('2026-07-29')

    await user.click(screen.getByRole('button', { name: '历史' }))
    await user.click(screen.getByRole('button', { name: '打开历史日' }))
    expect(screen.getByTestId('selected-date')).toHaveTextContent('2020-01-15')

    await user.click(screen.getByRole('button', { name: '动作库' }))
    await user.click(screen.getByRole('button', { name: '今日' }))
    expect(screen.getByTestId('selected-date')).toHaveTextContent('2026-07-29')
  })
})
