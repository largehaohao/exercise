import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type MouseEvent,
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
  const committed = useRef(item.note ?? '')
  const draftRef = useRef(noteDraft)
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
    } catch {
      committed.current = previous
    }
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
      const value = draftRef.current
      if (value === committed.current) return
      committed.current = value
      void onNoteChangeRef.current(value)
    }
  }, [])

  function handleRowClick(e: MouseEvent<HTMLLIElement>) {
    if (props.mutatingDisabled) return
    if ((e.target as HTMLElement).closest('input, button, a, textarea, label')) {
      return
    }
    if (props.selecting) props.onSelectChange(!props.selected)
    else props.onToggle(!item.completed)
  }

  return (
    <li
      className={`session-item ${item.completed ? 'completed' : ''}`}
      onClick={handleRowClick}
    >
      {props.dragHandleProps ? (
        <button
          type="button"
          className="drag-handle"
          aria-label="拖拽排序"
          title="拖拽排序"
          {...props.dragHandleProps}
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
      <span className="item-name">{item.name}</span>
      {/* Stays in the DOM and the a11y tree; CSS keeps it narrow until it has
          content or focus, so an empty note never outweighs the exercise name. */}
      <input
        type="text"
        className={noteDraft ? 'item-note filled' : 'item-note'}
        placeholder="备注"
        value={noteDraft}
        disabled={props.mutatingDisabled}
        onChange={(e) => setNoteDraft(e.target.value)}
        onBlur={() => void commitNote(noteDraft)}
        aria-label={`${item.name} 备注`}
      />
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
