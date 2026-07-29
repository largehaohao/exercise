import { useCallback, useEffect, useMemo, useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { AddFromLibraryModal } from '../components/today/AddFromLibraryModal'
import { CopyTemplateModal } from '../components/today/CopyTemplateModal'
import { SessionItemRow } from '../components/today/SessionItemRow'
import { getDb, type TrainingDB } from '../db/database'
import type { Session, SessionItem } from '../db/types'
import * as sessionsRepo from '../db/sessionsRepo'

export function TodayView(props: {
  date: string
  onDateChange: (date: string) => void
  mutatingDisabled: boolean
  db?: TrainingDB
}) {
  const db = props.db ?? getDb()
  const [session, setSession] = useState<Session | null>(null)
  const [items, setItems] = useState<SessionItem[]>([])
  const [addOpen, setAddOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const s = await sessionsRepo.getOrCreateSession(db, props.date)
        const list = await sessionsRepo.listSessionItems(db, s.id!)
        if (!cancelled) {
          setSession(s)
          setItems(list)
        }
      } catch {
        if (!cancelled) {
          setSession(null)
          setItems([])
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [db, props.date, tick])

  const progress = sessionsRepo.getSessionProgress(items)
  const existingExerciseIds = useMemo(
    () =>
      items
        .map((i) => i.exerciseId)
        .filter((id): id is number => id != null),
    [items],
  )

  const groups = useMemo(() => {
    const map = new Map<string, SessionItem[]>()
    for (const item of items) {
      const key = item.categoryName
      const list = map.get(key)
      if (list) list.push(item)
      else map.set(key, [item])
    }
    return map
  }, [items])

  async function handleToggle(item: SessionItem, completed: boolean) {
    if (item.id == null || props.mutatingDisabled) return
    await sessionsRepo.setItemCompleted(db, item.id, completed)
    refresh()
  }

  async function handleNoteChange(item: SessionItem, note: string) {
    if (item.id == null || props.mutatingDisabled) return
    await sessionsRepo.setItemNote(db, item.id, note)
    refresh()
  }

  async function confirmDelete() {
    if (pendingDeleteId == null || props.mutatingDisabled) return
    await sessionsRepo.deleteItem(db, pendingDeleteId)
    setPendingDeleteId(null)
    refresh()
  }

  return (
    <div className="today-view">
      <header className="today-header">
        <h1>今日训练</h1>
        <div className="today-toolbar">
          <input
            type="date"
            value={props.date}
            onChange={(e) => props.onDateChange(e.target.value)}
            aria-label="训练日期"
          />
          <span className="progress-text">
            已完成 {progress.completed} / {progress.total}
          </span>
          <button
            type="button"
            disabled={props.mutatingDisabled}
            onClick={() => setAddOpen(true)}
          >
            从库添加
          </button>
          <button
            type="button"
            disabled={props.mutatingDisabled}
            onClick={() => setCopyOpen(true)}
          >
            复制/模板
          </button>
        </div>
      </header>

      {items.length === 0 ? (
        <div className="today-empty">
          <p>今日还没有训练动作</p>
          <div className="empty-ctas">
            <button
              type="button"
              disabled={props.mutatingDisabled}
              onClick={() => setAddOpen(true)}
            >
              从库添加
            </button>
            <button
              type="button"
              disabled={props.mutatingDisabled}
              onClick={() => setCopyOpen(true)}
            >
              复制/模板
            </button>
          </div>
        </div>
      ) : (
        <div className="session-list">
          {[...groups.entries()].map(([categoryName, groupItems]) => (
            <section key={categoryName} className="category-group">
              <h2 className="category-heading">{categoryName}</h2>
              <ul>
                {groupItems.map((item) => (
                  <SessionItemRow
                    key={item.id}
                    item={item}
                    mutatingDisabled={props.mutatingDisabled}
                    onToggle={(completed) => handleToggle(item, completed)}
                    onNoteChange={(note) => handleNoteChange(item, note)}
                    onDelete={() => setPendingDeleteId(item.id!)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={pendingDeleteId != null}
        title="删除动作"
        message="删除该动作？"
        confirmLabel="删除"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />

      {session ? (
        <AddFromLibraryModal
          open={addOpen}
          onClose={() => setAddOpen(false)}
          onAdded={refresh}
          db={db}
          sessionId={session.id!}
          existingExerciseIds={existingExerciseIds}
          mutatingDisabled={props.mutatingDisabled}
        />
      ) : null}

      {session ? (
        <CopyTemplateModal
          open={copyOpen}
          onClose={() => setCopyOpen(false)}
          onApplied={refresh}
          db={db}
          date={props.date}
          sessionId={session.id!}
          hasItems={items.length > 0}
          mutatingDisabled={props.mutatingDisabled}
        />
      ) : null}
    </div>
  )
}
