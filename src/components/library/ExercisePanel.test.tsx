import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { createDb, ensureDbReady, type TrainingDB } from '../../db/database'
import * as exercisesRepo from '../../db/exercisesRepo'
import * as sessionsRepo from '../../db/sessionsRepo'
import type { Exercise } from '../../db/types'
import { todayYmd } from '../../lib/dates'
import { ExercisePanel } from './ExercisePanel'

let db: TrainingDB
let exercises: Exercise[]
let categoryId: number

beforeEach(async () => {
  db = createDb('test-exercise-panel')
  await db.delete()
  await db.open()
  await ensureDbReady(db)
  categoryId = (await db.categories.toCollection().first())!.id!
  exercises = await exercisesRepo.listExercisesByCategory(db, categoryId)
})

function setup(list = exercises) {
  const onChanged = vi.fn()
  const element = (rows: Exercise[]) => (
    <ExercisePanel
      db={db}
      categoryId={categoryId}
      categoryName="测试"
      exercises={rows}
      mutatingDisabled={false}
      onChanged={onChanged}
    />
  )
  const { rerender } = render(element(list))
  return { onChanged, show: (rows: Exercise[]) => rerender(element(rows)) }
}

it('cancels the form when Enter is pressed on 取消', async () => {
  const user = userEvent.setup()
  setup()
  await user.click(screen.getByRole('button', { name: '添加动作' }))
  await user.type(screen.getByLabelText('动作名称'), '不要保存我')
  await user.type(screen.getByLabelText('分组'), '力量')
  screen.getByRole('button', { name: '取消' }).focus()
  await user.keyboard('{Enter}')
  expect(screen.queryByLabelText('动作名称')).not.toBeInTheDocument()
  expect(await db.exercises.where('name').equals('不要保存我').count()).toBe(0)
})

it('leaves Enter to the input method while it is composing', async () => {
  const user = userEvent.setup()
  setup()
  const before = await db.exercises.count()
  await user.click(screen.getByRole('button', { name: '添加动作' }))
  await user.type(screen.getByLabelText('分组'), '力量')
  const name = screen.getByLabelText('动作名称')
  fireEvent.change(name, { target: { value: 'shen' } })
  fireEvent.keyDown(name, { key: 'Enter', isComposing: true, keyCode: 229 })
  // Long enough for a save, had one been started, to have landed.
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(screen.getByLabelText('动作名称')).toHaveValue('shen')
  expect(await db.exercises.count()).toBe(before)
})

it('knows what is already on today\'s list', async () => {
  const session = await sessionsRepo.getOrCreateSession(db, todayYmd())
  await sessionsRepo.addExercisesToSession(db, session.id!, [exercises[0].id!])
  setup()
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: `将 ${exercises[0].name} 加入今日训练` }),
    ).toBeDisabled(),
  )
})

it('drops a group filter whose group no longer exists', async () => {
  const user = userEvent.setup()
  const [a, b, c] = exercises
  const rows = [
    { ...a, groupLabel: '甲' },
    { ...b, groupLabel: '乙' },
    { ...c, groupLabel: '丙' },
  ]
  const { show } = setup(rows)
  await user.click(screen.getByRole('button', { name: '甲' }))
  expect(screen.queryByText(b.name)).not.toBeInTheDocument()
  show(rows.slice(1))
  expect(screen.getByText(b.name)).toBeInTheDocument()
  expect(screen.getByText(c.name)).toBeInTheDocument()
})
