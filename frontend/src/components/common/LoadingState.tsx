import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'

interface LoadingStateProps {
  label?: string
  fullScreen?: boolean
  className?: string
}

export function LoadingState({
  label = 'Loading LeafLens...',
  fullScreen = false,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-3 text-charcoal-muted',
        fullScreen ? 'min-h-screen bg-ivory' : 'py-12',
        className,
      )}
    >
      <Loader2 className="h-6 w-6 animate-spin text-forest" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  )
}
