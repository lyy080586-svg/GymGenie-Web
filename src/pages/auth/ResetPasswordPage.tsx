import { useState, useEffect } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '@/lib/supabase'
import { useAppStore } from '@/stores/appStore'
import { authService } from '@/services/authService'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import {
  Flame,
  AlertCircle,
  Eye,
  EyeOff,
  Globe,
  Sun,
  Moon,
  ArrowLeft,
} from 'lucide-react'
import toast from 'react-hot-toast'

export function ResetPasswordPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const isMandatory = searchParams.get('mandatory') === 'true'
  const { theme, setTheme, setLanguage, language } = useAppStore()

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isVerifyingSession, setIsVerifyingSession] = useState(true)
  const [isSessionValid, setIsSessionValid] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    const checkRecoverySession = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()

        if (isMounted) {
          if (session) {
            setIsSessionValid(true)
          }
          setIsVerifyingSession(false)
        }
      } catch {
        if (isMounted) {
          setIsSessionValid(false)
          setIsVerifyingSession(false)
        }
      }
    }

    checkRecoverySession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (isMounted) {
        if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
          setIsSessionValid(true)
          setIsVerifyingSession(false)
        }
      }
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!newPassword || !confirmPassword) {
      setErrorMessage(t('common.required'))
      return
    }

    if (newPassword.length < 6) {
      setErrorMessage(t('settings.passwordMinLength'))
      return
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage(t('settings.passwordMismatch'))
      return
    }

    setIsLoading(true)
    const result = await authService.updatePassword(newPassword)
    setIsLoading(false)

    if (!result.success) {
      setErrorMessage(result.error || t('common.operationFailed'))
    } else {
      toast.success(t('settings.passwordUpdated'))
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (session) {
        navigate('/')
      } else {
        navigate('/login')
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

  if (isVerifyingSession) {
    return (
      <div className="min-h-screen bg-surface-50 dark:bg-surface-950 flex items-center justify-center">
        <div className="h-6 w-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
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
            {isMandatory ? t('settings.mandatoryPasswordChangeTitle') : t('settings.resetPassword')}
          </h1>
          <p className="mt-1 text-sm text-surface-500 dark:text-surface-400">
            {isMandatory ? t('settings.mandatoryPasswordChangeNotice') : t('settings.resetPasswordSubtitle')}
          </p>
        </div>

        {!isSessionValid ? (
          <div className="space-y-6">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-sm">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <span>{t('settings.invalidOrExpiredResetLink')}</span>
            </div>

            <Link
              to="/forgot-password"
              className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold transition-colors"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
              <span>{t('settings.forgotPassword')}</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Mandatory password change notice */}
            {isMandatory && !errorMessage && (
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200 text-xs">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>{t('settings.mandatoryPasswordChangeNotice')}</span>
              </div>
            )}

            {/* Error banner */}
            {errorMessage && (
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-sm">
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <Input
              type={showNewPassword ? 'text' : 'password'}
              label={t('settings.newPassword')}
              placeholder={t('settings.newPasswordPlaceholder')}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="text-surface-400 hover:text-surface-600 dark:hover:text-surface-200"
                  aria-label={
                    showNewPassword
                      ? t('settings.hidePassword')
                      : t('settings.showPassword')
                  }
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              }
            />

            <Input
              type={showConfirmPassword ? 'text' : 'password'}
              label={t('settings.confirmNewPassword')}
              placeholder={t('settings.confirmNewPasswordPlaceholder')}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="text-surface-400 hover:text-surface-600 dark:hover:text-surface-200"
                  aria-label={
                    showConfirmPassword
                      ? t('settings.hidePassword')
                      : t('settings.showPassword')
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              }
            />

            <Button
              type="submit"
              variant="primary"
              className="w-full mt-2"
              isLoading={isLoading}
              disabled={isLoading}
            >
              {isLoading
                ? t('settings.savingPassword')
                : t('settings.saveNewPassword')}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}

