import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
} from 'react'
import type { SessionItem } from '../../db/types'
import { Icon } from '../Icon'

const NOTE_DEBOUNCE_MS = 400

export function SessionItemRow(props: {
  item: SessionItem
  mutatingDisabled: boolean
  selecting: boolean
  selected: boolean
  onSelectChange: (selected: boolean) => void
  onToggle: (completed: boolean) => void
  onNoteChange: (note: string) => void | Promise<void>
  onDelete: () => void
  dragHandleProps?: HTMLAttributes<HTMLButtonElement>
}) {
  const { item } = props
  const [noteDraft, setNoteDraft] = useState(item.note ?? '')
  const [saved, setSaved] = useState(false)
  const committed = useRef(item.note ?? '')
  const draftRef = useRef(noteDraft)
  const savedTimer = useRef(0)
  draftRef.current = noteDraft
  const onNoteChangeRef = useRef(props.onNoteChange)
  onNoteChangeRef.current = props.onNoteChange

  useEffect(() => {
    const next = item.note ?? ''
    if (next !== committed.current) {
      committed.current = next
      setNoteDraft(next)
    }
  }, [item.note])

  async function commitNote(value: string) {
    if (value === committed.current) return
    const previous = committed.current
    committed.current = value
    try {
      await onNoteChangeRef.current(value)
      markSaved()
    } catch {
      committed.current = previous
    }
  }

  function markSaved() {
    setSaved(true)
    window.clearTimeout(savedTimer.current)
    savedTimer.current = window.setTimeout(() => setSaved(false), 1400)
  }

  useEffect(() => {
    if (noteDraft === committed.current) return
    const t = window.setTimeout(() => {
      void commitNote(noteDraft)
    }, NOTE_DEBOUNCE_MS)
    return () => window.clearTimeout(t)
  }, [noteDraft])

  useEffect(() => {
    return () => {
      window.clearTimeout(savedTimer.current)
      const value = draftRef.current
      if (value === committed.current) return
      committed.current = value
      void onNoteChangeRef.current(value)
    }
  }, [])

  return (
    <li className={`session-item ${item.completed ? 'completed' : ''}`}>
      {props.dragHandleProps ? (
        <button
          type="button"
          className="drag-handle"
          aria-label="拖拽排序"
          title="拖拽排序"
          {...props.dragHandleProps}
          onClick={(event) => event.preventDefault()}
        >
          <Icon name="grip" size={16} />
        </button>
      ) : null}
      {props.selecting ? (
        <input
          type="checkbox"
          checked={props.selected}
          disabled={props.mutatingDisabled}
          onChange={(e) => props.onSelectChange(e.target.checked)}
          aria-label={`选择 ${item.name}`}
        />
      ) : (
        <input
          type="checkbox"
          checked={item.completed}
          disabled={props.mutatingDisabled}
          onChange={(e) => props.onToggle(e.target.checked)}
          aria-label={`完成 ${item.name}`}
        />
      )}
      <button
        type="button"
        className="item-toggle"
        disabled={props.mutatingDisabled}
        aria-pressed={props.selecting ? props.selected : item.completed}
        aria-label={
          props.selecting
            ? `${props.selected ? '取消选择' : '选择'} ${item.name}`
            : `${item.completed ? '取消完成' : '完成'} ${item.name}`
        }
        onClick={() => {
          if (props.selecting) props.onSelectChange(!props.selected)
          else props.onToggle(!item.completed)
        }}
      >
        <span className="item-name">{item.name}</span>
      </button>
      {/* Stays in the DOM and the a11y tree; CSS keeps it narrow until it has
          content or focus, so an empty note never outweighs the exercise name. */}
      <div
        className={`item-note-wrap${noteDraft ? ' filled' : ''}${saved ? ' is-saved' : ''}`}
      >
        <input
          type="text"
          className={noteDraft ? 'item-note filled' : 'item-note'}
          data-saved={saved ? 'true' : undefined}
          placeholder="备注"
          value={noteDraft}
          disabled={props.mutatingDisabled}
          onChange={(e) => setNoteDraft(e.target.value)}
          onBlur={() => void commitNote(noteDraft)}
          onKeyDown={(e) => {
            // Enter means "I am done with this note", and blur is what commits
            // it — the row is dense enough that it should not look multiline.
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            }
          }}
          aria-label={`${item.name} 备注`}
        />
        <span className="item-note-saved-badge" aria-hidden="true">
          <Icon name="check" size={12} />
        </span>
      </div>
      <span className="item-note-state" aria-live="polite">
        {saved ? '已保存' : ''}
      </span>
      {!props.selecting ? (
        <button
          type="button"
          className="item-delete"
          disabled={props.mutatingDisabled}
          onClick={(e) => {
            e.stopPropagation()
            props.onDelete()
          }}
          aria-label={`删除 ${item.name}`}
          title="删除"
        >
          <Icon name="trash" size={15} />
        </button>
      ) : null}
    </li>
  )
}
