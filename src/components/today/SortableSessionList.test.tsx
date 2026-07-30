import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { SessionItem } from '../../db/types'
import { SortableSessionList } from './SortableSessionList'

function item(
  partial: Pick<SessionItem, 'id' | 'name' | 'categoryName' | 'sortOrder'>,
): SessionItem {
  return {
    sessionId: 1,
    exerciseId: partial.id!,
    groupLabel: 'g',
    completed: false,
    ...partial,
  }
}

const noop = () => {}

describe('SortableSessionList', () => {
  it('shows one heading per category and groups interleaved items', () => {
    const items = [
      item({ id: 1, name: '死虫', categoryName: '核心', sortOrder: 0 }),
      item({ id: 2, name: '慢跑', categoryName: '有氧', sortOrder: 1 }),
      item({ id: 3, name: '深蹲', categoryName: '臀腿', sortOrder: 2 }),
      item({
        id: 4,
        name: '平板支撑交替摸肩',
        categoryName: '核心',
        sortOrder: 3,
      }),
    ]

    render(
      <SortableSessionList
        items={items}
        mutatingDisabled={false}
        selecting={false}
        selectedIds={new Set()}
        onToggleSelect={noop}
        onToggleSelectCategory={noop}
        onReorder={noop}
        onToggle={noop}
        onNoteChange={noop}
        onDelete={noop}
      />,
    )

    const headings = screen.getAllByRole('heading', { level: 2 })
    expect(headings.map((h) => h.textContent)).toEqual(['核心', '有氧', '臀腿'])

    const list = document.querySelector('.session-list')!
    const names = [...list.querySelectorAll('.item-name')].map(
      (el) => el.textContent,
    )
    expect(names).toEqual(['死虫', '平板支撑交替摸肩', '慢跑', '深蹲'])
  })
})
