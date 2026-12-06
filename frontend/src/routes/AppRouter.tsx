import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { LoadingState } from '../components/common/LoadingState'
import { useAuth } from '../hooks/useAuth'
import { AdminLayout } from '../layouts/AdminLayout'
import { CommunityLayout } from '../layouts/CommunityLayout'
import { ConsultantWorkspaceLayout } from '../layouts/ConsultantWorkspaceLayout'
import { AdminAuditLogsPage } from '../pages/admin/AdminAuditLogsPage'
import { AdminModerationPage } from '../pages/admin/AdminModerationPage'
import { AdminOverviewPage } from '../pages/admin/AdminOverviewPage'
import { AdminReportsPage } from '../pages/admin/AdminReportsPage'
import { AdminSettingsPage } from '../pages/admin/AdminSettingsPage'
import { AdminUsersPage } from '../pages/admin/AdminUsersPage'
import { AdminVerificationsPage } from '../pages/admin/AdminVerificationsPage'
import { AdminLoginPage } from '../pages/auth/AdminLoginPage'
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage'
import { LoginPage } from '../pages/auth/LoginPage'
import { RegisterPage } from '../pages/auth/RegisterPage'
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage'
import { AccountSettingsPage } from '../pages/community/AccountSettingsPage'
import { CommunityFeedPage } from '../pages/community/CommunityFeedPage'
import { CreatePostPage } from '../pages/community/CreatePostPage'
import { PostDetailPage } from '../pages/community/PostDetailPage'
import { ProfilePage } from '../pages/community/ProfilePage'
import { PublicProfilePage } from '../pages/community/PublicProfilePage'
import { SavedPostsPage } from '../pages/community/SavedPostsPage'
import { ConsultantHistoryPage } from '../pages/consultant/ConsultantHistoryPage'
import { ConsultantOverviewPage } from '../pages/consultant/ConsultantOverviewPage'
import { ConsultantProfilePage } from '../pages/consultant/ConsultantProfilePage'
import { ConsultantQueuePage } from '../pages/consultant/ConsultantQueuePage'
import { AgriculturalMapPage } from '../pages/map/AgriculturalMapPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { GuestOnlyRoute, ProtectedRoute, RoleRoute } from './RouteGuards'
import {
  getDefaultRouteForRole,
  isEligibleAuthenticatedUser,
} from './routeAuthorization'

function RootRedirect() {
  const { user, isAuthenticated, isLoading } = useAuth()
  if (isLoading) {
    return <LoadingState fullScreen label="Loading LeafLens..." />
  }
  if (!isAuthenticated || !isEligibleAuthenticatedUser(user)) {
    return <Navigate to="/login" replace />
  }
  return <Navigate to={getDefaultRouteForRole(user.role)} replace />
}

/**
 * Ensures ADMIN users stay inside AdminLayout (without post-creation or consultant controls)
 * even when inspecting shared read routes like /map, /posts/:postId, or /users/:userId.
 */
function RoleScopedLayout() {
  const { user } = useAuth()
  return isEligibleAuthenticatedUser(user) && user.role === 'ADMIN' ? (
    <AdminLayout />
  ) : (
    <CommunityLayout />
  )
}

export function AppRoutes() {
  return (
    <Routes>
        <Route path="/" element={<RootRedirect />} />

        {/* Guest-only authentication & onboarding routes */}
        <Route element={<GuestOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/consultant/apply"
            element={<RegisterPage initialMode="CONSULTANT" />}
          />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
        </Route>

        {/* Farmer & verified Consultant community routes */}
        <Route element={<RoleRoute allowedRoles={['FARMER', 'CONSULTANT']} />}>
          <Route element={<CommunityLayout />}>
            <Route path="/community" element={<CommunityFeedPage />} />
            <Route path="/posts/create" element={<CreatePostPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/profile/settings" element={<AccountSettingsPage />} />
            <Route path="/saved" element={<SavedPostsPage />} />
          </Route>
        </Route>

        {/* Verified Consultant workspace (CONSULTANT role implies approved verification) */}
        <Route element={<RoleRoute allowedRoles={['CONSULTANT']} />}>
          <Route element={<CommunityLayout />}>
            <Route path="/consultant/workspace" element={<ConsultantWorkspaceLayout />}>
              <Route index element={<ConsultantOverviewPage />} />
              <Route path="queue" element={<ConsultantQueuePage />} />
              <Route path="history" element={<ConsultantHistoryPage />} />
              <Route path="profile" element={<ConsultantProfilePage />} />
            </Route>
          </Route>
        </Route>

        {/* Shared read routes (CommunityLayout for Farmer/Consultant, AdminLayout for Admin) */}
        <Route element={<ProtectedRoute />}>
          <Route element={<RoleScopedLayout />}>
            <Route path="/posts/:postId" element={<PostDetailPage />} />
            <Route path="/users/:userId" element={<PublicProfilePage />} />
            <Route path="/map" element={<AgriculturalMapPage />} />
          </Route>
        </Route>

        {/* Admin-only application routes */}
        <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin" element={<AdminOverviewPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/verifications" element={<AdminVerificationsPage />} />
            <Route path="/admin/moderation" element={<AdminModerationPage />} />
            <Route path="/admin/reports" element={<AdminReportsPage />} />
            <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />
            <Route path="/admin/settings" element={<AdminSettingsPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
  )
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
