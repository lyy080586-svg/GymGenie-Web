import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import {
  LayoutDashboard,
  Users,
  UserCheck,
  CreditCard,
  Dumbbell,
  UtensilsCrossed,
  MessageSquare,
  BarChart3,
  Bell,
  Settings,
  Camera,
  ChevronLeft,
  ChevronRight,
  Flame,
  X,
} from 'lucide-react'
import { cn } from '@/utils/cn'

export function Sidebar() {
  const { t } = useTranslation()
  const { profile } = useAuthStore()
  const { sidebarOpen, sidebarCollapsed, setSidebarOpen, setSidebarCollapsed, direction } = useAppStore()

  const isOwner = profile?.role === 'owner'

  const ownerNavItems = [
    { to: '/owner/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/owner/trainers', label: t('nav.trainers'), icon: UserCheck },
    { to: '/owner/trainees', label: t('nav.trainees'), icon: Users },
    { to: '/owner/subscriptions', label: t('nav.subscriptions'), icon: CreditCard },
    { to: '/owner/exercises', label: t('nav.exerciseLibrary'), icon: Dumbbell },
    { to: '/owner/foods', label: t('nav.foodLibrary'), icon: UtensilsCrossed },
    { to: '/owner/messages', label: t('nav.messages'), icon: MessageSquare },
    { to: '/owner/reports', label: t('nav.reports'), icon: BarChart3 },
    { to: '/owner/notifications', label: t('nav.notifications'), icon: Bell },
    { to: '/owner/settings', label: t('nav.settings'), icon: Settings },
  ]

  const trainerNavItems = [
    { to: '/trainer/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/trainer/trainees', label: t('nav.myTrainees'), icon: Users },
    { to: '/trainer/workout-plans', label: t('nav.workoutPlans'), icon: Dumbbell },
    { to: '/trainer/nutrition-plans', label: t('nav.nutritionPlans'), icon: UtensilsCrossed },
    { to: '/trainer/exercises', label: t('nav.exerciseLibrary'), icon: Dumbbell },
    { to: '/trainer/foods', label: t('nav.foodLibrary'), icon: UtensilsCrossed },
    { to: '/trainer/reports', label: t('nav.performanceReports'), icon: BarChart3 },
    { to: '/trainer/progress-photos', label: t('nav.progressPhotos'), icon: Camera },
    { to: '/trainer/messages', label: t('nav.messages'), icon: MessageSquare },
    { to: '/trainer/notifications', label: t('nav.notifications'), icon: Bell },
    { to: '/trainer/settings', label: t('nav.settings'), icon: Settings },
  ]

  const traineeNavItems = [
    { to: '/trainee/messages', label: t('nav.messages'), icon: MessageSquare },
    { to: '/trainee/settings', label: t('nav.settings'), icon: Settings },
  ]

  const navItems = isOwner ? ownerNavItems : profile?.role === 'trainer' ? trainerNavItems : traineeNavItems

  return (
    <>
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-surface-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={cn(
          'fixed inset-y-0 z-40 flex flex-col bg-white dark:bg-surface-900 border-e border-surface-200 dark:border-surface-800 transition-all duration-300 ease-in-out',
          sidebarCollapsed ? 'w-20' : 'w-64',
          sidebarOpen ? 'translate-x-0' : direction === 'rtl' ? 'translate-x-full lg:translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between px-5 border-b border-surface-100 dark:border-surface-800">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-gradient-to-br from-primary-600 via-primary-700 to-energy-600 flex items-center justify-center text-white shadow-md shadow-primary-500/20">
              <Flame className="h-6 w-6" />
            </div>
            {!sidebarCollapsed && (
              <div className="truncate">
                <span className="font-heading font-bold text-lg text-surface-900 dark:text-surface-100 tracking-tight">
                  Gym<span className="text-primary-600 dark:text-primary-400">Genie</span>
                </span>
                <span className="block text-[10px] uppercase font-semibold tracking-wider text-surface-400 dark:text-surface-500 -mt-1">
                  {isOwner ? t('common.gymOwner') : profile?.role === 'trainer' ? t('common.trainerPortal') : t('common.trainee')}
                </span>
              </div>
            )}
          </div>

          {/* Mobile close button */}
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-surface-400 hover:text-surface-600 dark:hover:text-surface-200 p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1 no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group relative',
                    isActive
                      ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 font-semibold shadow-xs'
                      : 'text-surface-600 dark:text-surface-400 hover:bg-surface-50 dark:hover:bg-surface-800/60 hover:text-surface-900 dark:hover:text-surface-200',
                    sidebarCollapsed && 'justify-center px-2'
                  )
                }
                title={sidebarCollapsed ? item.label : undefined}
              >
                <Icon className="h-5 w-5 shrink-0 transition-transform group-hover:scale-105" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            )
          })}
        </div>

        {/* Desktop Collapse / Expand Toggle */}
        <div className="hidden lg:flex items-center justify-end p-3 border-t border-surface-100 dark:border-surface-800">
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="p-2 rounded-lg text-surface-400 hover:text-surface-600 dark:hover:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
            title={sidebarCollapsed ? t('common.expandSidebar') : t('common.collapseSidebar')}
          >
            {direction === 'rtl' ? (
              sidebarCollapsed ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
            ) : (
              sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>
      </aside>
    </>
  )
}

