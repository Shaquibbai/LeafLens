import { Link } from 'react-router-dom'
import { EmptyState } from '../components/common/EmptyState'
import { Button } from '../components/ui/button'
import { useAuth } from '../hooks/useAuth'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import {
  getDefaultRouteForRole,
  isEligibleAuthenticatedUser,
} from '../routes/routeAuthorization'

export function NotFoundPage() {
  useDocumentTitle('Page not found')
  const { user, isAuthenticated } = useAuth()
  const homePath =
    isAuthenticated && isEligibleAuthenticatedUser(user)
      ? getDefaultRouteForRole(user.role)
      : '/login'

  return (
    <div className="flex min-h-screen items-center justify-center bg-ivory px-4">
      <div className="w-full max-w-md">
        <EmptyState
          title="Page not found"
          description="The page you requested does not exist or may have moved."
          action={
            <Button asChild>
              <Link to={homePath}>Return home</Link>
            </Button>
          }
        />
      </div>
    </div>
  )
}
