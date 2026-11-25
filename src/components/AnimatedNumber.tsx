import { useEffect, useRef, useState } from 'react'

/**
 * Smoothly interpolates numeric readouts (completion percentage, counts, stats)
 * while respecting `prefers-reduced-motion` and avoiding layout jitter via
 * tabular numerals in CSS.
 */
export function AnimatedNumber(props: { value: number; durationMs?: number }) {
  const { value, durationMs = 360 } = props
  const [display, setDisplay] = useState(value)
  const currentRef = useRef(value)

  useEffect(() => {
    const startValue = currentRef.current
    if (startValue === value) return

    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (
      Math.abs(value - startValue) <= 1 ||
      reduceMotion ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      currentRef.current = value
      setDisplay(value)
      return
    }

    let rafId = 0
    const startTime = performance.now()
    const delta = value - startValue

    const step = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(1, elapsed / durationMs)
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = Math.round(startValue + delta * eased)
      currentRef.current = next
      setDisplay(next)
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step)
      } else {
        currentRef.current = value
        setDisplay(value)
      }
    }

    rafId = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(rafId)
  }, [value, durationMs])

  return <>{display}</>
}
