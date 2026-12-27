import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
} from 'react'
import type { SessionItem } from '../../db/types'
import { isComposing } from '../../lib/keyboard'
import { Icon } from '../Icon'

const NOTE_DEBOUNCE_MS = 400
/** Notes are stored trimmed, so " abc" and "abc" are the same saved value. */
const normalize = (note: string | undefined) => note?.trim() ?? ''
const QUICK_NOTE_CHIPS = ['3×10', '3×12', '4×8', '3×30s'] as const

export function SessionItemRow(props: {
  item: SessionItem
  lastNote?: string
  mutatingDisabled: boolean
  selecting: boolean
  selected: boolean
  onSelectChange: (selected: boolean) => void
  onToggle: (completed: boolean) => void
  onNoteChange: (note: string) => void | Promise<void>
  onDelete: () => void
  onViewHistory?: () => void
  dragHandleProps?: HTMLAttributes<HTMLButtonElement>
}) {
  const { item } = props
  const [noteDraft, setNoteDraft] = useState(item.note ?? '')
  const [noteFocused, setNoteFocused] = useState(false)
  const [saved, setSaved] = useState(false)
  const [composing, setComposing] = useState(false)
  const committed = useRef(normalize(item.note))
  const draftRef = useRef(noteDraft)
  const savedTimer = useRef(0)
  draftRef.current = noteDraft
  const onNoteChangeRef = useRef(props.onNoteChange)
  onNoteChangeRef.current = props.onNoteChange

  useEffect(() => {
    // Only an outside change replaces the draft. Our own save comes back
    // trimmed, and writing that over the field would eat the space the user
    // has just typed between two words.
    const next = normalize(item.note)
    if (next !== committed.current) {
      committed.current = next
      setNoteDraft(next)
    }
  }, [item.note])

  async function commitNote(draft: string) {
    const value = normalize(draft)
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
    // Half-typed pinyin is not a note yet.
    if (composing || normalize(noteDraft) === committed.current) return
    const t = window.setTimeout(() => {
      void commitNote(noteDraft)
    }, NOTE_DEBOUNCE_MS)
    return () => window.clearTimeout(t)
  }, [noteDraft, composing])

  useEffect(() => {
    return () => {
      window.clearTimeout(savedTimer.current)
      const value = normalize(draftRef.current)
      if (value === committed.current) return
      committed.current = value
      // The failure has already been reported; there is no row left to revert.
      Promise.resolve(onNoteChangeRef.current(value)).catch(() => {})
    }
  }, [])

  const checkboxId = `session-item-check-${item.id ?? item.name}`

  return (
    <div role="listitem" className={`session-item ${item.completed ? 'completed' : ''}`}>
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
          id={checkboxId}
          type="checkbox"
          checked={props.selected}
          disabled={props.mutatingDisabled}
          onChange={(e) => props.onSelectChange(e.target.checked)}
          aria-label={`选择 ${item.name}`}
        />
      ) : (
        <input
          id={checkboxId}
          type="checkbox"
          checked={item.completed}
          disabled={props.mutatingDisabled}
          onChange={(e) => props.onToggle(e.target.checked)}
          aria-label={`完成 ${item.name}`}
        />
      )}
      <label
        htmlFor={checkboxId}
        className={`item-toggle${props.mutatingDisabled ? ' is-disabled' : ''}`}
      >
        <span className="item-name">{item.name}</span>
      </label>
      {/* Stays in the DOM and the a11y tree; CSS keeps it narrow until it has
          content or focus, so an empty note never outweighs the exercise name. */}
      <div
        className={`item-note-wrap${noteDraft ? ' filled' : ''}${saved ? ' is-saved' : ''}${noteFocused ? ' is-focused' : ''}`}
      >
        <input
          type="text"
          className={noteDraft ? 'item-note filled' : 'item-note'}
          data-saved={saved ? 'true' : undefined}
          placeholder={props.lastNote ? `上次: ${props.lastNote}` : '备注'}
          value={noteDraft}
          disabled={props.mutatingDisabled}
          onFocus={() => setNoteFocused(true)}
          onChange={(e) => setNoteDraft(e.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          enterKeyHint="done"
          onBlur={() => {
            setNoteFocused(false)
            void commitNote(noteDraft)
          }}
          onKeyDown={(e) => {
            // Enter means "I am done with this note", and blur is what commits
            // it — the row is dense enough that it should not look multiline.
            if (e.key === 'Enter' && !isComposing(e)) {
              e.preventDefault()
              e.currentTarget.blur()
            }
          }}
          aria-label={`${item.name} 备注`}
        />
        <span className="item-note-saved-badge" aria-hidden="true">
          <Icon name="check" size={12} />
        </span>
        {noteFocused && !props.mutatingDisabled ? (
          <div className="note-quick-chips" role="group" aria-label="常用备注快捷填入">
            {props.lastNote ? (
              <button
                type="button"
                className="note-chip is-last"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setNoteDraft(props.lastNote!)
                  void commitNote(props.lastNote!)
                }}
              >
                上次: {props.lastNote}
              </button>
            ) : null}
            {QUICK_NOTE_CHIPS.map((preset) => (
              <button
                key={preset}
                type="button"
                className="note-chip"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setNoteDraft(preset)
                  void commitNote(preset)
                }}
              >
                {preset}
              </button>
            ))}
            {noteDraft ? (
              <button
                type="button"
                className="note-chip"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setNoteDraft('')
                  void commitNote('')
                }}
              >
                清空
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <span className="item-note-state" aria-live="polite">
        {saved ? '已保存' : ''}
      </span>
      {!props.selecting && props.onViewHistory && item.exerciseId != null ? (
        <button
          type="button"
          className="item-history-btn"
          onClick={(e) => {
            e.stopPropagation()
            props.onViewHistory?.()
          }}
          aria-label={`查看 ${item.name} 历史记录`}
          title="历史记录"
        >
          <Icon name="clock" size={15} />
        </button>
      ) : null}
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
    </div>
  )
}
