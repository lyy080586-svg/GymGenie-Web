import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { dashboardService } from '@/services/dashboardService'
import { traineeService, type TraineeDetail } from '@/services/traineeService'
import { subscriptionService } from '@/services/subscriptionService'
import { useAuthStore } from '@/stores/authStore'
import type { TrainerDashboardStats } from '@/types'
import { StatCard } from '@/components/ui/StatCard'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Avatar } from '@/components/ui/Avatar'
import {
  Users,
  UserCheck,
  Clock,
  Dumbbell,
  UtensilsCrossed,
  BellRing,
  ArrowRight,
  Flame,
} from 'lucide-react'
import toast from 'react-hot-toast'

export function TrainerDashboardPage() {
  const { t } = useTranslation()
  const { profile } = useAuthStore()

  const [stats, setStats] = useState<TrainerDashboardStats | null>(null)
  const [assignedTrainees, setAssignedTrainees] = useState<TraineeDetail[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [sendingReminder, setSendingReminder] = useState<string | null>(null)

  useEffect(() => {
    async function loadData() {
      if (!profile) return
      setIsLoading(true)
      const [statsData, traineesData] = await Promise.all([
        dashboardService.getTrainerStats(profile.id),
        traineeService.getAssignedTrainees(profile.id),
      ])
      setStats(statsData)
      setAssignedTrainees(traineesData)
      setIsLoading(false)
    }
    loadData()
  }, [profile])

  const handleSendReminder = async (traineeId: string) => {
    if (!profile) return
    setSendingReminder(traineeId)
    const { error } = await subscriptionService.sendRenewalReminder(traineeId, profile.id)
    setSendingReminder(null)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('dashboard.trainer.reminderSent'))
    }
  }

  // Find assigned trainees with upcoming expiration (within 7 days)
  const traineesExpiringSoon = assignedTrainees.filter((tr) => {
    const sub = tr.current_subscription
    if (!sub || sub.status !== 'active') return false
    const diff = (new Date(sub.end_date).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
    return diff >= 0 && diff <= 7
  })

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-primary-950 via-primary-900 to-surface-900 text-white rounded-3xl p-6 sm:p-8 shadow-lg shadow-primary-950/15">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-primary-200 mb-3 backdrop-blur-xs">
            <Flame className="h-3.5 w-3.5 text-energy-400" />
            <span>{t('dashboard.trainer.operationalTitle')}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading">
            {t('dashboard.trainer.title')}, {profile?.full_name}
          </h1>
          <p className="mt-1.5 text-primary-200 text-sm max-w-xl">
            {t('dashboard.trainer.operationalDescription')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link to="/trainer/workout-plans">
            <Button variant="primary" className="bg-primary-500 hover:bg-primary-400 text-white border-0">
              <Dumbbell className="h-4 w-4 me-1.5" />
              {t('workoutPlans.create')}
            </Button>
          </Link>
          <Link to="/trainer/nutrition-plans">
            <Button variant="secondary" className="bg-white/10 hover:bg-white/20 text-white border-0">
              <UtensilsCrossed className="h-4 w-4 me-1.5" />
              {t('nutritionPlans.create')}
            </Button>
          </Link>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          title={t('dashboard.trainer.assignedTrainees')}
          value={isLoading ? '...' : stats?.assignedTrainees || 0}
          icon={<Users className="h-5 w-5" />}
          variant="primary"
        />
        <StatCard
          title={t('dashboard.trainer.activeTrainees')}
          value={isLoading ? '...' : stats?.activeTrainees || 0}
          icon={<UserCheck className="h-5 w-5" />}
          variant="success"
        />
        <StatCard
          title={t('dashboard.trainer.upcomingExpirations')}
          value={isLoading ? '...' : stats?.upcomingExpirations || 0}
          subtitle={t('dashboard.owner.nextSevenDays')}
          icon={<Clock className="h-5 w-5" />}
          variant="energy"
        />
        <StatCard
          title={t('dashboard.trainer.todaysWorkouts')}
          value={isLoading ? '...' : stats?.todaysWorkouts.length || 0}
          icon={<Dumbbell className="h-5 w-5" />}
          variant="accent"
        />
      </div>

      {/* Middle Grid: Upcoming Expirations Reminders & Today's Workouts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Trainees with expiring subscriptions */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-energy-500" />
              <span>{t('dashboard.trainer.upcomingExpirations')}</span>
            </CardTitle>
            <Link
              to="/trainer/trainees"
              className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
            >
              <span>{t('common.view')}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Link>
          </CardHeader>
          <CardContent>
            {traineesExpiringSoon.length === 0 ? (
              <div className="p-6 text-center text-sm text-surface-400">
                None of your assigned trainees have subscriptions expiring soon.
              </div>
            ) : (
              <div className="divide-y divide-surface-100 dark:divide-surface-800">
                {traineesExpiringSoon.map((tr) => (
                  <div
                    key={tr.id}
                    className="py-3 flex items-center justify-between first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar
                        src={tr.avatar_url || undefined}
                        name={tr.full_name}
                        size="sm"
                      />
                      <div>
                        <p className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                          {tr.full_name}
                        </p>
                        <p className="text-xs text-surface-400">
                          Expires: {tr.current_subscription?.end_date}
                        </p>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      className="text-energy-600 border-energy-500/50 hover:bg-energy-50"
                      onClick={() => handleSendReminder(tr.id)}
                      isLoading={sendingReminder === tr.id}
                      leftIcon={<BellRing className="h-3.5 w-3.5" />}
                    >
                      Remind
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Today's Scheduled Workouts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Dumbbell className="h-5 w-5 text-primary-500" />
              <span>{t('dashboard.trainer.todaysWorkouts')}</span>
            </CardTitle>
            <Link
              to="/trainer/workout-plans"
              className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
            >
              <span>{t('common.view')}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Link>
          </CardHeader>
          <CardContent>
            {!stats?.todaysWorkouts || stats.todaysWorkouts.length === 0 ? (
              <div className="p-6 text-center text-sm text-surface-400">
                No active workout schedules configured for today.
              </div>
            ) : (
              <div className="space-y-3">
                {stats.todaysWorkouts.map((wp) => (
                  <div
                    key={wp.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-surface-50 dark:bg-surface-800/40"
                  >
                    <div>
                      <p className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                        {wp.name}
                      </p>
                      <p className="text-xs text-surface-400">
                        {t('common.traineeLabel', { name: wp.trainee?.full_name })}
                      </p>
                    </div>
                    <Badge variant="primary" size="sm">
                      {t(`workoutPlans.${wp.duration_type}`, { defaultValue: wp.duration_type })}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Assigned Trainees Quick Grid */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{t('nav.myTrainees')}</CardTitle>
          <Link
            to="/trainer/trainees"
            className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
          >
            <span>{t('common.view')}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </Link>
        </CardHeader>
        <CardContent>
          {assignedTrainees.length === 0 ? (
            <div className="p-8 text-center text-sm text-surface-400">
              {t('dashboard.trainer.noAssignedTrainees')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {assignedTrainees.slice(0, 6).map((tr) => (
                <div
                  key={tr.id}
                  className="p-4 rounded-2xl border border-surface-200 dark:border-surface-800 bg-surface-50/50 dark:bg-surface-800/20 hover:border-primary-500/50 transition-colors"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <Avatar
                      src={tr.avatar_url || undefined}
                      name={tr.full_name}
                      size="md"
                    />
                    <div className="truncate">
                      <p className="font-semibold text-surface-900 dark:text-surface-100 text-sm truncate">
                        {tr.full_name}
                      </p>
                      <p className="text-xs text-surface-400 truncate">
                        {tr.email}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-3 border-t border-surface-100 dark:border-surface-800">
                    <span className="text-surface-400">
                      {t('trainees.goal')}: <span className="font-medium text-surface-700 dark:text-surface-300">{tr.trainee_profile?.goal || t('trainees.generalFitness')}</span>
                    </span>
                    <Badge variant={tr.is_active ? 'success' : 'danger'} size="sm">
                      {tr.is_active ? t('trainees.active') : t('trainees.inactive')}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

