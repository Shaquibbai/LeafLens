import { useState } from 'react'
import { cn } from '../../lib/utils'
import type { PostImage } from '../../types/post'

interface ImageGalleryProps {
  images: PostImage[]
  cropName: string
}

export function ImageGallery({ images, cropName }: ImageGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0)
  const safeIndex = selectedIndex < images.length ? selectedIndex : 0
  const activeImage = images[safeIndex]

  if (!activeImage) return null

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface-muted">
        <img
          src={activeImage.url}
          alt={activeImage.altText || `${cropName} observation photograph`}
          className="aspect-[16/10] w-full object-cover object-center"
        />
      </div>

      {images.length > 1 && (
        <div className="flex flex-wrap gap-2.5" role="list" aria-label="Observation thumbnails">
          {images.map((image, idx) => {
            const isActive = idx === safeIndex
            return (
              <button
                key={image.id}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                aria-label={`View photo ${idx + 1} of ${images.length}`}
                aria-pressed={isActive}
                className={cn(
                  'overflow-hidden rounded-lg border-2 transition-all cursor-pointer',
                  isActive
                    ? 'border-forest ring-2 ring-forest/20'
                    : 'border-border-subtle opacity-80 hover:opacity-100',
                )}
              >
                <img
                  src={image.url}
                  alt={image.altText || `${cropName} thumbnail ${idx + 1}`}
                  className="h-16 w-24 object-cover object-center sm:h-20 sm:w-28"
                />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
