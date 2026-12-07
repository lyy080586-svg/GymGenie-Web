import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { traineeService, type TraineeDetail } from '@/services/traineeService'
import { trainerService, type TrainerWithStats } from '@/services/trainerService'
import { filterTrainees } from '@/lib/traineeFilter'
import { useAuthStore } from '@/stores/authStore'
import type { CreateTraineeForm } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Table, type Column } from '@/components/ui/Table'
import { Badge } from '@/components/ui/Badge'
import { Avatar } from '@/components/ui/Avatar'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Plus, Search, Edit2, UserX, UserCheck, User, Phone, Mail, KeyRound, Trash2 } from 'lucide-react'
import { AdminDeleteUserModal } from '@/components/admin/AdminDeleteUserModal'
import { AdminResetPasswordModal } from '@/components/admin/AdminResetPasswordModal'
import toast from 'react-hot-toast'

export function TraineesPage() {
  const { t } = useTranslation()
  const { profile: currentUser } = useAuthStore()

  const [trainees, setTrainees] = useState<TraineeDetail[]>([])
  const [trainers, setTrainers] = useState<TrainerWithStats[]>([])
  const [search, setSearch] = useState('')
  const [trainerFilter, setTrainerFilter] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [selectedTrainee, setSelectedTrainee] = useState<TraineeDetail | null>(null)
  const [traineeToToggle, setTraineeToToggle] = useState<TraineeDetail | null>(null)
  const [traineeToDelete, setTraineeToDelete] = useState<TraineeDetail | null>(null)
  const [traineeToResetPassword, setTraineeToResetPassword] = useState<TraineeDetail | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const statusRequestInFlight = useRef(false)

  // Add Form
  const todayStr = new Date().toISOString().split('T')[0]
  const nextMonthStr = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

  const [addForm, setAddForm] = useState<CreateTraineeForm>({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    date_of_birth: '',
    height: undefined,
    weight: undefined,
    goal: '',
    medical_notes: '',
    trainer_id: '',
    subscription_start_date: todayStr,
    subscription_end_date: nextMonthStr,
  })

  // Edit Form
  const [editForm, setEditForm] = useState<{
    full_name: string
    phone: string
    date_of_birth: string
    height: number | ''
    weight: number | ''
    goal: string
    medical_notes: string
    trainer_id: string
  }>({
    full_name: '',
    phone: '',
    date_of_birth: '',
    height: '',
    weight: '',
    goal: '',
    medical_notes: '',
    trainer_id: '',
  })

  const loadData = async () => {
    setIsLoading(true)
    setLoadError(null)
    const [traineeRes, trainerRes] = await Promise.all([
      traineeService.getAllTrainees(),
      trainerService.getAllTrainers(),
    ])

    if (traineeRes.error || trainerRes.error) {
      const err = traineeRes.error || trainerRes.error
      setLoadError(err)
      toast.error(t('common.loadFailed'))
    }

    setTrainees(traineeRes.data || [])
    setTrainers((trainerRes.data || []).filter((tr) => tr.is_active))
    setIsLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleCreateTrainee = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentUser) return
    setIsSubmitting(true)
    const result = await traineeService.createTrainee(addForm, currentUser.id)
    setIsSubmitting(false)

    if (result.rateLimited) {
      toast.error(t('trainees.rateLimitExceeded'))
    } else if (result.uncertain) {
      toast.error(t('trainees.signupUnknown'))
    } else if (result.partial && result.failedStage) {
      toast.error(t('trainees.signupPartial', {
        stage: t(`trainees.signupStages.${result.failedStage}`),
      }))
      loadData()
    } else if (result.error) {
      toast.error(result.error || t('common.operationFailed'))
    } else {
      toast.success(
        result.recovered
          ? t('trainees.recovered', { defaultValue: 'Existing trainee account completed and activated' })
          : t('trainees.created')
      )
      setIsAddModalOpen(false)
      loadData()
    }
  }

  const handleEditTrainee = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedTrainee || !currentUser) return
    setIsSubmitting(true)

    const heightVal =
      editForm.height === '' || editForm.height === null ? null : Number(editForm.height)
    const weightVal =
      editForm.weight === '' || editForm.weight === null ? null : Number(editForm.weight)

    const { error } = await traineeService.updateTrainee(
      selectedTrainee.id,
      {
        full_name: editForm.full_name,
        phone: editForm.phone || null,
        date_of_birth: editForm.date_of_birth || null,
        height: heightVal,
        weight: weightVal,
        goal: editForm.goal || null,
        medical_notes: editForm.medical_notes || null,
        trainer_id: editForm.trainer_id,
        updater_id: currentUser.id,
      },
      selectedTrainee.assignment?.trainer_id || ''
    )
    setIsSubmitting(false)

    if (error) {
      toast.error(error || t('common.operationFailed'))
      loadData()
    } else {
      toast.success(t('trainees.updated'))
      setIsEditModalOpen(false)
      loadData()
    }
  }

  const handleToggleStatus = async () => {
    if (!traineeToToggle || statusRequestInFlight.current) return
    statusRequestInFlight.current = true
    setIsSubmitting(true)
    try {
      const result = await traineeService.toggleTraineeStatus(
        traineeToToggle.id,
        !traineeToToggle.is_active
      )

      if (result.outcome === 'succeeded') {
        toast.success(traineeToToggle.is_active ? t('trainees.deactivated') : t('trainees.activated'))
        setTraineeToToggle(null)
        loadData()
      } else {
        const key = result.outcome === 'reconciliation_required'
          ? 'accountStatus.reconciliationRequired'
          : result.outcome === 'unknown'
          ? 'accountStatus.unknown'
          : result.category === 'authentication'
          ? 'accountStatus.authenticationFailed'
          : result.category === 'authorization'
          ? 'accountStatus.authorizationFailed'
          : result.category === 'validation'
          ? 'accountStatus.validationFailed'
          : result.category === 'conflict'
          ? 'accountStatus.conflict'
          : 'common.operationFailed'
        toast.error(t(key))
        if (result.outcome === 'unknown' || result.outcome === 'reconciliation_required') {
          setTraineeToToggle(null)
          loadData()
        }
      }
    } finally {
      statusRequestInFlight.current = false
      setIsSubmitting(false)
    }
  }

  const openEditModal = (tr: TraineeDetail) => {
    setSelectedTrainee(tr)
    setEditForm({
      full_name: tr.full_name || '',
      phone: tr.phone || '',
      date_of_birth: tr.trainee_profile?.date_of_birth || '',
      height: tr.trainee_profile?.height != null ? tr.trainee_profile.height : '',
      weight: tr.trainee_profile?.weight != null ? tr.trainee_profile.weight : '',
      goal: tr.trainee_profile?.goal || '',
      medical_notes: tr.trainee_profile?.medical_notes || '',
      trainer_id: tr.assignment?.trainer_id || '',
    })
    setIsEditModalOpen(true)
  }

  const filteredTrainees = filterTrainees(trainees, search, trainerFilter)

  const trainerOptions = trainers.map((tr) => ({
    value: tr.id,
    label: `${tr.full_name} (${tr.trainee_count} assigned)`,
  }))

  const editTrainerOptions = [
    { value: '', label: t('common.unassigned', { defaultValue: 'Unassigned' }) },
    ...trainerOptions,
  ]

  const columns: Column<TraineeDetail>[] = [
    {
      key: 'trainee',
      header: t('trainees.name'),
      render: (tr) => (
        <div className="flex items-center gap-3">
          <Avatar
            src={tr.avatar_url || undefined}
            name={tr.full_name || tr.email || 'Trainee'}
            size="md"
          />
          <div>
            <p className="font-semibold text-surface-900 dark:text-surface-100">
              {tr.full_name || t('common.unnamed', { defaultValue: 'Unnamed Trainee' })}
            </p>
            <div className="flex items-center gap-2 text-xs text-surface-400 mt-0.5">
              <span className="flex items-center gap-1">
                <Mail className="h-3 w-3" />
                {tr.email || '—'}
              </span>
              {tr.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="h-3 w-3" />
                  {tr.phone}
                </span>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'trainer',
      header: t('trainees.assignedTrainer'),
      render: (tr) => {
        const trainer = tr.assignment?.trainer
        return trainer ? (
          <div className="flex items-center gap-2 text-surface-700 dark:text-surface-300">
            <User className="h-4 w-4 text-primary-500" />
            <span className="font-medium">{trainer.full_name}</span>
          </div>
        ) : (
          <span className="text-surface-400 italic">{t('common.unassigned')}</span>
        )
      },
    },
    {
      key: 'subscription',
      header: t('trainees.subscription'),
      render: (tr) => {
        const sub = tr.current_subscription
        if (!sub) return <Badge variant="neutral">{t('common.noSubscription')}</Badge>

        const subColors: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
          active: 'success',
          paused: 'warning',
          expired: 'danger',
          cancelled: 'neutral',
        }

        return (
          <div className="flex flex-col gap-1">
            <Badge variant={subColors[sub.status] || 'neutral'} size="sm" dot>
              {t(`subscriptions.${sub.status}`, { defaultValue: sub.status })}
            </Badge>
            <span className="text-[11px] text-surface-400">
              Until {sub.end_date}
            </span>
          </div>
        )
      },
    },
    {
      key: 'status',
      header: t('trainees.status'),
      render: (tr) => (
        <Badge variant={tr.is_active ? 'success' : 'danger'} size="sm" dot>
          {tr.is_active ? t('trainees.active') : t('trainees.inactive')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      className: 'text-end',
      render: (tr) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openEditModal(tr)}
            title={t('common.edit')}
          >
            <Edit2 className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setTraineeToResetPassword(tr)}
            title={t('adminUser.resetUserPassword')}
          >
            <KeyRound className="h-4 w-4 text-surface-500" />
          </Button>
          <Button
            size="sm"
            variant={tr.is_active ? 'ghost' : 'outline'}
            className={tr.is_active ? 'text-amber-600 hover:bg-amber-50' : 'text-emerald-600 border-emerald-500'}
            onClick={() => setTraineeToToggle(tr)}
            title={tr.is_active ? t('trainees.deactivate') : t('trainees.activate')}
          >
            {tr.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            onClick={() => setTraineeToDelete(tr)}
            title={t('adminUser.deleteUser')}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('trainees.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {t('trainees.pageDescription')}
          </p>
        </div>

        <Button
          onClick={() => setIsAddModalOpen(true)}
          leftIcon={<Plus className="h-4 w-4" />}
          variant="primary"
        >
          {t('trainees.addTrainee')}
        </Button>
      </div>

      {/* Filters row */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="w-full sm:w-72">
          <Input
            placeholder={t('trainees.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="w-full sm:w-64">
          <Select
            placeholder={t('trainees.allTrainers')}
            options={[{ value: '', label: t('trainees.allTrainers') }, ...trainerOptions]}
            value={trainerFilter}
            onChange={(e) => setTrainerFilter(e.target.value)}
          />
        </div>
      </div>

      {/* Error Alert Banner */}
      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
          <div className="text-rose-700 dark:text-rose-300 font-medium">
          {t('common.loadFailed')}
          </div>
          <Button size="sm" variant="outline" onClick={loadData}>
            {t('common.retry')}
          </Button>
        </div>
      )}

      {/* Trainees Table */}
      <Table
        columns={columns as any}
        data={filteredTrainees as any}
        isLoading={isLoading}
        emptyMessage={loadError ? t('common.loadFailed') : t('trainees.noTrainees')}
        emptyActionLabel={t('trainees.addTrainee')}
        onEmptyAction={() => setIsAddModalOpen(true)}
      />

      {/* Add Trainee Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={t('trainees.addTrainee')}
        description={t('trainees.addDescription')}
        maxWidth="lg"
      >
        <form onSubmit={handleCreateTrainee} className="space-y-4">
          <Input
            label={t('trainees.name')}
            placeholder={t('trainees.exampleName')}
            required
            value={addForm.full_name}
            onChange={(e) => setAddForm({ ...addForm, full_name: e.target.value })}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              type="email"
              label={t('trainees.email')}
              placeholder="trainee@gmail.com"
              required
              value={addForm.email}
              onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
            />
            <Input
              type="password"
              label={t('auth.password')}
              placeholder="••••••••"
              required
              value={addForm.password}
              onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={t('trainees.phone')}
              placeholder="+1234567890"
              value={addForm.phone}
              onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
            />
            <Select
              label={t('trainees.assignedTrainer')}
              required
              placeholder={t('trainees.selectTrainer')}
              options={trainerOptions}
              value={addForm.trainer_id}
              onChange={(e) => setAddForm({ ...addForm, trainer_id: e.target.value })}
            />
          </div>

          {/* Subscription Dates */}
          <div className="p-4 rounded-xl bg-surface-50 dark:bg-surface-800/50 border border-surface-200 dark:border-surface-700/60 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-surface-500">
              {t('trainees.initialSubscription')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                type="date"
                label={t('subscriptions.startDate')}
                required
                value={addForm.subscription_start_date}
                onChange={(e) =>
                  setAddForm({ ...addForm, subscription_start_date: e.target.value })
                }
              />
              <Input
                type="date"
                label={t('subscriptions.endDate')}
                required
                value={addForm.subscription_end_date}
                onChange={(e) =>
                  setAddForm({ ...addForm, subscription_end_date: e.target.value })
                }
              />
            </div>
          </div>

          {/* Biological / Fitness info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              type="date"
              label={t('trainees.dateOfBirth')}
              value={addForm.date_of_birth}
              onChange={(e) => setAddForm({ ...addForm, date_of_birth: e.target.value })}
            />
            <Input
              type="number"
              step="0.1"
              label={t('trainees.height')}
              placeholder="175"
              value={addForm.height || ''}
              onChange={(e) =>
                setAddForm({ ...addForm, height: parseFloat(e.target.value) || undefined })
              }
            />
            <Input
              type="number"
              step="0.1"
              label={t('trainees.weight')}
              placeholder="70"
              value={addForm.weight || ''}
              onChange={(e) =>
                setAddForm({ ...addForm, weight: parseFloat(e.target.value) || undefined })
              }
            />
          </div>

          <Input
            label={t('trainees.goal')}
            placeholder={t('trainees.exampleGoal')}
            value={addForm.goal}
            onChange={(e) => setAddForm({ ...addForm, goal: e.target.value })}
          />

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-100 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {t('trainees.addTrainee')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Trainee Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={t('trainees.editTrainee')}
        description={t('trainees.editDescription')}
        maxWidth="lg"
      >
        <form onSubmit={handleEditTrainee} className="space-y-4">
          <Input
            label={t('trainees.name')}
            required
            value={editForm.full_name}
            onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={t('trainees.phone')}
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            />
            <Select
              label={t('trainees.assignedTrainer')}
              options={editTrainerOptions}
              value={editForm.trainer_id}
              onChange={(e) => setEditForm({ ...editForm, trainer_id: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              type="date"
              label={t('trainees.dateOfBirth')}
              value={editForm.date_of_birth}
              onChange={(e) => setEditForm({ ...editForm, date_of_birth: e.target.value })}
            />
            <Input
              type="number"
              step="0.1"
              label={t('trainees.height')}
              value={editForm.height}
              onChange={(e) =>
                setEditForm({
                  ...editForm,
                  height: e.target.value === '' ? '' : parseFloat(e.target.value) || 0,
                })
              }
            />
            <Input
              type="number"
              step="0.1"
              label={t('trainees.weight')}
              value={editForm.weight}
              onChange={(e) =>
                setEditForm({
                  ...editForm,
                  weight: e.target.value === '' ? '' : parseFloat(e.target.value) || 0,
                })
              }
            />
          </div>

          <Input
            label={t('trainees.goal')}
            value={editForm.goal}
            onChange={(e) => setEditForm({ ...editForm, goal: e.target.value })}
          />

          <div className="w-full">
            <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
              {t('trainees.medicalNotes')}
            </label>
            <textarea
              className="w-full rounded-lg border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={2}
              value={editForm.medical_notes}
              onChange={(e) => setEditForm({ ...editForm, medical_notes: e.target.value })}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-100 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsEditModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirmation Dialog */}
      {traineeToToggle && (
        <ConfirmDialog
          isOpen={!!traineeToToggle}
          onClose={() => setTraineeToToggle(null)}
          onConfirm={handleToggleStatus}
          isLoading={isSubmitting}
          variant={traineeToToggle.is_active ? 'danger' : 'primary'}
          title={
            traineeToToggle.is_active
              ? t('trainees.confirmDeactivate')
              : t('trainees.activate')
          }
          message={
            <>
              {traineeToToggle.is_active
                ? t('trainees.confirmDeactivate')
                : t('trainees.confirmActivate')}
              {isSubmitting && <p className="mt-3 font-medium">{t('accountStatus.pending')}</p>}
            </>
          }
          confirmText={traineeToToggle.is_active ? t('trainees.deactivate') : t('trainees.activate')}
        />
      )}

      {/* Admin Delete User Modal */}
      <AdminDeleteUserModal
        isOpen={!!traineeToDelete}
        onClose={() => setTraineeToDelete(null)}
        user={
          traineeToDelete
            ? {
                id: traineeToDelete.id,
                full_name: traineeToDelete.full_name,
                email: traineeToDelete.email,
                role: 'trainee',
              }
            : null
        }
        onDeleted={() => {
          setTraineeToDelete(null)
          loadData()
        }}
      />

      {/* Admin Reset Password Modal */}
      <AdminResetPasswordModal
        isOpen={!!traineeToResetPassword}
        onClose={() => setTraineeToResetPassword(null)}
        user={
          traineeToResetPassword
            ? {
                id: traineeToResetPassword.id,
                full_name: traineeToResetPassword.full_name,
                email: traineeToResetPassword.email,
                role: 'trainee',
              }
            : null
        }
      />
    </div>
  )
}

