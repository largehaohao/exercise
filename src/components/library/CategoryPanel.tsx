import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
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
import type { TrainingDB } from '../../db/database'
import type { Category } from '../../db/types'
import * as categoriesRepo from '../../db/categoriesRepo'
import { ConfirmDialog } from '../ConfirmDialog'
import { Icon } from '../Icon'
import { useMutation } from '../../lib/errors'
import { isComposing } from '../../lib/keyboard'

function SortableCategoryRow(props: {
  id: number
  selected: boolean
  draggable: boolean
  children: ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: props.id, disabled: !props.draggable })
  const classes = ['library-category-row']
  if (props.selected) classes.push('selected')
  if (isDragging) classes.push('dragging')
  return (
    <li
      ref={setNodeRef}
      className={classes.join(' ')}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      {props.draggable ? (
        <button
          type="button"
          className="drag-handle"
          aria-label="拖拽排序"
          title="拖拽排序"
          {...attributes}
          {...listeners}
          onClick={(event) => event.preventDefault()}
        >
          <Icon name="grip" size={16} />
        </button>
      ) : null}
      {props.children}
    </li>
  )
}

const MENU_ITEM = '[role="menuitem"]:not(:disabled)'

function focusFirstItem(menu: HTMLElement | null) {
  menu?.querySelector<HTMLElement>(MENU_ITEM)?.focus()
}

function moveWithinMenu(event: KeyboardEvent<HTMLElement>) {
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (!step) return
  event.preventDefault()
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(MENU_ITEM)]
  const current = items.indexOf(document.activeElement as HTMLElement)
  items[(current + step + items.length) % items.length]?.focus()
}

