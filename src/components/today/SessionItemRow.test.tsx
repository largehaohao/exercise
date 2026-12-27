import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { SessionItem } from '../../db/types'
import { SessionItemRow } from './SessionItemRow'

const item: SessionItem = {
  id: 1,
  sessionId: 1,
  exerciseId: 1,
  name: '深蹲',
  categoryName: '臀腿',
  groupLabel: '力量',
  completed: false,
  sortOrder: 0,
}

function setup() {
  const onNoteChange = vi.fn()
  const view = render(
    <SessionItemRow
      item={item}
      mutatingDisabled={false}
      selecting={false}
      selected={false}
      onSelectChange={() => {}}
      onToggle={() => {}}
      onNoteChange={onNoteChange}
      onDelete={() => {}}
    />,
  )
  return { onNoteChange, input: screen.getByLabelText('深蹲 备注'), ...view }
}

it('does not save the half-typed pinyin of an unfinished composition', () => {
  vi.useFakeTimers()
  try {
    const { input, onNoteChange } = setup()
    fireEvent.focus(input)
    fireEvent.compositionStart(input)
    fireEvent.change(input, { target: { value: 'zuo' } })
    vi.advanceTimersByTime(5000)
    expect(onNoteChange).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '左腿' } })
    fireEvent.compositionEnd(input)
    vi.advanceTimersByTime(5000)
    expect(onNoteChange.mock.calls).toEqual([['左腿']])
  } finally {
    vi.useRealTimers()
  }
})

it('saves a note still being typed when the row goes away', () => {
  const { input, onNoteChange, unmount } = setup()
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: '3×10' } })
  unmount()
  expect(onNoteChange).toHaveBeenCalledWith('3×10')
})
