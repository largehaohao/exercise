import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

type ToastKind = 'error' | 'success'
type ToastAction = {
  label: string
  onAction: () => void
}
type Toast = {
  kind: ToastKind
  message: string
  action?: ToastAction
  delayMs?: number
}

const ReportContext = createContext<(toast: Toast) => void>(() => {})

const ERROR_MS = 6000
const SUCCESS_MS = 2600
const UNDO_MS = 8000

export function ErrorProvider(props: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(
      () => setToast(null),
      toast.delayMs ??
        (toast.kind === 'error' ? ERROR_MS : toast.action ? UNDO_MS : SUCCESS_MS),
    )
    return () => window.clearTimeout(t)
  }, [toast])

  const report = useCallback((next: Toast) => setToast(next), [])

  return (
    <ReportContext.Provider value={report}>
      {toast ? (
        <div
          className={`error-banner error-banner-toast toast-${toast.kind}`}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="toast-message">{toast.message}</span>
          {toast.action ? (
            <button
              type="button"
              className="toast-undo"
              onClick={() => {
                setToast(null)
                toast.action!.onAction()
              }}
            >
              {toast.action.label}
            </button>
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
