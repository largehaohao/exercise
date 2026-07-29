import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../../db/database'
import * as sessionsRepo from '../../db/sessionsRepo'
import { AddFromLibraryModal } from './AddFromLibraryModal'

describe('AddFromLibraryModal', () => {
  beforeEach(async () => {
    const db = createDb('test-add-modal')
    await db.delete()
    await ensureDbReady(db)
  })

  it('adds selected exercises from a category', async () => {
    const user = userEvent.setup()
    const db = createDb('test-add-modal')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const onAdded = vi.fn()

    render(
      <AddFromLibraryModal
        open
        onClose={() => {}}
        onAdded={onAdded}
        db={db}
        sessionId={session.id!}
        existingExerciseIds={[]}
        mutatingDisabled={false}
      />,
    )

    await user.click(await screen.findByRole('button', { name: /脚踝/ }))
    const checkbox = await screen.findByRole('checkbox', { name: /提踵/ })
    await user.click(checkbox)
    await user.click(screen.getByRole('button', { name: '确认添加' }))
    await waitFor(() => expect(onAdded).toHaveBeenCalled())
    const items = await sessionsRepo.listSessionItems(db, session.id!)
    expect(items.some((i) => i.name === '提踵')).toBe(true)
  })
})
