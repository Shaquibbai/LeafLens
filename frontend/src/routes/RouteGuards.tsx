import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { LoadingState } from '../components/common/LoadingState'
import { useAuth } from '../hooks/useAuth'
import type { UserRole } from '../types/auth'
import {
  getDefaultRouteForRole,
  isEligibleAuthenticatedUser,
  resolvePostLoginDestination,
} from './routeAuthorization'

/**
 * Note: Frontend route guards only improve UX and navigation flow.
 * Every protected operation must still be enforced by backend authorization.
 */
export function ProtectedRoute() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <LoadingState fullScreen label="Restoring your session..." />
  }

  if (!isAuthenticated || !isEligibleAuthenticatedUser(user)) {
    const from = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to="/login" replace state={{ from }} />
  }

  return <Outlet />
}

export function RoleRoute({ allowedRoles }: { allowedRoles: UserRole[] }) {
  const { user, isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <LoadingState fullScreen label="Checking access..." />
  }

  if (!isAuthenticated || !isEligibleAuthenticatedUser(user)) {
    const fallbackLogin =
      allowedRoles.includes('ADMIN') && allowedRoles.length === 1
        ? '/admin/login'
        : '/login'
    const from = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to={fallbackLogin} replace state={{ from }} />
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={getDefaultRouteForRole(user.role)} replace />
  }

  return <Outlet />
}

export function GuestOnlyRoute() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <LoadingState fullScreen label="Loading LeafLens..." />
  }

  if (isAuthenticated && isEligibleAuthenticatedUser(user)) {
    const rawFrom = (location.state as { from?: unknown } | null)?.from
    return (
      <Navigate to={resolvePostLoginDestination(user, rawFrom)} replace />
    )
  }

  return <Outlet />
}
