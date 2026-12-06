import { cn } from '../../lib/utils'

interface BrandLogoProps {
  tone?: 'dark' | 'light'
  showWordmark?: boolean
  badge?: string
  className?: string
}

export function BrandLogo({
  tone = 'dark',
  showWordmark = true,
  badge,
  className,
}: BrandLogoProps) {
  const isLight = tone === 'light'

  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M6 30C6 16 14 6 30 6C30 22 20 30 6 30Z"
          fill={isLight ? '#F5F5EC' : '#244B38'}
        />
        <circle cx="19" cy="17" r="5.5" fill={isLight ? '#244B38' : '#F5F5EC'} />
        <circle cx="19" cy="17" r="2.5" fill="#BD8066" />
      </svg>

      {showWordmark && (
        <span
          className={cn(
            'text-lg font-bold tracking-tight',
            isLight ? 'text-white' : 'text-charcoal',
          )}
        >
          LeafLens
        </span>
      )}

      {badge && (
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 text-xs font-semibold',
            isLight
              ? 'bg-white text-forest'
              : 'bg-forest-soft text-forest',
          )}
        >
          {badge}
        </span>
      )}
    </span>
  )
}