export function CategoryPanel(props: {
  db: TrainingDB
  categories: Category[]
  selectedId: number | null
  mutatingDisabled: boolean
  onSelect: (id: number) => void
  onChanged: () => void
}) {
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null)
  const [deleteCount, setDeleteCount] = useState(0)
  const [exerciseCounts, setExerciseCounts] = useState<Map<number, number>>(
    new Map(),
  )
  const [menuId, setMenuId] = useState<number | null>(null)
  const run = useMutation()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )
  /** The new order shown while it is being saved, so a dropped row does not
   *  jump back for a moment. */
  const [optimistic, setOptimistic] = useState<Category[] | null>(null)
  useEffect(() => setOptimistic(null), [props.categories])
  const categories = optimistic ?? props.categories

  async function saveOrder(next: Category[]) {
    setOptimistic(next)
    const res = await run(
      () =>
        categoriesRepo.reorderCategories(
          props.db,
          next.map((category) => category.id!),
        ),
      '调整分类顺序',
    )
    if (res.ok) props.onChanged()
    else setOptimistic(null)
  }

  async function handleDragEnd(event: DragEndEvent) {
    if (props.mutatingDisabled) return
    const { active, over } = event
    if (!over || active.id === over.id) return
    const ids = categories.map((c) => c.id!)
    const oldIndex = ids.indexOf(Number(active.id))
    const newIndex = ids.indexOf(Number(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    await saveOrder(arrayMove(categories, oldIndex, newIndex))
  }

  useEffect(() => {
    if (menuId == null) return
    function dismiss(e: Event) {
      if (
        e.target instanceof Element &&
        e.target.closest('.category-more')
      ) {
        return
      }
      setMenuId(null)
    }
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key !== 'Escape') return
      const trigger = document.querySelector<HTMLElement>(
        '.category-more [aria-expanded="true"]',
      )
      setMenuId(null)
      trigger?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuId])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      // Index keys only: one query, without loading any exercise.
      const keys = await props.db.exercises.orderBy('categoryId').keys()
      const counts = new Map<number, number>()
      for (const key of keys as number[]) {
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      if (!cancelled) setExerciseCounts(counts)
    })().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [props.categories, props.db])

  async function handleAdd() {
    const name = newName.trim()
    if (!name || props.mutatingDisabled) return
    const res = await run(
      () => categoriesRepo.createCategory(props.db, { name }),
      '创建分类',
    )
    if (!res.ok) return
    setNewName('')
    setAdding(false)
    props.onChanged()
  }

  async function handleRename(id: number) {
    const name = renameValue.trim()
    if (!name || props.mutatingDisabled) return
    const res = await run(
      () => categoriesRepo.renameCategory(props.db, id, name),
      '重命名分类',
    )
    if (!res.ok) return
    setRenamingId(null)
    props.onChanged()
  }

  async function requestDelete(cat: Category) {
    const id = cat.id
    if (props.mutatingDisabled || id == null) return
    const counted = await run(
      () => props.db.exercises.where('categoryId').equals(id).count(),
      '删除分类',
    )
    if (!counted.ok) return
    if (counted.value === 0) {
      const res = await run(
        () => categoriesRepo.deleteCategory(props.db, id),
        '删除分类',
      )
      if (!res.ok) return
      props.onChanged()
      return
    }
    setDeleteCount(counted.value)
    setPendingDelete(cat)
  }

  async function confirmDelete() {
    const id = pendingDelete?.id
    if (!id || props.mutatingDisabled) return
    const res = await run(
      () => categoriesRepo.deleteCategory(props.db, id),
      '删除分类',
    )
    if (!res.ok) return
    setPendingDelete(null)
    props.onChanged()
  }

  async function move(index: number, dir: -1 | 1) {
    if (props.mutatingDisabled) return
    const next = index + dir
    if (next < 0 || next >= categories.length) return
    await saveOrder(arrayMove(categories, index, next))
  }

  return (
    <aside className="library-categories">
      <div className="library-panel-header">
        <div>
          <h2>分类</h2>
        </div>
        <button
          type="button"
          className="button-primary"
          disabled={props.mutatingDisabled}
          onClick={() => setAdding(true)}
        >
          添加分类
        </button>
      </div>

      {adding ? (
        <div className="library-inline-form">
          <label>
            分类名称
            <input
              type="text"
              autoFocus
              value={newName}
              disabled={props.mutatingDisabled}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (isComposing(e)) return
                if (e.key === 'Enter' && newName.trim()) {
                  e.preventDefault()
                  void handleAdd()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  setAdding(false)
                }
              }}
            />
          </label>
          <div className="library-inline-actions">
            <button type="button" onClick={() => setAdding(false)}>
              取消
            </button>
            <button
              type="button"
              disabled={props.mutatingDisabled || !newName.trim()}
              onClick={handleAdd}
            >
              保存
            </button>
          </div>
        </div>
      ) : null}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
      <SortableContext
        items={categories.map((c) => c.id!)}
        strategy={verticalListSortingStrategy}
      >
      <ul className="library-category-list">
        {categories.map((cat, index) => (
          <SortableCategoryRow
            key={cat.id}
            id={cat.id!}
            selected={cat.id === props.selectedId}
            draggable={renamingId !== cat.id}
          >
            {renamingId === cat.id ? (
              <div className="library-inline-form">
                <label>
                  分类名称
                  <input
                    type="text"
                    autoFocus
                    value={renameValue}
                    disabled={props.mutatingDisabled}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (isComposing(e)) return
                      if (e.key === 'Enter' && renameValue.trim()) {
                        e.preventDefault()
                        void handleRename(cat.id!)
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        setRenamingId(null)
                      }
                    }}
                  />
                </label>
                <div className="library-inline-actions">
                  <button type="button" onClick={() => setRenamingId(null)}>
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={props.mutatingDisabled || !renameValue.trim()}
                    onClick={() => handleRename(cat.id!)}
                  >
                    保存
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="library-category-select"
                  aria-pressed={cat.id === props.selectedId}
                  onClick={() => props.onSelect(cat.id!)}
                >
                  <span>{[cat.emoji, cat.name].filter(Boolean).join(' ')}</span>
                  <span className="category-select-hint">
                    {exerciseCounts.get(cat.id!) ?? 0} 项
                  </span>
                </button>
                <div className="category-more">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`${cat.name} 更多操作`}
                    aria-expanded={menuId === cat.id}
                    aria-haspopup="menu"
                    title="更多操作"
                    onClick={() =>
                      setMenuId((prev) => (prev === cat.id ? null : cat.id!))
                    }
                  >
                    <Icon name="more" size={16} />
                  </button>
                  {menuId === cat.id ? (
                    <div
                      className="category-menu"
                      role="menu"
                      ref={focusFirstItem}
                      onKeyDown={moveWithinMenu}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={props.mutatingDisabled || index === 0}
                        onClick={() => {
                          setMenuId(null)
                          void move(index, -1)
                        }}
                      >
                        <Icon name="arrowUp" size={14} />
                        上移
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={
                          props.mutatingDisabled ||
                          index === categories.length - 1
                        }
                        onClick={() => {
                          setMenuId(null)
                          void move(index, 1)
                        }}
                      >
                        <Icon name="arrowDown" size={14} />
                        下移
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={props.mutatingDisabled}
                        onClick={() => {
                          setMenuId(null)
                          setRenamingId(cat.id!)
                          setRenameValue(cat.name)
                        }}
                      >
                        <Icon name="pencil" size={14} />
                        重命名
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="danger"
                        disabled={props.mutatingDisabled}
                        onClick={() => {
                          setMenuId(null)
                          void requestDelete(cat)
                        }}
                      >
                        <Icon name="trash" size={14} />
                        删除
                      </button>
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </SortableCategoryRow>
        ))}
      </ul>
      </SortableContext>
      </DndContext>

      <ConfirmDialog
        open={pendingDelete != null}
        title="删除分类"
        message={`「${pendingDelete?.name ?? ''}」下的 ${deleteCount} 个动作会一起删除，不可恢复。已有的训练记录会保留。`}
        confirmLabel="删除"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </aside>
  )
}
