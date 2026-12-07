import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { trainerService, type TrainerWithStats } from '@/services/trainerService'
import type { CreateTrainerForm } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Table, type Column } from '@/components/ui/Table'
import { Badge } from '@/components/ui/Badge'
import { Avatar } from '@/components/ui/Avatar'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Plus, Search, Edit2, UserX, UserCheck, Phone, Mail, KeyRound, Trash2 } from 'lucide-react'
import { AdminDeleteUserModal } from '@/components/admin/AdminDeleteUserModal'
import { AdminResetPasswordModal } from '@/components/admin/AdminResetPasswordModal'
import toast from 'react-hot-toast'

export function TrainersPage() {
  const { t } = useTranslation()
  const [trainers, setTrainers] = useState<TrainerWithStats[]>([])
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [selectedTrainer, setSelectedTrainer] = useState<TrainerWithStats | null>(null)
  const [trainerToToggle, setTrainerToToggle] = useState<TrainerWithStats | null>(null)
  const [trainerToDelete, setTrainerToDelete] = useState<TrainerWithStats | null>(null)
  const [trainerToResetPassword, setTrainerToResetPassword] = useState<TrainerWithStats | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const statusRequestInFlight = useRef(false)

  // Add Trainer Form
  const [addForm, setAddForm] = useState<CreateTrainerForm>({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    specialization: '',
    bio: '',
  })

  // Edit Trainer Form
  const [editForm, setEditForm] = useState({
    full_name: '',
    phone: '',
    specialization: '',
    bio: '',
  })

  const loadTrainers = async () => {
    setIsLoading(true)
    setLoadError(null)
    const { data, error } = await trainerService.getAllTrainers()
    if (error) {
      setLoadError(error)
      toast.error(t('common.loadFailed'))
      setTrainers([])
    } else {
      setTrainers(data)
    }
    setIsLoading(false)
  }

  useEffect(() => {
    loadTrainers()
  }, [])

  const handleCreateTrainer = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    const { error } = await trainerService.createTrainer(addForm)
    setIsSubmitting(false)

    if (error) {
      toast.error(error || t('common.operationFailed'))
    } else {
      toast.success(t('trainers.created'))
      setIsAddModalOpen(false)
      setAddForm({
        email: '',
        password: '',
        full_name: '',
        phone: '',
        specialization: '',
        bio: '',
      })
      loadTrainers()
    }
  }

  const handleEditTrainer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedTrainer) return
    setIsSubmitting(true)
    const { error } = await trainerService.updateTrainer(selectedTrainer.id, editForm)
    setIsSubmitting(false)

    if (error) {
      toast.error(error || t('common.operationFailed'))
    } else {
      toast.success(t('trainers.updated'))
      setIsEditModalOpen(false)
      loadTrainers()
    }
  }

  const handleToggleStatus = async () => {
    if (!trainerToToggle || statusRequestInFlight.current) return
    statusRequestInFlight.current = true
    setIsSubmitting(true)
    try {
      const result = await trainerService.toggleTrainerStatus(
        trainerToToggle.id,
        !trainerToToggle.is_active
      )

      if (result.outcome === 'succeeded') {
        toast.success(trainerToToggle.is_active ? t('trainers.deactivated') : t('trainers.activated'))
        setTrainerToToggle(null)
        loadTrainers()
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
          setTrainerToToggle(null)
          loadTrainers()
        }
      }
    } finally {
      statusRequestInFlight.current = false
      setIsSubmitting(false)
    }
  }

  const openEditModal = (tr: TrainerWithStats) => {
    setSelectedTrainer(tr)
    setEditForm({
      full_name: tr.full_name,
      phone: tr.phone || '',
      specialization: tr.trainer_profile?.specialization || '',
      bio: tr.trainer_profile?.bio || '',
    })
    setIsEditModalOpen(true)
  }

  const filteredTrainers = trainers.filter(
    (tr) =>
      tr.full_name.toLowerCase().includes(search.toLowerCase()) ||
      (tr.email && tr.email.toLowerCase().includes(search.toLowerCase())) ||
      (tr.specialization && tr.specialization.toLowerCase().includes(search.toLowerCase()))
  )

  const columns: Column<TrainerWithStats>[] = [
    {
      key: 'trainer',
      header: t('trainers.name'),
      render: (tr) => (
        <div className="flex items-center gap-3">
          <Avatar src={tr.avatar_url || undefined} name={tr.full_name} size="md" />
          <div>
            <p className="font-semibold text-surface-900 dark:text-surface-100">
              {tr.full_name}
            </p>
            <div className="flex items-center gap-2 text-xs text-surface-400 mt-0.5">
              {tr.email && (
                <span className="flex items-center gap-1">
                  <Mail className="h-3 w-3" />
                  {tr.email}
                </span>
              )}
              {tr.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="h-3 w-3" />
                  {tr.phone}
                </span>
              )}
              {!tr.email && tr.specialization && (
                <span className="text-surface-500">
                  {tr.specialization}
                </span>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'specialization',
      header: t('trainers.specialization'),
      render: (tr) => (
        <span className="text-surface-700 dark:text-surface-300">
          {tr.specialization || tr.trainer_profile?.specialization || '—'}
        </span>
      ),
    },
    {
      key: 'trainees',
      header: t('trainers.assignedTrainees'),
      render: (tr) => (
        <Badge variant="primary" size="md">
          {tr.trainee_count} {t('nav.trainees')}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: t('trainers.status'),
      render: (tr) => (
        <Badge variant={tr.is_active ? 'success' : 'danger'} size="sm" dot>
          {tr.is_active ? t('trainers.active') : t('trainers.inactive')}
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
            onClick={() => setTrainerToResetPassword(tr)}
            title={t('adminUser.resetUserPassword')}
          >
            <KeyRound className="h-4 w-4 text-surface-500" />
          </Button>
          <Button
            size="sm"
            variant={tr.is_active ? 'ghost' : 'outline'}
            className={tr.is_active ? 'text-amber-600 hover:bg-amber-50' : 'text-emerald-600 border-emerald-500'}
            onClick={() => setTrainerToToggle(tr)}
            title={tr.is_active ? t('trainers.deactivate') : t('trainers.activate')}
          >
            {tr.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            onClick={() => setTrainerToDelete(tr)}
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
      {/* Page Title & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('trainers.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            Manage your certified gym trainers, assign workloads, and control access permissions.
          </p>
        </div>

        <Button
          onClick={() => setIsAddModalOpen(true)}
          leftIcon={<Plus className="h-4 w-4" />}
          variant="primary"
        >
          {t('trainers.addTrainer')}
        </Button>
      </div>

      {/* Filter / Search Bar */}
      <div className="flex items-center gap-3 max-w-md">
        <Input
          placeholder={t('trainers.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
      </div>

      {/* Error Alert Banner */}
      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
          <div className="text-rose-700 dark:text-rose-300 font-medium">
            Failed to load trainers: {loadError}
          </div>
          <Button size="sm" variant="outline" onClick={loadTrainers}>
            Retry
          </Button>
        </div>
      )}

      {/* Trainers Table */}
      <Table
        columns={columns as any}
        data={filteredTrainers as any}
        isLoading={isLoading}
        emptyMessage={loadError ? t('common.loadFailed') : t('trainers.noTrainers')}
        emptyActionLabel={t('trainers.addTrainer')}
        onEmptyAction={() => setIsAddModalOpen(true)}
      />

      {/* Add Trainer Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={t('trainers.addTrainer')}
        description={t('trainers.addDescription')}
        maxWidth="lg"
      >
        <form onSubmit={handleCreateTrainer} className="space-y-4">
          <Input
            label={t('trainers.name')}
            placeholder={t('trainers.exampleName')}
            required
            value={addForm.full_name}
            onChange={(e) => setAddForm({ ...addForm, full_name: e.target.value })}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              type="email"
              label={t('trainers.email')}
              placeholder="trainer@gym.com"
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
              label={t('trainers.phone')}
              placeholder="+1234567890"
              value={addForm.phone}
              onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
            />
            <Input
              label={t('trainers.specialization')}
              placeholder={t('trainers.exampleSpecialization')}
              value={addForm.specialization}
              onChange={(e) => setAddForm({ ...addForm, specialization: e.target.value })}
            />
          </div>

          <div className="w-full">
            <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
              {t('trainers.bio')}
            </label>
            <textarea
              className="w-full rounded-lg border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={3}
              placeholder={t('trainers.exampleBio')}
              value={addForm.bio}
              onChange={(e) => setAddForm({ ...addForm, bio: e.target.value })}
            />
          </div>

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
              {t('trainers.addTrainer')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Trainer Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={t('trainers.editTrainer')}
        description={t('trainers.editDescription')}
        maxWidth="lg"
      >
        <form onSubmit={handleEditTrainer} className="space-y-4">
          <Input
            label={t('trainers.name')}
            required
            value={editForm.full_name}
            onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={t('trainers.phone')}
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            />
            <Input
              label={t('trainers.specialization')}
              value={editForm.specialization}
              onChange={(e) => setEditForm({ ...editForm, specialization: e.target.value })}
            />
          </div>

          <div className="w-full">
            <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
              {t('trainers.bio')}
            </label>
            <textarea
              className="w-full rounded-lg border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={3}
              value={editForm.bio}
              onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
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

      {/* Activate / Deactivate Confirmation Dialog */}
      {trainerToToggle && (
        <ConfirmDialog
          isOpen={!!trainerToToggle}
          onClose={() => setTrainerToToggle(null)}
          onConfirm={handleToggleStatus}
          isLoading={isSubmitting}
          variant={trainerToToggle.is_active ? 'danger' : 'primary'}
          title={
            trainerToToggle.is_active
              ? t('trainers.confirmDeactivate')
              : t('trainers.confirmActivate')
          }
          message={
            <>
              {trainerToToggle.is_active
                ? `Deactivating ${trainerToToggle.full_name} will revoke their login access until manually reactivated.`
                : `Activating ${trainerToToggle.full_name} will restore their login access immediately.`}
              {isSubmitting && <p className="mt-3 font-medium">{t('accountStatus.pending')}</p>}
            </>
          }
          confirmText={trainerToToggle.is_active ? t('trainers.deactivate') : t('trainers.activate')}
        />
      )}

      {/* Permanent Delete User Modal */}
      <AdminDeleteUserModal
        isOpen={!!trainerToDelete}
        onClose={() => setTrainerToDelete(null)}
        user={
          trainerToDelete
            ? {
                id: trainerToDelete.id,
                full_name: trainerToDelete.full_name,
                email: trainerToDelete.email,
                role: 'trainer',
              }
            : null
        }
        onDeleted={() => {
          setTrainerToDelete(null)
          loadTrainers()
        }}
      />

      {/* Admin Reset Password Modal */}
      <AdminResetPasswordModal
        isOpen={!!trainerToResetPassword}
        onClose={() => setTrainerToResetPassword(null)}
        user={
          trainerToResetPassword
            ? {
                id: trainerToResetPassword.id,
                full_name: trainerToResetPassword.full_name,
                email: trainerToResetPassword.email,
                role: 'trainer',
              }
            : null
        }
      />
    </div>
  )
}

