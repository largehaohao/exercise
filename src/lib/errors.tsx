import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

type ToastKind = 'error' | 'success'
type ToastAction = {
  label: string
  onAction: () => void
}
type Toast = {
  id: number
  kind: ToastKind
  message: string
  action?: ToastAction
  delayMs?: number
}

const ReportContext = createContext<(toast: Omit<Toast, 'id'>) => void>(() => {})

const ERROR_MS = 6000
const SUCCESS_MS = 2600
const UNDO_MS = 8000
const EXIT_MS = 180

export function ErrorProvider(props: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const [exiting, setExiting] = useState(false)
  const nextIdRef = useRef(1)
  const exitTimerRef = useRef(0)

  const duration = toast
    ? (toast.delayMs ??
      (toast.kind === 'error' ? ERROR_MS : toast.action ? UNDO_MS : SUCCESS_MS))
    : 0

  useEffect(() => {
    if (!toast) return
    setExiting(false)
    window.clearTimeout(exitTimerRef.current)
    const t = window.setTimeout(() => {
      setExiting(true)
      exitTimerRef.current = window.setTimeout(() => {
        setToast(null)
        setExiting(false)
      }, EXIT_MS)
    }, Math.max(200, duration - EXIT_MS))
    return () => {
      window.clearTimeout(t)
      window.clearTimeout(exitTimerRef.current)
    }
  }, [toast, duration])

  const report = useCallback((next: Omit<Toast, 'id'>) => {
    setExiting(false)
    setToast({ ...next, id: nextIdRef.current++ })
  }, [])

  return (
    <ReportContext.Provider value={report}>
      {toast ? (
        <div
          key={toast.id}
          className={`error-banner error-banner-toast toast-${toast.kind}${exiting ? ' is-exiting' : ''}`}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="toast-message">{toast.message}</span>
          {toast.action ? (
            <button
              type="button"
              className="toast-undo"
              onClick={() => {
                const action = toast.action!
                setToast(null)
                setExiting(false)
                action.onAction()
              }}
            >
              {toast.action.label}
            </button>
          ) : null}
          {toast.action ? (
            <span
              className="toast-countdown"
              aria-hidden="true"
              style={{ animationDuration: `${duration}ms` }}
            />
          ) : null}
        </div>
      ) : null}
      {props.children}
    </ReportContext.Provider>
  )
}

export function useReportError() {
  const report = useContext(ReportContext)
  return useCallback(
    (message: string) => report({ kind: 'error', message }),
    [report],
  )
}

export function useReportUndo() {
  const report = useContext(ReportContext)
  return useCallback(
    (message: string, action: ToastAction, delayMs?: number) =>
      report({ kind: 'success', message, action, delayMs }),
    [report],
  )
}

export function useReportSuccess() {
  const report = useContext(ReportContext)
  return useCallback(
    (message: string) => report({ kind: 'success', message }),
    [report],
  )
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export type MutationResult<T> = { ok: true; value: T } | { ok: false }

/**
 * Runs a mutation, surfacing failures as an error toast. Pass `success` to also
 * confirm the result — coarse-grained actions (adding, copying, saving) should,
 * while high-frequency ones (checking off an item) stay silent.
 */
export function useMutation() {
  const report = useContext(ReportContext)
  return useCallback(
    async function run<T>(
      fn: () => Promise<T>,
      label = '操作',
      success?: string | ((value: T) => string | undefined),
    ): Promise<MutationResult<T>> {
      try {
        const value = await fn()
        if (success) {
          const message =
            typeof success === 'function' ? success(value) : success
          if (message) report({ kind: 'success', message })
        }
        return { ok: true, value }
      } catch (err) {
        report({ kind: 'error', message: `${label}失败：${errorMessage(err)}` })
        return { ok: false }
      }
    },
    [report],
  )
}
