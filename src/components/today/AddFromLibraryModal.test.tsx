import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../../db/database'
import { openTestDb } from '../../db/testHelpers'
import * as categoriesRepo from '../../db/categoriesRepo'
import * as exercisesRepo from '../../db/exercisesRepo'
import * as sessionsRepo from '../../db/sessionsRepo'
import { AddFromLibraryModal } from './AddFromLibraryModal'

describe('AddFromLibraryModal', () => {
  beforeEach(async () => {
    const db = await openTestDb('test-add-modal')
    await ensureDbReady(db)
    await db.close()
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

  it('filters the exercise list by search, and 全选 respects the filter', async () => {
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
    expect(await screen.findByRole('checkbox', { name: '提踵' })).toBeVisible()

    await user.type(screen.getByLabelText('搜索动作'), '提踵')
    expect(screen.getByRole('checkbox', { name: '提踵' })).toBeVisible()
    expect(screen.queryByRole('checkbox', { name: '足跟拉伸' })).toBeNull()

    // 全选 applies only to what the filter leaves visible.
    await user.click(screen.getByRole('checkbox', { name: '全选' }))
    await user.click(screen.getByRole('button', { name: '确认添加' }))

    await waitFor(() => expect(onAdded).toHaveBeenCalled())
    const items = await sessionsRepo.listSessionItems(db, session.id!)
    expect(items.map((i) => i.name)).toEqual(['提踵'])
  })

  it('selects all available exercises via 全选', async () => {
    const user = userEvent.setup()
    const db = createDb('test-add-modal')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const onAdded = vi.fn()

    // Seed: find 提踵 id so we can mark it as already added
    const cats = await categoriesRepo.listCategories(db)
    const ankle = cats.find((c) => c.name.includes('脚踝'))!
    const exercises = await exercisesRepo.listExercisesByCategory(db, ankle.id!)
    const already = exercises.find((e) => e.name === '提踵')!

    render(
      <AddFromLibraryModal
        open
        onClose={() => {}}
        onAdded={onAdded}
        db={db}
        sessionId={session.id!}
        existingExerciseIds={[already.id!]}
        mutatingDisabled={false}
      />,
    )

    await user.click(await screen.findByRole('button', { name: /脚踝/ }))
    const selectAll = await screen.findByRole('checkbox', { name: '全选' })
    await user.click(selectAll)

    const available = exercises.filter((e) => e.id !== already.id)
    for (const ex of available) {
      expect(screen.getByRole('checkbox', { name: ex.name })).toBeChecked()
    }
    expect(
      screen.getByRole('checkbox', { name: '提踵 已添加' }),
    ).toBeChecked()
    expect(selectAll).toBeChecked()

    await user.click(screen.getByRole('button', { name: '确认添加' }))
    await waitFor(() => expect(onAdded).toHaveBeenCalled())
    const items = await sessionsRepo.listSessionItems(db, session.id!)
    expect(items).toHaveLength(available.length)
    expect(items.every((i) => i.exerciseId !== already.id)).toBe(true)
  })
})
