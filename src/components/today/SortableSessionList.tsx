import type { ReactNode } from 'react'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { SessionItem } from '../../db/types'
import { SessionItemRow } from './SessionItemRow'

function SortableRow(props: {
  item: SessionItem
  mutatingDisabled: boolean
  onToggle: (completed: boolean) => void
  onNoteChange: (note: string) => void
  onDelete: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: props.item.id! })

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      <SessionItemRow
        item={props.item}
        mutatingDisabled={props.mutatingDisabled}
        onToggle={props.onToggle}
        onNoteChange={props.onNoteChange}
        onDelete={props.onDelete}
        dragHandleProps={{ ...attributes, ...listeners }}
      />
    </div>
  )
}

export function SortableSessionList(props: {
  items: SessionItem[]
  mutatingDisabled: boolean
  onReorder: (orderedIds: number[]) => void
  onToggle: (item: SessionItem, completed: boolean) => void
  onNoteChange: (item: SessionItem, note: string) => void
  onDelete: (item: SessionItem) => void
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  )

  const ids = props.items.map((i) => i.id!)

  function handleDragEnd(event: DragEndEvent) {
    if (props.mutatingDisabled) return
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = ids.indexOf(Number(active.id))
    const newIndex = ids.indexOf(Number(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    const next = arrayMove(ids, oldIndex, newIndex)
    props.onReorder(next)
  }

  // Render flat sortOrder with category headers when categoryName changes
  const rows: ReactNode[] = []
  let lastCategory: string | null = null
  for (const item of props.items) {
    if (item.categoryName !== lastCategory) {
      lastCategory = item.categoryName
      rows.push(
        <h2 key={`cat-${item.categoryName}-${item.id}`} className="category-heading">
          {item.categoryName}
        </h2>,
      )
    }
    rows.push(
      <SortableRow
        key={item.id}
        item={item}
        mutatingDisabled={props.mutatingDisabled}
        onToggle={(completed) => props.onToggle(item, completed)}
        onNoteChange={(note) => props.onNoteChange(item, note)}
        onDelete={() => props.onDelete(item)}
      />,
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="session-list sortable">{rows}</div>
      </SortableContext>
    </DndContext>
  )
}
