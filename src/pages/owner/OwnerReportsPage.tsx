import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { dashboardService } from '@/services/dashboardService'
import { subscriptionService, type SubscriptionWithTrainee } from '@/services/subscriptionService'
import { trainerService, type TrainerWithStats } from '@/services/trainerService'
import type { OwnerDashboardStats } from '@/types'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { DonutPieChart } from '@/components/charts/DonutPieChart'
import { BarComparisonChart } from '@/components/charts/BarComparisonChart'
import { Download, TrendingUp, CreditCard, Award } from 'lucide-react'

export function OwnerReportsPage() {
  const { t } = useTranslation()
  const [stats, setStats] = useState<OwnerDashboardStats | null>(null)
  const [trainers, setTrainers] = useState<TrainerWithStats[]>([])
  const [subscriptions, setSubscriptions] = useState<SubscriptionWithTrainee[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    async function loadData() {
      setIsLoading(true)
      const [ownerStats, trainerRes, subList] = await Promise.all([
        dashboardService.getOwnerStats(),
        trainerService.getAllTrainers(),
        subscriptionService.getAllSubscriptions(),
      ])
      setStats(ownerStats)
      setTrainers(trainerRes.data || [])
      setSubscriptions(subList)
      setIsLoading(false)
    }
    loadData()
  }, [])

  // Trainer workload chart data
  const workloadChartData = trainers.map((tr) => ({
    label: tr.full_name.split(' ')[0],
    value: tr.trainee_count,
    target: 15,
  }))

  const subscriptionStatusData = [
    { name: t('subscriptions.active'), value: stats?.activeTrainees || 0, color: '#10b981' },
    { name: t('subscriptions.paused'), value: stats?.pausedSubscriptions || 0, color: '#f59e0b' },
    { name: t('subscriptions.expired'), value: stats?.expiredSubscriptions || 0, color: '#ef4444' },
  ]

  const handleExportCSV = () => {
    // Generate CSV data from subscriptions
    const headers = [
      t('reports.exportHeaders.trainee'),
      t('reports.exportHeaders.email'),
      t('reports.exportHeaders.startDate'),
      t('reports.exportHeaders.endDate'),
      t('reports.exportHeaders.status'),
    ]
    const rows = subscriptions.map((s) => [
      s.trainee?.full_name || '',
      s.trainee?.email || '',
      s.start_date,
      s.end_date,
      s.status,
    ])

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n')

    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `GymGenie_Report_${new Date().toISOString().split('T')[0]}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('reports.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {t('reports.description')}
          </p>
        </div>

        <Button
          onClick={handleExportCSV}
          leftIcon={<Download className="h-4 w-4" />}
          variant="outline"
        >
          {t('reports.export')} CSV
        </Button>
      </div>

      {isLoading ? (
        <div className="p-12 text-center text-surface-400">{t('reports.loading')}</div>
      ) : (
        <>
          {/* Executive Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-5">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400">
                  <CreditCard className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs text-surface-400 uppercase font-semibold">
                    {t('dashboard.owner.retentionHealth')}
                  </p>
                  <p className="text-2xl font-bold text-surface-900 dark:text-surface-100 mt-0.5">
                    {stats && stats.totalTrainees > 0
                      ? `${Math.round((stats.activeTrainees / stats.totalTrainees) * 100)}%`
                      : '100%'}
                  </p>
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-energy-50 dark:bg-energy-950/60 text-energy-600 dark:text-energy-400">
                  <TrendingUp className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs text-surface-400 uppercase font-semibold">
                    {t('dashboard.owner.averageTraineesPerCoach')}
                  </p>
                  <p className="text-2xl font-bold text-surface-900 dark:text-surface-100 mt-0.5">
                    {trainers.length > 0 && stats
                      ? (stats.totalTrainees / trainers.length).toFixed(1)
                      : '0'}
                  </p>
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                  <Award className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs text-surface-400 uppercase font-semibold">
                    {t('dashboard.owner.activeMembers')}
                  </p>
                  <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {stats?.activeTrainees || 0}
                  </p>
                </div>
              </div>
            </Card>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Workload Distribution */}
            <Card>
              <CardHeader>
                <CardTitle>{t('dashboard.owner.trainerCoachingWorkload')}</CardTitle>
                <p className="text-xs text-surface-400">
                  {t('dashboard.owner.trainerWorkloadDescription', { target: 15 })}
                </p>
              </CardHeader>
              <CardContent>
                {workloadChartData.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-xs text-surface-400">
                    {t('reports.noWorkloads')}
                  </div>
                ) : (
                  <BarComparisonChart data={workloadChartData} height={230} />
                )}
              </CardContent>
            </Card>

            {/* Membership Status Ratio */}
            <Card>
              <CardHeader>
                <CardTitle>{t('dashboard.owner.membershipStatusDistribution')}</CardTitle>
                <p className="text-xs text-surface-400">
                  {t('dashboard.owner.membershipStatusDescription')}
                </p>
              </CardHeader>
              <CardContent>
                <DonutPieChart data={subscriptionStatusData} height={230} />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

