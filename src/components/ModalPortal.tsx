import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * Renders dialog content outside `#root`.
 *
 * `useModal` marks the app root `inert` while a dialog is open so the page
 * behind it leaves the tab order and the a11y tree. Modals nested inside that
 * root would be disabled along with it, so they have to live beside it.
 */
export function ModalPortal(props: { children: ReactNode }) {
  return createPortal(props.children, document.body)
}
