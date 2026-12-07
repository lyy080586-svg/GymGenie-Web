import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import {
  KeyRound,
  Mail,
  Lock,
  Copy,
  Check,
  ShieldAlert,
  Send,
  Sparkles,
} from 'lucide-react'
import { adminUserService } from '@/services/adminUserService'
import toast from 'react-hot-toast'

interface AdminResetPasswordModalProps {
  isOpen: boolean
  onClose: () => void
  user: {
    id: string
    full_name?: string | null
    email?: string | null
    role: 'trainer' | 'trainee'
  } | null
}

export function AdminResetPasswordModal({
  isOpen,
  onClose,
  user,
}: AdminResetPasswordModalProps) {
  const { t } = useTranslation()

  const [activeMethod, setActiveMethod] = useState<'send_link' | 'temp_password'>(
    'send_link'
  )
  const [customPassword, setCustomPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null)
  const [hasCopied, setHasCopied] = useState(false)

  if (!user) return null

  const handleReset = async () => {
    setIsLoading(true)

    if (activeMethod === 'send_link') {
      const result = await adminUserService.resetPassword({
        targetUserId: user.id,
        action: 'send_reset_link',
      })
      setIsLoading(false)

      if (!result.success) {
        toast.error(result.error || t('common.operationFailed'))
      } else {
        toast.success(t('adminUser.resetLinkDispatched'))
        handleClose()
      }
    } else {
      const result = await adminUserService.resetPassword({
        targetUserId: user.id,
        action: 'set_temporary_password',
        customPassword: customPassword.trim() || undefined,
      })
      setIsLoading(false)

      if (!result.success) {
        toast.error(result.error || t('common.operationFailed'))
      } else if (result.temporaryPassword) {
        setTemporaryPassword(result.temporaryPassword)
      }
    }
  }

  const handleCopy = () => {
    if (!temporaryPassword) return
    navigator.clipboard.writeText(temporaryPassword)
    setHasCopied(true)
    setTimeout(() => setHasCopied(false), 2500)
    toast.success(t('adminUser.copied'))
  }

  const handleClose = () => {
    setActiveMethod('send_link')
    setCustomPassword('')
    setTemporaryPassword(null)
    setHasCopied(false)
    onClose()
  }

  const roleLabel =
    user.role === 'trainer' ? t('common.certifiedTrainer') : t('common.trainee')

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('adminUser.resetUserPassword')}
      maxWidth="md"
    >
      <div className="space-y-4">
        {/* User Summary Card */}
        <div className="flex items-center justify-between p-3 rounded-xl bg-surface-50 dark:bg-surface-800/60 border border-surface-200 dark:border-surface-700">
          <div>
            <p className="font-semibold text-sm text-surface-900 dark:text-surface-100">
              {user.full_name || t('common.unnamed', { defaultValue: 'Unnamed' })}
            </p>
            <p className="text-xs text-surface-500 dark:text-surface-400">
              {user.email || 'No email'}
            </p>
          </div>
          <Badge variant="primary" size="sm">
            {roleLabel}
          </Badge>
        </div>

        {/* Temporary Password Revealed Card (Single View) */}
        {temporaryPassword ? (
          <div className="space-y-4 pt-2">
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-3">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-semibold text-sm">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                <span>{t('adminUser.temporaryPasswordTitle')}</span>
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-300">
                {t('adminUser.temporaryPasswordNotice')}
              </p>

              {/* Password Display Box */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-surface-900 border border-amber-300 dark:border-amber-800">
                <code className="text-sm font-mono font-bold text-surface-900 dark:text-surface-100 tracking-wider select-all">
                  {temporaryPassword}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleCopy}
                  leftIcon={
                    hasCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {hasCopied ? t('adminUser.copied') : t('adminUser.copy')}
                </Button>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button variant="primary" onClick={handleClose}>
                {t('adminUser.done')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-surface-500 dark:text-surface-400">
              {t('adminUser.resetPasswordPrompt', {
                name: user.full_name || 'User',
                email: user.email || '',
              })}
            </p>

            {/* Method Selection Options */}
            <div className="grid grid-cols-1 gap-3">
              {/* Method A: Send Link */}
              <button
                type="button"
                onClick={() => setActiveMethod('send_link')}
                className={`p-3.5 rounded-xl border text-start transition-colors ${
                  activeMethod === 'send_link'
                    ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 ring-1 ring-primary-500'
                    : 'border-surface-200 dark:border-surface-800 hover:bg-surface-50 dark:hover:bg-surface-800'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm text-surface-900 dark:text-surface-100">
                  <Mail className="h-4 w-4 text-primary-500" />
                  <span>{t('adminUser.methodSendLink')}</span>
                </div>
                <p className="text-xs text-surface-500 dark:text-surface-400 mt-1 ps-6">
                  {t('adminUser.methodSendLinkDesc')}
                </p>
              </button>

              {/* Method B: Temporary Password */}
              <button
                type="button"
                onClick={() => setActiveMethod('temp_password')}
                className={`p-3.5 rounded-xl border text-start transition-colors ${
                  activeMethod === 'temp_password'
                    ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 ring-1 ring-primary-500'
                    : 'border-surface-200 dark:border-surface-800 hover:bg-surface-50 dark:hover:bg-surface-800'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm text-surface-900 dark:text-surface-100">
                  <KeyRound className="h-4 w-4 text-energy-500" />
                  <span>{t('adminUser.methodTempPassword')}</span>
                </div>
                <p className="text-xs text-surface-500 dark:text-surface-400 mt-1 ps-6">
                  {t('adminUser.methodTempPasswordDesc')}
                </p>
              </button>
            </div>

            {/* Optional Custom Password Field when Method B is selected */}
            {activeMethod === 'temp_password' && (
              <div className="pt-2 ps-1">
                <Input
                  type="password"
                  label={t('adminUser.customTempPasswordOptional')}
                  placeholder={t('adminUser.leaveBlankForAuto')}
                  value={customPassword}
                  onChange={(e) => setCustomPassword(e.target.value)}
                  leftIcon={<Lock className="h-3.5 w-3.5" />}
                />
              </div>
            )}

            {/* Actions */}
            <div className="pt-3 flex items-center justify-end gap-3">
              <Button variant="outline" onClick={handleClose} disabled={isLoading}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={handleReset}
                isLoading={isLoading}
                disabled={isLoading}
                leftIcon={
                  activeMethod === 'send_link' ? (
                    <Send className="h-4 w-4" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )
                }
              >
                {isLoading
                  ? t('adminUser.resettingPassword')
                  : activeMethod === 'send_link'
                  ? t('adminUser.methodSendLink')
                  : t('adminUser.methodTempPassword')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

