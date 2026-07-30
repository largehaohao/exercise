import { useCallback, useEffect, useMemo, useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { AddFromLibraryModal } from '../components/today/AddFromLibraryModal'
import { CopyTemplateModal } from '../components/today/CopyTemplateModal'
import { SortableSessionList } from '../components/today/SortableSessionList'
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
  const [pendingBatchDelete, setPendingBatchDelete] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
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

  useEffect(() => {
    setSelecting(false)
    setSelectedIds(new Set())
  }, [props.date])

  useEffect(() => {
    const live = new Set(items.map((i) => i.id!))
    setSelectedIds((prev) => {
      let changed = false
      const next = new Set<number>()
      for (const id of prev) {
        if (live.has(id)) next.add(id)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [items])

  const progress = sessionsRepo.getSessionProgress(items)
  const existingExerciseIds = useMemo(
    () =>
      items
        .map((i) => i.exerciseId)
        .filter((id): id is number => id != null),
    [items],
  )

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

  async function handleReorder(orderedIds: number[]) {
    if (!session?.id || props.mutatingDisabled) return
    await sessionsRepo.reorderItems(db, session.id, orderedIds)
    refresh()
  }

  function handleToggleSelect(itemId: number, selected: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (selected) next.add(itemId)
      else next.delete(itemId)
      return next
    })
  }

  function handleToggleSelectCategory(categoryName: string, selected: boolean) {
    const catIds = items
      .filter((i) => i.categoryName === categoryName)
      .map((i) => i.id!)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of catIds) {
        if (selected) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  async function confirmDelete() {
    if (pendingDeleteId == null || props.mutatingDisabled) return
    await sessionsRepo.deleteItem(db, pendingDeleteId)
    setPendingDeleteId(null)
    refresh()
  }

  async function confirmBatchDelete() {
    if (!pendingBatchDelete || props.mutatingDisabled || selectedIds.size === 0)
      return
    await sessionsRepo.deleteItems(db, [...selectedIds])
    setPendingBatchDelete(false)
    setSelectedIds(new Set())
    setSelecting(false)
    refresh()
  }

  function exitSelecting() {
    setSelecting(false)
    setSelectedIds(new Set())
  }

  return (
    <div className="today-view">
      <header className="today-header">
        <div>
          <p className="eyebrow">DAILY SESSION</p>
          <h1>今日训练</h1>
          <p className="page-description">安排动作、记录过程，让每一次训练都有迹可循。</p>
        </div>
        <div className="today-progress-card">
          <span className="today-progress-label">完成进度</span>
          <strong>已完成 {progress.completed} / {progress.total}</strong>
          <span className="today-progress-hint">
            {progress.total === 0
              ? '从动作库开始创建训练'
              : progress.completed === progress.total
                ? '今天的计划已完成'
                : '继续保持节奏'}
          </span>
        </div>
      </header>

      <div className="today-toolbar">
        <div className="today-date-control">
          <span>训练日期</span>
          <input
            type="date"
            value={props.date}
            onChange={(e) => props.onDateChange(e.target.value)}
            aria-label="训练日期"
          />
        </div>
        <div className="today-actions">
          <button
            type="button"
            className="button-primary"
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
          <a
            className="toolbar-link"
            href="http://localhost:3000/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Gdong
          </a>
          {items.length > 0 ? (
            selecting ? (
              <>
                <button type="button" onClick={exitSelecting}>
                  取消选择
                </button>
                {selectedIds.size > 0 ? (
                  <button
                    type="button"
                    className="danger"
                    disabled={props.mutatingDisabled}
                    onClick={() => setPendingBatchDelete(true)}
                  >
                    批量删除
                  </button>
                ) : null}
              </>
            ) : (
              <button
                type="button"
                disabled={props.mutatingDisabled}
                onClick={() => setSelecting(true)}
              >
                选择
              </button>
            )
          ) : null}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="today-empty">
          <span className="empty-icon" aria-hidden>✦</span>
          <h2>开始今天的训练</h2>
          <p>从动作库添加项目，或复用一份模板来快速开始。</p>
          <div className="empty-ctas">
            <button
              type="button"
              className="button-primary"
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
        <SortableSessionList
          items={items}
          mutatingDisabled={props.mutatingDisabled}
          selecting={selecting}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
          onToggleSelectCategory={handleToggleSelectCategory}
          onReorder={handleReorder}
          onToggle={handleToggle}
          onNoteChange={handleNoteChange}
          onDelete={(item) => setPendingDeleteId(item.id!)}
        />
      )}

      <ConfirmDialog
        open={pendingDeleteId != null}
        title="删除动作"
        message="删除该动作？"
        confirmLabel="删除"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />

      <ConfirmDialog
        open={pendingBatchDelete}
        title="批量删除"
        message={`删除选中的 ${selectedIds.size} 个动作？`}
        confirmLabel="删除"
        onConfirm={confirmBatchDelete}
        onCancel={() => setPendingBatchDelete(false)}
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
