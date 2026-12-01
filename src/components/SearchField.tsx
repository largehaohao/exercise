import { useRef } from 'react'
import { Icon } from './Icon'

export function SearchField(props: {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder?: string
  className?: string
  inputClassName?: string
  autoFocus?: boolean
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const className = ['search-field', props.className].filter(Boolean).join(' ')

  function clear() {
    props.onChange('')
    // Clearing is a continuation of the search task; keep the keyboard and
    // caret where the user expects them instead of forcing a second tap.
    inputRef.current?.focus()
  }

  return (
    <div className={className}>
      <span className="search-field-icon" aria-hidden="true">
        <Icon name="search" size={16} />
      </span>
      <input
        ref={inputRef}
        type="search"
        autoFocus={props.autoFocus}
        className={props.inputClassName}
        value={props.value}
        placeholder={props.placeholder}
        aria-label={props.label}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.value ? (
        <button
          type="button"
          className="search-field-clear"
          aria-label={`清除${props.label}`}
          onClick={clear}
        >
          <Icon name="close" size={14} />
        </button>
      ) : null}
    </div>
  )
}
