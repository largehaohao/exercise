import type { KeyboardEvent as ReactKeyboardEvent } from 'react'

/**
 * True while an input method is composing text. Enter then picks a candidate
 * and Escape dismisses the candidate window; neither is meant for the form.
 * Safari ends the composition before keydown and only leaves keyCode 229.
 */
export function isComposing(event: KeyboardEvent | ReactKeyboardEvent): boolean {
  const native = 'nativeEvent' in event ? event.nativeEvent : event
  return native.isComposing || native.keyCode === 229
}
