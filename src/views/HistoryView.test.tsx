import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import * as sessionsRepo from '../db/sessionsRepo'
import { HistoryView } from './HistoryView'

describe('HistoryView', () => {
  beforeEach(async () => {
    const db = createDb('test-history-view')
    await db.delete()
    await ensureDbReady(db)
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
    await user.click(await screen.findByRole('button', { name: /2026-07-28/ }))
    expect(onOpenDate).toHaveBeenCalledWith('2026-07-28')
  })
})
