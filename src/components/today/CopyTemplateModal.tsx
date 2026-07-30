import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../ConfirmDialog'
import type { TrainingDB } from '../../db/database'
import type { Template } from '../../db/types'
import * as templatesRepo from '../../db/templatesRepo'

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

  useEffect(() => {
    if (!props.open) return
    let cancelled = false
    ;(async () => {
      const list = await templatesRepo.listTemplates(props.db)
      if (!cancelled) {
        setTemplates(list)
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
      await templatesRepo.copySessionToDate(
        props.db,
        sourceDate,
        props.date,
        mode,
      )
      props.onApplied()
      props.onClose()
      return
    }
    if (templateId == null) return
    const result = await templatesRepo.applyTemplate(
      props.db,
      templateId,
      props.date,
      mode,
    )
    setNotice(result.notice)
    props.onApplied()
    if (!result.notice) props.onClose()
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
    await templatesRepo.saveSessionAsTemplate(
      props.db,
      props.sessionId,
      templateName,
      overwrite ? { overwrite: true } : undefined,
    )
    setConfirmNameOverwrite(false)
    props.onApplied()
    props.onClose()
  }

  async function handleSave() {
    if (props.mutatingDisabled || !templateName.trim()) return
    const existing = await templatesRepo.findTemplateByName(
      props.db,
      templateName,
    )
    if (existing) {
      setConfirmNameOverwrite(true)
      return
    }
    await doSave()
  }

  async function confirmDeleteTemplate() {
    if (pendingDeleteId == null || props.mutatingDisabled) return
    await templatesRepo.deleteTemplate(props.db, pendingDeleteId)
    setTemplates((prev) => prev.filter((t) => t.id !== pendingDeleteId))
    if (templateId === pendingDeleteId) setTemplateId(null)
    setPendingDeleteId(null)
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal modal-wide" role="dialog" aria-labelledby="copy-modal-title">
        <h2 id="copy-modal-title">复制/模板</h2>

        <div className="tabs" role="tablist">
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
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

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
          <div className="tab-panel">
            <label>
              来源日期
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
          <div className="tab-panel">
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
          <div className="tab-panel">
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

        <div className="modal-actions">
          <button type="button" onClick={props.onClose}>
            取消
          </button>
          {tab === 'save' ? (
            <button
              type="button"
              disabled={props.mutatingDisabled || !templateName.trim()}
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
        message="将覆盖今日清单，是否继续？"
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
  )
}
