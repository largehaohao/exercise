import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import { openTestDb } from '../db/testHelpers'
import * as exercisesRepo from '../db/exercisesRepo'
import { LibraryView } from './LibraryView'

describe('LibraryView', () => {
  beforeEach(async () => {
    const db = await openTestDb('test-library-view')
    await ensureDbReady(db)
    await db.close()
  })

  it('shows seeded categories and allows adding an exercise', async () => {
    const user = userEvent.setup()
    const db = createDb('test-library-view')
    await db.open()
    render(<LibraryView db={db} mutatingDisabled={false} />)

    await user.click(
      await screen.findByRole('button', { name: /^🦶 脚踝/ }),
    )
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

  it('creates, edits, and deletes a template', async () => {
    const user = userEvent.setup()
    const db = createDb('test-library-view')
    await db.open()
    const category = await db.categories.toCollection().first()
    await exercisesRepo.createExercise(db, {
      categoryId: category!.id!,
      name: '模板测试动作',
      groupLabel: '模板测试',
    })
    const { container } = render(
      <LibraryView db={db} mutatingDisabled={false} />,
    )

    await user.click(await screen.findByRole('tab', { name: '模板管理' }))
    await user.click(screen.getByRole('button', { name: '新建模板' }))
    await user.type(screen.getByLabelText('模板名称'), '晨练模板')
    await user.click(
      screen.getByRole('checkbox', { name: '全选当前分类动作' }),
    )
    expect(screen.getByRole('checkbox', { name: /模板测试动作/ })).toBeChecked()
    await user.click(screen.getByRole('button', { name: '保存模板' }))
    expect(
      await screen.findByRole('heading', { name: '晨练模板' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: '模板测试' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '编辑' }))
    await user.clear(screen.getByLabelText('模板名称'))
    await user.type(screen.getByLabelText('模板名称'), '更新晨练模板')
    await user.click(screen.getByRole('button', { name: '保存模板' }))
    expect(
      await screen.findByRole('heading', { name: '更新晨练模板' }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: '基于此模板新建' }),
    )
    expect(screen.getByLabelText('模板名称')).toHaveValue('更新晨练模板 副本')
    expect(screen.getByRole('checkbox', { name: /模板测试动作/ })).toBeChecked()
    await user.click(screen.getByRole('button', { name: '保存模板' }))
    expect(
      await screen.findByRole('heading', { name: '更新晨练模板 副本' }),
    ).toBeInTheDocument()

    const templateList = container.querySelector('.library-categories')!
    await user.click(
      within(templateList as HTMLElement).getByRole('button', {
        name: /^更新晨练模板 \d+ 项$/,
      }),
    )
    await user.click(screen.getByRole('button', { name: '删除' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '删除' }))
    // The delete round-trips to IndexedDB and refetches, so wait for the row
    // to disappear rather than asserting synchronously.
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: '更新晨练模板' }),
      ).not.toBeInTheDocument(),
    )
    expect(
      within(templateList as HTMLElement).getByRole('button', {
        name: /更新晨练模板 副本/,
      }),
    ).toBeInTheDocument()
  })
})
