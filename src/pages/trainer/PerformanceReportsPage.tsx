import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { workoutService } from '@/services/workoutService'
import { traineeService, type TraineeDetail } from '@/services/traineeService'
import { useAuthStore } from '@/stores/authStore'
import type { WorkoutSession, MonthlyWorkoutSummary } from '@/types'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { DonutPieChart } from '@/components/charts/DonutPieChart'
import { BarComparisonChart } from '@/components/charts/BarComparisonChart'
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  Clock,
  Calendar,
} from 'lucide-react'

export function PerformanceReportsPage() {
  const { t, i18n } = useTranslation()
  const { profile } = useAuthStore()

  const [trainees, setTrainees] = useState<TraineeDetail[]>([])
  const [selectedTraineeId, setSelectedTraineeId] = useState<string>('')
  const [sessions, setSessions] = useState<WorkoutSession[]>([])
  const [monthlySummaries, setMonthlySummaries] = useState<MonthlyWorkoutSummary[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    async function loadTrainees() {
      if (!profile) return
      const myTrainees = await traineeService.getAssignedTrainees(profile.id)
      setTrainees(myTrainees)
      if (myTrainees.length > 0) {
        setSelectedTraineeId(myTrainees[0].id)
      } else {
        setIsLoading(false)
      }
    }
    loadTrainees()
  }, [profile])

  useEffect(() => {
    async function loadPerformance() {
      if (!selectedTraineeId) return
      setIsLoading(true)
      const [recentSessions, summaries] = await Promise.all([
        workoutService.getRecentWorkoutSessions(selectedTraineeId, 30),
        workoutService.getMonthlySummaries(selectedTraineeId, new Date().getFullYear()),
      ])
      setSessions(recentSessions)
      setMonthlySummaries(summaries)
      setIsLoading(false)
    }
    loadPerformance()
  }, [selectedTraineeId])

  // Aggregate 30-day stats
  let totalCompleted = 0
  let totalSkipped = 0
  let totalIncomplete = 0
  let totalSets = 0
  let totalReps = 0

  sessions.forEach((s) => {
    s.exercise_logs?.forEach((el) => {
      if (el.status === 'completed') totalCompleted++
      else if (el.status === 'skipped') totalSkipped++
      else if (el.status === 'incomplete') totalIncomplete++

      el.set_logs?.forEach((sl) => {
        if (sl.is_completed) {
          totalSets++
          totalReps += sl.actual_repetitions || sl.target_repetitions || 0
        }
      })
    })
  })

  const totalExercises = totalCompleted + totalSkipped + totalIncomplete
  const adherenceRate = totalExercises > 0 ? Math.round((totalCompleted / totalExercises) * 100) : 0

  const statusDonutData = [
    { name: t('performance.completedExercises'), value: totalCompleted, color: '#10b981' },
    { name: t('performance.skippedExercises'), value: totalSkipped, color: '#ef4444' },
    { name: t('performance.incompleteExercises'), value: totalIncomplete, color: '#f59e0b' },
  ]

  // Monthly summary bar chart data
  const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
    .map((month) => t(`common.months.${month}`))
  const monthlyChartData = monthlySummaries.map((m) => ({
    label: monthNames[m.month - 1] || `M${m.month}`,
    value: Number(m.adherence_percentage),
    target: 85,
  }))

  const traineeOptions = trainees.map((tr) => ({
    value: tr.id,
    label: tr.full_name,
  }))

  return (
    <div className="space-y-6">
      {/* Header & Trainee Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('performance.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {t('performance.description')}
          </p>
        </div>

        <div className="w-full sm:w-64">
          <Select
            placeholder={t('performance.selectTrainee')}
            options={traineeOptions}
            value={selectedTraineeId}
            onChange={(e) => setSelectedTraineeId(e.target.value)}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="p-12 text-center text-surface-400">{t('performance.loading')}</div>
      ) : !selectedTraineeId ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-surface-200 dark:border-surface-800 text-surface-400">
          {t('performance.selectTraineePrompt')}
        </div>
      ) : (
        <>
          {/* Top Aggregated 30-Day Metric Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <Card className="p-4">
              <p className="text-xs text-surface-400 uppercase font-semibold">
                {t('performance.totalSessions')}
              </p>
              <p className="text-2xl font-bold font-heading text-surface-900 dark:text-surface-100 mt-1">
                {sessions.length}
              </p>
              <p className="text-[11px] text-surface-400 mt-1">{t('performance.lastThirtyDays')}</p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-surface-400 uppercase font-semibold">
                {t('performance.adherence')}
              </p>
              <p className="text-2xl font-bold font-heading text-emerald-600 dark:text-emerald-400 mt-1">
                {adherenceRate}%
              </p>
              <p className="text-[11px] text-surface-400 mt-1">{t('performance.completedVsAssigned')}</p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-surface-400 uppercase font-semibold">
                {t('performance.totalSets')}
              </p>
              <p className="text-2xl font-bold font-heading text-primary-600 dark:text-primary-400 mt-1">
                {totalSets}
              </p>
              <p className="text-[11px] text-surface-400 mt-1">{t('performance.setsExecuted')}</p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-surface-400 uppercase font-semibold">
                {t('performance.totalReps')}
              </p>
              <p className="text-2xl font-bold font-heading text-accent-600 dark:text-accent-400 mt-1">
                {totalReps}
              </p>
              <p className="text-[11px] text-surface-400 mt-1">{t('performance.totalRepsCompleted')}</p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-surface-400 uppercase font-semibold">
                {t('performance.retentionStatus')}
              </p>
              <Badge variant="primary" size="sm" className="mt-2">
                {t('performance.windowActive')}
              </Badge>
              <p className="text-[11px] text-surface-400 mt-2">{t('performance.yearlySummaries')}</p>
            </Card>
          </div>

          {/* Visual Charts: Execution Breakdown & Monthly Adherence */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-1">
              <CardHeader>
                <CardTitle>{t('performance.executionBreakdown')}</CardTitle>
              </CardHeader>
              <CardContent>
                <DonutPieChart data={statusDonutData} height={210} />
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>{t('performance.monthlyAdherence')}</CardTitle>
                  <p className="text-xs text-surface-400 mt-0.5">
                    {t('performance.yearlySummaryDescription', { year: new Date().getFullYear() })}
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                {monthlyChartData.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-xs text-surface-400">
                    {t('performance.noMonthlySummaries')}
                  </div>
                ) : (
                  <BarComparisonChart data={monthlyChartData} height={220} />
                )}
              </CardContent>
            </Card>
          </div>

          {/* Detailed Workout Sessions Timeline (Last 30 Days) */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-primary-500" />
                <span>{t('performance.detailedRecords')} ({t('performance.lastThirtyDays')})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {sessions.length === 0 ? (
                <div className="p-8 text-center text-sm text-surface-400">
                  {t('performance.noRecords')}
                </div>
              ) : (
                <div className="space-y-4">
                  {sessions.map((session) => (
                    <div
                      key={session.id}
                      className="p-4 rounded-2xl border border-surface-200 dark:border-surface-800 bg-surface-50/50 dark:bg-surface-800/30 space-y-3"
                    >
                      <div className="flex items-center justify-between text-xs text-surface-500 border-b border-surface-200 dark:border-surface-700/60 pb-2">
                        <span className="font-semibold text-surface-900 dark:text-surface-100 flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-primary-500" />
                          {t('performance.sessionDate', { date: new Date(session.created_at).toLocaleDateString(i18n.resolvedLanguage || 'en') })}
                        </span>
                        <Badge
                          variant={session.completed_at ? 'success' : 'warning'}
                          size="sm"
                        >
                          {session.completed_at ? t('performance.sessionCompleted') : t('performance.sessionIncomplete')}
                        </Badge>
                      </div>

                      <div className="space-y-2">
                        {session.exercise_logs?.map((el) => (
                          <div
                            key={el.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 rounded-xl bg-white dark:bg-surface-900 border border-surface-100 dark:border-surface-800 text-xs gap-2"
                          >
                            <div className="flex items-center gap-2">
                              {el.status === 'completed' ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                              ) : el.status === 'skipped' ? (
                                <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                              ) : (
                                <HelpCircle className="h-4 w-4 text-amber-500 shrink-0" />
                              )}
                              <span className="font-semibold text-surface-900 dark:text-surface-100">
                                      {el.exercise?.name || t('performance.exerciseFallback')}
                              </span>
                            </div>

                            <div className="flex items-center gap-4 text-surface-600 dark:text-surface-400">
                              {el.status === 'completed' && el.set_logs && (
                                <span className="font-medium text-primary-600 dark:text-primary-400">
                                  {el.set_logs.filter((s) => s.is_completed).length} /{' '}
                                  {el.set_logs.length} sets completed
                                </span>
                              )}
                              {el.status === 'skipped' && (
                                <span className="text-rose-500">{t('performance.skippedByTrainee')}</span>
                              )}
                              {el.status === 'incomplete' && (
                                <span className="text-amber-500">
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
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

