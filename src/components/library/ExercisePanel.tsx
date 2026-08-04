import { useEffect, useMemo, useState } from 'react'
import type { TrainingDB } from '../../db/database'
import type { Exercise } from '../../db/types'
import * as exercisesRepo from '../../db/exercisesRepo'
import { ConfirmDialog } from '../ConfirmDialog'
import { Icon } from '../Icon'
import { useMutation } from '../../lib/errors'

export function ExercisePanel(props: {
  db: TrainingDB
  categoryId: number | null
  categoryName: string | null
  exercises: Exercise[]
  mutatingDisabled: boolean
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
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const run = useMutation()

  // A filter carried over from the previous category would hide everything in
  // the new one for no visible reason.
  useEffect(() => {
    setSearch('')
  }, [props.categoryId])

  const query = search.trim().toLocaleLowerCase('zh-CN')
  const visible = useMemo(
    () =>
      query
        ? props.exercises.filter(
            (ex) =>
              ex.name.toLocaleLowerCase('zh-CN').includes(query) ||
              ex.groupLabel.toLocaleLowerCase('zh-CN').includes(query),
          )
        : props.exercises,
    [props.exercises, query],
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

  async function confirmDelete() {
    if (pendingDeleteId == null || props.mutatingDisabled) return
    const res = await run(
      () => exercisesRepo.deleteExercise(props.db, pendingDeleteId),
      '删除动作',
    )
    if (!res.ok) return
    setPendingDeleteId(null)
    props.onChanged()
  }

  if (props.categoryId == null) {
    return (
      <section className="library-exercises">
        <p className="library-hint">选择左侧分类以查看动作</p>
      </section>
    )
  }

  return (
    <section className="library-exercises">
      <div className="library-panel-header">
        <div>
          <p className="panel-kicker">EXERCISES</p>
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

      {/* Scanning a category of 15-20 exercises by eye was the only way to
          find one; the add-to-session picker already had search, the library
          itself did not. */}
      {props.exercises.length > 0 ? (
        <input
          type="search"
          className="exercise-pick-search library-search"
          value={search}
          placeholder={`在 ${props.categoryName ?? ''} 中搜索`}
          aria-label="搜索动作"
          onChange={(e) => setSearch(e.target.value)}
        />
      ) : null}

      {adding ? (
        <div className="library-inline-form">
          <label>
            动作名称
            <input
              type="text"
              value={name}
              disabled={props.mutatingDisabled}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            分组
            <input
              type="text"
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
              <h3>{label}</h3>
              <span className="exercise-group-count">{list.length} 项</span>
              <ul className="library-exercise-list">
                {sortedList.map((ex) => (
                <li key={ex.id}>
                  {editingId === ex.id ? (
                    <div className="library-inline-form">
                      <label>
                        动作名称
                        <input
                          type="text"
                          value={editName}
                          disabled={props.mutatingDisabled}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      </label>
                      <label>
                        分组
                        <input
                          type="text"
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
                        onClick={() => setPendingDeleteId(ex.id!)}
                        aria-label={`删除 ${ex.name}`}
                        title="删除"
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  )}
                </li>
                ))}
              </ul>
            </section>
          )
        })
      )}

      <ConfirmDialog
        open={pendingDeleteId != null}
        title="删除动作"
        message="删除该动作？"
        confirmLabel="删除"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />
    </section>
  )
}
