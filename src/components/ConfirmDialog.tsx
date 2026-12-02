import { useId } from 'react'
import { useModal } from '../lib/useModal'
import { ModalPortal } from './ModalPortal'

export function ConfirmDialog(props: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const id = useId()
  const titleId = `confirm-title-${id}`
  const descriptionId = `confirm-description-${id}`
  const modalRef = useModal(props.open, props.onCancel)
  if (!props.open) return null
  return (
    <ModalPortal>
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onCancel()
      }}
    >
      <div
        ref={modalRef}
        className="modal confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
      >
        <div className="modal-header">
          <h2 id={titleId}>{props.title}</h2>
        </div>
        <div className="modal-body">
          <p id={descriptionId}>{props.message}</p>
        </div>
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
    </ModalPortal>
  )
}
