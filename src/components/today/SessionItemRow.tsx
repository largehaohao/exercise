import type { HTMLAttributes } from 'react'
import type { SessionItem } from '../../db/types'

export function SessionItemRow(props: {
  item: SessionItem
  mutatingDisabled: boolean
  onToggle: (completed: boolean) => void
  onNoteChange: (note: string) => void
  onDelete: () => void
  dragHandleProps?: HTMLAttributes<HTMLButtonElement>
}) {
  const { item } = props
  return (
    <li className={`session-item ${item.completed ? 'completed' : ''}`}>
      {props.dragHandleProps ? (
        <button
          type="button"
          className="drag-handle"
          aria-label="拖拽排序"
          {...props.dragHandleProps}
        >
          ⋮⋮
        </button>
      ) : null}
      <input
        type="checkbox"
        checked={item.completed}
        disabled={props.mutatingDisabled}
        onChange={(e) => props.onToggle(e.target.checked)}
        aria-label={`完成 ${item.name}`}
      />
      <span className="item-name">{item.name}</span>
      <input
        type="text"
        className="item-note"
        placeholder="备注"
        value={item.note ?? ''}
        disabled={props.mutatingDisabled}
        onChange={(e) => props.onNoteChange(e.target.value)}
        aria-label={`${item.name} 备注`}
      />
      <button
        type="button"
        className="item-delete"
        disabled={props.mutatingDisabled}
        onClick={props.onDelete}
        aria-label={`删除 ${item.name}`}
      >
        删除
      </button>
    </li>
  )
}
