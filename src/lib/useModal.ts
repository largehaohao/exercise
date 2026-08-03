import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

const modalStack: Array<() => void> = []

export function useModal(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return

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
    document.addEventListener('keydown', onKeyDown)
    return () => {
      const i = modalStack.indexOf(myClose!)
      if (i >= 0) modalStack.splice(i, 1)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return ref
}
