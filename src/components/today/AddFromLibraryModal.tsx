import { useEffect, useMemo, useState } from 'react'
import type { TrainingDB } from '../../db/database'
import type { Category, Exercise } from '../../db/types'
import * as categoriesRepo from '../../db/categoriesRepo'
import * as exercisesRepo from '../../db/exercisesRepo'
import * as sessionsRepo from '../../db/sessionsRepo'

export function AddFromLibraryModal(props: {
  open: boolean
  onClose: () => void
  onAdded: () => void
  db: TrainingDB
  sessionId: number
  existingExerciseIds: number[]
  mutatingDisabled: boolean
}) {
  const [categories, setCategories] = useState<Category[]>([])
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null)
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())

  useEffect(() => {
    if (!props.open) return
    let cancelled = false
    ;(async () => {
      const cats = await categoriesRepo.listCategories(props.db)
      if (!cancelled) {
        setCategories(cats)
        setSelectedCategoryId(null)
        setExercises([])
        setSelected(new Set())
      }
    })()
    return () => {
      cancelled = true
    }
  }, [props.open, props.db])

  useEffect(() => {
    if (selectedCategoryId == null) return
    let cancelled = false
    ;(async () => {
      const list = await exercisesRepo.listExercisesByCategory(
        props.db,
        selectedCategoryId,
      )
      if (!cancelled) {
        setExercises(list)
        setSelected(new Set())
      }
    })()
    return () => {
      cancelled = true
    }
  }, [selectedCategoryId, props.db])

  const existing = useMemo(
    () => new Set(props.existingExerciseIds),
    [props.existingExerciseIds],
  )

  const groups = useMemo(() => {
    const map = new Map<string, Exercise[]>()
    for (const ex of exercises) {
      const list = map.get(ex.groupLabel)
      if (list) list.push(ex)
      else map.set(ex.groupLabel, [ex])
    }
    return map
  }, [exercises])

  const selectableIds = useMemo(
    () => exercises.filter((ex) => !existing.has(ex.id!)).map((ex) => ex.id!),
    [exercises, existing],
  )

  const allSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selected.has(id))
  const someSelected = selectableIds.some((id) => selected.has(id))

  if (!props.open) return null

  async function handleConfirm() {
    if (props.mutatingDisabled || selected.size === 0) return
    await sessionsRepo.addExercisesToSession(props.db, props.sessionId, [
      ...selected,
    ])
    props.onAdded()
    props.onClose()
  }

  function toggle(id: number) {
    if (existing.has(id) || props.mutatingDisabled) return
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll() {
    if (props.mutatingDisabled || selectableIds.length === 0) return
    setSelected(allSelected ? new Set() : new Set(selectableIds))
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal modal-wide" role="dialog" aria-labelledby="add-modal-title">
        <h2 id="add-modal-title">从库添加</h2>

        {selectedCategoryId == null ? (
          <ul className="category-pick-list">
            {categories.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId(c.id!)}
                >
                  {[c.emoji, c.name].filter(Boolean).join(' ')}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="exercise-pick">
            <button
              type="button"
              className="linkish"
              onClick={() => setSelectedCategoryId(null)}
            >
              ← 返回分类
            </button>
            <label className="select-all">
              <input
                type="checkbox"
                checked={allSelected}
                disabled={
                  props.mutatingDisabled || selectableIds.length === 0
                }
                ref={(el) => {
                  if (el) el.indeterminate = someSelected && !allSelected
                }}
                onChange={toggleSelectAll}
                aria-label="全选"
              />
              <span>全选</span>
            </label>
            {[...groups.entries()].map(([groupLabel, groupExercises]) => (
              <section key={groupLabel} className="pick-group">
                <h3>{groupLabel}</h3>
                <ul>
                  {groupExercises.map((ex) => {
                    const already = existing.has(ex.id!)
                    return (
                      <li key={ex.id}>
                        <label>
                          <input
                            type="checkbox"
                            checked={already || selected.has(ex.id!)}
                            disabled={already || props.mutatingDisabled}
                            onChange={() => toggle(ex.id!)}
                            aria-label={already ? `${ex.name} 已添加` : ex.name}
                          />
                          <span>{ex.name}</span>
                          {already ? (
                            <span className="already-added">已添加</span>
                          ) : null}
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" onClick={props.onClose}>
            取消
          </button>
          <button
            type="button"
            disabled={
              props.mutatingDisabled ||
              selected.size === 0 ||
              selectedCategoryId == null
            }
            onClick={handleConfirm}
          >
            确认添加
          </button>
        </div>
      </div>
    </div>
  )
}
