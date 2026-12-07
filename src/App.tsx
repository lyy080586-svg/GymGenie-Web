import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import '@/lib/i18n'

// Layout & Protected Route Guard
import { AppLayout } from '@/components/layout/AppLayout'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'

// Auth Pages
import { LoginPage } from '@/pages/auth/LoginPage'
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage'

// Owner Pages
import { OwnerDashboardPage } from '@/pages/owner/OwnerDashboardPage'
import { TrainersPage } from '@/pages/owner/TrainersPage'
import { TraineesPage } from '@/pages/owner/TraineesPage'
import { SubscriptionsPage } from '@/pages/owner/SubscriptionsPage'
import { OwnerReportsPage } from '@/pages/owner/OwnerReportsPage'

// Trainer Pages
import { TrainerDashboardPage } from '@/pages/trainer/TrainerDashboardPage'
import { MyTraineesPage } from '@/pages/trainer/MyTraineesPage'
import { WorkoutPlansPage } from '@/pages/trainer/WorkoutPlansPage'
import { NutritionPlansPage } from '@/pages/trainer/NutritionPlansPage'
import { PerformanceReportsPage } from '@/pages/trainer/PerformanceReportsPage'
import { ProgressPhotosPage } from '@/pages/trainer/ProgressPhotosPage'

// Shared Pages
import { ExerciseLibraryPage } from '@/pages/shared/ExerciseLibraryPage'
import { FoodLibraryPage } from '@/pages/shared/FoodLibraryPage'
import { MessagesPage } from '@/pages/shared/MessagesPage'
import { NotificationsPage } from '@/pages/shared/NotificationsPage'
import { SettingsPage } from '@/pages/shared/SettingsPage'

// Root Redirection Helper
function RootRedirect() {
  const { session, profile, isInitialized, isLoading } = useAuthStore()

  if (!isInitialized || isLoading) {
    return (
      <div className="min-h-screen bg-surface-50 dark:bg-surface-950 flex items-center justify-center">
        <div className="h-6 w-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!session || !profile) {
    return <Navigate to="/login" replace />
  }

  // app_metadata is the authoritative server-controlled flag; user_metadata is secondary
  const mustChangePassword =
    Boolean(session.user?.app_metadata?.must_change_password) ||
    Boolean(session.user?.user_metadata?.must_change_password)

  if (mustChangePassword) {
    return <Navigate to="/reset-password?mandatory=true" replace />
  }

  if (profile.role === 'owner') {
    return <Navigate to="/owner/dashboard" replace />
  } else if (profile.role === 'trainer') {
    return <Navigate to="/trainer/dashboard" replace />
  }

  return <Navigate to="/login" replace />
}

export default function App() {
  const { initialize } = useAuthStore()
  const { theme, language } = useAppStore()

  useEffect(() => {
    // 1. Initialize Supabase Auth Session
    initialize()

    // 2. Apply theme & direction to html root
    if (theme === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }

    const dir = language === 'ar' ? 'rtl' : 'ltr'
    document.documentElement.dir = dir
    document.documentElement.lang = language
  }, [initialize, theme, language])

  return (
    <BrowserRouter>
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 3500,
          className:
            'bg-white dark:bg-surface-900 text-surface-900 dark:text-surface-100 border border-surface-200 dark:border-surface-800 text-xs shadow-lg',
        }}
      />

      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Root Redirect */}
        <Route path="/" element={<RootRedirect />} />

        {/* GYM OWNER PROTECTED ROUTES */}
        <Route element={<ProtectedRoute allowedRoles={['owner']} />}>
          <Route element={<AppLayout />}>
            <Route path="/owner/dashboard" element={<OwnerDashboardPage />} />
            <Route path="/owner/trainers" element={<TrainersPage />} />
            <Route path="/owner/trainees" element={<TraineesPage />} />
            <Route path="/owner/subscriptions" element={<SubscriptionsPage />} />
            <Route path="/owner/exercises" element={<ExerciseLibraryPage />} />
            <Route path="/owner/foods" element={<FoodLibraryPage />} />
            <Route path="/owner/messages" element={<MessagesPage />} />
            <Route path="/owner/reports" element={<OwnerReportsPage />} />
            <Route path="/owner/notifications" element={<NotificationsPage />} />
            <Route path="/owner/settings" element={<SettingsPage />} />
          </Route>
        </Route>

        {/* TRAINER PROTECTED ROUTES */}
        <Route element={<ProtectedRoute allowedRoles={['trainer']} />}>
          <Route element={<AppLayout />}>
            <Route path="/trainer/dashboard" element={<TrainerDashboardPage />} />
            <Route path="/trainer/trainees" element={<MyTraineesPage />} />
            <Route path="/trainer/workout-plans" element={<WorkoutPlansPage />} />
            <Route path="/trainer/nutrition-plans" element={<NutritionPlansPage />} />
            <Route path="/trainer/exercises" element={<ExerciseLibraryPage />} />
            <Route path="/trainer/foods" element={<FoodLibraryPage />} />
            <Route path="/trainer/reports" element={<PerformanceReportsPage />} />
            <Route path="/trainer/progress-photos" element={<ProgressPhotosPage />} />
            <Route path="/trainer/messages" element={<MessagesPage />} />
            <Route path="/trainer/notifications" element={<NotificationsPage />} />
            <Route path="/trainer/settings" element={<SettingsPage />} />
          </Route>
        </Route>

        {/* TRAINEE PROTECTED ROUTES */}
        <Route element={<ProtectedRoute allowedRoles={['trainee']} />}>
          <Route element={<AppLayout />}>
            <Route path="/trainee/messages" element={<MessagesPage />} />
            <Route path="/trainee/settings" element={<SettingsPage />} />
          </Route>
        </Route>

        {/* Catch-all fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
