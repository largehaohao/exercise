import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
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
})
