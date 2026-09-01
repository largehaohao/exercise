import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../ConfirmDialog'
import type { TrainingDB } from '../../db/database'
import type { Template } from '../../db/types'
import * as templatesRepo from '../../db/templatesRepo'
import { useMutation } from '../../lib/errors'
import { useModal } from '../../lib/useModal'
import { ModalPortal } from '../ModalPortal'
import { formatPercent } from '../../lib/format'
import { formatYmdRelative, formatYmdShort } from '../../lib/dates'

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
  mutatingDisabled: boolean
}) {
  const [tab, setTab] = useState<Tab>('copy')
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
  const run = useMutation()
  const modalRef = useModal(props.open, props.onClose)

  useEffect(() => {
    if (!props.open) return
    let cancelled = false
    ;(async () => {
      const [list, sessions] = await Promise.all([
        templatesRepo.listTemplates(props.db),
        props.db.sessions.orderBy('date').reverse().toArray(),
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
        setTab('copy')
        setMode('append')
        setSourceDate('')
        setTemplateId(null)
        setTemplateName('')
        setNotice(undefined)
        setConfirmOverwrite(false)
        setConfirmNameOverwrite(false)
        setPendingAction(null)
        setPendingDeleteId(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [props.open, props.db])

  if (!props.open) return null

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
            选择如何把训练安排带到今天。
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
              setTab(order[(next + order.length) % order.length])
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
                    className="danger"
                    disabled={props.mutatingDisabled}
                    onClick={() => setPendingDeleteId(t.id!)}
                    aria-label={`删除 ${t.name}`}
                  >
                    删除
                  </button>
                </li>
              ))}
            </ul>
            {templates.length === 0 && <p>暂无模板</p>}
          </div>
        )}

        {tab === 'save' && (
          <div className="tab-panel" role="tabpanel" id="copy-panel-save" aria-labelledby="copy-tab-save">
            <label>
              模板名称
              <input
                type="text"
                value={templateName}
                disabled={props.mutatingDisabled}
                onChange={(e) => setTemplateName(e.target.value)}
                aria-label="模板名称"
              />
            </label>
          </div>
        )}

        {notice ? <p className="notice">{notice}</p> : null}
        </div>

        <div className="modal-actions">
          <button type="button" onClick={props.onClose}>
            取消
          </button>
          {tab === 'save' ? (
            <button
              type="button"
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
              disabled={
                props.mutatingDisabled ||
                (tab === 'copy' ? !sourceDate : templateId == null)
              }
              onClick={() => requestApply(tab === 'copy' ? 'copy' : 'apply')}
            >
              应用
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
