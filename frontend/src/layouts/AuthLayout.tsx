import type { ReactNode } from 'react'
import { BrandLogo } from '../components/common/BrandLogo'

interface AuthLayoutProps {
  mode?: 'community' | 'admin'
  heroImageSrc?: string
  heroImageAlt?: string
  quoteTitle?: string
  quoteBody?: string
  children: ReactNode
}

export function AuthLayout({
  mode = 'community',
  heroImageSrc,
  heroImageAlt = 'Agricultural field in Bangladesh',
  quoteTitle,
  quoteBody,
  children,
}: AuthLayoutProps) {
  if (mode === 'admin') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-forest px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surface p-8 shadow-xl">
          <BrandLogo className="mb-6" />
          {children}
        </div>
      </div>
    )
  }

  return (
    <div className="grid min-h-screen bg-ivory lg:grid-cols-2">
      {/* Left editorial hero column */}
      <aside className="relative hidden overflow-hidden bg-forest lg:flex lg:flex-col lg:justify-between lg:p-10">
        {heroImageSrc ? (
          <>
            <img
              src={heroImageSrc}
              alt={heroImageAlt}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-forest/80 via-forest/20 to-transparent"
            />
          </>
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(120,150,91,0.32),transparent_55%),linear-gradient(165deg,#244B38_0%,#1B3829_100%)]"
          />
        )}

        <div className="relative z-10 flex items-center justify-between">
          <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs">
            Bangladesh Agricultural Community
          </span>
        </div>

        {(quoteTitle || quoteBody) && (
          <div className="relative z-10 max-w-md rounded-2xl bg-ivory/95 p-6 shadow-lg backdrop-blur-xs">
            {quoteTitle && (
              <h2 className="font-editorial text-2xl font-bold leading-snug text-charcoal">
                {quoteTitle}
              </h2>
            )}
            {quoteBody && (
              <p className="mt-2 text-sm leading-relaxed text-charcoal-muted">{quoteBody}</p>
            )}
          </div>
        )}
      </aside>

      {/* Right form column */}
      <main className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <BrandLogo className="mb-7" />
          {children}
        </div>
      </main>
    </div>
  )
}
