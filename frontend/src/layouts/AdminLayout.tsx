import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { BrandLogo } from '../components/common/BrandLogo'
import { UserAvatar } from '../components/common/UserAvatar'
import { ADMIN_NAV_ITEMS } from '../constants/navigation'
import { useAuth } from '../hooks/useAuth'
import { cn } from '../lib/utils'

export function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/admin/login')
  }

  return (
    <div className="min-h-screen bg-ivory text-charcoal">
      {/* Forest green administrative header */}
      <header className="bg-forest text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <NavLink to="/admin" className="focus-visible:outline-none">
            <BrandLogo tone="light" badge="Admin" />
          </NavLink>

          <div className="flex items-center gap-4 text-sm">
            {user && (
              <Link
                to="/admin/settings"
                className="flex items-center gap-2 text-white/90 hover:text-white transition-colors"
                aria-label="Account settings"
              >
                <UserAvatar
                  name={user.name}
                  avatarUrl={user.avatarUrl}
                  size="sm"
                  tone="solid"
                  className="border border-white/30"
                />
                <span className="hidden sm:inline">{user.name}</span>
              </Link>
            )}
            <NavLink
              to="/admin/settings"
              className={({ isActive }) =>
                cn(
                  'font-medium text-white underline-offset-4 hover:underline',
                  isActive && 'underline',
                )
              }
            >
              Settings
            </NavLink>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="font-medium text-white underline-offset-4 hover:underline cursor-pointer"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      {/* Admin pill navigation */}
      <div className="border-b border-border-subtle bg-ivory">
        <nav
          aria-label="Administration navigation"
          className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-4 py-4 sm:px-6"
        >
          {ADMIN_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/admin'}
              className={({ isActive }) =>
                cn(
                  'shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'border-forest bg-forest text-white'
                    : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <main className="mx-auto w-full max-w-6xl px-4 pb-12 pt-4 sm:px-6">
        <Outlet />
      </main>
    </div>
  )
}
