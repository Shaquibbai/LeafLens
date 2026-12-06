import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold leading-none',
  {
    variants: {
      variant: {
        confirmed: 'bg-forest text-white',
        suspected:
          'border border-dashed border-terracotta-border bg-terracotta-soft text-charcoal',
        reviewRequired:
          'border border-dashed border-amber-warm bg-amber-soft text-charcoal',
        neutral: 'border border-border-strong bg-surface text-charcoal',
        softGreen: 'bg-forest-soft text-forest',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
