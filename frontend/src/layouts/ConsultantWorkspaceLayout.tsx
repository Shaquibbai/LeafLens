import { ClipboardList, History, LayoutDashboard, UserCheck } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { ConsultantBadge } from '../components/common/ConsultantBadge'
import { UserAvatar } from '../components/common/UserAvatar'
import { useAuth } from '../hooks/useAuth'
import { cn } from '../lib/utils'

const WORKSPACE_TABS = [
  { label: 'Overview', to: '/consultant/workspace', end: true, icon: LayoutDashboard },
  { label: 'Review queue', to: '/consultant/workspace/queue', end: false, icon: ClipboardList },
  { label: 'Assessment history', to: '/consultant/workspace/history', end: false, icon: History },
  { label: 'Consultant profile', to: '/consultant/workspace/profile', end: false, icon: UserCheck },
] as const

export function ConsultantWorkspaceLayout() {
  const { user } = useAuth()
  if (!user) return null

  const verifiedDate = user.verifiedAt
    ? new Date(user.verifiedAt).toLocaleDateString('en-GB', {
        month: 'long',
        year: 'numeric',
      })
    : null

  return (
    <div className="space-y-6">
      {/* Verified consultant workspace header */}
      <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <UserAvatar
              name={user.name}
              avatarUrl={user.avatarUrl}
              size="lg"
              tone="solid"
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-editorial text-2xl font-bold text-charcoal sm:text-3xl">
                  {user.name}
                </h1>
                <ConsultantBadge />
              </div>
              <p className="text-sm text-charcoal-muted">
                {user.designation ?? 'Verified agricultural consultant'}
                {user.organization ? ` · ${user.organization}` : ''}
              </p>
              <p className="text-xs text-charcoal-muted">
                {user.specialization ?? 'Agricultural extension'} · Service area:{' '}
                <strong className="font-semibold text-charcoal">
                  {user.serviceDistrictName ?? user.districtName ?? 'Bangladesh'}
                </strong>
                {verifiedDate ? ` · Verified since ${verifiedDate}` : ''}
              </p>
            </div>
          </div>

          <p className="rounded-lg bg-forest-soft/70 px-3 py-2 text-xs text-forest sm:max-w-[240px]">
            Nationwide review enabled. Reports matching your service district or crops are prioritized first.
          </p>
        </div>

        {/* Workspace navigation tabs */}
        <nav
          aria-label="Consultant workspace navigation"
          className="flex items-center gap-2 overflow-x-auto border-t border-border-subtle pt-4"
        >
          {WORKSPACE_TABS.map((tab) => {
            const Icon = tab.icon
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  cn(
                    'inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors',
                    isActive
                      ? 'border-forest bg-forest text-white'
                      : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                  )
                }
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </NavLink>
            )
          })}
        </nav>
      </section>

      <Outlet />
    </div>
  )
}
