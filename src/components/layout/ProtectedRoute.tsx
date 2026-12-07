import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'
import { useTranslation } from 'react-i18next'
import type { UserRole } from '@/types'
import { Dumbbell } from 'lucide-react'

interface ProtectedRouteProps {
  allowedRoles?: UserRole[]
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { t } = useTranslation()
  const { session, profile, isInitialized, isLoading } = useAuthStore()
  const location = useLocation()

  if (!isInitialized || isLoading) {
    return (
      <div className="min-h-screen bg-surface-50 dark:bg-surface-950 flex flex-col items-center justify-center">
        <div className="h-12 w-12 rounded-2xl bg-primary-600 text-white flex items-center justify-center animate-pulse shadow-lg shadow-primary-500/30 mb-4">
          <Dumbbell className="h-6 w-6" />
        </div>
        <p className="text-sm font-medium text-surface-500 animate-pulse">
          {t('common.loading')}
        </p>
      </div>
    )
  }

  // Not logged in -> send to login
  if (!session || !profile) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // Deactivated user -> kick out
  if (!profile.is_active) {
    return <Navigate to="/login?error=account_inactive" replace />
  }

  // Mandatory password change check - lock out all normal screens until changed
  // app_metadata is the authoritative server-controlled flag; user_metadata is secondary
  const mustChangePassword =
    Boolean(session.user?.app_metadata?.must_change_password) ||
    Boolean(session.user?.user_metadata?.must_change_password)

  if (mustChangePassword) {
    return <Navigate to="/reset-password?mandatory=true" replace />
  }

  // Trainees are strictly prohibited from Web Application staff areas, unless explicitly allowed
  if (profile.role === 'trainee' && !allowedRoles?.includes('trainee')) {
    return <Navigate to="/login?error=trainee_web_access_denied" replace />
  }

  // Role check
  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    // Redirect to their respective home dashboard
    if (profile.role === 'owner') {
      return <Navigate to="/owner/dashboard" replace />
    } else if (profile.role === 'trainer') {
      return <Navigate to="/trainer/dashboard" replace />
    } else {
      return <Navigate to="/login" replace />
    }
  }

  return <Outlet />
}

