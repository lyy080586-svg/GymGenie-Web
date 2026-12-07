import { useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import { supabase } from '@/lib/supabase'
import { authService } from '@/services/authService'
import type { Language, ThemeMode } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Tabs, type TabItem } from '@/components/ui/Tabs'
import {
  User,
  Settings,
  Globe,
  Sun,
  Moon,
  Camera,
  Check,
  Upload,
  Lock,
  Shield,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const { profile, updateProfile, updatePreferences } = useAuthStore()
  const { theme, setTheme, language, setLanguage } = useAppStore()

  // Tab State
  const [activeTab, setActiveTab] = useState<'profile' | 'security' | 'preferences'>('profile')

  // Profile Form State
  const [fullName, setFullName] = useState(profile?.full_name || '')
  const [phone, setPhone] = useState(profile?.phone || '')
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false)
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false)

  // Security / Change Password State
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [isChangingPassword, setIsChangingPassword] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsUpdatingProfile(true)
    const { error } = await updateProfile({
      full_name: fullName,
      phone: phone || null,
    })
    setIsUpdatingProfile(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('settings.profileUpdated'))
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPasswordError(null)

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError(t('common.required'))
      return
    }

    if (newPassword.length < 6) {
      setPasswordError(t('settings.passwordMinLength'))
      return
    }

    if (newPassword !== confirmPassword) {
      setPasswordError(t('settings.passwordMismatch'))
      return
    }

    if (newPassword === currentPassword) {
      setPasswordError(t('settings.passwordSameAsCurrent'))
      return
    }

    setIsChangingPassword(true)
    const result = await authService.changePassword({
      currentPassword,
      newPassword,
      confirmPassword,
    })
    setIsChangingPassword(false)

    if (!result.success) {
      if (result.error === 'The current password you entered is incorrect.') {
        setPasswordError(t('settings.incorrectCurrentPassword'))
      } else {
        setPasswordError(result.error || t('common.operationFailed'))
      }
    } else {
      toast.success(t('settings.passwordUpdated'))
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    }
  }

  const handleLanguageChange = async (newLang: Language) => {
    i18n.changeLanguage(newLang)
    setLanguage(newLang)
    await updatePreferences({ language: newLang })
    toast.success(
      t('settings.languageChanged', {
        language: newLang === 'en' ? t('common.englishLanguageName') : t('common.arabicLanguageName'),
      })
    )
  }

  const handleThemeChange = async (newTheme: ThemeMode) => {
    setTheme(newTheme)
    await updatePreferences({ theme: newTheme })
  }

  // Handle avatar upload and deletion of old picture from Supabase Storage
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !profile) return

    setIsUploadingPhoto(true)
    try {
      // 1. Delete previous avatar if it exists in storage
      if (profile.avatar_url) {
        try {
          const oldPathMatch = profile.avatar_url.split('/avatars/')[1]
          if (oldPathMatch) {
            await supabase.storage.from('avatars').remove([oldPathMatch])
          }
        } catch {
          // Ignore removal error if missing
        }
      }

      // 2. Upload new photo with timestamp to avoid caching
      const fileExt = file.name.split('.').pop()
      const fileName = `${profile.id}-${Date.now()}.${fileExt}`

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, file, { upsert: true })

      if (uploadError) {
        toast.error(t('settings.uploadFailed'))
        setIsUploadingPhoto(false)
        return
      }

      // 3. Get public URL
      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(fileName)
      const newAvatarUrl = urlData.publicUrl

      // 4. Update profile in database and store
      await updateProfile({ avatar_url: newAvatarUrl })
      toast.success(t('settings.photoUpdated'))
    } catch {
      toast.error(t('settings.uploadUnexpectedError'))
    } finally {
      setIsUploadingPhoto(false)
    }
  }

  const tabs: TabItem[] = [
    {
      id: 'profile',
      label: t('settings.profile'),
      icon: <User className="h-4 w-4" />,
    },
    {
      id: 'security',
      label: t('settings.security'),
      icon: <Shield className="h-4 w-4" />,
    },
    {
      id: 'preferences',
      label: t('settings.preferences'),
      icon: <Settings className="h-4 w-4" />,
    },
  ]

  const roleLabel =
    profile?.role === 'owner'
      ? t('common.gymOwner')
      : profile?.role === 'trainer'
      ? t('common.certifiedTrainer')
      : t('common.trainee')

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
          {t('settings.title')}
        </h1>
        <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
          {t('settings.description')}
        </p>
      </div>

      {/* Tabs Navigation */}
      <Tabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as any)}
        variant="pills"
        className="w-full sm:w-auto"
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left Column: Avatar & Account Badge */}
        <Card className="p-6 flex flex-col items-center text-center">
          <div className="relative mb-4 group">
            <Avatar
              src={profile?.avatar_url || undefined}
              name={profile?.full_name}
              size="xl"
              className="h-24 w-24 ring-4 ring-primary-500/20"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingPhoto}
              className="absolute inset-0 rounded-full bg-surface-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity"
              title={t('settings.changePhoto')}
            >
              <Camera className="h-6 w-6" />
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handlePhotoUpload}
              accept="image/*"
              className="hidden"
            />
          </div>

          <h3 className="font-bold text-base text-surface-900 dark:text-surface-100 font-heading">
            {profile?.full_name}
          </h3>
          <p className="text-xs text-surface-400 mt-0.5">{profile?.email}</p>

          <div className="mt-3">
            <Badge variant="primary" size="md">
              {roleLabel}
            </Badge>
          </div>

          <div className="mt-6 w-full pt-4 border-t border-surface-100 dark:border-surface-800">
            <Button
              size="sm"
              variant="outline"
              className="w-full text-xs"
              onClick={() => fileInputRef.current?.click()}
              isLoading={isUploadingPhoto}
              leftIcon={<Upload className="h-3.5 w-3.5" />}
            >
              {t('settings.uploadPhoto')}
            </Button>
          </div>
        </Card>

        {/* Right Column: Tab Content */}
        <div className="md:col-span-2 space-y-6">
          {/* TAB 1: Profile Information */}
          {activeTab === 'profile' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <User className="h-4 w-4 text-primary-500" />
                  <span>{t('settings.profile')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleUpdateProfile} className="space-y-4">
                  <Input
                    label={t('common.name')}
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />

                  <Input
                    label={t('common.phone')}
                    placeholder="+1234567890"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />

                  <Input
                    label={t('common.email')}
                    disabled
                    value={profile?.email || ''}
                    hint={t('common.accountEmailCannotChange')}
                  />

                  <div className="pt-2 flex justify-end">
                    <Button type="submit" variant="primary" isLoading={isUpdatingProfile}>
                      {t('settings.updateProfile')}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 2: Security & Change Password (Settings -> Security -> Change Password) */}
          {activeTab === 'security' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Shield className="h-4 w-4 text-primary-500" />
                  <span>{t('settings.security')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div>
                  <h4 className="text-sm font-semibold text-surface-900 dark:text-surface-100 flex items-center gap-2">
                    <Lock className="h-4 w-4 text-surface-500" />
                    <span>{t('settings.changePassword')}</span>
                  </h4>
                  <p className="text-xs text-surface-500 dark:text-surface-400 mt-1">
                    {t('settings.changePasswordDescription')}
                  </p>
                </div>

                {passwordError && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-danger-50 dark:bg-danger-950/40 border border-danger-200 dark:border-danger-900 text-danger-700 dark:text-danger-300 text-xs">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{passwordError}</span>
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="space-y-4">
                  {/* Current Password */}
                  <Input
                    type={showCurrentPassword ? 'text' : 'password'}
                    label={t('settings.currentPassword')}
                    placeholder={t('settings.currentPasswordPlaceholder')}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    rightIcon={
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                        className="text-surface-400 hover:text-surface-600 dark:hover:text-surface-200"
                        aria-label={
                          showCurrentPassword
                            ? t('settings.hidePassword')
                            : t('settings.showPassword')
                        }
                      >
                        {showCurrentPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    }
                  />

                  {/* New Password */}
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

                  {/* Confirm New Password */}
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

                  <div className="pt-2 flex justify-end">
                    <Button
                      type="submit"
                      variant="primary"
                      isLoading={isChangingPassword}
                      disabled={isChangingPassword}
                    >
                      {isChangingPassword
                        ? t('settings.changingPassword')
                        : t('settings.updatePassword')}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 3: Preferences (Language & Theme) */}
          {activeTab === 'preferences' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Settings className="h-4 w-4 text-energy-500" />
                  <span>{t('settings.preferences')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Language Selection */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-surface-400 mb-3">
                    {t('settings.language')} (RTL / LTR)
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleLanguageChange('en')}
                      className={`p-4 rounded-xl border flex items-center justify-between transition-colors ${
                        language === 'en'
                          ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 text-primary-700 dark:text-primary-300 font-semibold'
                          : 'border-surface-200 dark:border-surface-800 hover:bg-surface-50 dark:hover:bg-surface-800 text-surface-700 dark:text-surface-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Globe className="h-5 w-5" />
                        <span>{t('common.englishDirection')}</span>
                      </div>
                      {language === 'en' && <Check className="h-4 w-4 text-primary-600" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleLanguageChange('ar')}
                      className={`p-4 rounded-xl border flex items-center justify-between transition-colors ${
                        language === 'ar'
                          ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 text-primary-700 dark:text-primary-300 font-semibold'
                          : 'border-surface-200 dark:border-surface-800 hover:bg-surface-50 dark:hover:bg-surface-800 text-surface-700 dark:text-surface-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Globe className="h-5 w-5" />
                        <span>{t('common.arabicDirection')}</span>
                      </div>
                      {language === 'ar' && <Check className="h-4 w-4 text-primary-600" />}
                    </button>
                  </div>
                </div>

                {/* Theme Mode Selection */}
                <div className="pt-4 border-t border-surface-100 dark:border-surface-800">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-surface-400 mb-3">
                    {t('settings.theme')}
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleThemeChange('light')}
                      className={`p-4 rounded-xl border flex items-center justify-between transition-colors ${
                        theme === 'light'
                          ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 text-primary-700 dark:text-primary-300 font-semibold'
                          : 'border-surface-200 dark:border-surface-800 hover:bg-surface-50 dark:hover:bg-surface-800 text-surface-700 dark:text-surface-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Sun className="h-5 w-5 text-amber-500" />
                        <span>{t('settings.lightMode')}</span>
                      </div>
                      {theme === 'light' && <Check className="h-4 w-4 text-primary-600" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleThemeChange('dark')}
                      className={`p-4 rounded-xl border flex items-center justify-between transition-colors ${
                        theme === 'dark'
                          ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 text-primary-700 dark:text-primary-300 font-semibold'
                          : 'border-surface-200 dark:border-surface-800 hover:bg-surface-50 dark:hover:bg-surface-800 text-surface-700 dark:text-surface-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Moon className="h-5 w-5 text-primary-400" />
                        <span>{t('settings.darkMode')}</span>
                      </div>
                      {theme === 'dark' && <Check className="h-4 w-4 text-primary-600" />}
                    </button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
