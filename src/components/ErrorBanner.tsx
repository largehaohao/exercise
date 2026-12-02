import { Icon } from './Icon'

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="error-banner">
      <Icon name="spark" size={14} />
      <span>{message}</span>
    </div>
  )
}
