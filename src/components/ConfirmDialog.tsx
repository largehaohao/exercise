export function ConfirmDialog(props: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  if (!props.open) return null
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal" role="dialog" aria-labelledby="confirm-title">
        <h2 id="confirm-title">{props.title}</h2>
        <p>{props.message}</p>
        <div className="modal-actions">
          <button type="button" onClick={props.onCancel}>
            取消
          </button>
          <button type="button" className="danger" onClick={props.onConfirm}>
            {props.confirmLabel ?? '确认'}
          </button>
        </div>
      </div>
    </div>
  )
}
