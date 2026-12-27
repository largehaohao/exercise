import { useEffect, useMemo, useState } from 'react'
import type { TrainingDB } from '../../db/database'
import type { Category, Exercise } from '../../db/types'
import * as categoriesRepo from '../../db/categoriesRepo'
import * as sessionsRepo from '../../db/sessionsRepo'
import { useMutation } from '../../lib/errors'
import { useModal } from '../../lib/useModal'
import { ModalPortal } from '../ModalPortal'
import { SearchField } from '../SearchField'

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
  const [search, setSearch] = useState('')
  const [allExercises, setAllExercises] = useState<Exercise[]>([])
  const [globalSearch, setGlobalSearch] = useState('')
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const run = useMutation()
  const modalRef = useModal(props.open, props.onClose)

  useEffect(() => {
    if (!props.open) return
    // Reset before loading, not after: the search box is focused at once, and
    // clearing it when the data arrives would drop what was already typed.
    setSelectedCategoryId(null)
    setExercises([])
    setSelected(new Set())
    setSearch('')
    setGlobalSearch('')
    let cancelled = false
    // All exercises are held so the category step can search across every
    // category without a round-trip per keystroke.
    Promise.all([
      categoriesRepo.listCategories(props.db),
      props.db.exercises.toArray(),
    ])
      .then(([cats, all]) => {
        if (cancelled) return
        setCategories(cats)
        setAllExercises(all)
        setLoadState('ready')
      })
      .catch(() => {
        if (!cancelled) setLoadState('failed')
      })
    return () => {
      cancelled = true
    }
  }, [props.open, props.db])

  useEffect(() => {
    if (selectedCategoryId == null) return
    // Selections deliberately survive navigating between the category and
    // search steps — clearing them here would silently drop picks made
    // from cross-category search results.
    setSearch('')
    setExercises(
      allExercises
        .filter((exercise) => exercise.categoryId === selectedCategoryId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    )
  }, [selectedCategoryId, allExercises])

  const existing = useMemo(
    () => new Set(props.existingExerciseIds),
    [props.existingExerciseIds],
  )

  const counts = useMemo(() => {
    const map = new Map<number, number>()
    for (const exercise of allExercises) {
      map.set(exercise.categoryId, (map.get(exercise.categoryId) ?? 0) + 1)
    }
    return map
  }, [allExercises])

  const query = search.trim().toLocaleLowerCase('zh-CN')
  const visible = useMemo(
    () =>
      query
        ? exercises.filter((ex) =>
            ex.name.toLocaleLowerCase('zh-CN').includes(query),
          )
        : exercises,
    [exercises, query],
  )

  // Category step: searching matches across every category, so a known
  // exercise name can be added without first guessing which category holds it.
  const globalQuery = globalSearch.trim().toLocaleLowerCase('zh-CN')
  const categoryNames = useMemo(
    () => new Map(categories.map((c) => [c.id!, c.name])),
    [categories],
  )
  const globalMatches = useMemo(
    () =>
      globalQuery
        ? allExercises
            .filter((ex) =>
              ex.name.toLocaleLowerCase('zh-CN').includes(globalQuery),
            )
            .slice(0, 50)
        : [],
    [allExercises, globalQuery],
  )

  const groups = useMemo(() => {
    const map = new Map<string, Exercise[]>()
    for (const ex of visible) {
      const list = map.get(ex.groupLabel)
      if (list) list.push(ex)
      else map.set(ex.groupLabel, [ex])
    }
    return map
  }, [visible])

  // Select-all applies to what is currently visible, so it stays truthful
  // while a search filter is narrowing the list.
  const selectableIds = useMemo(
    () => visible.filter((ex) => !existing.has(ex.id!)).map((ex) => ex.id!),
    [visible, existing],
  )

  const allSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selected.has(id))
  const someSelected = selectableIds.some((id) => selected.has(id))

  const selectedByCategory = useMemo(() => {
    const map = new Map<number, number>()
    for (const ex of allExercises) {
      if (ex.id != null && selected.has(ex.id)) {
        map.set(ex.categoryId, (map.get(ex.categoryId) ?? 0) + 1)
      }
    }
    return map
  }, [allExercises, selected])

  if (!props.open) return null

  const activeCategory =
    categories.find((c) => c.id === selectedCategoryId) ?? null

  async function handleConfirm() {
    if (props.mutatingDisabled || selected.size === 0) return
    const res = await run(
      () =>
        sessionsRepo.addExercisesToSession(props.db, props.sessionId, [
          ...selected,
        ]),
      '添加动作',
      ({ added }) =>
        added > 0 ? `已添加 ${added} 个动作` : '所选动作都已在清单中',
    )
    if (!res.ok) return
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
    setSelected((prev) => {
      if (allSelected) {
        const next = new Set(prev)
        for (const id of selectableIds) next.delete(id)
        return next
      }
      return new Set([...prev, ...selectableIds])
    })
  }

  function toggleGroup(groupExercises: Exercise[]) {
    if (props.mutatingDisabled) return
    const ids = groupExercises
      .filter((ex) => !existing.has(ex.id!))
      .map((ex) => ex.id!)
    if (ids.length === 0) return
    setSelected((prev) => {
      const everySelected = ids.every((id) => prev.has(id))
      const next = new Set(prev)
      for (const id of ids) {
        if (everySelected) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  return (
    <ModalPortal>
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onClose()
      }}
    >
      <div
        ref={modalRef}
        className="modal modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-modal-title"
        aria-describedby="add-modal-description"
        tabIndex={-1}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && selected.size > 0 && !props.mutatingDisabled) {
            e.preventDefault()
            void handleConfirm()
          }
        }}
      >
        <div className="modal-header">
          <h2 id="add-modal-title">从库添加</h2>
          {activeCategory ? (
            <p id="add-modal-description" className="modal-subtitle">
              {[activeCategory.emoji, activeCategory.name]
                .filter(Boolean)
                .join(' ')}
            </p>
          ) : (
            <p id="add-modal-description" className="modal-subtitle">
              选择一个分类，或直接搜索动作
            </p>
          )}
        </div>

        <div className="modal-body">
          {selectedCategoryId == null ? (
            <>
              <SearchField
                className="exercise-pick-search category-pick-search"
                value={globalSearch}
                placeholder="搜索全部动作"
                label="搜索全部动作"
                autoFocus
                onChange={setGlobalSearch}
              />
              {globalQuery ? (
                globalMatches.length === 0 ? (
                  <p className="pick-empty">没有匹配的动作</p>
                ) : (
                  <ul className="global-pick-list">
                    {globalMatches.map((ex) => {
                      const already = existing.has(ex.id!)
                      return (
                        <li key={ex.id}>
                          <label>
                            <input
                              type="checkbox"
                              checked={already || selected.has(ex.id!)}
                              disabled={already || props.mutatingDisabled}
                              onChange={() => toggle(ex.id!)}
                              aria-label={
                                already ? `${ex.name} 已添加` : ex.name
                              }
                            />
                            <span className="global-pick-name">{ex.name}</span>
                            <span className="global-pick-category">
                              {categoryNames.get(ex.categoryId) ?? ''}
                            </span>
                            {already ? (
                              <span className="already-added">已添加</span>
                            ) : null}
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                )
              ) : loadState === 'failed' ? (
                <p className="pick-empty" role="alert">
                  动作库读取失败，请关闭后重试
                </p>
              ) : loadState === 'ready' && categories.length === 0 ? (
                <p className="pick-empty">
                  动作库还是空的，先到「动作库」添加分类和动作
                </p>
              ) : (
                <ul className="category-pick-list">
                  {categories.map((c) => {
                    const picked = selectedByCategory.get(c.id!) ?? 0
                    return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedCategoryId(c.id!)}
                      >
                        <span>
                          {[c.emoji, c.name].filter(Boolean).join(' ')}
                        </span>
                        <span className="category-pick-meta">
                          {picked > 0 ? (
                            <span className="category-pick-selected">已选 {picked}</span>
                          ) : null}
                          <span className="category-pick-count">
                            {counts.get(c.id!) ?? 0} 项
                          </span>
                        </span>
                      </button>
                    </li>
                    )
                  })}
                </ul>
              )}
            </>
          ) : (
            <div className="exercise-pick">
              <div className="exercise-pick-toolbar">
                <button
                  type="button"
                  className="linkish"
                  onClick={() => setSelectedCategoryId(null)}
                >
                  ← 返回分类
                </button>
                <SearchField
                  className="exercise-pick-search"
                  value={search}
                  placeholder="搜索动作"
                  label="搜索动作"
                  autoFocus
                  onChange={setSearch}
                />
              </div>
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
              {visible.length === 0 ? (
                <p className="pick-empty">
                  {query ? '没有匹配的动作' : '这个分类还没有动作'}
                </p>
              ) : (
                [...groups.entries()].map(([groupLabel, groupExercises]) => {
                  const groupSelectable = groupExercises.filter((ex) => !existing.has(ex.id!))
                  const groupAllSelected =
                    groupSelectable.length > 0 &&
                    groupSelectable.every((ex) => selected.has(ex.id!))
                  return (
                  <section key={groupLabel} className="pick-group">
                    <div className="pick-group-head">
                      <h3>{groupLabel}</h3>
                      {groupSelectable.length > 0 ? (
                        <button
                          type="button"
                          className="pick-group-toggle"
                          disabled={props.mutatingDisabled}
                          onClick={() => toggleGroup(groupExercises)}
                        >
                          {groupAllSelected ? '取消本组' : '本组全选'}
                        </button>
                      ) : null}
                    </div>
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
                                aria-label={
                                  already ? `${ex.name} 已添加` : ex.name
                                }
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
                  )
                })
              )}
            </div>
          )}
        </div>

        <div className="modal-actions">
          {selected.size > 0 ? (
            <span className="modal-actions-status">
              已选 {selected.size} 项
            </span>
          ) : null}
          <button type="button" onClick={props.onClose}>
            取消
          </button>
          {/* Also shown on the category step, where cross-category search
              results can be selected without drilling into a category. */}
          {selectedCategoryId != null || selected.size > 0 ? (
            <button
              type="button"
              className="button-primary"
              disabled={props.mutatingDisabled || selected.size === 0}
              onClick={handleConfirm}
            >
              确认添加
            </button>
          ) : null}
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
