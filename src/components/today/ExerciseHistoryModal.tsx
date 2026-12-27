import { useEffect, useState } from 'react'
import type { TrainingDB } from '../../db/database'
import { formatYmdLong } from '../../lib/dates'
import { useModal } from '../../lib/useModal'
import { ModalPortal } from '../ModalPortal'

type HistoryEntry = {
  date: string
  completed: boolean
  note?: string
}

export function ExerciseHistoryModal(props: {
  db: TrainingDB
  exerciseId: number | null
  exerciseName: string | null
  onClose: () => void
  onSelectDate?: (date: string) => void
}) {
  const open = props.exerciseId != null
  const modalRef = useModal(open, props.onClose)
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (props.exerciseId == null) return
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const items = await props.db.sessionItems
          .where('exerciseId')
          .equals(props.exerciseId!)
          .toArray()
        const sessionIds = [...new Set(items.map((i) => i.sessionId))]
        const sessions = await props.db.sessions.bulkGet(sessionIds)
        const dateById = new Map<number, string>()
        for (const s of sessions) {
          if (s?.id != null) dateById.set(s.id, s.date)
        }
        const list: HistoryEntry[] = []
        for (const item of items) {
          const date = dateById.get(item.sessionId)
          if (!date) continue
          list.push({ date, completed: item.completed, note: item.note })
        }
        list.sort((a, b) => b.date.localeCompare(a.date))
        if (!cancelled) setEntries(list.slice(0, 30))
      } catch {
        if (!cancelled) setEntries([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [props.db, props.exerciseId])

  if (!open) return null

  const completedCount = entries.filter((e) => e.completed).length
  const completionPct = entries.length
    ? Math.round((completedCount / entries.length) * 100)
    : 0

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
          className="modal exercise-history-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ex-history-title"
          tabIndex={-1}
        >
          <div className="modal-header">
            <div>
              <h2 id="ex-history-title">{props.exerciseName} · 训练轨迹</h2>
              <p className="modal-subtitle">
                {entries.length > 0
                  ? `最近 ${entries.length} 次记录 · 完成率 ${completionPct}%（${completedCount}/${entries.length}）`
                  : loading
                    ? '读取中…'
                    : '暂无历史记录'}
              </p>
            </div>
            <button
              type="button"
              className="modal-close"
              aria-label="关闭"
              onClick={props.onClose}
            >
              <span aria-hidden>×</span>
            </button>
          </div>
          <div className="modal-body">
            {loading ? (
              <p className="muted">读取历史中…</p>
            ) : entries.length === 0 ? (
              <p className="muted">还没有该动作的历史训练记录。</p>
            ) : (
              <ol className="ex-history-timeline">
                {entries.map((entry, idx) => (
                  <li
                    key={`${entry.date}-${idx}`}
                    className={entry.completed ? 'is-done' : ''}
                  >
                    <span className="ex-history-dot" aria-hidden="true" />
                    <div className="ex-history-row">
                      {props.onSelectDate ? (
                        <button
                          type="button"
                          className="ex-history-date-btn"
                          onClick={() => props.onSelectDate?.(entry.date)}
                        >
                          {formatYmdLong(entry.date)}
                        </button>
                      ) : (
                        <strong>{formatYmdLong(entry.date)}</strong>
                      )}
                      <span className="ex-history-status">
                        {entry.completed ? '已完成' : '未完成'}
                      </span>
                    </div>
                    {entry.note ? (
                      <p className="ex-history-note">{entry.note}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
