import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import * as exercisesRepo from '../db/exercisesRepo'
import { LibraryView } from './LibraryView'

describe('LibraryView', () => {
  beforeEach(async () => {
    const db = createDb('test-library-view')
    await db.delete()
    await ensureDbReady(db)
  })

  it('shows seeded categories and allows adding an exercise', async () => {
    const user = userEvent.setup()
    const db = createDb('test-library-view')
    await db.open()
    render(<LibraryView db={db} mutatingDisabled={false} />)

    await user.click(await screen.findByRole('button', { name: /脚踝/ }))
    expect(await screen.findByText('提踵')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '添加动作' }))
    await user.type(screen.getByLabelText('动作名称'), '新测试动作')
    await user.type(screen.getByLabelText('分组'), '放松')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText('新测试动作')).toBeInTheDocument()
  })

  it('sorts exercises by name within a group', async () => {
    const db = createDb('test-library-view')
    await db.open()
    const category = await db.categories.toCollection().first()
    await exercisesRepo.createExercise(db, {
      categoryId: category!.id!,
      name: '贝塔动作',
      groupLabel: '排序测试',
    })
    await exercisesRepo.createExercise(db, {
      categoryId: category!.id!,
      name: '阿尔法动作',
      groupLabel: '排序测试',
    })

    const { container } = render(
      <LibraryView db={db} mutatingDisabled={false} />,
    )

    await screen.findByText('阿尔法动作')
    const names = Array.from(
      container.querySelectorAll('.library-exercise-row .item-name'),
    ).map((element) => element.textContent)
    expect(names.indexOf('阿尔法动作')).toBeLessThan(
      names.indexOf('贝塔动作'),
    )
  })
})
