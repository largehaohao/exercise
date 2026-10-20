import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../../db/database'
import * as sessionsRepo from '../../db/sessionsRepo'
import * as templatesRepo from '../../db/templatesRepo'
import { CopyTemplateModal } from './CopyTemplateModal'

describe('CopyTemplateModal', () => {
  beforeEach(async () => {
    const db = createDb('test-copy-modal')
    await db.delete()
    await ensureDbReady(db)
  })

  it('saves current day as template', async () => {
    const user = userEvent.setup()
    const db = createDb('test-copy-modal')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const ex = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, session.id!, [ex!.id!])

    render(
      <CopyTemplateModal
        open
        onClose={() => {}}
        onApplied={() => {}}
        db={db}
        date="2026-07-29"
        sessionId={session.id!}
        hasItems
        mutatingDisabled={false}
      />,
    )

    await user.click(screen.getByRole('tab', { name: '保存为模板' }))
    await user.type(screen.getByLabelText('模板名称'), '测试模板')
    await user.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(async () => {
      const list = await templatesRepo.listTemplates(db)
      expect(list.some((t) => t.name === '测试模板')).toBe(true)
    })
  })

  it('asks to overwrite when saving with an existing template name', async () => {
    const user = userEvent.setup()
    const db = createDb('test-copy-modal')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const exercises = await db.exercises.toArray()
    await sessionsRepo.addExercisesToSession(db, session.id!, [exercises[0].id!])
    await templatesRepo.saveSessionAsTemplate(db, session.id!, '同名模板')

    const day2 = await sessionsRepo.getOrCreateSession(db, '2026-07-30')
    await sessionsRepo.addExercisesToSession(db, day2.id!, [exercises[1].id!])
    let closed = false

    render(
      <CopyTemplateModal
        open
        onClose={() => {
          closed = true
        }}
        onApplied={() => {}}
        db={db}
        date="2026-07-30"
        sessionId={day2.id!}
        hasItems
        mutatingDisabled={false}
      />,
    )

    await user.click(screen.getByRole('tab', { name: '保存为模板' }))
    await user.type(screen.getByLabelText('模板名称'), '同名模板')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(
      await screen.findByText('已存在同名模板，是否覆盖？'),
    ).toBeInTheDocument()
    expect(closed).toBe(false)
    expect(await templatesRepo.listTemplates(db)).toHaveLength(1)

    const confirmDialog = screen.getByRole('dialog', { name: '覆盖确认' })
    await user.click(within(confirmDialog).getByRole('button', { name: '取消' }))
    expect(screen.queryByText('已存在同名模板，是否覆盖？')).not.toBeInTheDocument()
    expect(screen.getByLabelText('模板名称')).toHaveValue('同名模板')
    expect(closed).toBe(false)
    expect(await templatesRepo.listTemplates(db)).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: '保存' }))
    await user.click(
      within(screen.getByRole('dialog', { name: '覆盖确认' })).getByRole(
        'button',
        { name: '覆盖' },
      ),
    )

    await waitFor(async () => {
      const list = await templatesRepo.listTemplates(db)
      expect(list).toHaveLength(1)
      expect(list[0].name).toBe('同名模板')
      expect(list[0].items.map((i) => i.exerciseId)).toEqual([exercises[1].id!])
    })
    expect(closed).toBe(true)
  })

  it('deletes a template from the apply tab', async () => {
    const user = userEvent.setup()
    const db = createDb('test-copy-modal')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const ex = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, session.id!, [ex!.id!])
    await templatesRepo.saveSessionAsTemplate(db, session.id!, '待删模板')

    render(
      <CopyTemplateModal
        open
        onClose={() => {}}
        onApplied={() => {}}
        db={db}
        date="2026-07-29"
        sessionId={session.id!}
        hasItems
        mutatingDisabled={false}
      />,
    )

    await user.click(screen.getByRole('tab', { name: '套用模板' }))
    expect(await screen.findByText('待删模板')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '删除 待删模板' }))
    await user.click(screen.getByRole('button', { name: /^删除$/ }))

    await waitFor(() => {
      expect(screen.queryByText('待删模板')).not.toBeInTheDocument()
    })
    expect(await templatesRepo.listTemplates(db)).toHaveLength(0)
  })
})

  it('previews what the copy will add and marks what the day already holds', async () => {
    const user = userEvent.setup()
    const db = createDb('test-copy-modal')
    await db.open()
    const exercises = await db.exercises.toArray()
    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    await sessionsRepo.addExercisesToSession(db, source.id!, [
      exercises[0].id!,
      exercises[1].id!,
    ])
    const target = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    await sessionsRepo.addExercisesToSession(db, target.id!, [exercises[0].id!])

    render(
      <CopyTemplateModal
        open
        onClose={() => {}}
        onApplied={() => {}}
        db={db}
        date="2026-07-29"
        sessionId={target.id!}
        hasItems
        existingExerciseIds={[exercises[0].id!]}
        mutatingDisabled={false}
      />,
    )

    await user.click(await screen.findByRole('button', { name: /7月28日/ }))

    const summary = await screen.findByRole('region', { name: '复制预览' })
    expect(summary).toHaveTextContent('已存在 1 项将自动跳过')
    expect(summary).toHaveTextContent('将新增 1 项')
    expect(summary.querySelectorAll('.copy-preview-chip.exists')).toHaveLength(1)

    const confirm = screen.getByRole('button', { name: '复制 1 项' })
    expect(confirm).toBeEnabled()
  })

  it('disables the action when the source adds nothing new', async () => {
    const user = userEvent.setup()
    const db = createDb('test-copy-modal')
    await db.open()
    const exercises = await db.exercises.toArray()
    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-25')
    await sessionsRepo.addExercisesToSession(db, source.id!, [exercises[0].id!])
    const target = await sessionsRepo.getOrCreateSession(db, '2026-07-26')
    await sessionsRepo.addExercisesToSession(db, target.id!, [exercises[0].id!])

    render(
      <CopyTemplateModal
        open
        onClose={() => {}}
        onApplied={() => {}}
        db={db}
        date="2026-07-26"
        sessionId={target.id!}
        hasItems
        existingExerciseIds={[exercises[0].id!]}
        mutatingDisabled={false}
      />,
    )

    await user.click(await screen.findByRole('button', { name: /7月25日/ }))
    const summary = await screen.findByRole('region', { name: '复制预览' })
    expect(summary).toHaveTextContent('已存在 1 项将自动跳过')
    expect(screen.getByRole('button', { name: '应用' })).toBeDisabled()
  })
