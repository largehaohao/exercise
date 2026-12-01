import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../../db/database'
import * as sessionsRepo from '../../db/sessionsRepo'
import { ExerciseHistoryModal } from './ExerciseHistoryModal'

describe('ExerciseHistoryModal', () => {
  beforeEach(async () => {
    const db = createDb('test-ex-history-modal')
    await db.delete()
    await ensureDbReady(db)
  })

  it('lists recent sessions, computes completion rate, and jumps on date click', async () => {
    const user = userEvent.setup()
    const db = createDb('test-ex-history-modal')
    await db.open()

    const ex = (await db.exercises.toCollection().first())!
    const s1 = await sessionsRepo.getOrCreateSession(db, '2026-07-10')
    await sessionsRepo.addExercisesToSession(db, s1.id!, [ex.id!])
    const items1 = await sessionsRepo.listSessionItems(db, s1.id!)
    await sessionsRepo.setItemCompleted(db, items1[0].id!, true)
    await sessionsRepo.setItemNote(db, items1[0].id!, '40kg 3×10')

    const s2 = await sessionsRepo.getOrCreateSession(db, '2026-07-15')
    await sessionsRepo.addExercisesToSession(db, s2.id!, [ex.id!])

    const onSelectDate = vi.fn()
    render(
      <ExerciseHistoryModal
        db={db}
        exerciseId={ex.id!}
        exerciseName={ex.name}
        onClose={() => {}}
        onSelectDate={onSelectDate}
      />,
    )

    expect(
      await screen.findByText(/最近 2 次记录 · 完成率 50%（1\/2）/),
    ).toBeInTheDocument()
    expect(screen.getByText('40kg 3×10')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /2026年7月10日/ }))
    expect(onSelectDate).toHaveBeenCalledWith('2026-07-10')
  })
})
