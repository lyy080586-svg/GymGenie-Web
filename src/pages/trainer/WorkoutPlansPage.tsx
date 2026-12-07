import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { workoutService, type CreateWorkoutPlanInput } from '@/services/workoutService'
import { traineeService, type TraineeDetail } from '@/services/traineeService'
import { exerciseService } from '@/services/exerciseService'
import { useAuthStore } from '@/stores/authStore'
import type { WorkoutPlan, Exercise } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import {
  Plus,
  Dumbbell,
  Trash2,
  User,
  Sparkles,
} from 'lucide-react'
import toast from 'react-hot-toast'

interface WorkoutDayBuilderState {
  day_of_week: number
  name: string
  exercises: {
    exercise_id: string
    sets: number
    repetitions: number
    notes: string
    sort_order: number
  }[]
}

const DAYS_OF_WEEK = [
  { value: 0, key: 'sunday' },
  { value: 1, key: 'monday' },
  { value: 2, key: 'tuesday' },
  { value: 3, key: 'wednesday' },
  { value: 4, key: 'thursday' },
  { value: 5, key: 'friday' },
  { value: 6, key: 'saturday' },
]

export function WorkoutPlansPage() {
  const { t, i18n } = useTranslation()
  const { profile } = useAuthStore()

  const [plans, setPlans] = useState<WorkoutPlan[]>([])
  const [trainees, setTrainees] = useState<TraineeDetail[]>([])
  const [exerciseLibrary, setExerciseLibrary] = useState<Exercise[]>([])
  const [isLoading, setIsLoading] = useState(true)

  // Builder Modal
  const [isBuilderOpen, setIsBuilderOpen] = useState(false)
  const [planToDelete, setPlanToDelete] = useState<WorkoutPlan | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Builder Form State
  const [planName, setPlanName] = useState('')
  const [selectedTraineeId, setSelectedTraineeId] = useState('')
  const [durationType, setDurationType] = useState<'weekly' | 'monthly'>('weekly')
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0])
  const [endDate, setEndDate] = useState('')
  const [workoutDays, setWorkoutDays] = useState<WorkoutDayBuilderState[]>([
    { day_of_week: 0, name: t('workoutPlans.defaultChestDay'), exercises: [] },
    { day_of_week: 2, name: t('workoutPlans.defaultBackDay'), exercises: [] },
    { day_of_week: 4, name: t('workoutPlans.defaultLegDay'), exercises: [] },
  ])

  const loadData = async () => {
    if (!profile) return
    setIsLoading(true)
    const [allPlans, myTrainees, exercises] = await Promise.all([
      workoutService.getPlansByTrainer(profile.id),
      traineeService.getAssignedTrainees(profile.id),
      exerciseService.getAllExercises(),
    ])
    setPlans(allPlans)
    setTrainees(myTrainees)
    setExerciseLibrary(exercises)
    setIsLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [profile])

  // Builder day actions
  const addDay = () => {
    const nextDay = (workoutDays.length * 2) % 7
    setWorkoutDays([
      ...workoutDays,
      {
        day_of_week: nextDay,
        name: t('common.dayNumber', { count: workoutDays.length + 1 }),
        exercises: [],
      },
    ])
  }

  const removeDay = (index: number) => {
    setWorkoutDays(workoutDays.filter((_, idx) => idx !== index))
  }

  const addExerciseToDay = (dayIndex: number) => {
    if (exerciseLibrary.length === 0) {
      toast.error(t('workoutPlans.exerciseLibraryEmpty'))
      return
    }
    const updated = [...workoutDays]
    updated[dayIndex].exercises.push({
      exercise_id: exerciseLibrary[0].id,
      sets: 3,
      repetitions: 12,
      notes: '',
      sort_order: updated[dayIndex].exercises.length,
    })
    setWorkoutDays(updated)
  }

  const removeExerciseFromDay = (dayIndex: number, exIndex: number) => {
    const updated = [...workoutDays]
    updated[dayIndex].exercises = updated[dayIndex].exercises.filter((_, idx) => idx !== exIndex)
    setWorkoutDays(updated)
  }

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile) return
    if (!selectedTraineeId) {
      toast.error(t('workoutPlans.selectAssignedTraineeError'))
      return
    }

    setIsSubmitting(true)

    const input: CreateWorkoutPlanInput = {
      name: planName,
      trainee_id: selectedTraineeId,
      trainer_id: profile.id,
      duration_type: durationType,
      start_date: startDate || undefined,
      end_date: endDate || undefined,
      days: workoutDays.map((d) => ({
        day_of_week: d.day_of_week,
        name: d.name,
        exercises: d.exercises,
      })),
    }

    const { error } = await workoutService.createPlan(input)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('workoutPlans.created'))
      setIsBuilderOpen(false)
      loadData()
    }
  }

  const handleDelete = async () => {
    if (!planToDelete) return
    setIsSubmitting(true)
    const { error } = await workoutService.deletePlan(planToDelete.id)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('workoutPlans.deleted'))
      setPlanToDelete(null)
      loadData()
    }
  }

  const traineeOptions = trainees.map((tr) => ({
    value: tr.id,
    label: tr.full_name,
  }))

  const exerciseOptions = exerciseLibrary.map((ex) => ({
    value: ex.id,
    label: ex.name,
  }))

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('workoutPlans.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {t('workoutPlans.description')}
          </p>
        </div>

        <Button
          onClick={() => setIsBuilderOpen(true)}
          leftIcon={<Plus className="h-4 w-4" />}
          variant="primary"
        >
          {t('workoutPlans.create')}
        </Button>
      </div>

      {/* Plans List */}
      {isLoading ? (
        <div className="p-12 text-center text-surface-400">{t('workoutPlans.loading')}</div>
      ) : plans.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-surface-200 dark:border-surface-800 text-surface-400">
          <Dumbbell className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-base font-semibold">{t('workoutPlans.noPlans')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {plans.map((p) => (
            <Card key={p.id} hover className="flex flex-col">
              <CardHeader className="flex flex-row items-start justify-between pb-3">
                <div>
                  <CardTitle>{p.name}</CardTitle>
                  <p className="text-xs text-surface-500 mt-1 flex items-center gap-1">
                    <User className="h-3.5 w-3.5" />
                    <span>{t('workoutPlans.traineeLabel', { name: p.trainee?.full_name })}</span>
                  </p>
                </div>
                <Badge variant={p.is_active ? 'primary' : 'neutral'} size="sm">
                  {t(p.duration_type === 'weekly' ? 'workoutPlans.weekly' : 'workoutPlans.monthly')}
                </Badge>
              </CardHeader>

              <CardContent className="space-y-3 flex-1">
                <div className="text-xs text-surface-500">
                  <span className="font-semibold text-surface-700 dark:text-surface-300">
                    {t('workoutPlans.scheduledDays', { count: p.workout_days?.length || 0 })}
                  </span>
                  <div className="mt-2 space-y-1.5">
                    {p.workout_days?.map((d) => (
                      <div
                        key={d.id}
                        className="p-2 rounded-lg bg-surface-50 dark:bg-surface-800/40 text-[11px] flex items-center justify-between"
                      >
                        <span className="font-medium text-surface-800 dark:text-surface-200">
                          {t(`common.daysOfWeek.${DAYS_OF_WEEK.find((dw) => dw.value === d.day_of_week)?.key || 'sunday'}`)}
                          : {d.name}
                        </span>
                        <span className="text-surface-400">
                          {t('workoutPlans.exerciseCount', { count: d.exercises?.length || 0 })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-surface-100 dark:border-surface-800 flex items-center justify-between text-xs text-surface-400 mt-auto">
                  <span>{t('workoutPlans.createdOn', { date: new Date(p.created_at).toLocaleDateString(i18n.resolvedLanguage || 'en') })}</span>
                  <button
                    onClick={() => setPlanToDelete(p)}
                    className="p-1 text-surface-400 hover:text-rose-600 transition-colors"
                    title={t('common.delete')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Workout Plan Builder Modal */}
      <Modal
        isOpen={isBuilderOpen}
        onClose={() => setIsBuilderOpen(false)}
        title={t('workoutPlans.builder.title')}
        description={t('workoutPlans.builderDescription')}
        maxWidth="4xl"
      >
        <form onSubmit={handleSavePlan} className="space-y-6">
          {/* General Plan Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label={t('workoutPlans.planName')}
              placeholder={t('workoutPlans.planNamePlaceholder')}
              required
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
            />

            <Select
              label={t('workoutPlans.trainee')}
              required
              placeholder={t('workoutPlans.selectTrainee')}
              options={traineeOptions}
              value={selectedTraineeId}
              onChange={(e) => setSelectedTraineeId(e.target.value)}
            />

            <Select
              label={t('workoutPlans.durationType')}
              options={[
                { value: 'weekly', label: t('workoutPlans.weekly') },
                { value: 'monthly', label: t('workoutPlans.monthly') },
              ]}
              value={durationType}
              onChange={(e) => setDurationType(e.target.value as 'weekly' | 'monthly')}
            />
          </div>

          {/* Workout Days Builder */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-surface-500 font-heading">
                {t('workoutPlans.workoutDays')} ({workoutDays.length})
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addDay}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                {t('workoutPlans.addDay')}
              </Button>
            </div>

            <div className="space-y-4">
              {workoutDays.map((day, dayIdx) => (
                <div
                  key={dayIdx}
                  className="p-4 rounded-2xl border border-surface-200 dark:border-surface-800 bg-surface-50/70 dark:bg-surface-800/30 space-y-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 flex-1">
                      <div className="w-36">
                        <Select
                          options={DAYS_OF_WEEK.map((dw) => ({
                            value: String(dw.value),
                            label: t(`common.daysOfWeek.${dw.key}`),
                          }))}
                          value={String(day.day_of_week)}
                          onChange={(e) => {
                            const updated = [...workoutDays]
                            updated[dayIdx].day_of_week = parseInt(e.target.value)
                            setWorkoutDays(updated)
                          }}
                        />
                      </div>
                      <div className="flex-1">
                        <Input
                          placeholder={t('workoutPlans.dayFocusPlaceholder')}
                          value={day.name}
                          onChange={(e) => {
                            const updated = [...workoutDays]
                            updated[dayIdx].name = e.target.value
                            setWorkoutDays(updated)
                          }}
                        />
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 hover:bg-rose-50"
                      onClick={() => removeDay(dayIdx)}
                      title={t('workoutPlans.removeDay')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  {/* Exercises in this day */}
                  <div className="space-y-2 ps-2 border-s-2 border-primary-500/30">
                    {day.exercises.map((ex, exIdx) => (
                      <div
                        key={exIdx}
                        className="flex flex-col sm:flex-row items-center gap-2 p-2 rounded-xl bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-700/60"
                      >
                        <div className="flex-1 w-full sm:w-auto">
                          <Select
                            placeholder={t('workoutPlans.selectExercise')}
                            options={exerciseOptions}
                            value={ex.exercise_id}
                            onChange={(e) => {
                              const updated = [...workoutDays]
                              updated[dayIdx].exercises[exIdx].exercise_id = e.target.value
                              setWorkoutDays(updated)
                            }}
                          />
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <div className="w-20">
                            <Input
                              type="number"
                              min="1"
                              placeholder={t('workoutPlans.setsPlaceholder')}
                              value={ex.sets}
                              onChange={(e) => {
                                const updated = [...workoutDays]
                                updated[dayIdx].exercises[exIdx].sets = parseInt(e.target.value) || 1
                                setWorkoutDays(updated)
                              }}
                            />
                          </div>

                          <div className="w-20">
                            <Input
                              type="number"
                              min="1"
                              placeholder={t('workoutPlans.repsPlaceholder')}
                              value={ex.repetitions}
                              onChange={(e) => {
                                const updated = [...workoutDays]
                                updated[dayIdx].exercises[exIdx].repetitions =
                                  parseInt(e.target.value) || 1
                                setWorkoutDays(updated)
                              }}
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => removeExerciseFromDay(dayIdx, exIdx)}
                            className="p-2 text-surface-400 hover:text-rose-600 rounded-lg"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => addExerciseToDay(dayIdx)}
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                      className="text-primary-600 dark:text-primary-400 mt-2"
                    >
                      {t('workoutPlans.addExercise')}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-100 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsBuilderOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              leftIcon={<Sparkles className="h-4 w-4" />}
            >
              {t('workoutPlans.publish')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      {planToDelete && (
        <ConfirmDialog
          isOpen={!!planToDelete}
          onClose={() => setPlanToDelete(null)}
          onConfirm={handleDelete}
          isLoading={isSubmitting}
          variant="danger"
          title={t('workoutPlans.deleteTitle')}
          message={t('workoutPlans.deleteConfirmation', { name: planToDelete.name })}
          confirmText={t('common.delete')}
        />
      )}
    </div>
  )
}

