import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { AlertTriangle, Trash2, Mail, User } from 'lucide-react'
import { adminUserService } from '@/services/adminUserService'
import toast from 'react-hot-toast'

interface AdminDeleteUserModalProps {
  isOpen: boolean
  onClose: () => void
  user: {
    id: string
    full_name?: string | null
    email?: string | null
    role: 'trainer' | 'trainee'
  } | null
  onDeleted: () => void
}

export function AdminDeleteUserModal({
  isOpen,
  onClose,
  user,
  onDeleted,
}: AdminDeleteUserModalProps) {
  const { t } = useTranslation()
  const [isDeleting, setIsDeleting] = useState(false)

  if (!user) return null

  const handleDelete = async () => {
    setIsDeleting(true)
    const result = await adminUserService.deleteUser(user.id)
    setIsDeleting(false)

    if (!result.success) {
      toast.error(result.error || t('common.operationFailed'))
    } else {
      toast.success(t('adminUser.userDeleted'))
      onClose()
      onDeleted()
    }
  }

  const roleLabel =
    user.role === 'trainer' ? t('common.certifiedTrainer') : t('common.trainee')

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('adminUser.confirmPermanentDelete')}
      maxWidth="md"
    >
      <div className="space-y-4">
        {/* Warning Banner */}
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-danger-50 dark:bg-danger-950/40 border border-danger-200 dark:border-danger-900 text-danger-700 dark:text-danger-300 text-xs">
          <AlertTriangle className="h-5 w-5 shrink-0 text-danger-600 mt-0.5" />
          <span>{t('adminUser.permanentDeleteWarning')}</span>
        </div>

        {/* User Card */}
        <div className="p-3.5 rounded-xl bg-surface-50 dark:bg-surface-800/60 border border-surface-200 dark:border-surface-700 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm text-surface-900 dark:text-surface-100">
              <User className="h-4 w-4 text-surface-400" />
              <span>{user.full_name || t('common.unnamed', { defaultValue: 'Unnamed' })}</span>
            </div>
            <Badge variant="primary" size="sm">
              {roleLabel}
            </Badge>
          </div>

          <div className="flex items-center gap-2 text-xs text-surface-500 dark:text-surface-400">
            <Mail className="h-3.5 w-3.5" />
            <span>{user.email || 'No email provided'}</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-2 flex items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={isDeleting}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={handleDelete}
            isLoading={isDeleting}
            disabled={isDeleting}
            leftIcon={<Trash2 className="h-4 w-4" />}
          >
            {isDeleting ? t('adminUser.deletingUser') : t('adminUser.deleteUser')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

