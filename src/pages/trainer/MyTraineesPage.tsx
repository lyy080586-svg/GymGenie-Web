import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { traineeService, type TraineeDetail } from '@/services/traineeService'
import { filterTrainees } from '@/lib/traineeFilter'
import { workoutService } from '@/services/workoutService'
import { nutritionService } from '@/services/nutritionService'
import { progressPhotoService } from '@/services/progressPhotoService'
import { chatService } from '@/services/chatService'
import { useAuthStore } from '@/stores/authStore'
import type {
  WorkoutPlan,
  DietPlan,
  WorkoutSession,
} from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Table, type Column } from '@/components/ui/Table'
import { Badge } from '@/components/ui/Badge'
import { Avatar } from '@/components/ui/Avatar'
import { Modal } from '@/components/ui/Modal'
import { Tabs, type TabItem } from '@/components/ui/Tabs'
import {
  Search,
  Dumbbell,
  UtensilsCrossed,
  BarChart3,
  Camera,
  MessageSquare,
  User,
  HeartPulse,
  Eye,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Clock,
} from 'lucide-react'
import toast from 'react-hot-toast'

export function MyTraineesPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { profile } = useAuthStore()

  const [trainees, setTrainees] = useState<TraineeDetail[]>([])
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Drawer / Modal for selected trainee profile
  const [selectedTrainee, setSelectedTrainee] = useState<TraineeDetail | null>(null)
  const [activeTab, setActiveTab] = useState('overview')
  const [tabLoading, setTabLoading] = useState(false)

  // Tab Data
  const [traineePlans, setTraineePlans] = useState<WorkoutPlan[]>([])
  const [traineeDiets, setTraineeDiets] = useState<DietPlan[]>([])
  const [traineeSessions, setTraineeSessions] = useState<WorkoutSession[]>([])
  const [photoUrls, setPhotoUrls] = useState<{ before?: string; after?: string }>({})

  const loadTrainees = async () => {
    if (!profile) return
    setIsLoading(true)
    setLoadError(null)
    try {
      const { data, error } = await traineeService.getAssignedTraineesWithResult(profile.id)
      if (error) {
        setLoadError(error)
        toast.error(t('common.loadFailed'))
      }
      setTrainees(data || [])
    } catch (err) {
      const message = err instanceof Error ? err.message : t('common.loadFailed')
      setLoadError(message)
      toast.error(t('common.loadFailed'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadTrainees()
  }, [profile])

  // When opening a trainee modal or switching tabs
  const handleOpenProfile = async (tr: TraineeDetail) => {
    setSelectedTrainee(tr)
    setActiveTab('overview')
    loadTabData(tr.id, 'overview')
  }

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId)
    if (selectedTrainee) {
      loadTabData(selectedTrainee.id, tabId)
    }
  }

  const loadTabData = async (traineeId: string, tabId: string) => {
    setTabLoading(true)
    try {
      if (tabId === 'workoutPlans') {
        const plans = await workoutService.getPlansByTrainee(traineeId)
        setTraineePlans(plans)
      } else if (tabId === 'nutritionPlans') {
        const diets = await nutritionService.getPlansByTrainee(traineeId)
        setTraineeDiets(diets)
      } else if (tabId === 'performance') {
        const sessions = await workoutService.getRecentWorkoutSessions(traineeId, 30)
        setTraineeSessions(sessions)
      } else if (tabId === 'progressPhotos') {
        const photos = await progressPhotoService.getMonthlyPhotosForTrainee(traineeId)

        // Get signed URLs
        const urls: { before?: string; after?: string } = {}
        if (photos.before) {
          urls.before = (await progressPhotoService.getPhotoSignedUrl(photos.before.storage_path)) || undefined
        }
        if (photos.after) {
          urls.after = (await progressPhotoService.getPhotoSignedUrl(photos.after.storage_path)) || undefined
        }
        setPhotoUrls(urls)
      }
    } finally {
      setTabLoading(false)
    }
  }

  const handleStartChat = async (traineeId: string) => {
    if (!profile) return
    const { error } = await chatService.createDirectConversation(profile.id, traineeId)
    if (error) {
      toast.error(error || t('common.operationFailed'))
    } else {
      navigate('/trainer/messages')
    }
  }

  const filtered = filterTrainees(trainees, search)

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
            <p className="text-xs text-surface-400">{tr.email || '—'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'goal',
      header: t('trainees.goal'),
      render: (tr) => (
        <span className="text-surface-700 dark:text-surface-300">
          {tr.trainee_profile?.goal || t('trainees.generalFitness')}
        </span>
      ),
    },
    {
      key: 'subscription',
      header: t('trainees.subscription'),
      render: (tr) => {
        const sub = tr.current_subscription
        if (!sub) return <Badge variant="neutral">{t('common.none')}</Badge>
        return (
          <div className="flex flex-col gap-0.5">
            <Badge
              variant={sub.status === 'active' ? 'success' : 'danger'}
              size="sm"
              dot
            >
              {t(`subscriptions.${sub.status}`, { defaultValue: sub.status })}
            </Badge>
            <span className="text-[11px] text-surface-400">{t('common.endsOn', { date: sub.end_date })}</span>
          </div>
        )
      },
    },
    {
      key: 'actions',
      header: t('common.actions'),
      className: 'text-end',
      render: (tr) => (
        <div className="flex items-center justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleOpenProfile(tr)}
            leftIcon={<Eye className="h-3.5 w-3.5" />}
          >
            {t('trainees.traineeDetails')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => handleStartChat(tr.id)}
            title={t('common.chatWithTrainee')}
          >
            <MessageSquare className="h-4 w-4 text-primary-600" />
          </Button>
        </div>
      ),
    },
  ]

  const tabs: TabItem[] = [
    { id: 'overview', label: t('trainees.tabs.overview'), icon: <User className="h-4 w-4" /> },
    { id: 'workoutPlans', label: t('trainees.tabs.workoutPlans'), icon: <Dumbbell className="h-4 w-4" /> },
    { id: 'nutritionPlans', label: t('trainees.tabs.nutritionPlans'), icon: <UtensilsCrossed className="h-4 w-4" /> },
    { id: 'performance', label: t('trainees.tabs.performance'), icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'progressPhotos', label: t('trainees.tabs.progressPhotos'), icon: <Camera className="h-4 w-4" /> },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('nav.myTrainees')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {t('trainees.assignedDescription')}
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="max-w-md">
        <Input
          placeholder={t('trainees.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
      </div>

      {/* Error Alert Banner */}
      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
          <div className="text-rose-700 dark:text-rose-300 font-medium">
            {loadError}
          </div>
          <Button size="sm" variant="outline" onClick={loadTrainees}>
            {t('common.retry')}
          </Button>
        </div>
      )}

      {/* Trainees Table */}
      <Table
        columns={columns as any}
        data={filtered as any}
        isLoading={isLoading}
        emptyMessage={
          loadError
            ? t('common.loadFailed')
            : search.trim()
            ? t('trainees.noTrainees')
            : t('trainees.noAssignedTrainees')
        }
      />

      {/* Trainee Detailed Profile Modal */}
      {selectedTrainee && (
        <Modal
          isOpen={!!selectedTrainee}
          onClose={() => setSelectedTrainee(null)}
          title={selectedTrainee.full_name || t('common.unnamed', { defaultValue: 'Unnamed Trainee' })}
          description={`${selectedTrainee.email || '—'} • ${t('common.assignedTrainee')}`}
          maxWidth="4xl"
        >
          <div className="space-y-6">
            {/* Tabs */}
            <Tabs
              tabs={tabs}
              activeTab={activeTab}
              onChange={handleTabChange}
              variant="pills"
            />

            {/* TAB CONTENT */}
            {tabLoading ? (
              <div className="p-8 text-center text-sm text-surface-400">{t('trainees.loadingDetails')}</div>
            ) : (
              <>
                {/* 1. OVERVIEW TAB */}
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div className="p-4 rounded-xl bg-surface-50 dark:bg-surface-800/40 border border-surface-200 dark:border-surface-700/60">
                        <p className="text-xs text-surface-400">{t('trainees.height')}</p>
                        <p className="text-lg font-bold font-heading text-surface-900 dark:text-surface-100 mt-1">
                          {selectedTrainee.trainee_profile?.height
                            ? `${selectedTrainee.trainee_profile.height} cm`
                            : '—'}
                        </p>
                      </div>

                      <div className="p-4 rounded-xl bg-surface-50 dark:bg-surface-800/40 border border-surface-200 dark:border-surface-700/60">
                        <p className="text-xs text-surface-400">{t('trainees.weight')}</p>
                        <p className="text-lg font-bold font-heading text-surface-900 dark:text-surface-100 mt-1">
                          {selectedTrainee.trainee_profile?.weight
                            ? `${selectedTrainee.trainee_profile.weight} kg`
                            : '—'}
                        </p>
                      </div>

                      <div className="p-4 rounded-xl bg-surface-50 dark:bg-surface-800/40 border border-surface-200 dark:border-surface-700/60">
                        <p className="text-xs text-surface-400">{t('trainees.dateOfBirth')}</p>
                        <p className="text-sm font-semibold text-surface-900 dark:text-surface-100 mt-1.5">
                          {selectedTrainee.trainee_profile?.date_of_birth || '—'}
                        </p>
                      </div>

                      <div className="p-4 rounded-xl bg-surface-50 dark:bg-surface-800/40 border border-surface-200 dark:border-surface-700/60">
                        <p className="text-xs text-surface-400">{t('trainees.subscription')}</p>
                        <div className="mt-1">
                          <Badge
                            variant={
                              selectedTrainee.current_subscription?.status === 'active'
                                ? 'success'
                                : 'warning'
                            }
                            size="sm"
                          >
                            {selectedTrainee.current_subscription
                              ? t(`subscriptions.${selectedTrainee.current_subscription.status}`, { defaultValue: selectedTrainee.current_subscription.status })
                              : t('common.none')}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900 space-y-3">
                      <div>
                        <span className="text-xs font-semibold uppercase text-surface-400">
                          {t('trainees.goal')}
                        </span>
                        <p className="text-sm font-medium text-surface-800 dark:text-surface-200 mt-0.5">
                          {selectedTrainee.trainee_profile?.goal || t('trainees.generalFitness')}
                        </p>
                      </div>

                      {selectedTrainee.trainee_profile?.medical_notes && (
                        <div className="pt-2 border-t border-surface-100 dark:border-surface-800">
                          <span className="text-xs font-semibold uppercase text-rose-500 flex items-center gap-1">
                            <HeartPulse className="h-3.5 w-3.5" />
                            {t('trainees.medicalNotes')}
                          </span>
                          <p className="text-sm text-surface-600 dark:text-surface-300 mt-0.5">
                            {selectedTrainee.trainee_profile.medical_notes}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 2. WORKOUT PLANS TAB */}
                {activeTab === 'workoutPlans' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase text-surface-400">
                        {t('trainees.workoutPlansHistory')}
                      </p>
                      <Link to="/trainer/workout-plans">
                        <Button size="sm" variant="outline" leftIcon={<Dumbbell className="h-3.5 w-3.5" />}>
                          {t('trainees.openWorkoutBuilder')}
                        </Button>
                      </Link>
                    </div>

                    {traineePlans.length === 0 ? (
                      <div className="p-8 text-center text-sm text-surface-400 border border-dashed border-surface-200 dark:border-surface-800 rounded-xl">
                        {t('trainees.noWorkoutPlans')}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {traineePlans.map((wp) => (
                          <div
                            key={wp.id}
                            className="p-4 rounded-xl border border-surface-200 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30"
                          >
                            <div className="flex items-center justify-between mb-2">
                              <h4 className="font-semibold text-surface-900 dark:text-surface-100">
                                {wp.name}
                              </h4>
                              <Badge variant={wp.is_active ? 'primary' : 'neutral'} size="sm">
                                {t(`workoutPlans.${wp.duration_type}`, { defaultValue: wp.duration_type })}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap gap-2 text-xs text-surface-500">
                              <span>{t('workoutPlans.scheduledDays', { count: wp.workout_days?.length || 0 })}</span>
                              <span>•</span>
                              <span>{t('common.createdOn', { date: new Date(wp.created_at).toLocaleDateString(i18n.resolvedLanguage || 'en') })}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. NUTRITION PLANS TAB */}
                {activeTab === 'nutritionPlans' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase text-surface-400">
                        {t('trainees.nutritionPlansHistory')}
                      </p>
                      <Link to="/trainer/nutrition-plans">
                        <Button size="sm" variant="outline" leftIcon={<UtensilsCrossed className="h-3.5 w-3.5" />}>
                          {t('trainees.openNutritionBuilder')}
                        </Button>
                      </Link>
                    </div>

                    {traineeDiets.length === 0 ? (
                      <div className="p-8 text-center text-sm text-surface-400 border border-dashed border-surface-200 dark:border-surface-800 rounded-xl">
                        {t('trainees.noNutritionPlans')}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {traineeDiets.map((dp) => (
                          <div
                            key={dp.id}
                            className="p-4 rounded-xl border border-surface-200 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30"
                          >
                            <h4 className="font-semibold text-surface-900 dark:text-surface-100 mb-2">
                              {dp.name}
                            </h4>
                            <div className="grid grid-cols-3 gap-2 text-center text-xs">
                              <div className="p-2 rounded-lg bg-surface-100 dark:bg-surface-800">
                                <p className="text-[10px] text-surface-400">{t('nutritionPlans.calorieTarget')}</p>
                                <p className="font-bold text-energy-600">
                                  {dp.daily_calorie_target || '—'} kcal
                                </p>
                              </div>
                              <div className="p-2 rounded-lg bg-surface-100 dark:bg-surface-800">
                                <p className="text-[10px] text-surface-400">{t('nutritionPlans.proteinTarget')}</p>
                                <p className="font-bold text-primary-600">
                                  {dp.daily_protein_target || '—'} g
                                </p>
                              </div>
                              <div className="p-2 rounded-lg bg-surface-100 dark:bg-surface-800">
                                <p className="text-[10px] text-surface-400">{t('nutritionPlans.carbsTarget')}</p>
                                <p className="font-bold text-accent-600">
                                  {dp.daily_carbs_target || '—'} g
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 4. PERFORMANCE TAB (Last 30 Days detailed records) */}
                {activeTab === 'performance' && (
                  <div className="space-y-4">
                    <p className="text-xs text-surface-400">
                      {t('trainees.performanceDescription')}
                    </p>

                    {traineeSessions.length === 0 ? (
                      <div className="p-8 text-center text-sm text-surface-400 border border-dashed border-surface-200 dark:border-surface-800 rounded-xl">
                        {t('performance.noRecords')}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {traineeSessions.map((session) => (
                          <div
                            key={session.id}
                            className="p-4 rounded-xl border border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900"
                          >
                            <div className="flex items-center justify-between text-xs text-surface-400 mb-2">
                              <span className="flex items-center gap-1 font-semibold text-surface-700 dark:text-surface-300">
                                <Clock className="h-3.5 w-3.5" />
                                {new Date(session.created_at).toLocaleDateString(i18n.resolvedLanguage || 'en')}
                              </span>
                              <span>
                                {session.completed_at ? t('performance.sessionCompleted') : t('performance.sessionInProgress')}
                              </span>
                            </div>

                            <div className="space-y-2 mt-2">
                              {session.exercise_logs?.map((el) => (
                                <div
                                  key={el.id}
                                  className="flex items-center justify-between text-xs p-2 rounded-lg bg-surface-50 dark:bg-surface-800/40"
                                >
                                  <div className="flex items-center gap-2">
                                    {el.status === 'completed' ? (
                                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                                    ) : el.status === 'skipped' ? (
                                      <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                                    ) : (
                                      <HelpCircle className="h-4 w-4 text-amber-500 shrink-0" />
                                    )}
                                    <span className="font-medium text-surface-800 dark:text-surface-200">
                                      {el.exercise?.name || t('performance.exerciseFallback')}
                                    </span>
                                  </div>

                                  <div className="text-surface-500">
                                    {el.status === 'completed' && el.set_logs && (
                                      <span>
                                        {t('performance.setsDone', { count: el.set_logs.filter((s) => s.is_completed).length })}
                                      </span>
                                    )}
                                    {el.status === 'skipped' && <span>{t('performance.skippedExercises')}</span>}
                                    {el.status === 'incomplete' && (
                                      <span className="text-amber-600">
                                        {t('performance.incompleteReason', { reason: el.incomplete_reason || t('common.noReason') })}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 5. PROGRESS PHOTOS TAB (Strictly Assigned Trainer Only) */}
                {activeTab === 'progressPhotos' && (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-xl bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-800 text-xs text-primary-800 dark:text-primary-300">
                      <strong>{t('progressPhotos.confidentialTitle')}:</strong> {t('progressPhotos.confidentialDescription')}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Before Photo */}
                      <div className="flex flex-col items-center p-4 rounded-xl border border-surface-200 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30">
                        <h4 className="text-sm font-semibold font-heading text-surface-900 dark:text-surface-100 mb-3">
                          {t('progressPhotos.before')} ({t('progressPhotos.startOfMonth')})
                        </h4>
                        {photoUrls.before ? (
                          <img
                            src={photoUrls.before}
                            alt={t('progressPhotos.before')}
                            className="w-full h-72 object-cover rounded-lg"
                          />
                        ) : (
                          <div className="w-full h-72 flex flex-col items-center justify-center rounded-lg border border-dashed border-surface-300 dark:border-surface-700 text-surface-400 text-xs">
                            <Camera className="h-8 w-8 mb-2 opacity-50" />
                            <span>{t('progressPhotos.noBeforeUploaded')}</span>
                          </div>
                        )}
                      </div>

                      {/* After Photo */}
                      <div className="flex flex-col items-center p-4 rounded-xl border border-surface-200 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30">
                        <h4 className="text-sm font-semibold font-heading text-surface-900 dark:text-surface-100 mb-3">
                          {t('progressPhotos.after')} ({t('progressPhotos.endOfMonth')})
                        </h4>
                        {photoUrls.after ? (
                          <img
                            src={photoUrls.after}
                            alt={t('progressPhotos.after')}
                            className="w-full h-72 object-cover rounded-lg"
                          />
                        ) : (
                          <div className="w-full h-72 flex flex-col items-center justify-center rounded-lg border border-dashed border-surface-300 dark:border-surface-700 text-surface-400 text-xs">
                            <Camera className="h-8 w-8 mb-2 opacity-50" />
                            <span>{t('progressPhotos.noAfterUploaded')}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}

