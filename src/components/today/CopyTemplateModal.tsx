import { useEffect, useMemo, useState } from 'react'
import { ConfirmDialog } from '../ConfirmDialog'
import { Icon } from '../Icon'
import type { TrainingDB } from '../../db/database'
import type { SessionItem, Template } from '../../db/types'
import * as templatesRepo from '../../db/templatesRepo'
import { useMutation } from '../../lib/errors'
import { useModal } from '../../lib/useModal'
import { ModalPortal } from '../ModalPortal'
import { formatPercent } from '../../lib/format'
import { formatYmdRelative, formatYmdShort, todayYmd } from '../../lib/dates'
import { isComposing } from '../../lib/keyboard'

type Tab = 'copy' | 'apply' | 'save'
type Mode = 'overwrite' | 'append'

export function CopyTemplateModal(props: {
  open: boolean
  onClose: () => void
  onApplied: () => void
  db: TrainingDB
  date: string
  sessionId: number
  hasItems: boolean
  initialTab?: Tab
  /** Exercise ids the target day already holds; drives the copy preview. */
  existingExerciseIds?: number[]
  mutatingDisabled: boolean
}) {
  const [tab, setTab] = useState<Tab>(props.initialTab ?? 'copy')
  const [mode, setMode] = useState<Mode>('append')
  const [sourceDate, setSourceDate] = useState('')
  const [templates, setTemplates] = useState<Template[]>([])
  const [templateId, setTemplateId] = useState<number | null>(null)
  const [templateName, setTemplateName] = useState('')
  const [notice, setNotice] = useState<string | undefined>()
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)
  const [confirmNameOverwrite, setConfirmNameOverwrite] = useState(false)
  const [pendingAction, setPendingAction] = useState<'copy' | 'apply' | null>(
    null,
  )
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [recentSessions, setRecentSessions] = useState<
    { date: string; completed: number; total: number }[]
  >([])
  const [sourceItems, setSourceItems] = useState<SessionItem[]>([])
  /** Exercises still in the library; null until loaded. */
  const [liveIds, setLiveIds] = useState<Set<number> | null>(null)
  const [targetNames, setTargetNames] = useState<Set<string>>(new Set())
  const run = useMutation()
  const modalRef = useModal(props.open, props.onClose)

  // The preview reads the source list, so it is fetched as the source changes.
  useEffect(() => {
    if (!props.open || tab !== 'copy' || !sourceDate) {
      setSourceItems([])
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const session = await props.db.sessions
          .where('date')
          .equals(sourceDate)
          .first()
        const items = session
          ? await props.db.sessionItems
              .where('sessionId')
              .equals(session.id!)
              .toArray()
          : []
        if (!cancelled) setSourceItems(items)
      } catch {
        if (!cancelled) setSourceItems([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [props.open, props.db, tab, sourceDate])

  useEffect(() => {
    if (!props.open) return
    // Reset before loading, not after, or a template name typed while the
    // data is on its way would be wiped.
    setTab(props.initialTab ?? 'copy')
    setMode('append')
    setSourceDate('')
    setTemplateId(null)
    setTemplateName('')
    setNotice(undefined)
    setConfirmOverwrite(false)
    setConfirmNameOverwrite(false)
    setPendingAction(null)
    setPendingDeleteId(null)
    let cancelled = false
    ;(async () => {
      const [list, sessions, exerciseIds, targetItems] = await Promise.all([
        templatesRepo.listTemplates(props.db),
        props.db.sessions.orderBy('date').reverse().toArray(),
        props.db.exercises.toCollection().primaryKeys() as Promise<number[]>,
        props.db.sessionItems
          .where('sessionId')
          .equals(props.sessionId)
          .toArray(),
      ])
      const recent = [] as { date: string; completed: number; total: number }[]
      for (const session of sessions) {
        if (session.date === props.date) continue
        const items = await props.db.sessionItems
          .where('sessionId')
          .equals(session.id!)
          .toArray()
        if (items.length === 0) continue
        recent.push({
          date: session.date,
          completed: items.filter((item) => item.completed).length,
          total: items.length,
        })
        if (recent.length === 5) break
      }
      if (!cancelled) {
        setTemplates(list)
        setRecentSessions(recent)
        setLiveIds(new Set(exerciseIds))
        setTargetNames(new Set(targetItems.map((item) => item.name)))
      }
    })().catch(() => {
      if (!cancelled) setNotice('读取训练记录失败，请关闭后重试')
    })
    return () => {
      cancelled = true
    }
  }, [props.open, props.db])

  const activeTemplate =
    templates.find((t) => t.id === templateId) ?? null

  /** Shows what is about to land on this day before the user commits. The
   *  apply paths skip exercises the day already holds, so an 8-item template
   *  onto a day that already has six of them adds two, not eight. */
  const preview = useMemo(() => {
    const existing = new Set(props.existingExerciseIds ?? [])
    const sources =
      tab === 'copy'
        ? sourceItems.map((item) => ({
            key: item.id ?? item.name,
            name: item.name,
            exerciseId: item.exerciseId,
          }))
        : tab === 'apply' && activeTemplate
          ? activeTemplate.items.map((item) => ({
              key: item.exerciseId,
              name: item.nameSnapshot,
              exerciseId: item.exerciseId,
            }))
          : []
    if (sources.length === 0) return null
    // Mirrors what the repository will do with each item. One whose library
    // exercise was deleted is copied by name from a day, but a template only
    // refers to it, so there it can no longer be added.
    const entries = sources.map((entry) => {
      const live =
        entry.exerciseId != null && (!liveIds || liveIds.has(entry.exerciseId))
      if (!live && tab === 'apply') return { ...entry, state: 'missing' as const }
      const present =
        mode === 'append' &&
        (live ? existing.has(entry.exerciseId!) : targetNames.has(entry.name))
      return { ...entry, state: present ? ('exists' as const) : ('new' as const) }
    })
    const count = (state: (typeof entries)[number]['state']) =>
      entries.filter((entry) => entry.state === state).length
    return {
      source:
        tab === 'copy'
          ? `来自 ${formatYmdShort(sourceDate)}`
          : `模板「${activeTemplate?.name ?? ''}」`,
      total: entries.length,
      duplicate: count('exists'),
      missing: count('missing'),
      added: count('new'),
      entries,
    }
  }, [tab, sourceItems, activeTemplate, mode, sourceDate, props.existingExerciseIds, liveIds, targetNames])
  if (!props.open) return null

  const dayLabel =
    props.date === todayYmd() ? '今天' : ` ${formatYmdShort(props.date)}`

  async function handleCopyOrApply(action: 'copy' | 'apply') {
    setConfirmOverwrite(false)
    setPendingAction(null)
    if (action === 'copy') {
      if (!sourceDate) return
      const res = await run(
        () =>
          templatesRepo.copySessionToDate(
            props.db,
            sourceDate,
            props.date,
            mode,
          ),
        '复制训练日',
        (value) =>
          value.added > 0 ? '已复制该训练日' : '所选日期没有可复制的动作',
      )
      if (!res.ok) return
      if (res.value.added === 0) return
      props.onApplied()
      props.onClose()
      return
    }
    if (templateId == null) return
    const res = await run(
      () => templatesRepo.applyTemplate(props.db, templateId, props.date, mode),
      '套用模板',
      // A notice means something was skipped; that message is shown inline instead.
      (value) => (value.notice ? undefined : `已添加 ${value.added} 个动作`),
    )
    if (!res.ok) return
    setNotice(res.value.notice)
    props.onApplied()
    if (!res.value.notice) props.onClose()
  }

  function requestApply(action: 'copy' | 'apply') {
    if (props.mutatingDisabled) return
    if (mode === 'overwrite' && props.hasItems) {
      setPendingAction(action)
      setConfirmOverwrite(true)
      return
    }
    void handleCopyOrApply(action)
  }

  async function doSave(overwrite = false) {
    const res = await run(
      () =>
        templatesRepo.saveSessionAsTemplate(
          props.db,
          props.sessionId,
          templateName,
          overwrite ? { overwrite: true } : undefined,
        ),
      '保存模板',
      '已保存为模板',
    )
    if (!res.ok) return
    setConfirmNameOverwrite(false)
    props.onApplied()
    props.onClose()
  }

  async function handleSave() {
    if (props.mutatingDisabled || !templateName.trim()) return
    const res = await run(
      () => templatesRepo.findTemplateByName(props.db, templateName),
      '查找模板',
    )
    if (!res.ok) return
    const existing = res.value
    if (existing) {
      setConfirmNameOverwrite(true)
      return
    }
    await doSave()
  }

  async function confirmDeleteTemplate() {
    if (pendingDeleteId == null || props.mutatingDisabled) return
    const res = await run(
      () => templatesRepo.deleteTemplate(props.db, pendingDeleteId),
      '删除模板',
    )
    if (!res.ok) return
    setTemplates((prev) => prev.filter((t) => t.id !== pendingDeleteId))
    if (templateId === pendingDeleteId) setTemplateId(null)
    setPendingDeleteId(null)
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
        aria-labelledby="copy-modal-title"
        aria-describedby="copy-modal-description"
        tabIndex={-1}
      >
        <div className="modal-header">
          <h2 id="copy-modal-title">复制/模板</h2>
          <p id="copy-modal-description" className="modal-subtitle">
            {tab === 'save'
              ? `把${dayLabel}的清单存成模板，方便以后复用。`
              : `选择如何把训练安排带到${dayLabel}。`}
          </p>

          <div
            className="tabs"
            role="tablist"
            aria-label="复用方式"
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              const order: Tab[] = ['copy', 'apply', 'save']
              const index = order.indexOf(tab)
              const next = event.key === 'ArrowRight' ? index + 1 : index - 1
              const target = order[(next + order.length) % order.length]
              setTab(target)
              document.getElementById(`copy-tab-${target}`)?.focus()
            }}
          >
            {(
              [
                ['copy', '复制某天'],
                ['apply', '套用模板'],
                ['save', '保存为模板'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`copy-tab-${id}`}
                aria-controls={`copy-panel-${id}`}
                aria-selected={tab === id}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-body">
        {tab !== 'save' && (
          <fieldset className="mode-fieldset" disabled={props.mutatingDisabled}>
            <legend>写入方式</legend>
            <label>
              <input
                type="radio"
                name="mode"
                checked={mode === 'overwrite'}
                onChange={() => setMode('overwrite')}
              />
              覆盖
            </label>
            <label>
              <input
                type="radio"
                name="mode"
                checked={mode === 'append'}
                onChange={() => setMode('append')}
              />
              追加
            </label>
          </fieldset>
        )}

        {tab === 'copy' && (
          <div className="tab-panel" role="tabpanel" id="copy-panel-copy" aria-labelledby="copy-tab-copy">
            {recentSessions.length > 0 ? (
              <div className="recent-session-picker">
                <p className="picker-label">最近训练</p>
                <div className="recent-session-list">
                  {recentSessions.map((session) => (
                    <button
                      key={session.date}
                      type="button"
                      className={sourceDate === session.date ? 'selected' : undefined}
                      onClick={() => setSourceDate(session.date)}
                    >
                      <span>{formatYmdRelative(session.date)}</span>
                      <small>
                        {session.total} 项 · {formatPercent(session.completed / session.total)}
                      </small>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <label>
              其他日期
              <input
                type="date"
                value={sourceDate}
                disabled={props.mutatingDisabled}
                onChange={(e) => setSourceDate(e.target.value)}
                aria-label="来源日期"
              />
            </label>
          </div>
        )}

        {tab === 'apply' && (
          <div className="tab-panel" role="tabpanel" id="copy-panel-apply" aria-labelledby="copy-tab-apply">
            <ul className="template-list">
              {templates.map((t) => (
                <li key={t.id} className="template-list-row">
                  <label>
                    <input
                      type="radio"
                      name="template"
                      checked={templateId === t.id}
                      disabled={props.mutatingDisabled}
                      onChange={() => setTemplateId(t.id!)}
                    />
                    {t.name}
                  </label>
                  <button
                    type="button"
                    className="icon-button icon-button-danger"
                    disabled={props.mutatingDisabled}
                    onClick={() => setPendingDeleteId(t.id!)}
                    aria-label={`删除 ${t.name}`}
                    title="删除"
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </li>
              ))}
            </ul>
            {templates.length === 0 && (
              <p>还没有模板。安排好一天的动作后，可在「保存为模板」里存下来。</p>
            )}
          </div>
        )}

        {tab === 'save' && (
          <div className="tab-panel" role="tabpanel" id="copy-panel-save" aria-labelledby="copy-tab-save">
            <label>
              模板名称
              <input
                type="text"
                autoFocus
                value={templateName}
                disabled={props.mutatingDisabled}
                onChange={(e) => setTemplateName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isComposing(e) && templateName.trim() && props.hasItems) {
                    e.preventDefault()
                    void handleSave()
                  }
                }}
                aria-label="模板名称"
              />
            </label>
            {!props.hasItems ? (
              <p className="notice">这一天还没有动作，添加后才能保存为模板。</p>
            ) : null}
          </div>
        )}

        {preview ? (
          <section className="copy-preview" aria-label="复制预览">
            <p className="copy-preview-summary">
              {preview.source} · {preview.total} 项
              {preview.duplicate > 0
                ? ` · 已存在 ${preview.duplicate} 项将自动跳过`
                : ''}
              {preview.missing > 0
                ? ` · ${preview.missing} 项已从动作库删除`
                : ''}
              {` · 将新增 `}
              <strong>{preview.added}</strong> 项
            </p>
            <ul className="copy-preview-chips">
              {preview.entries.map((entry) => (
                <li
                  key={entry.key}
                  className={
                    entry.state === 'new'
                      ? 'copy-preview-chip'
                      : 'copy-preview-chip exists'
                  }
                >
                  {entry.name}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {notice ? <p className="notice">{notice}</p> : null}
        </div>

        <div className="modal-actions">
          <button type="button" onClick={props.onClose}>
            取消
          </button>
          {tab === 'save' ? (
            <button
              type="button"
              className="button-primary"
              disabled={
                props.mutatingDisabled ||
                !templateName.trim() ||
                !props.hasItems
              }
              onClick={handleSave}
            >
              保存
            </button>
          ) : (
            <button
              type="button"
              className="button-primary"
              disabled={
                props.mutatingDisabled ||
                (tab === 'copy' ? !sourceDate : templateId == null) ||
                preview?.added === 0
              }
              title={
                preview?.added === 0
                  ? preview.missing === preview.total
                    ? '模板里的动作都已从动作库删除'
                    : '这一天的清单已经包含这些动作'
                  : undefined
              }
              onClick={() => requestApply(tab === 'copy' ? 'copy' : 'apply')}
            >
              {preview && preview.added > 0
                ? `${tab === 'copy' ? '复制' : '套用'} ${preview.added} 项`
                : '应用'}
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOverwrite}
        title="覆盖确认"
        message={`将覆盖${formatYmdShort(props.date)}的清单，是否继续？`}
        confirmLabel="覆盖"
        onConfirm={() => {
          if (pendingAction) void handleCopyOrApply(pendingAction)
        }}
        onCancel={() => {
          setConfirmOverwrite(false)
          setPendingAction(null)
        }}
      />

      <ConfirmDialog
        open={confirmNameOverwrite}
        title="覆盖确认"
        message="已存在同名模板，是否覆盖？"
        confirmLabel="覆盖"
        onConfirm={() => {
          void doSave(true)
        }}
        onCancel={() => setConfirmNameOverwrite(false)}
      />

      <ConfirmDialog
        open={pendingDeleteId != null}
        title="删除模板"
        message="删除该模板？此操作不可恢复。"
        confirmLabel="删除"
        onConfirm={confirmDeleteTemplate}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
    </ModalPortal>
  )
}
