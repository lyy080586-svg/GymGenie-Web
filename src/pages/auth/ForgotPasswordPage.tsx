import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '@/stores/appStore'
import { authService } from '@/services/authService'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import {
  Flame,
  Mail,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Globe,
  Sun,
  Moon,
} from 'lucide-react'

export function ForgotPasswordPage() {
  const { t, i18n } = useTranslation()
  const { theme, setTheme, setLanguage, language } = useAppStore()

  const [email, setEmail] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitted, setIsSubmitted] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!email) {
      setErrorMessage(t('common.required'))
      return
    }

    setIsLoading(true)
    const result = await authService.resetPasswordForEmail(email)
    setIsLoading(false)

    if (!result.success) {
      setErrorMessage(result.error || t('common.operationFailed'))
    } else {
      setIsSubmitted(true)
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
          {theme === 'dark' ? (
            <Sun className="h-5 w-5 text-amber-400" />
          ) : (
            <Moon className="h-5 w-5" />
          )}
        </button>
        <button
          onClick={toggleLanguage}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200 hover:bg-surface-200/50 dark:hover:bg-surface-800 transition-colors text-xs font-semibold uppercase"
          aria-label={t('common.toggleLanguage')}
        >
          <Globe className="h-4 w-4" />
          <span>
            {language === 'en'
              ? t('common.arabicLanguageName')
              : t('common.englishLanguageName')}
          </span>
        </button>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-md bg-white dark:bg-surface-900 rounded-3xl border border-surface-200 dark:border-surface-800 shadow-xl shadow-surface-950/5 dark:shadow-none p-8 sm:p-10 relative z-10">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-primary-600 to-energy-500 flex items-center justify-center text-white shadow-lg shadow-primary-500/25 mb-4">
            <Flame className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold font-heading text-surface-900 dark:text-surface-100 tracking-tight">
            {t('settings.forgotPassword')}
          </h1>
          <p className="mt-1 text-sm text-surface-500 dark:text-surface-400">
            {t('settings.forgotPasswordSubtitle')}
          </p>
        </div>

        {/* Success Message Banner */}
        {isSubmitted ? (
          <div className="space-y-6">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 text-sm">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
              <span>{t('settings.resetLinkSent')}</span>
            </div>

            <Link
              to="/login"
              className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold transition-colors"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
              <span>{t('settings.backToLogin')}</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Error banner */}
            {errorMessage && (
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-sm">
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <Input
              type="email"
              label={t('common.email')}
              placeholder="you@gymgenie.com"
              leftIcon={<Mail className="h-4 w-4" />}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <Button
              type="submit"
              variant="primary"
              className="w-full mt-2"
              isLoading={isLoading}
              disabled={isLoading}
            >
              {isLoading
                ? t('settings.sendingResetLink')
                : t('settings.sendResetLink')}
            </Button>

            <div className="text-center pt-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                <span>{t('settings.backToLogin')}</span>
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

