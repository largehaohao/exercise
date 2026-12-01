import { useModal } from '../lib/useModal'
import { ModalPortal } from './ModalPortal'

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['⌘', 'K'], label: '打开快捷命令面板（搜动作 / 跳转）' },
  { keys: ['←', '→'], label: '切换前一天 / 后一天' },
  { keys: ['T'], label: '快速回到今天' },
  { keys: ['A'], label: '从动作库添加训练项（今日）' },
  { keys: ['C'], label: '打开复制训练日 / 模板弹窗（今日）' },
  { keys: ['R'], label: '开启或关闭组间休息计时器（今日）' },
  { keys: ['F'], label: '开启或退出专注训练模式（今日）' },
  { keys: ['1', '2', '3'], label: '切换 今日 / 动作库 / 历史' },
  { keys: ['D'], label: '切换 暗色高奢 / 浅色运动 主题' },
  { keys: ['?'], label: '打开或关闭快捷键说明' },
  { keys: ['Esc'], label: '关闭弹窗或退出专注模式' },
]

export function ShortcutSheet(props: { open: boolean; onClose: () => void }) {
  const modalRef = useModal(props.open, props.onClose)
  if (!props.open) return null

  return (
    <ModalPortal>
      <div
        className="modal-backdrop"
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) props.onClose()
        }}
      >
        <div
          ref={modalRef}
          className="modal shortcut-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcut-title"
          tabIndex={-1}
        >
          <div className="modal-header">
            <div>
              <h2 id="shortcut-title">键盘快捷键</h2>
              <p className="modal-subtitle">在非输入状态下可直接单键触发</p>
            </div>
            <button
              type="button"
              className="modal-close"
              aria-label="关闭"
              onClick={props.onClose}
            >
              <span aria-hidden>×</span>
            </button>
          </div>
          <div className="modal-body">
            <ul className="shortcut-list">
              {SHORTCUTS.map((item) => (
                <li key={item.label}>
                  <span>{item.label}</span>
                  <span className="shortcut-keys">
                    {item.keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
