import { Lock, Settings } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ConsultantBadge } from '../../components/common/ConsultantBadge'
import { Button } from '../../components/ui/button'
import { getCropById } from '../../constants/crops'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function ConsultantProfilePage() {
  useDocumentTitle('Consultant profile')
  const { user } = useAuth()
  if (!user) return null

  const cropNames = user.mainCropIds
    .map((id) => getCropById(id)?.name)
    .filter((name): name is string => Boolean(name))

  const verifiedSince = user.verifiedAt
    ? new Date(user.verifiedAt).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Verified'

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border-subtle bg-surface p-6 shadow-(--ll-shadow-card) space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-editorial text-2xl font-bold text-charcoal">
                {user.name}
              </h2>
              <ConsultantBadge />
            </div>
            <p className="text-xs text-charcoal-muted">
              Verified on {verifiedSince} · Changes to verified credentials require administrator re-verification.
            </p>
          </div>

          <Button variant="outline" size="sm" asChild>
            <Link to="/profile/settings">
              <Settings className="h-3.5 w-3.5" />
              <span>Personal settings</span>
            </Link>
          </Button>
        </div>

        <dl className="grid gap-4 border-t border-border-subtle pt-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-charcoal-muted">
              <Lock className="h-3 w-3" />
              <span>Professional designation</span>
            </dt>
            <dd className="mt-1 font-semibold text-charcoal">
              {user.designation ?? 'Verified agricultural consultant'}
            </dd>
          </div>

          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-charcoal-muted">
              <Lock className="h-3 w-3" />
              <span>Organization</span>
            </dt>
            <dd className="mt-1 font-semibold text-charcoal">
              {user.organization ?? 'Agricultural extension institution'}
            </dd>
          </div>

          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-charcoal-muted">
              <Lock className="h-3 w-3" />
              <span>Specialization</span>
            </dt>
            <dd className="mt-1 font-semibold text-charcoal">
              {user.specialization ?? 'General agronomy'}
            </dd>
          </div>

          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-charcoal-muted">
              <Lock className="h-3 w-3" />
              <span>Experience</span>
            </dt>
            <dd className="mt-1 font-semibold text-charcoal">
              {user.yearsExperience != null ? `${user.yearsExperience} years` : 'Verified'}
            </dd>
          </div>

          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-charcoal-muted">
              <Lock className="h-3 w-3" />
              <span>Verified service district</span>
            </dt>
            <dd className="mt-1 font-semibold text-charcoal">
              {user.serviceDistrictName ?? user.districtName ?? 'Bangladesh'}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium text-charcoal-muted">
              Main crops (editable preference)
            </dt>
            <dd className="mt-1 font-semibold text-charcoal">
              {cropNames.length > 0 ? cropNames.join(', ') : 'All crops'}
            </dd>
          </div>
        </dl>

        <div className="rounded-xl border border-border-subtle bg-forest-soft/50 p-4 text-xs leading-relaxed text-charcoal-muted">
          <strong className="text-charcoal">Why verified credentials are locked:</strong>{' '}
          Farmers rely on verified consultant badges and institutional credentials when acting on disease confirmations. You can still update your display name, password, personal contact info, residential district, and crop preferences in{' '}
          <Link to="/profile/settings" className="font-semibold text-forest underline">
            Account settings
          </Link>
          .
        </div>
      </section>
    </div>
  )
}
