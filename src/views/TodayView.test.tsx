import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import * as sessionsRepo from '../db/sessionsRepo'
import { TodayView } from './TodayView'

describe('TodayView', () => {
  beforeEach(async () => {
    const db = createDb('test-today-view')
    await db.delete()
    await ensureDbReady(db)
  })

  it('shows empty CTAs then completes an item', async () => {
    const user = userEvent.setup()
    const db = createDb('test-today-view')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const anyEx = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, session.id!, [anyEx!.id!])

    render(
      <TodayView
        db={db}
        date="2026-07-29"
        onDateChange={() => {}}
        mutatingDisabled={false}
      />,
    )

    expect(await screen.findByText(/已完成 0 \/ 1/)).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox'))
    expect(await screen.findByText(/已完成 1 \/ 1/)).toBeInTheDocument()
  })
})
