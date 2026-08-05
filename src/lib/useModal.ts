import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

const modalStack: Array<() => void> = []

/** Number of open modals, so nested dialogs release the background only once
 *  the last one closes rather than when the first of them unmounts. */
let openCount = 0
let restoreOverflow = ''

/** The app root sits beside the modals; making it inert takes the whole page
 *  behind the dialog out of the tab order and the a11y tree, which a
 *  Tab-wrapping trap alone cannot do (clicking the background escapes it). */
function appRoot(): HTMLElement | null {
  return document.getElementById('root')
}

function lockBackground() {
  if (openCount++ > 0) return
  restoreOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  const root = appRoot()
  if (root) {
    root.setAttribute('inert', '')
    root.setAttribute('aria-hidden', 'true')
  }
}

function unlockBackground() {
  if (--openCount > 0) return
  openCount = 0
  document.body.style.overflow = restoreOverflow
  const root = appRoot()
  if (root) {
    root.removeAttribute('inert')
    root.removeAttribute('aria-hidden')
  }
}

export function useModal(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  const restoreFocusRef = useRef<HTMLElement | null>(null)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const el = ref.current
    if (el) {
      const first = el.querySelector<HTMLElement>(FOCUSABLE)
      ;(first ?? el).focus()
    }

    let myClose: (() => void) | undefined
    const isTop = () =>
      myClose != null && modalStack[modalStack.length - 1] === myClose

    function onKeyDown(e: KeyboardEvent) {
      if (!isTop()) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !el) return
      const focusables = Array.from(
        el.querySelectorAll<HTMLElement>(FOCUSABLE),
      )
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement
      if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }

    myClose = onCloseRef.current
    modalStack.push(myClose)
    lockBackground()
    document.addEventListener('keydown', onKeyDown)
    return () => {
      const i = modalStack.indexOf(myClose!)
      if (i >= 0) modalStack.splice(i, 1)
      unlockBackground()
      document.removeEventListener('keydown', onKeyDown)
      restoreFocusRef.current?.focus()
      restoreFocusRef.current = null
    }
  }, [open])

  return ref
}
