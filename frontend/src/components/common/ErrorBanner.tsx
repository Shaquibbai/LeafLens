import { Alert } from '../ui/alert'

interface ErrorBannerProps {
  message?: string | null
  title?: string
  className?: string
}

export function ErrorBanner({ message, title, className }: ErrorBannerProps) {
  if (!message) return null
  return (
    <Alert variant="error" title={title} className={className}>
      {message}
    </Alert>
  )
}
