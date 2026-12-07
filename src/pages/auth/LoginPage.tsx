import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Flame, Mail, Lock, AlertCircle, Globe, Sun, Moon, Dumbbell } from 'lucide-react'

export function LoginPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { signIn } = useAuthStore()
  const { theme, setTheme, setLanguage, language } = useAppStore()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Parse error query params if any
  const urlError = searchParams.get('error')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!email || !password) {
      setErrorMessage(t('common.required'))
      return
    }

    setIsLoading(true)
    const { error } = await signIn(email, password)
    setIsLoading(false)

    if (error) {
      if (error === 'account_inactive') {
        setErrorMessage(t('auth.accountInactive'))
      } else if (error === 'subscription_expired') {
        setErrorMessage(t('auth.subscriptionExpired'))
      } else if (error === 'trainee_web_access_denied') {
        setErrorMessage(t('auth.traineeMobileOnly'))
      } else {
        setErrorMessage(t('auth.invalidCredentials'))
      }
    } else {
      // Navigate according to role
      const profile = useAuthStore.getState().profile
      if (profile?.role === 'owner') {
        navigate('/owner/dashboard')
      } else if (profile?.role === 'trainer') {
        navigate('/trainer/dashboard')
      }
    }
  }

  const toggleLanguage = () => {
    const nextLang = language === 'en' ? 'ar' : 'en'
    i18n.changeLanguage(nextLang)
    setLanguage(nextLang)
  }

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark')
  }

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 bg-surface-50 dark:bg-surface-950 text-surface-900 dark:text-surface-100 relative overflow-hidden">
      {/* Background visual accents */}
      <div className="absolute top-0 -start-40 w-96 h-96 bg-primary-500/10 dark:bg-primary-500/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 -end-40 w-96 h-96 bg-energy-500/10 dark:bg-energy-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Top right quick controls */}
      <div className="absolute top-6 end-6 flex items-center gap-2">
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200 hover:bg-surface-200/50 dark:hover:bg-surface-800 transition-colors"
          aria-label={t('common.toggleTheme')}
        >
          {theme === 'dark' ? <Sun className="h-5 w-5 text-amber-400" /> : <Moon className="h-5 w-5" />}
        </button>
        <button
          onClick={toggleLanguage}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200 hover:bg-surface-200/50 dark:hover:bg-surface-800 transition-colors text-xs font-semibold uppercase"
          aria-label={t('common.toggleLanguage')}
        >
          <Globe className="h-4 w-4" />
          <span>{language === 'en' ? t('common.arabicLanguageName') : t('common.englishLanguageName')}</span>
        </button>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-md bg-white dark:bg-surface-900 rounded-3xl border border-surface-200 dark:border-surface-800 shadow-xl shadow-surface-950/5 dark:shadow-none p-8 sm:p-10 relative z-10">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-primary-600 to-energy-500 flex items-center justify-center text-white shadow-lg shadow-primary-500/25 mb-4">
            <Flame className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold font-heading text-surface-900 dark:text-surface-100 tracking-tight">
            Gym<span className="text-primary-600 dark:text-primary-400">Genie</span>
          </h1>
          <p className="mt-1 text-sm text-surface-500 dark:text-surface-400">
            {t('auth.loginSubtitle')}
          </p>
        </div>

        {/* Error banner */}
        {(errorMessage || urlError) && (
          <div className="mb-6 flex items-start gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-sm">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <span>
              {errorMessage ||
                (urlError === 'account_inactive'
                  ? t('auth.accountInactive')
                  : urlError === 'trainee_web_access_denied'
                  ? t('auth.traineeMobileOnly')
                  : t('auth.invalidCredentials'))}
            </span>
          </div>
        )}

        {/* Login form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            type="email"
            label={t('auth.email')}
            placeholder="trainer@gym.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            leftIcon={<Mail className="h-4 w-4" />}
            required
            autoComplete="email"
          />

          <Input
            type="password"
            label={t('auth.password')}
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            leftIcon={<Lock className="h-4 w-4" />}
            required
            autoComplete="current-password"
          />

          <div className="flex justify-end pt-1">
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
            >
              {t('settings.forgotPassword')}
            </Link>
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full font-semibold"
              isLoading={isLoading}
              rightIcon={<Dumbbell className="h-4 w-4" />}
            >
              {isLoading ? t('auth.loggingIn') : t('auth.login')}
            </Button>
          </div>
        </form>

        <div className="mt-8 pt-6 border-t border-surface-100 dark:border-surface-800 text-center">
          <p className="text-xs text-surface-400 dark:text-surface-500">
            GymGenie Single Gym SaaS Management Platform
          </p>
        </div>
      </div>
    </div>
  )
}

