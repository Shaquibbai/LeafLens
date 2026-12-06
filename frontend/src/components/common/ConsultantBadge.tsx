import { CheckCircle2 } from 'lucide-react'
import { cn } from '../../lib/utils'

interface ConsultantBadgeProps {
  className?: string
  compact?: boolean
}

export function ConsultantBadge({ className, compact = false }: ConsultantBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-xs font-semibold text-forest',
        className,
      )}
    >
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
      <span>{compact ? 'Verified' : 'Verified consultant'}</span>
    </span>
  )
}
