import type { ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { cn } from '../../lib/utils'

interface AlertProps {
  variant?: 'info' | 'success' | 'error'
  title?: string
  children: ReactNode
  className?: string
}

export function Alert({ variant = 'info', title, children, className }: AlertProps) {
  const styles = {
    info: 'border-border-strong bg-forest-soft/60 text-charcoal',
    success: 'border-leaf bg-leaf-soft text-charcoal',
    error: 'border-danger/40 bg-danger-soft text-danger',
  }[variant]

  const Icon = variant === 'error' ? AlertCircle : variant === 'success' ? CheckCircle2 : Info

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn('flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm', styles, className)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <div className="text-sm leading-relaxed">{children}</div>
      </div>
    </div>
  )
}
