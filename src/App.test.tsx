import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('./db/database', () => ({
  getDb: () => ({}),
  ensureDbReady: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./views/TodayView', () => ({
  TodayView: () => <h1>今日训练</h1>,
}))

vi.mock('./views/LibraryView', () => ({
  LibraryView: () => <h1>动作库</h1>,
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
})
