import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  subscriptionService,
  type SubscriptionWithTrainee,
} from '@/services/subscriptionService'
import { traineeService, type TraineeDetail } from '@/services/traineeService'
import { useAuthStore } from '@/stores/authStore'
import type { SubscriptionStatus, SubscriptionHistory } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Table, type Column } from '@/components/ui/Table'
import { Badge } from '@/components/ui/Badge'
import { Avatar } from '@/components/ui/Avatar'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import {
  Plus,
  Search,
  Pause,
  Play,
  XCircle,
  RefreshCw,
  History,
} from 'lucide-react'
import toast from 'react-hot-toast'

export function SubscriptionsPage() {
  const { t, i18n } = useTranslation()
  const { profile: currentUser } = useAuthStore()

  const [subscriptions, setSubscriptions] = useState<SubscriptionWithTrainee[]>([])
  const [trainees, setTrainees] = useState<TraineeDetail[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | ''>('')
  const [isLoading, setIsLoading] = useState(true)

  // Actions modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isRenewModalOpen, setIsRenewModalOpen] = useState(false)
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false)
  const [selectedSub, setSelectedSub] = useState<SubscriptionWithTrainee | null>(null)
  const [historyList, setHistoryList] = useState<SubscriptionHistory[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [confirmAction, setConfirmAction] = useState<{
    type: 'pause' | 'cancel' | 'resume'
    sub: SubscriptionWithTrainee
  } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const statusRequestInFlight = useRef(false)

  // Create Form
  const todayStr = new Date().toISOString().split('T')[0]
  const nextMonthStr = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

  const [createForm, setCreateForm] = useState({
    trainee_id: '',
    start_date: todayStr,
    end_date: nextMonthStr,
  })

  // Renew Form
  const [renewEndDate, setRenewEndDate] = useState('')
  const [renewNotes, setRenewNotes] = useState('')

  const reportAccountStatus = (outcome?: string, category?: string) => {
    if (!outcome || outcome === 'succeeded') return
    const key = category === 'authentication'
      ? 'accountStatus.authenticationFailed'
      : category === 'authorization'
      ? 'accountStatus.authorizationFailed'
      : category === 'validation'
      ? 'accountStatus.validationFailed'
      : category === 'conflict'
      ? 'accountStatus.conflict'
      : outcome === 'reconciliation_required'
      ? 'accountStatus.reconciliationRequired'
      : outcome === 'unknown'
      ? 'accountStatus.unknown'
      : 'accountStatus.failedAfterSubscription'
    toast.error(t(key))
  }

  const subscriptionFailureMessage = (outcome?: string) => {
    const keys: Record<string, string> = {
      authentication: 'subscriptions.updateAuthenticationFailed',
      authorization: 'subscriptions.updateAuthorizationFailed',
      validation: 'subscriptions.updateValidationFailed',
      rejected: 'subscriptions.updateRejected',
      zero_rows: 'subscriptions.updateZeroRows',
      multiple_rows: 'subscriptions.updateMultipleRows',
      network: 'subscriptions.updateUnknown',
      timeout: 'subscriptions.updateUnknown',
      unknown: 'subscriptions.updateUnknown',
    }
    return t(keys[outcome || ''] || 'subscriptions.updateRejected')
  }

  const loadData = async () => {
    setIsLoading(true)
    const [subs, traineesRes] = await Promise.all([
      subscriptionService.getAllSubscriptions({
        status: statusFilter || undefined,
        search,
      }),
      traineeService.getAllTrainees(),
    ])
    setSubscriptions(subs)
    setTrainees(traineesRes.data || [])
    setIsLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [statusFilter, search])

  const handleCreateSubscription = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentUser) return
    setIsSubmitting(true)
    const { error } = await subscriptionService.createSubscription(
      createForm,
      currentUser.id
    )
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('subscriptions.created'))
      setIsCreateModalOpen(false)
      loadData()
    }
  }

  const handleRenewSubscription = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedSub || !currentUser || statusRequestInFlight.current) return
    statusRequestInFlight.current = true
    setIsSubmitting(true)
    try {
      const result = await subscriptionService.renewSubscription(
        selectedSub,
        renewEndDate,
        currentUser.id,
        renewNotes
      )

      if (result.error) {
        toast.error(subscriptionFailureMessage(result.subscriptionOutcome))
        if (['network', 'timeout', 'unknown', 'multiple_rows'].includes(result.subscriptionOutcome || '')) loadData()
        return
      }

      toast.success(t('subscriptions.renewed'))
      reportAccountStatus(result.accountStatus?.outcome, result.accountStatus?.category)
      if (result.historyError) toast.error(t('subscriptions.historySaveFailed'))
      setIsRenewModalOpen(false)
      loadData()
    } finally {
      statusRequestInFlight.current = false
      setIsSubmitting(false)
    }
  }

  const handleConfirmAction = async () => {
    if (!confirmAction || !currentUser || statusRequestInFlight.current) return
    statusRequestInFlight.current = true
    setIsSubmitting(true)
    try {
      let res: {
        error: string | null
        historyError?: string | null
        subscriptionOutcome?: import('@/lib/subscriptionStatusCoordinator').SubscriptionUpdateOutcome
        accountStatus?: { outcome: string; category?: string }
      }
      if (confirmAction.type === 'pause') {
        res = await subscriptionService.pauseSubscription(confirmAction.sub, currentUser.id)
      } else if (confirmAction.type === 'resume') {
        res = await subscriptionService.resumeSubscription(confirmAction.sub, currentUser.id)
      } else {
        res = await subscriptionService.cancelSubscription(confirmAction.sub, currentUser.id)
      }

      if (res.error) {
        toast.error(subscriptionFailureMessage(res.subscriptionOutcome))
        if (['network', 'timeout', 'unknown', 'multiple_rows'].includes(res.subscriptionOutcome || '')) loadData()
      } else {
        toast.success(
          confirmAction.type === 'pause'
            ? t('subscriptions.pausedSuccess')
            : confirmAction.type === 'resume'
            ? t('subscriptions.resumeSuccess')
            : t('subscriptions.cancelledSuccess')
        )
        if (confirmAction.type === 'cancel') {
          reportAccountStatus(res.accountStatus?.outcome, res.accountStatus?.category)
          if (res.historyError) toast.error(t('subscriptions.historySaveFailed'))
        }
        setConfirmAction(null)
        loadData()
      }
    } finally {
      statusRequestInFlight.current = false
      setIsSubmitting(false)
    }
  }

  const openRenewModal = (sub: SubscriptionWithTrainee) => {
    setSelectedSub(sub)
    // Suggest 30 days from current end_date or today
    const baseDate = new Date(sub.end_date) > new Date() ? new Date(sub.end_date) : new Date()
    const suggested = new Date(baseDate.getTime() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0]
    setRenewEndDate(suggested)
    setRenewNotes('')
    setIsRenewModalOpen(true)
  }

  const openHistoryModal = async (sub: SubscriptionWithTrainee) => {
    setSelectedSub(sub)
    setIsHistoryModalOpen(true)
    setHistoryLoading(true)
    const history = await subscriptionService.getSubscriptionHistory(sub.id)
    setHistoryList(history)
    setHistoryLoading(false)
  }

  const traineeOptions = trainees.map((tr) => ({
    value: tr.id,
    label: `${tr.full_name} (${tr.email})`,
  }))

  const statusBadgeVariants: Record<SubscriptionStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
    active: 'success',
    paused: 'warning',
    expired: 'danger',
    cancelled: 'neutral',
  }

  const columns: Column<SubscriptionWithTrainee>[] = [
    {
      key: 'trainee',
      header: t('subscriptions.trainee'),
      render: (sub) => (
        <div className="flex items-center gap-3">
          <Avatar
            src={sub.trainee?.avatar_url || undefined}
            name={sub.trainee?.full_name}
            size="md"
          />
          <div>
            <p className="font-semibold text-surface-900 dark:text-surface-100">
              {sub.trainee?.full_name}
            </p>
            <p className="text-xs text-surface-400">{sub.trainee?.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'dates',
      header: t('subscriptions.duration'),
      render: (sub) => (
        <div className="text-xs text-surface-700 dark:text-surface-300">
          <p>
            <span className="text-surface-400">{t('common.from')}</span> {sub.start_date}
          </p>
          <p className="font-medium">
            <span className="text-surface-400">{t('common.through')}</span> {sub.end_date}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: t('subscriptions.status'),
      render: (sub) => {
        const today = new Date().getTime()
        const end = new Date(sub.end_date).getTime()
        const diffDays = Math.ceil((end - today) / (1000 * 60 * 60 * 24))

        return (
          <div className="flex flex-col gap-1">
            <Badge variant={statusBadgeVariants[sub.status]} size="sm" dot>
              {t(`subscriptions.${sub.status}`, { defaultValue: sub.status })}
            </Badge>
            {sub.status === 'active' && (
              <span
                className={`text-[11px] font-medium ${
                  diffDays <= 3
                    ? 'text-rose-600 dark:text-rose-400'
                    : diffDays <= 7
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-surface-400'
                }`}
              >
                {diffDays <= 0 ? t('subscriptions.expiresToday') : `${diffDays} ${t('subscriptions.daysRemaining')}`}
              </span>
            )}
          </div>
        )
      },
    },
    {
      key: 'actions',
      header: t('common.actions'),
      className: 'text-end',
      render: (sub) => (
        <div className="flex items-center justify-end gap-1.5">
          {/* Renew Button */}
          <Button
            size="sm"
            variant="outline"
            className="text-primary-600 border-primary-500/50 hover:bg-primary-50"
            onClick={() => openRenewModal(sub)}
            title={t('subscriptions.renew')}
          >
            <RefreshCw className="h-3.5 w-3.5 me-1" />
            <span>{t('subscriptions.renew')}</span>
          </Button>

          {/* Pause / Resume */}
          {sub.status === 'active' ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-amber-600 hover:bg-amber-50"
              onClick={() => setConfirmAction({ type: 'pause', sub })}
              title={t('subscriptions.pause')}
            >
              <Pause className="h-4 w-4" />
            </Button>
          ) : sub.status === 'paused' ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-emerald-600 hover:bg-emerald-50"
              onClick={() => setConfirmAction({ type: 'resume', sub })}
              title={t('subscriptions.resume')}
            >
              <Play className="h-4 w-4" />
            </Button>
          ) : null}

          {/* Cancel */}
          {sub.status !== 'cancelled' && (
            <Button
              size="sm"
              variant="ghost"
              className="text-rose-600 hover:bg-rose-50"
              onClick={() => setConfirmAction({ type: 'cancel', sub })}
              title={t('subscriptions.cancel')}
            >
              <XCircle className="h-4 w-4" />
            </Button>
          )}

          {/* History audit */}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openHistoryModal(sub)}
            title={t('subscriptions.history')}
          >
            <History className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('subscriptions.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            Manage gym subscriptions, renewals, pause memberships, and review history.
          </p>
        </div>

        <Button
          onClick={() => setIsCreateModalOpen(true)}
          leftIcon={<Plus className="h-4 w-4" />}
          variant="primary"
        >
          {t('subscriptions.create')}
        </Button>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="w-full sm:w-72">
          <Input
            placeholder={t('subscriptions.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="w-full sm:w-56">
          <Select
            placeholder={t('subscriptions.allStatuses')}
            options={[
              { value: '', label: t('subscriptions.allStatuses') },
              { value: 'active', label: t('subscriptions.active') },
              { value: 'paused', label: t('subscriptions.paused') },
              { value: 'expired', label: t('subscriptions.expired') },
              { value: 'cancelled', label: t('subscriptions.cancelled') },
            ]}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as SubscriptionStatus | '')}
          />
        </div>
      </div>

      {/* Subscriptions Table */}
      <Table
        columns={columns as any}
        data={subscriptions as any}
        isLoading={isLoading}
        emptyMessage={t('subscriptions.noSubscriptions')}
        emptyActionLabel={t('subscriptions.create')}
        onEmptyAction={() => setIsCreateModalOpen(true)}
      />

      {/* Create Subscription Modal */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title={t('subscriptions.create')}
        description={t('subscriptions.createDescription')}
        maxWidth="md"
      >
        <form onSubmit={handleCreateSubscription} className="space-y-4">
          <Select
            label={t('subscriptions.trainee')}
            required
            placeholder={t('common.selectTrainee')}
            options={traineeOptions}
            value={createForm.trainee_id}
            onChange={(e) => setCreateForm({ ...createForm, trainee_id: e.target.value })}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              type="date"
              label={t('subscriptions.startDate')}
              required
              value={createForm.start_date}
              onChange={(e) => setCreateForm({ ...createForm, start_date: e.target.value })}
            />
            <Input
              type="date"
              label={t('subscriptions.endDate')}
              required
              value={createForm.end_date}
              onChange={(e) => setCreateForm({ ...createForm, end_date: e.target.value })}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-100 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {t('subscriptions.create')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Renew Subscription Modal */}
      <Modal
        isOpen={isRenewModalOpen}
        onClose={() => setIsRenewModalOpen(false)}
        title={t('subscriptions.renew')}
        description={t('subscriptions.renewDescription', { name: selectedSub?.trainee?.full_name })}
        maxWidth="md"
      >
        <form onSubmit={handleRenewSubscription} className="space-y-4">
          <Input
            type="date"
            label={t('subscriptions.newExpirationDate')}
            required
            value={renewEndDate}
            onChange={(e) => setRenewEndDate(e.target.value)}
          />

          <Input
            label={t('subscriptions.renewalNotes')}
            placeholder={t('subscriptions.renewalNotesPlaceholder')}
            value={renewNotes}
            onChange={(e) => setRenewNotes(e.target.value)}
          />

          {isSubmitting && (
            <p className="text-sm text-surface-500" role="status">{t('accountStatus.pending')}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-100 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsRenewModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {t('subscriptions.renew')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Subscription History Modal */}
      <Modal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        title={t('subscriptions.history')}
        description={t('subscriptions.historyDescription', { name: selectedSub?.trainee?.full_name })}
        maxWidth="lg"
      >
        {historyLoading ? (
          <div className="p-8 text-center text-sm text-surface-400">{t('subscriptions.loadingHistory')}</div>
        ) : historyList.length === 0 ? (
          <div className="p-8 text-center text-sm text-surface-400">
            {t('subscriptions.noHistory')}
          </div>
        ) : (
          <div className="space-y-3">
            {historyList.map((h) => (
              <div
                key={h.id}
                className="p-3.5 rounded-xl border border-surface-200 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/40 text-xs"
              >
                <div className="flex items-center justify-between font-semibold text-surface-900 dark:text-surface-100 mb-1">
                  <span className="capitalize text-primary-600 dark:text-primary-400">
                    {t('subscriptions.action')}: {t(`subscriptions.actions.${h.action}`, { defaultValue: h.action })}
                  </span>
                  <span className="text-surface-400">
                    {new Date(h.created_at).toLocaleString(i18n.resolvedLanguage || 'en')}
                  </span>
                </div>
                <p className="text-surface-600 dark:text-surface-300">
                  {t('trainees.status')}: <span className="font-medium">{t(`subscriptions.${h.new_status}`, { defaultValue: h.new_status })}</span>
                  {h.new_end_date && ` | ${t('subscriptions.endDate')}: ${h.new_end_date}`}
                </p>
                {h.notes && (
                  <p className="mt-1 text-surface-500 italic">"{h.notes}"</p>
                )}
                {h.performer && (
                  <p className="mt-1 text-surface-400">
                    {t('subscriptions.performedBy', { name: h.performer.full_name, role: t(`common.${h.performer.role}`, { defaultValue: h.performer.role }) })}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Action Confirmation Dialog */}
      {confirmAction && (
        <ConfirmDialog
          isOpen={!!confirmAction}
          onClose={() => setConfirmAction(null)}
          onConfirm={handleConfirmAction}
          isLoading={isSubmitting}
          variant={confirmAction.type === 'cancel' ? 'danger' : 'warning'}
          title={
            confirmAction.type === 'pause'
              ? t('subscriptions.confirmPause')
              : confirmAction.type === 'resume'
              ? t('subscriptions.resumeTitle')
              : t('subscriptions.confirmCancel')
          }
          message={
            <>
              {confirmAction.type === 'pause'
                ? t('subscriptions.pauseDescription')
                : confirmAction.type === 'resume'
                ? t('subscriptions.confirmResume')
                : t('subscriptions.cancelDescription')}
              {isSubmitting && confirmAction.type === 'cancel' && (
                <p className="mt-3 font-medium">{t('accountStatus.pending')}</p>
              )}
            </>
          }
          confirmText={
            confirmAction.type === 'pause'
              ? t('subscriptions.pause')
              : confirmAction.type === 'resume'
              ? t('subscriptions.resume')
              : t('subscriptions.cancel')
          }
        />
      )}
    </div>
  )
}

