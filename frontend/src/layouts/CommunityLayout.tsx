import {
  Leaf,
  LogOut,
  Map as MapIcon,
  Plus,
  ShieldCheck,
  User,
} from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { BrandLogo } from '../components/common/BrandLogo'
import { UserAvatar } from '../components/common/UserAvatar'
import { COMMUNITY_NAV_ITEMS, type NavItem } from '../constants/navigation'
import { useAuth } from '../hooks/useAuth'
import { cn } from '../lib/utils'

function NavIcon({ name }: { name: NavItem['iconName'] }) {
  switch (name) {
    case 'leaf':
      return <Leaf className="h-4 w-4 shrink-0" />
    case 'map':
      return <MapIcon className="h-4 w-4 shrink-0" />
    case 'plus':
      return <Plus className="h-4 w-4 shrink-0" />
    case 'user':
      return <User className="h-4 w-4 shrink-0" />
    default:
      return <Leaf className="h-4 w-4 shrink-0" />
  }
}

export function CommunityLayout() {
  const { user, isConsultant, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/login')
  }

  return (
    <div className="min-h-screen bg-ivory text-charcoal">
      {/* Desktop & tablet top header */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/community" className="shrink-0 focus-visible:outline-none">
            <BrandLogo />
          </Link>

          {/* Desktop navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1.5 md:flex"
          >
            {COMMUNITY_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                    item.isPrimaryCta
                      ? 'bg-forest text-white hover:bg-forest-hover'
                      : isActive
                        ? 'bg-forest-soft text-forest font-semibold'
                        : 'text-charcoal hover:bg-surface-muted',
                  )
                }
              >
                <NavIcon name={item.iconName} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Right side: consultant workspace shortcut + user summary / logout */}
          <div className="flex items-center gap-2 sm:gap-3">
            {isConsultant && (
              <NavLink
                to="/consultant/workspace"
                className={({ isActive }) =>
                  cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-forest-soft text-forest font-semibold'
                      : 'text-charcoal-muted hover:bg-surface-muted hover:text-charcoal',
                  )
                }
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-forest" />
                <span>Consultant workspace</span>
              </NavLink>
            )}

            {user && (
              <div className="flex items-center gap-2 border-l border-border-subtle pl-2 sm:pl-3">
                <Link
                  to="/profile"
                  aria-label="Open profile"
                  className="hidden items-center gap-2 rounded-lg p-1 hover:bg-surface-muted sm:inline-flex"
                >
                  <UserAvatar name={user.name} avatarUrl={user.avatarUrl} size="sm" />
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  title="Log out"
                  aria-label="Log out"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-charcoal-muted transition-colors hover:bg-surface-muted hover:text-charcoal cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden lg:inline">Log out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main page body */}
      <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
        <Outlet />
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface md:hidden"
      >
        <div className="grid grid-cols-4">
          {COMMUNITY_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors',
                  isActive
                    ? 'bg-forest-soft/70 text-forest font-semibold'
                    : 'text-charcoal-muted hover:text-charcoal',
                )
              }
            >
              <NavIcon name={item.iconName} />
              <span>{item.mobileLabel ?? item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
