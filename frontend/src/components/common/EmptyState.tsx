import type { ReactNode } from 'react'
import { Sprout } from 'lucide-react'
import { cn } from '../../lib/utils'

interface EmptyStateProps {
  title: string
  description: string
  action?: ReactNode
  icon?: ReactNode
  className?: string
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface/70 px-6 py-12 text-center',
        className,
      )}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-forest-soft text-forest">
        {icon ?? <Sprout className="h-5 w-5" />}
      </div>
      <h3 className="text-base font-semibold text-charcoal">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-charcoal-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
