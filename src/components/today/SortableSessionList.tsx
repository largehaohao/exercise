import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { SessionItem } from '../../db/types'
import { SessionItemRow } from './SessionItemRow'

function SortableRow(props: {
  item: SessionItem
  mutatingDisabled: boolean
  selecting: boolean
  selected: boolean
  onSelectChange: (selected: boolean) => void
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
        selecting={props.selecting}
        selected={props.selected}
        onSelectChange={props.onSelectChange}
        onToggle={props.onToggle}
        onNoteChange={props.onNoteChange}
        onDelete={props.onDelete}
        dragHandleProps={
          props.selecting ? undefined : { ...attributes, ...listeners }
        }
      />
    </div>
  )
}

export function SortableSessionList(props: {
  items: SessionItem[]
  mutatingDisabled: boolean
  selecting: boolean
  selectedIds: Set<number>
  onToggleSelect: (itemId: number, selected: boolean) => void
  onToggleSelectCategory: (categoryName: string, selected: boolean) => void
  onReorder: (orderedIds: number[]) => void
  onToggle: (item: SessionItem, completed: boolean) => void
  onNoteChange: (item: SessionItem, note: string) => void
  onDelete: (item: SessionItem) => void
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Lets the drag handle be operated with Space/Enter + arrow keys.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  // Group by categoryName (first-appearance order); within category keep sortOrder.
  // Avoids duplicate headers when same-category items are non-contiguous in sortOrder.
  const byCategory = new Map<string, SessionItem[]>()
  for (const item of props.items) {
    const list = byCategory.get(item.categoryName)
    if (list) list.push(item)
    else byCategory.set(item.categoryName, [item])
  }
  // Cluster by groupLabel inside each category the same way, so each group
  // heading is emitted once even when its items are non-contiguous.
  function clusterByGroup(items: SessionItem[]): SessionItem[] {
    const byGroup = new Map<string, SessionItem[]>()
    for (const item of items) {
      const list = byGroup.get(item.groupLabel)
      if (list) list.push(item)
      else byGroup.set(item.groupLabel, [item])
    }
    return Array.from(byGroup.values()).flat()
  }
  const clustered = Array.from(byCategory.values())
    .map(clusterByGroup)
    .flat()
  const [optimistic, setOptimistic] = useState<SessionItem[] | null>(null)
  useEffect(() => {
    setOptimistic(null)
  }, [props.items])
  const displayItems = optimistic ?? clustered
  const ids = displayItems.map((i) => i.id!)

  function handleDragEnd(event: DragEndEvent) {
    if (props.mutatingDisabled) return
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = ids.indexOf(Number(active.id))
    const newIndex = ids.indexOf(Number(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    const nextIds = arrayMove(ids, oldIndex, newIndex)
    const byId = new Map(displayItems.map((item) => [item.id!, item]))
    setOptimistic(nextIds.map((id) => byId.get(id)!).filter(Boolean))
    props.onReorder(nextIds)
  }

  const rows: ReactNode[] = []
  let lastCategory: string | null = null
  let lastGroup: string | null = null
  for (const item of displayItems) {
    if (item.categoryName !== lastCategory) {
      lastCategory = item.categoryName
      lastGroup = null
      const catItems = byCategory.get(item.categoryName) ?? []
      const catIds = catItems.map((i) => i.id!)
      const allSelected =
        catIds.length > 0 && catIds.every((id) => props.selectedIds.has(id))
      const someSelected = catIds.some((id) => props.selectedIds.has(id))
      rows.push(
        <div
          key={`cat-${item.categoryName}`}
          className="category-heading"
        >
          {props.selecting ? (
            <label className="category-select-all">
              <input
                type="checkbox"
                checked={allSelected}
                disabled={props.mutatingDisabled || catIds.length === 0}
                ref={(el) => {
                  if (el) el.indeterminate = someSelected && !allSelected
                }}
                onChange={(e) =>
                  props.onToggleSelectCategory(
                    item.categoryName,
                    e.target.checked,
                  )
                }
                aria-label={`全选 ${item.categoryName}`}
              />
              <span>全选</span>
            </label>
          ) : null}
          <h2>{item.categoryName}</h2>
        </div>,
      )
    }
    if (item.groupLabel && item.groupLabel !== lastGroup) {
      lastGroup = item.groupLabel
      rows.push(
        <p
          key={`grp-${item.categoryName}-${item.groupLabel}`}
          className="group-heading"
        >
          {item.groupLabel}
        </p>,
      )
    }
    rows.push(
      <SortableRow
        key={item.id}
        item={item}
        mutatingDisabled={props.mutatingDisabled}
        selecting={props.selecting}
        selected={props.selectedIds.has(item.id!)}
        onSelectChange={(selected) =>
          props.onToggleSelect(item.id!, selected)
        }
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
        <div
          className={
            props.selecting
              ? 'session-list sortable selecting'
              : 'session-list sortable'
          }
        >
          {rows}
        </div>
      </SortableContext>
    </DndContext>
  )
}
