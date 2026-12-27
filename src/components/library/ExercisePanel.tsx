import { useEffect, useMemo, useState } from 'react'
import type { TrainingDB } from '../../db/database'
import type { Exercise } from '../../db/types'
import * as exercisesRepo from '../../db/exercisesRepo'
import * as sessionsRepo from '../../db/sessionsRepo'
import { todayYmd } from '../../lib/dates'
import { isComposing } from '../../lib/keyboard'
import { ConfirmDialog } from '../ConfirmDialog'
import { Icon } from '../Icon'
import { ExerciseHistoryModal } from '../today/ExerciseHistoryModal'
import { SearchField } from '../SearchField'
import { useMutation } from '../../lib/errors'

/** Enter on a button must press that button, not submit the form around it. */
const isTextField = (target: EventTarget) => target instanceof HTMLInputElement

export function ExercisePanel(props: {
  db: TrainingDB
  categoryId: number | null
  categoryName: string | null
  exercises: Exercise[]
  mutatingDisabled: boolean
  dataEpoch?: number
  onChanged: () => void
}) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [groupLabel, setGroupLabel] = useState('')
  const [note, setNote] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editGroup, setEditGroup] = useState('')
  const [editNote, setEditNote] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Exercise | null>(null)
  const [search, setSearch] = useState('')
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL')
  const [addedTodayIds, setAddedTodayIds] = useState<Set<number>>(new Set())
  const [historyTarget, setHistoryTarget] = useState<{ id: number; name: string } | null>(null)
  const run = useMutation()

  // A filter carried over from the previous category would hide everything in
  // the new one for no visible reason.
  useEffect(() => {
    setSearch('')
    setSelectedGroup('ALL')
    setEditingId(null)
  }, [props.categoryId])

  // What is already on today's list comes from the day itself, so the buttons
  // stay right after a reload, a sync, or removing an item over there.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const session = await props.db.sessions
        .where('date')
        .equals(todayYmd())
        .first()
      const items = session
        ? await sessionsRepo.listSessionItems(props.db, session.id!)
        : []
      if (cancelled) return
      setAddedTodayIds(new Set(items.flatMap((item) => item.exerciseId ?? [])))
    })().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [props.db, props.dataEpoch])

  const existingGroups = useMemo(
    () =>
      [...new Set(props.exercises.map((ex) => ex.groupLabel).filter(Boolean))],
    [props.exercises],
  )

  // Renaming or deleting the last exercise of a group removes its pill; the
  // filter must not keep pointing at it.
  const activeGroup = existingGroups.includes(selectedGroup) ? selectedGroup : 'ALL'

  const query = search.trim().toLocaleLowerCase('zh-CN')
  const visible = useMemo(() => {
    const byGroup =
      activeGroup === 'ALL'
        ? props.exercises
        : props.exercises.filter((ex) => ex.groupLabel === activeGroup)
    return query
      ? byGroup.filter(
          (ex) =>
            ex.name.toLocaleLowerCase('zh-CN').includes(query) ||
            ex.groupLabel.toLocaleLowerCase('zh-CN').includes(query),
        )
      : byGroup
  }, [props.exercises, query, activeGroup])

  const groups = useMemo(() => {
    const map = new Map<string, Exercise[]>()
    for (const ex of visible) {
      const list = map.get(ex.groupLabel)
      if (list) list.push(ex)
      else map.set(ex.groupLabel, [ex])
    }
    return map
  }, [visible])

  function resetAddForm() {
    setName('')
    setGroupLabel('')
    setNote('')
    setAdding(false)
  }

  async function handleSaveNew() {
    const categoryId = props.categoryId
    if (
      categoryId == null ||
      props.mutatingDisabled ||
      !name.trim() ||
      !groupLabel.trim()
    ) {
      return
    }
    const res = await run(
      () =>
        exercisesRepo.createExercise(props.db, {
          categoryId,
          name: name.trim(),
          groupLabel: groupLabel.trim(),
          note: note.trim() || undefined,
        }),
      '创建动作',
    )
    if (!res.ok) return
    resetAddForm()
    props.onChanged()
  }

  async function handleSaveEdit() {
    if (editingId == null || props.mutatingDisabled || !editName.trim() || !editGroup.trim()) {
      return
    }
    const res = await run(
      () =>
        exercisesRepo.updateExercise(props.db, editingId, {
          name: editName.trim(),
          groupLabel: editGroup.trim(),
          note: editNote.trim() || undefined,
        }),
      '保存动作',
    )
    if (!res.ok) return
    setEditingId(null)
    props.onChanged()
  }

  async function handleQuickAddToToday(exerciseId: number) {
    if (props.mutatingDisabled) return
    const res = await run(async () => {
      const session = await sessionsRepo.getOrCreateSession(props.db, todayYmd())
      return sessionsRepo.addExercisesToSession(props.db, session.id!, [exerciseId])
    }, '加入今日训练')
    if (!res.ok) return
    setAddedTodayIds((prev) => new Set(prev).add(exerciseId))
  }

  async function handleQuickAddGroupToToday(groupExercises: Exercise[]) {
    if (props.mutatingDisabled) return
    const ids = groupExercises.map((ex) => ex.id!).filter((id) => id != null)
    if (ids.length === 0) return
    const res = await run(async () => {
      const session = await sessionsRepo.getOrCreateSession(props.db, todayYmd())
      return sessionsRepo.addExercisesToSession(props.db, session.id!, ids)
    }, '整组加入今日训练')
    if (!res.ok) return
    setAddedTodayIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) next.add(id)
      return next
    })
  }

  async function confirmDelete() {
    const id = pendingDelete?.id
    if (id == null || props.mutatingDisabled) return
    const res = await run(
      () => exercisesRepo.deleteExercise(props.db, id),
      '删除动作',
    )
    if (!res.ok) return
    setPendingDelete(null)
    props.onChanged()
  }

  if (props.categoryId == null) {
    return (
      <section className="library-exercises">
        <p className="library-hint">选择一个分类查看动作，或先添加分类</p>
      </section>
    )
  }

  const datalistId = `group-suggestions-${props.categoryId}`

  return (
    <section className="library-exercises">
      <div className="library-panel-header">
        <div>
          <h2>{props.categoryName}</h2>
        </div>
        <button
          type="button"
          className="button-primary"
          disabled={props.mutatingDisabled}
          onClick={() => setAdding(true)}
        >
          添加动作
        </button>
      </div>

      <datalist id={datalistId}>
        {existingGroups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>

      {/* Scanning a category of 15-20 exercises by eye was the only way to
          find one; the add-to-session picker already had search, the library
          itself did not. */}
      {props.exercises.length > 0 ? (
        <SearchField
          className="exercise-pick-search library-search"
          value={search}
          placeholder={`在 ${props.categoryName ?? ''} 中搜索`}
          label="搜索动作"
          onChange={setSearch}
        />
      ) : null}

      {existingGroups.length >= 2 ? (
        <div className="library-group-pills" role="group" aria-label="按分组筛选">
          <button
            type="button"
            className={activeGroup === 'ALL' ? 'filter-pill is-active' : 'filter-pill'}
            aria-pressed={activeGroup === 'ALL'}
            onClick={() => setSelectedGroup('ALL')}
          >
            全部
          </button>
          {existingGroups.map((g) => (
            <button
              key={g}
              type="button"
              className={activeGroup === g ? 'filter-pill is-active' : 'filter-pill'}
              aria-pressed={activeGroup === g}
              onClick={() => setSelectedGroup(g)}
            >
              {g}
            </button>
          ))}
        </div>
      ) : null}

      {adding ? (
        <div
          className="library-inline-form"
          onKeyDown={(e) => {
            if (isComposing(e)) return
            if (e.key === 'Escape') {
              e.preventDefault()
              resetAddForm()
            } else if (e.key === 'Enter' && isTextField(e.target) && name.trim() && groupLabel.trim()) {
              e.preventDefault()
              void handleSaveNew()
            }
          }}
        >
          <label>
            动作名称
            <input
              type="text"
              autoFocus
              value={name}
              disabled={props.mutatingDisabled}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            分组
            <input
              type="text"
              list={datalistId}
              value={groupLabel}
              disabled={props.mutatingDisabled}
              onChange={(e) => setGroupLabel(e.target.value)}
            />
          </label>
          <label>
            备注
            <input
              type="text"
              value={note}
              disabled={props.mutatingDisabled}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="library-inline-actions">
            <button type="button" onClick={resetAddForm}>
              取消
            </button>
            <button
              type="button"
              disabled={
                props.mutatingDisabled || !name.trim() || !groupLabel.trim()
              }
              className="button-primary"
              onClick={handleSaveNew}
            >
              保存
            </button>
          </div>
        </div>
      ) : null}

      {props.exercises.length === 0 && !adding ? (
        <div className="library-empty">
          <p>该分类还没有动作</p>
          <button
            type="button"
            disabled={props.mutatingDisabled}
            onClick={() => setAdding(true)}
          >
            添加动作
          </button>
        </div>
      ) : visible.length === 0 && !adding ? (
        <p className="pick-empty">没有匹配「{search.trim()}」的动作</p>
      ) : (
        [...groups.entries()].map(([label, list]) => {
          const sortedList = [...list].sort((a, b) =>
            a.name.localeCompare(b.name, 'zh-CN'),
          )
          return (
            <section key={label} className="pick-group">
              <div className="pick-group-head">
                <div className="pick-group-title-wrap">
                  <h3>{label}</h3>
                  <span className="exercise-group-count">{list.length} 项</span>
                </div>
                <button
                  type="button"
                  className="pick-group-toggle"
                  disabled={props.mutatingDisabled || sortedList.every((ex) => ex.id != null && addedTodayIds.has(ex.id))}
                  onClick={() => void handleQuickAddGroupToToday(sortedList)}
                >
                  {sortedList.every((ex) => ex.id != null && addedTodayIds.has(ex.id)) ? '本组已加' : '+ 整组加今日'}
                </button>
              </div>
              <ul className="library-exercise-list">
                {sortedList.map((ex) => {
                  const addedToday = ex.id != null && addedTodayIds.has(ex.id)
                  return (
                    <li key={ex.id}>
                      {editingId === ex.id ? (
                        <div
                          className="library-inline-form"
                          onKeyDown={(e) => {
                            if (isComposing(e)) return
                            if (e.key === 'Escape') {
                              e.preventDefault()
                              setEditingId(null)
                            } else if (e.key === 'Enter' && isTextField(e.target) && editName.trim() && editGroup.trim()) {
                              e.preventDefault()
                              void handleSaveEdit()
                            }
                          }}
                        >
                          <label>
                            动作名称
                            <input
                              type="text"
                              autoFocus
                              value={editName}
                              disabled={props.mutatingDisabled}
                              onChange={(e) => setEditName(e.target.value)}
                            />
                          </label>
                          <label>
                            分组
                            <input
                              type="text"
                              list={datalistId}
                              value={editGroup}
                              disabled={props.mutatingDisabled}
                              onChange={(e) => setEditGroup(e.target.value)}
                            />
                          </label>
                          <label>
                            备注
                            <input
                              type="text"
                              value={editNote}
                              disabled={props.mutatingDisabled}
                              onChange={(e) => setEditNote(e.target.value)}
                            />
                          </label>
                          <div className="library-inline-actions">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              disabled={
                                props.mutatingDisabled ||
                                !editName.trim() ||
                                !editGroup.trim()
                              }
                              className="button-primary"
                              onClick={handleSaveEdit}
                            >
                              保存
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="library-exercise-row">
                          <span className="item-name">{ex.name}</span>
                          {ex.note ? (
                            <span className="library-exercise-note">{ex.note}</span>
                          ) : null}
                          <div className="library-row-actions">
                            <button
                              type="button"
                              className={`quick-today-btn${addedToday ? ' is-added' : ''}`}
                              disabled={props.mutatingDisabled || addedToday}
                              onClick={() => void handleQuickAddToToday(ex.id!)}
                              aria-label={`将 ${ex.name} 加入今日训练`}
                            >
                              {addedToday ? '已加今日' : '+ 今日'}
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() =>
                                setHistoryTarget({ id: ex.id!, name: ex.name })
                              }
                              aria-label={`查看 ${ex.name} 历史轨迹`}
                              title="训练轨迹"
                            >
                              <Icon name="clock" size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              disabled={props.mutatingDisabled}
                              onClick={() => {
                                setEditingId(ex.id!)
                                setEditName(ex.name)
                                setEditGroup(ex.groupLabel)
                                setEditNote(ex.note ?? '')
                              }}
                              aria-label={`编辑 ${ex.name}`}
                              title="编辑"
                            >
                              <Icon name="pencil" size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-button icon-button-danger"
                              disabled={props.mutatingDisabled}
                              onClick={() => setPendingDelete(ex)}
                              aria-label={`删除 ${ex.name}`}
                              title="删除"
                            >
                              <Icon name="trash" size={15} />
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })
      )}

      <ConfirmDialog
        open={pendingDelete != null}
        title="删除动作"
        message={`从动作库删除「${pendingDelete?.name ?? ''}」？已有的训练记录会保留。`}
        confirmLabel="删除"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
      <ExerciseHistoryModal
        db={props.db}
        exerciseId={historyTarget?.id ?? null}
        exerciseName={historyTarget?.name ?? null}
        onClose={() => setHistoryTarget(null)}
      />
    </section>
  )
}
