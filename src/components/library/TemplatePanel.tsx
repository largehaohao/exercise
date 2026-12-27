import { useEffect, useMemo, useState } from 'react'
import type { TrainingDB } from '../../db/database'
import type { Category, Exercise, Template } from '../../db/types'
import * as categoriesRepo from '../../db/categoriesRepo'
import * as templatesRepo from '../../db/templatesRepo'
import { ConfirmDialog } from '../ConfirmDialog'
import { Icon } from '../Icon'
import { SearchField } from '../SearchField'
import { useMutation } from '../../lib/errors'
import { todayYmd } from '../../lib/dates'
import { isComposing } from '../../lib/keyboard'

export function TemplatePanel(props: {
  db: TrainingDB
  dataEpoch?: number
  mutatingDisabled: boolean
  onChanged?: () => void
  onOpenToday?: () => void
}) {
  const [templates, setTemplates] = useState<Template[]>([])
  const [loaded, setLoaded] = useState(false)
  const [categories, setCategories] = useState<Category[]>([])
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [allExercises, setAllExercises] = useState<Exercise[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [editing, setEditing] = useState<Template | null>(null)
  const [name, setName] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [pendingDelete, setPendingDelete] = useState<Template | null>(null)
  const [search, setSearch] = useState('')
  const [templateSearch, setTemplateSearch] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const run = useMutation()

  async function refresh() {
    const list = await templatesRepo.listTemplates(props.db)
    setTemplates(list)
    props.onChanged?.()
    return list
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [nextTemplates, nextCategories, nextExercises] = await Promise.all([
        templatesRepo.listTemplates(props.db),
        categoriesRepo.listCategories(props.db),
        props.db.exercises.toArray(),
      ])
      if (cancelled) return
      setTemplates(nextTemplates)
      setCategories(nextCategories)
      setAllExercises(nextExercises)
      setCategoryId((current) =>
        nextCategories.some((category) => category.id === current)
          ? current
          : (nextCategories[0]?.id ?? null),
      )
      setLoaded(true)
    })().catch(() => {
      if (!cancelled) setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [props.db, props.dataEpoch])

  const isEditing = editing != null
  // Something is always open, so the detail pane never starts out blank.
  const selectedTemplate =
    templates.find((template) => template.id === selectedId) ??
    templates[0] ??
    null
  const sortedExercises = useMemo(
    () =>
      allExercises
        .filter(
          (exercise) =>
            exercise.categoryId === categoryId &&
            exercise.name
              .toLocaleLowerCase('zh-CN')
              .includes(search.trim().toLocaleLowerCase('zh-CN')),
        )
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')),
    [allExercises, categoryId, search],
  )
  const selectedExercises = allExercises.filter((exercise) =>
    selectedIds.has(exercise.id!),
  )
  // Not selectedIds.size: a template may still list deleted exercises, which
  // cannot be shown here and are dropped on save.
  const selectedCount = selectedExercises.length
  const currentExerciseIds = sortedExercises.map((exercise) => exercise.id!)
  const allCurrentSelected =
    currentExerciseIds.length > 0 &&
    currentExerciseIds.every((id) => selectedIds.has(id))
  const someCurrentSelected = currentExerciseIds.some((id) =>
    selectedIds.has(id),
  )
  const exerciseById = useMemo(
    () => new Map(allExercises.map((exercise) => [exercise.id!, exercise])),
    [allExercises],
  )
  const selectedTemplateGroups = useMemo(() => {
    if (!selectedTemplate) return []
    const map = new Map<string, Template['items']>()
    for (const item of selectedTemplate.items) {
      const exercise = exerciseById.get(item.exerciseId)
      const groupLabel = exercise?.groupLabel ?? '未分组'
      const list = map.get(groupLabel)
      if (list) list.push(item)
      else map.set(groupLabel, [item])
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'zh-CN'))
      .map(([label, items]) => ({
        label,
        items: [...items].sort((a, b) =>
          a.nameSnapshot.localeCompare(b.nameSnapshot, 'zh-CN'),
        ),
      }))
  }, [selectedTemplate, exerciseById])

  function startCreate() {
    setEditing({ name: '', createdAt: 0, items: [] })
    setSelectedId(null)
    setName('')
    setSelectedIds(new Set())
    setSearch('')
    setNotice(null)
  }

  function selectTemplate(template: Template) {
    if (isEditing) return
    setSelectedId(template.id!)
    setNotice(null)
  }

  function startEdit(template: Template) {
    setEditing(template)
    setSelectedId(template.id!)
    setName(template.name)
    setSelectedIds(new Set(template.items.map((item) => item.exerciseId)))
    setSearch('')
    setNotice(null)
  }

  function startFromTemplate(template: Template) {
    setEditing({ name: '', createdAt: 0, items: [] })
    setSelectedId(null)
    setName(`${template.name} 副本`)
    setSelectedIds(new Set(template.items.map((item) => item.exerciseId)))
    setSearch('')
    setNotice(null)
  }

  function cancelEditing() {
    setEditing(null)
    setName('')
    setSelectedIds(new Set())
    setSearch('')
  }

  function toggleExercise(id: number, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function toggleCurrentCategory(checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current)
      for (const id of currentExerciseIds) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  async function save() {
    if (props.mutatingDisabled || !name.trim() || selectedCount === 0) return
    const res = await run(async () => {
      if (editing?.id != null) {
        await templatesRepo.updateTemplate(props.db, editing.id, {
          name,
          exerciseIds: [...selectedIds],
        })
        return editing.id
      }
      return templatesRepo.createTemplate(props.db, {
        name,
        exerciseIds: [...selectedIds],
      })
    }, '保存模板')
    if (!res.ok) return
    await refresh()
    setSelectedId(res.value)
    cancelEditing()
  }

  async function confirmDelete() {
    const id = pendingDelete?.id
    if (id == null || props.mutatingDisabled) return
    const res = await run(
      () => templatesRepo.deleteTemplate(props.db, id),
      '删除模板',
    )
    if (!res.ok) return
    setPendingDelete(null)
    if (selectedId === id) setSelectedId(null)
    await refresh()
  }

  async function applyToToday(template: Template) {
    if (template.id == null || props.mutatingDisabled) return
    const res = await run(
      () =>
        templatesRepo.applyTemplate(
          props.db,
          template.id!,
          todayYmd(),
          'append',
        ),
      '应用模板',
    )
    if (!res.ok) return
    setNotice(
      [
        res.value.added > 0
          ? `已添加 ${res.value.added} 个动作到今日训练`
          : '今日训练已包含这些动作',
        res.value.notice,
      ]
        .filter(Boolean)
        .join('，'),
    )
  }

  return (
    <div className="library-layout">
      <aside className="library-categories">
        <div className="library-panel-header">
          <div>
            <h2>模板</h2>
          </div>
          <button
            type="button"
            className="button-primary"
            disabled={props.mutatingDisabled || isEditing}
            onClick={startCreate}
          >
            新建模板
          </button>
        </div>

        {templates.length >= 4 ? (
          <SearchField
            className="template-list-search"
            value={templateSearch}
            placeholder="搜索模板"
            label="搜索模板"
            onChange={setTemplateSearch}
          />
        ) : null}

        {templates.length === 0 ? (
          <p className="library-hint">{loaded ? '还没有模板' : '读取中…'}</p>
        ) : (
          <ul className="library-category-list">
            {templates
              .filter((t) =>
                templateSearch.trim()
                  ? t.name
                      .toLocaleLowerCase('zh-CN')
                      .includes(templateSearch.trim().toLocaleLowerCase('zh-CN'))
                  : true,
              )
              .map((template) => {
              const selected =
                (!isEditing && selectedTemplate?.id === template.id) ||
                (isEditing && editing?.id === template.id)
              return (
                <li key={template.id} className={selected ? 'selected' : undefined}>
                  <button
                    type="button"
                    className="library-category-select"
                    aria-pressed={selected}
                    disabled={isEditing && editing?.id !== template.id}
                    onClick={() => selectTemplate(template)}
                  >
                    <span>{template.name}</span>
                    <span className="category-select-hint">
                      {template.items.length} 项
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </aside>

      <section
        className="library-exercises"
        onKeyDown={(e) => {
          if (isEditing && (e.metaKey || e.ctrlKey) && e.key === 'Enter' && name.trim() && selectedCount > 0 && !props.mutatingDisabled) {
            e.preventDefault()
            void save()
          }
        }}
      >
        {isEditing ? (
          <>
            <div className="library-panel-header">
              <div>
                <h2>{editing?.id == null ? '新建模板' : '编辑模板'}</h2>
              </div>
              <span className="category-select-hint">
                已选择 {selectedCount} 个动作
              </span>
            </div>
            <div className="library-inline-form">
              <label>
                模板名称
                <input
                  type="text"
                  autoFocus
                  value={name}
                  disabled={props.mutatingDisabled}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && !isComposing(event)) {
                      event.preventDefault()
                      cancelEditing()
                    }
                  }}
                />
              </label>
            </div>
            <div
              className="library-sections template-category-sections"
              role="tablist"
              aria-label="动作分类"
              onKeyDown={(event) => {
                if (
                  event.key !== 'ArrowLeft' &&
                  event.key !== 'ArrowRight' &&
                  event.key !== 'Home' &&
                  event.key !== 'End'
                )
                  return
                event.preventDefault()
                if (categories.length === 0) return
                const currentIndex = Math.max(
                  0,
                  categories.findIndex((category) => category.id === categoryId),
                )
                const nextIndex =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? categories.length - 1
                      : (currentIndex +
                          (event.key === 'ArrowRight' ? 1 : -1) +
                          categories.length) %
                        categories.length
                const next = categories[nextIndex]
                setCategoryId(next.id!)
                event.currentTarget
                  .querySelector<HTMLButtonElement>(
                    `#template-category-tab-${next.id}`,
                  )
                  ?.focus()
              }}
            >
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  id={`template-category-tab-${category.id}`}
                  aria-selected={categoryId === category.id}
                  tabIndex={categoryId === category.id ? 0 : -1}
                  onClick={() => setCategoryId(category.id!)}
                >
                  {[category.emoji, category.name].filter(Boolean).join(' ')}
                  {selectedExercises.filter(
                    (exercise) => exercise.categoryId === category.id,
                  ).length > 0 ? (
                    <span className="template-category-count">
                      {selectedExercises.filter(
                        (exercise) => exercise.categoryId === category.id,
                      ).length}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            <div className="template-picker">
              <SearchField
                className="template-search-field"
                value={search}
                placeholder="输入动作名称"
                label="搜索动作"
                onChange={setSearch}
              />
              <label className="template-select-all">
                <input
                  type="checkbox"
                  checked={allCurrentSelected}
                  disabled={
                    props.mutatingDisabled || currentExerciseIds.length === 0
                  }
                  ref={(element) => {
                    if (element) {
                      element.indeterminate =
                        someCurrentSelected && !allCurrentSelected
                    }
                  }}
                  onChange={(event) =>
                    toggleCurrentCategory(event.target.checked)
                  }
                  aria-label="全选当前分类动作"
                />
                全选当前分类动作
              </label>
              <ul className="template-exercise-list">
                {sortedExercises.map((exercise) => (
                  <li key={exercise.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(exercise.id!)}
                        disabled={props.mutatingDisabled}
                        onChange={(event) =>
                          toggleExercise(exercise.id!, event.target.checked)
                        }
                      />
                      <span>{exercise.name}</span>
                      <small>{exercise.groupLabel}</small>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
            {selectedExercises.length > 0 ? (
              <div className="template-selection-summary">
                <div>
                  <strong>已选动作</strong>
                  <span>{selectedCount} 项</span>
                </div>
                <ul>
                  {selectedExercises.map((exercise) => (
                    <li key={exercise.id}>
                      <span>{exercise.name}</span>
                      <button
                        type="button"
                        disabled={props.mutatingDisabled}
                        onClick={() => toggleExercise(exercise.id!, false)}
                        aria-label={`移除 ${exercise.name}`}
                      >
                        移除
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="library-inline-actions template-editor-actions">
              <button type="button" onClick={cancelEditing}>取消</button>
              <button
                type="button"
                className="button-primary"
                disabled={
                  props.mutatingDisabled || !name.trim() || selectedCount === 0
                }
                onClick={() => void save()}
              >
                保存模板
              </button>
            </div>
          </>
        ) : selectedTemplate ? (
          <>
            <div className="library-panel-header">
              <div>
                <h2>{selectedTemplate.name}</h2>
              </div>
            </div>
            {notice ? (
              <div className="notice template-applied-notice">
                <span>{notice}</span>
                {props.onOpenToday ? (
                  <button
                    type="button"
                    className="notice-action"
                    onClick={props.onOpenToday}
                  >
                    前往今日训练 →
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="template-detail-actions">
              <button
                type="button"
                className="button-primary"
                disabled={props.mutatingDisabled}
                onClick={() => void applyToToday(selectedTemplate)}
              >
                应用到今天
              </button>
              <button
                type="button"
                disabled={props.mutatingDisabled}
                onClick={() => startFromTemplate(selectedTemplate)}
              >
                基于此模板新建
              </button>
              <button
                type="button"
                disabled={props.mutatingDisabled}
                onClick={() => startEdit(selectedTemplate)}
              >
                编辑
              </button>
              <button
                type="button"
                className="icon-button icon-button-danger"
                disabled={props.mutatingDisabled}
                aria-label="删除"
                title="删除模板"
                onClick={() => setPendingDelete(selectedTemplate)}
              >
                <Icon name="trash" size={16} />
              </button>
            </div>
            {selectedTemplateGroups.map((group) => (
              <section key={group.label} className="pick-group">
                <h3>{group.label}</h3>
                <span className="exercise-group-count">
                  {group.items.length} 项
                </span>
                <ul className="library-exercise-list">
                  {group.items.map((item) => (
                    <li key={item.exerciseId}>
                      <div className="library-exercise-row">
                        <span className="item-name">{item.nameSnapshot}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        ) : !loaded ? null : (
          <div className="library-empty">
            <span className="empty-icon" aria-hidden>
              <Icon name="spark" size={18} />
            </span>
            <h2>还没有训练模板</h2>
            <p>将常用动作组合保存为模板，减少每天重复设置。</p>
            <ol className="empty-steps" aria-label="创建模板的步骤">
              <li><span aria-hidden="true">1</span>点击「新建模板」</li>
              <li><span aria-hidden="true">2</span>勾选动作组合并命名</li>
              <li><span aria-hidden="true">3</span>保存后即可一键应用到某天</li>
            </ol>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={pendingDelete != null}
        title="删除模板"
        message={`删除模板「${pendingDelete?.name ?? ''}」？此操作不可恢复。`}
        confirmLabel="删除"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
