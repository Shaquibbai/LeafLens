import { Link } from 'react-router-dom'
import { EmptyState } from '../components/common/EmptyState'
import { Button } from '../components/ui/button'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

interface PhasePlaceholderPageProps {
  title: string
  phase: string
  description: string
  actionLabel?: string
  actionTo?: string
}

export function PhasePlaceholderPage({
  title,
  phase,
  description,
  actionLabel,
  actionTo,
}: PhasePlaceholderPageProps) {
  useDocumentTitle(title)

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-flex rounded-full bg-forest-soft px-3 py-1 text-xs font-semibold text-forest">
          {phase}
        </span>
        <h1 className="mt-2 font-editorial text-3xl font-bold text-charcoal">{title}</h1>
      </div>

      <EmptyState
        title={`${title} is queued for ${phase}`}
        description={description}
        action={
          actionLabel && actionTo ? (
            <Button variant="outline" asChild>
              <Link to={actionTo}>{actionLabel}</Link>
            </Button>
          ) : undefined
        }
      />
    </div>
  )
}
