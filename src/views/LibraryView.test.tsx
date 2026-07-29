import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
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
})
