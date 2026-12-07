import { useState, useRef, useEffect } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import {
  Menu,
  Sun,
  Moon,
  Globe,
  Bell,
  LogOut,
  User,
  Settings,
  ChevronDown,
  Check,
} from 'lucide-react'

export function Topbar() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { profile, signOut } = useAuthStore()
  const { toggleSidebar, theme, setTheme, setLanguage, language } = useAppStore()

  const [profileOpen, setProfileOpen] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)

  const profileRef = useRef<HTMLDivElement>(null)
  const langRef = useRef<HTMLDivElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false)
      }
      if (langRef.current && !langRef.current.contains(event.target as Node)) {
        setLangOpen(false)
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleLanguageChange = (lang: 'en' | 'ar') => {
    i18n.changeLanguage(lang)
    setLanguage(lang)
    setLangOpen(false)
  }

  const handleThemeToggle = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark'
    setTheme(newTheme)
  }

  const handleSignOut = async () => {
    await signOut()
    navigate('/login')
  }

  // Derive breadcrumbs from path
  const pathParts = location.pathname.split('/').filter(Boolean)
  const routeLabels: Record<string, string> = {
    'workout-plans': 'nav.workoutPlans',
    'nutrition-plans': 'nav.nutritionPlans',
    'progress-photos': 'nav.progressPhotos',
    'performance-reports': 'nav.performanceReports',
  }
  const pageName = pathParts[1]
    ? t(routeLabels[pathParts[1]] || `nav.${pathParts[1]}`, { defaultValue: t('nav.dashboard') })
    : t('nav.dashboard')

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-surface-200 dark:border-surface-800 bg-white/90 dark:bg-surface-900/90 backdrop-blur-md px-4 sm:px-6">
      {/* Left section: Hamburger & Breadcrumbs */}
      <div className="flex items-center gap-3">
        <button
          onClick={toggleSidebar}
          className="p-2 rounded-lg text-surface-500 hover:text-surface-700 dark:hover:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-800 lg:hidden"
          aria-label={t('common.toggleNavigation')}
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 text-sm text-surface-500 dark:text-surface-400">
          <span className="capitalize font-medium text-surface-400 dark:text-surface-500">
            {profile?.role === 'owner' ? t('dashboard.owner.title') : t('dashboard.trainer.title')}
          </span>
          <span className="text-surface-300 dark:text-surface-600">/</span>
          <span className="font-semibold text-surface-900 dark:text-surface-100 capitalize">
            {pageName}
          </span>
        </div>
      </div>

      {/* Right section: Actions, Theme, Language, Profile */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Theme Toggle */}
        <button
          onClick={handleThemeToggle}
          className="p-2 rounded-xl text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
          title={theme === 'dark' ? t('settings.lightMode') : t('settings.darkMode')}
          aria-label={t('common.toggleTheme')}
        >
          {theme === 'dark' ? (
            <Sun className="h-5 w-5 text-amber-400 transition-transform rotate-0 scale-100" />
          ) : (
            <Moon className="h-5 w-5 transition-transform rotate-0 scale-100" />
          )}
        </button>

        {/* Language Selector Dropdown */}
        <div className="relative" ref={langRef}>
          <button
            onClick={() => setLangOpen(!langOpen)}
            className="flex items-center gap-1.5 p-2 rounded-xl text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors text-sm font-medium"
          aria-label={t('common.selectLanguage')}
          >
            <Globe className="h-5 w-5" />
            <span className="hidden md:inline uppercase text-xs font-semibold">
              {language}
            </span>
          </button>

          {langOpen && (
            <div className="absolute end-0 mt-2 w-36 rounded-xl bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-800 shadow-lg py-1 z-50 animate-in fade-in zoom-in-95 duration-100">
              <button
                onClick={() => handleLanguageChange('en')}
                className="flex items-center justify-between w-full px-3.5 py-2 text-sm text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-800 transition-colors"
              >
                <span>{t('common.englishLanguageName')}</span>
                {language === 'en' && <Check className="h-4 w-4 text-primary-600" />}
              </button>
              <button
                onClick={() => handleLanguageChange('ar')}
                className="flex items-center justify-between w-full px-3.5 py-2 text-sm text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-800 transition-colors"
              >
                <span>العربية</span>
                {language === 'ar' && <Check className="h-4 w-4 text-primary-600" />}
              </button>
            </div>
          )}
        </div>

        {/* Notifications Quick Menu */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setNotifOpen(!notifOpen)}
            className="relative p-2 rounded-xl text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
            aria-label={t('common.notifications')}
          >
            <Bell className="h-5 w-5" />
            <span className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full bg-energy-500 ring-2 ring-white dark:ring-surface-900" />
          </button>

          {notifOpen && (
            <div className="absolute end-0 mt-2 w-80 rounded-2xl bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-800 shadow-xl py-2 z-50">
              <div className="flex items-center justify-between px-4 py-2 border-b border-surface-100 dark:border-surface-800">
                <span className="text-sm font-semibold text-surface-900 dark:text-surface-100 font-heading">
                  {t('notifications.title')}
                </span>
                <Link
                  to={profile?.role === 'owner' ? '/owner/notifications' : '/trainer/notifications'}
                  onClick={() => setNotifOpen(false)}
                  className="text-xs text-primary-600 dark:text-primary-400 hover:underline"
                >
                  {t('common.view')}
                </Link>
              </div>
              <div className="p-4 text-center text-xs text-surface-500 dark:text-surface-400">
                {t('notifications.noNotifications')}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            onClick={() => setProfileOpen(!profileOpen)}
            className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
          aria-label={t('common.userProfileMenu')}
          >
            <Avatar
              src={profile?.avatar_url || undefined}
              name={profile?.full_name}
              size="sm"
            />
            <div className="hidden md:flex flex-col text-start">
              <span className="text-xs font-semibold text-surface-900 dark:text-surface-100 truncate max-w-[120px]">
                {profile?.full_name || t('common.user')}
              </span>
              <span className="text-[10px] text-surface-400 dark:text-surface-500 capitalize">
                {profile?.role === 'owner' ? t('common.owner') : t('common.trainer')}
              </span>
            </div>
            <ChevronDown className="h-4 w-4 text-surface-400 hidden sm:block" />
          </button>

          {profileOpen && (
            <div className="absolute end-0 mt-2 w-56 rounded-2xl bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-800 shadow-xl py-2 z-50">
              {/* User info header in dropdown */}
              <div className="px-4 py-2.5 border-b border-surface-100 dark:border-surface-800">
                <p className="text-sm font-semibold text-surface-900 dark:text-surface-100 truncate">
                  {profile?.full_name}
                </p>
                <p className="text-xs text-surface-500 dark:text-surface-400 truncate">
                  {profile?.email}
                </p>
                <div className="mt-1.5">
                  <Badge variant="primary" size="sm">
                {profile?.role === 'owner' ? t('common.gymOwner') : t('common.certifiedTrainer')}
                  </Badge>
                </div>
              </div>

              {/* Links */}
              <div className="py-1">
                <Link
                  to={profile?.role === 'owner' ? '/owner/settings' : '/trainer/settings'}
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2 text-sm text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-800 transition-colors"
                >
                  <User className="h-4 w-4 text-surface-400" />
                  <span>{t('settings.profile')}</span>
                </Link>
                <Link
                  to={profile?.role === 'owner' ? '/owner/settings' : '/trainer/settings'}
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2 text-sm text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-800 transition-colors"
                >
                  <Settings className="h-4 w-4 text-surface-400" />
                  <span>{t('nav.settings')}</span>
                </Link>
              </div>

              {/* Logout */}
              <div className="pt-1 border-t border-surface-100 dark:border-surface-800">
                <button
                  onClick={handleSignOut}
                  className="flex items-center gap-2.5 w-full px-4 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{t('nav.logout')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
