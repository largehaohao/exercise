import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import * as sessionsRepo from '../db/sessionsRepo'
import { ErrorProvider } from '../lib/errors'
import { TodayView } from './TodayView'

describe('TodayView', () => {
  beforeEach(async () => {
    const db = createDb('test-today-view')
    await db.delete()
    await ensureDbReady(db)
  })

  it('moves to the previous or next calendar day from the date controls', async () => {
    const user = userEvent.setup()
    const db = createDb('test-today-view')
    await db.open()
    const selectedDates: string[] = []

    render(
      <TodayView
        db={db}
        date="2026-01-01"
        onDateChange={(date) => selectedDates.push(date)}
        mutatingDisabled={false}
      />,
    )

    await user.click(screen.getByRole('button', { name: '前一天' }))
    await user.click(screen.getByRole('button', { name: '后一天' }))

    expect(selectedDates).toEqual(['2025-12-31', '2026-01-02'])
  })

  it('links Gdong to localhost:3000', async () => {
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

    const link = await screen.findByRole('link', { name: 'Gdong' })
    expect(link).toHaveAttribute('href', 'http://localhost:3000/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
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
    expect(
      screen.queryByRole('checkbox', { name: `选择 ${anyEx!.name}` }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: `完成 ${anyEx!.name}` }))
    expect(await screen.findByText(/已完成 1 \/ 1/)).toBeInTheDocument()
  })

  it('persists a typed note after the debounce', async () => {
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

    const noteInput = await screen.findByLabelText(`${anyEx!.name} 备注`)
    await user.type(noteInput, '3x10')
    await waitFor(async () => {
      const items = await sessionsRepo.listSessionItems(db, session.id!)
      expect(items[0].note).toBe('3x10')
    })
  })

  it('toggles completion when clicking the row body', async () => {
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

    const name = await screen.findByText(anyEx!.name)
    await user.click(name)
    expect(await screen.findByText(/已完成 1 \/ 1/)).toBeInTheDocument()

    await user.click(name)
    expect(await screen.findByText(/已完成 0 \/ 1/)).toBeInTheDocument()
  })

  it('shows a date badge when viewing a non-today date', async () => {
    const db = createDb('test-today-view')
    await db.open()

    render(
      <TodayView
        db={db}
        date="2026-07-01"
        onDateChange={() => {}}
        mutatingDisabled={false}
      />,
    )

    expect(await screen.findByText('7月1日')).toBeInTheDocument()
  })

  it('deletes a row optimistically and restores it via 撤销', async () => {
    const user = userEvent.setup()
    const db = createDb('test-today-view')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const anyEx = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, session.id!, [anyEx!.id!])

    render(
      <ErrorProvider>
        <TodayView
          db={db}
          date="2026-07-29"
          onDateChange={() => {}}
          mutatingDisabled={false}
        />
      </ErrorProvider>,
    )

    expect(await screen.findByText(anyEx!.name)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: `删除 ${anyEx!.name}` }))

    expect(await screen.findByText(/已完成 0 \/ 0/)).toBeInTheDocument()
    expect(screen.queryByText(anyEx!.name)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '撤销' }))
    expect(await screen.findByText(anyEx!.name)).toBeInTheDocument()
    expect(await screen.findByText(/已完成 0 \/ 1/)).toBeInTheDocument()
  })

  it('enters select mode, selects a category via 全选, and batch-deletes', async () => {
    const user = userEvent.setup()
    const db = createDb('test-today-view')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')

    const cats = await db.categories.toArray()
    const ankle = cats.find((c) => c.name.includes('脚踝'))!
    const other = cats.find((c) => c.id !== ankle.id)!
    const ankleEx = await db.exercises.where('categoryId').equals(ankle.id!).toArray()
    const otherEx = await db.exercises.where('categoryId').equals(other.id!).first()
    await sessionsRepo.addExercisesToSession(db, session.id!, [
      ankleEx[0].id!,
      ankleEx[1].id!,
      otherEx!.id!,
    ])

    render(
      <TodayView
        db={db}
        date="2026-07-29"
        onDateChange={() => {}}
        mutatingDisabled={false}
      />,
    )

    await screen.findByText(ankleEx[0].name)
    expect(screen.queryByRole('button', { name: '批量删除' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('checkbox', { name: `全选 ${ankle.name}` }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '选择' }))
    await user.click(screen.getByRole('checkbox', { name: `全选 ${ankle.name}` }))
    expect(
      screen.getByRole('checkbox', { name: `选择 ${ankleEx[0].name}` }),
    ).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: `选择 ${ankleEx[1].name}` }),
    ).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: `选择 ${otherEx!.name}` }),
    ).not.toBeChecked()
    expect(
      screen.queryByRole('checkbox', { name: `完成 ${ankleEx[0].name}` }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '批量删除' }))
    await user.click(screen.getByRole('button', { name: '删除' }))

    expect(await screen.findByText(/已完成 0 \/ 1/)).toBeInTheDocument()
    expect(screen.queryByText(ankleEx[0].name)).not.toBeInTheDocument()
    expect(screen.getByText(otherEx!.name)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '选择' })).toBeInTheDocument()
  })
})
