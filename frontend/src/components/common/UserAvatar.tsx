import { useState } from 'react'
import { cn, getInitials } from '../../lib/utils'

interface UserAvatarProps {
  name: string
  avatarUrl?: string | null
  size?: 'sm' | 'md' | 'lg'
  tone?: 'soft' | 'solid'
  className?: string
}

export function UserAvatar({
  name,
  avatarUrl,
  size = 'md',
  tone = 'soft',
  className,
}: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const normalizedAvatarUrl =
    typeof avatarUrl === 'string' && avatarUrl.trim() ? avatarUrl.trim() : null

  const sizeClasses = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-14 w-14 text-lg',
  }[size]

  const toneClasses =
    tone === 'solid'
      ? 'bg-forest text-white'
      : 'bg-forest-soft text-forest border border-border-subtle'

  if (normalizedAvatarUrl && failedSrc !== normalizedAvatarUrl) {
    return (
      <img
        src={normalizedAvatarUrl}
        alt={name}
        onError={() => setFailedSrc(normalizedAvatarUrl)}
        className={cn(
          'rounded-full object-cover shrink-0',
          sizeClasses,
          className,
        )}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-bold',
        sizeClasses,
        toneClasses,
        className,
      )}
    >
      {getInitials(name)}
    </span>
  )
}
