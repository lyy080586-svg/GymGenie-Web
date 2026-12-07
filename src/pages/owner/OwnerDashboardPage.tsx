import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { dashboardService } from '@/services/dashboardService'
import { subscriptionService, type SubscriptionWithTrainee } from '@/services/subscriptionService'
import type { OwnerDashboardStats } from '@/types'
import { StatCard } from '@/components/ui/StatCard'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Avatar } from '@/components/ui/Avatar'
import { DonutPieChart } from '@/components/charts/DonutPieChart'
import {
  Users,
  UserCheck,
  CreditCard,
  AlertTriangle,
  PauseCircle,
  Clock,
  ArrowRight,
  Flame,
} from 'lucide-react'

export function OwnerDashboardPage() {
  const { t, i18n } = useTranslation()
  const [stats, setStats] = useState<OwnerDashboardStats | null>(null)
  const [upcomingSubs, setUpcomingSubs] = useState<SubscriptionWithTrainee[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    async function loadData() {
      setIsLoading(true)
      const [statsData, upcomingData] = await Promise.all([
        dashboardService.getOwnerStats(),
        subscriptionService.getUpcomingExpirations(7),
      ])
      setStats(statsData)
      setUpcomingSubs(upcomingData)
      setIsLoading(false)
    }
    loadData()
  }, [])

  const subscriptionChartData = [
    {
      name: t('subscriptions.active'),
      value: stats ? stats.activeTrainees : 0,
      color: '#10b981', // emerald
    },
    {
      name: t('subscriptions.paused'),
      value: stats ? stats.pausedSubscriptions : 0,
      color: '#f59e0b', // amber
    },
    {
      name: t('subscriptions.expired'),
      value: stats ? stats.expiredSubscriptions : 0,
      color: '#ef4444', // rose
    },
  ]

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-primary-900 via-primary-800 to-surface-900 text-white rounded-3xl p-6 sm:p-8 shadow-lg shadow-primary-950/10">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-primary-200 mb-3 backdrop-blur-xs">
            <Flame className="h-3.5 w-3.5 text-energy-400" />
            <span>{t('dashboard.owner.operationsTitle')}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading">
            {t('dashboard.owner.title')}
          </h1>
          <p className="mt-1.5 text-primary-200 text-sm max-w-xl">
            {t('dashboard.owner.operationsDescription')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link to="/owner/trainees">
            <Button variant="primary" className="bg-primary-500 hover:bg-primary-400 text-white border-0">
              {t('trainees.addTrainee')}
            </Button>
          </Link>
          <Link to="/owner/trainers">
            <Button variant="secondary" className="bg-white/10 hover:bg-white/20 text-white border-0">
              {t('trainers.addTrainer')}
            </Button>
          </Link>
        </div>
      </div>

      {/* Primary Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <StatCard
          title={t('dashboard.owner.totalTrainers')}
          value={isLoading ? '...' : stats?.totalTrainers || 0}
          icon={<UserCheck className="h-5 w-5" />}
          variant="primary"
        />
        <StatCard
          title={t('dashboard.owner.totalTrainees')}
          value={isLoading ? '...' : stats?.totalTrainees || 0}
          icon={<Users className="h-5 w-5" />}
          variant="accent"
        />
        <StatCard
          title={t('dashboard.owner.activeTrainees')}
          value={isLoading ? '...' : stats?.activeTrainees || 0}
          icon={<CreditCard className="h-5 w-5" />}
          variant="success"
        />
        <StatCard
          title={t('dashboard.owner.pausedSubscriptions')}
          value={isLoading ? '...' : stats?.pausedSubscriptions || 0}
          icon={<PauseCircle className="h-5 w-5" />}
          variant="warning"
        />
        <StatCard
          title={t('dashboard.owner.expiredSubscriptions')}
          value={isLoading ? '...' : stats?.expiredSubscriptions || 0}
          icon={<AlertTriangle className="h-5 w-5" />}
          variant="danger"
        />
        <StatCard
          title={t('dashboard.owner.upcomingExpirations')}
          value={isLoading ? '...' : stats?.upcomingExpirations || 0}
          subtitle={t('dashboard.owner.nextSevenDays')}
          icon={<Clock className="h-5 w-5" />}
          variant="energy"
        />
      </div>

      {/* Middle row: Subscriptions Breakdown & Trainer Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Subscription breakdown donut chart */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>{t('dashboard.owner.subscriptionOverview')}</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="h-52 flex items-center justify-center text-xs text-surface-400">
                {t('common.loading')}
              </div>
            ) : (
              <DonutPieChart data={subscriptionChartData} height={210} />
            )}
          </CardContent>
        </Card>

        {/* Trainees grouped by trainer */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t('dashboard.owner.traineesByTrainer')}</CardTitle>
            <Link
              to="/owner/trainers"
              className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
            >
              <span>{t('common.view')}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Link>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="h-44 flex items-center justify-center text-xs text-surface-400">
                {t('common.loading')}
              </div>
            ) : !stats?.traineesByTrainer || stats.traineesByTrainer.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-sm text-surface-400">
                {t('dashboard.owner.noTrainers')}
              </div>
            ) : (
              <div className="space-y-3">
                {stats.traineesByTrainer.map((item) => (
                  <div
                    key={item.trainer.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-surface-50 dark:bg-surface-800/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar
                        src={item.trainer.avatar_url || undefined}
                        name={item.trainer.full_name}
                        size="sm"
                      />
                      <div>
                        <p className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                          {item.trainer.full_name}
                        </p>
                        <p className="text-xs text-surface-400">
                          {item.trainer.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge variant="primary" size="md">
                        {item.count} {t('nav.trainees')}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom row: Upcoming Expirations list & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming expirations */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-energy-500" />
              <span>{t('subscriptions.upcomingExpirations')}</span>
            </CardTitle>
            <Link
              to="/owner/subscriptions"
              className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
            >
              <span>{t('common.view')}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Link>
          </CardHeader>
          <CardContent>
            {upcomingSubs.length === 0 ? (
              <div className="p-6 text-center text-sm text-surface-400">
                {t('dashboard.owner.noExpiringSubscriptions')}
              </div>
            ) : (
              <div className="divide-y divide-surface-100 dark:divide-surface-800">
                {upcomingSubs.map((sub) => {
                  const daysLeft = Math.ceil(
                    (new Date(sub.end_date).getTime() - new Date().getTime()) /
                      (1000 * 60 * 60 * 24)
                  )
                  return (
                    <div
                      key={sub.id}
                      className="py-3 flex items-center justify-between first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                          {sub.trainee?.full_name}
                        </p>
                        <p className="text-xs text-surface-400">
                          {t('dashboard.owner.expires', { date: new Date(sub.end_date).toLocaleDateString(i18n.resolvedLanguage || 'en') })}
                        </p>
                      </div>
                      <Badge variant={daysLeft <= 2 ? 'danger' : 'warning'} size="sm" dot>
                        {daysLeft <= 0 ? t('dashboard.owner.expiresToday') : t('dashboard.owner.daysLeft', { count: daysLeft })}
                      </Badge>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Activity */}
        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.owner.recentActivity')}</CardTitle>
          </CardHeader>
          <CardContent>
            {!stats?.recentActivity || stats.recentActivity.length === 0 ? (
              <div className="p-6 text-center text-sm text-surface-400">
                {t('dashboard.owner.noRecentActivity')}
              </div>
            ) : (
              <div className="space-y-3">
                {stats.recentActivity.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-surface-50 dark:bg-surface-800/40"
                  >
                    <span className="font-medium text-surface-700 dark:text-surface-300">
                      {act.type === 'user_created' && act.user
                        ? t('dashboard.owner.registeredUser', {
                            role: act.user.role === 'owner'
                              ? t('common.owner')
                              : act.user.role === 'trainer'
                                ? t('common.trainer')
                                : t('nav.trainees'),
                            name: act.user.full_name,
                          })
                        : act.description}
                    </span>
                    <span className="text-surface-400">
                      {new Date(act.timestamp).toLocaleDateString(i18n.resolvedLanguage || 'en')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

