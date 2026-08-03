import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import { openTestDb } from '../db/testHelpers'
import * as sessionsRepo from '../db/sessionsRepo'
import { HistoryView } from './HistoryView'

describe('HistoryView', () => {
  beforeEach(async () => {
    const db = await openTestDb('test-history-view')
    await ensureDbReady(db)
    await db.close()
  })

  it('lists sessions and navigates on row click', async () => {
    const user = userEvent.setup()
    const db = createDb('test-history-view')
    await db.open()
    const s = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const ex = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, s.id!, [ex!.id!])
    const onOpenDate = vi.fn()

    render(
      <HistoryView db={db} asOfDate="2026-07-29" onOpenDate={onOpenDate} />,
    )

    expect(await screen.findByText(/近7日/)).toBeInTheDocument()
    await user.click(
      await screen.findByRole('button', {
        name: '2026年7月28日 周二 0/1 0%',
      }),
    )
    expect(onOpenDate).toHaveBeenCalledWith('2026-07-28')
  })

  it('deletes a training record from the history list', async () => {
    const user = userEvent.setup()
    const db = createDb('test-history-view')
    await db.open()
    const s = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const ex = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, s.id!, [ex!.id!])

    render(
      <HistoryView db={db} asOfDate="2026-07-29" onOpenDate={() => {}} />,
    )

    expect(await screen.findByText('2026年7月28日 周二')).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: '删除 2026年7月28日 周二' }),
    )
    await user.click(screen.getByRole('button', { name: /^删除$/ }))

    expect(await screen.findByText('暂无训练记录')).toBeInTheDocument()
    expect(await db.sessions.count()).toBe(0)
    expect(await db.sessionItems.count()).toBe(0)
  })
})
