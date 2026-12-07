import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { nutritionService, type CreateDietPlanInput } from '@/services/nutritionService'
import { traineeService, type TraineeDetail } from '@/services/traineeService'
import { foodService } from '@/services/foodService'
import { useAuthStore } from '@/stores/authStore'
import type { DietPlan, Food } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import {
  Plus,
  UtensilsCrossed,
  Trash2,
  Sparkles,
  User,
} from 'lucide-react'
import toast from 'react-hot-toast'

interface MealBuilderState {
  name: string
  items: {
    food_id: string
    quantity_grams: number
    sort_order: number
  }[]
}

export function NutritionPlansPage() {
  const { t, i18n } = useTranslation()
  const { profile } = useAuthStore()

  const [plans, setPlans] = useState<DietPlan[]>([])
  const [trainees, setTrainees] = useState<TraineeDetail[]>([])
  const [foodLibrary, setFoodLibrary] = useState<Food[]>([])
  const [isLoading, setIsLoading] = useState(true)

  // Builder Modal
  const [isBuilderOpen, setIsBuilderOpen] = useState(false)
  const [planToDelete, setPlanToDelete] = useState<DietPlan | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Form State
  const [planName, setPlanName] = useState('')
  const [selectedTraineeId, setSelectedTraineeId] = useState('')
  const [targetCalories, setTargetCalories] = useState<number>(2000)
  const [targetProtein, setTargetProtein] = useState<number>(150)
  const [targetCarbs, setTargetCarbs] = useState<number>(200)

  const [meals, setMeals] = useState<MealBuilderState[]>([
    { name: t('nutritionPlans.defaultBreakfast'), items: [] },
    { name: t('nutritionPlans.defaultLunch'), items: [] },
    { name: t('nutritionPlans.defaultDinner'), items: [] },
    { name: t('nutritionPlans.defaultSnack'), items: [] },
  ])

  const loadData = async () => {
    if (!profile) return
    setIsLoading(true)
    const [allPlans, myTrainees, foods] = await Promise.all([
      nutritionService.getPlansByTrainer(profile.id),
      traineeService.getAssignedTrainees(profile.id),
      foodService.getAllFoods(),
    ])
    setPlans(allPlans)
    setTrainees(myTrainees)
    setFoodLibrary(foods)
    setIsLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [profile])

  const addMeal = () => {
    setMeals([...meals, { name: t('nutritionPlans.mealNumber', { count: meals.length + 1 }), items: [] }])
  }

  const removeMeal = (index: number) => {
    setMeals(meals.filter((_, idx) => idx !== index))
  }

  const addFoodToMeal = (mealIndex: number) => {
    if (foodLibrary.length === 0) {
      toast.error(t('nutritionPlans.emptyFoodLibrary'))
      return
    }
    const updated = [...meals]
    updated[mealIndex].items.push({
      food_id: foodLibrary[0].id,
      quantity_grams: 100,
      sort_order: updated[mealIndex].items.length,
    })
    setMeals(updated)
  }

  const removeFoodFromMeal = (mealIndex: number, itemIndex: number) => {
    const updated = [...meals]
    updated[mealIndex].items = updated[mealIndex].items.filter((_, idx) => idx !== itemIndex)
    setMeals(updated)
  }

  // Calculate live planned macros
  const calculateTotalPlannedMacros = () => {
    let cal = 0
    let pro = 0
    let carb = 0

    meals.forEach((m) => {
      m.items.forEach((it) => {
        const food = foodLibrary.find((f) => f.id === it.food_id)
        if (food) {
          const factor = it.quantity_grams / 100
          cal += food.calories_per_100g * factor
          pro += food.protein_per_100g * factor
          carb += food.carbs_per_100g * factor
        }
      })
    })

    return {
      calories: Math.round(cal),
      protein: Math.round(pro),
      carbs: Math.round(carb),
    }
  }

  const plannedMacros = calculateTotalPlannedMacros()

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile) return
    if (!selectedTraineeId) {
      toast.error(t('nutritionPlans.selectAssignedTraineeError'))
      return
    }

    setIsSubmitting(true)

    const input: CreateDietPlanInput = {
      name: planName,
      trainee_id: selectedTraineeId,
      trainer_id: profile.id,
      daily_calorie_target: targetCalories,
      daily_protein_target: targetProtein,
      daily_carbs_target: targetCarbs,
      meals: meals.map((m) => ({
        name: m.name,
        items: m.items,
      })),
    }

    const { error } = await nutritionService.createDietPlan(input)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('nutritionPlans.created'))
      setIsBuilderOpen(false)
      loadData()
    }
  }

  const handleDelete = async () => {
    if (!planToDelete) return
    setIsSubmitting(true)
    const { error } = await nutritionService.deleteDietPlan(planToDelete.id)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('nutritionPlans.deleted'))
      setPlanToDelete(null)
      loadData()
    }
  }

  const traineeOptions = trainees.map((tr) => ({
    value: tr.id,
    label: tr.full_name,
  }))

  const foodOptions = foodLibrary.map((f) => ({
    value: f.id,
    label: `${f.name} (${f.calories_per_100g} kcal / 100g)`,
  }))

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('nutritionPlans.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            Build custom daily meal regimes and macro nutrient targets with gram-level precision.
          </p>
        </div>

        <Button
          onClick={() => setIsBuilderOpen(true)}
          leftIcon={<Plus className="h-4 w-4" />}
          variant="primary"
        >
          {t('nutritionPlans.create')}
        </Button>
      </div>

      {/* Existing Plans */}
      {isLoading ? (
        <div className="p-12 text-center text-surface-400">{t('nutritionPlans.loading')}</div>
      ) : plans.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-surface-200 dark:border-surface-800 text-surface-400">
          <UtensilsCrossed className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-base font-semibold">{t('nutritionPlans.noPlans')}</p>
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
                    <span>{t('common.traineeLabel', { name: p.trainee?.full_name })}</span>
                  </p>
                </div>
                <Badge variant={p.is_active ? 'success' : 'neutral'} size="sm">
                  {p.is_active ? t('subscriptions.active') : t('trainers.inactive')}
                </Badge>
              </CardHeader>

              <CardContent className="space-y-4 flex-1">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2 rounded-lg bg-energy-50 dark:bg-energy-950/40">
                    <p className="text-[10px] text-surface-500">{t('nutritionPlans.targetCaloriesShort')}</p>
                    <p className="font-bold text-energy-600 dark:text-energy-400">
                      {p.daily_calorie_target || '—'}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-primary-50 dark:bg-primary-950/40">
                    <p className="text-[10px] text-surface-500">{t('nutritionPlans.proteinShort')}</p>
                    <p className="font-bold text-primary-600 dark:text-primary-400">
                      {p.daily_protein_target || '—'}g
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-accent-50 dark:bg-accent-950/40">
                    <p className="text-[10px] text-surface-500">{t('nutritionPlans.carbsShort')}</p>
                    <p className="font-bold text-accent-600 dark:text-accent-400">
                      {p.daily_carbs_target || '—'}g
                    </p>
                  </div>
                </div>

                <div className="text-xs text-surface-500 space-y-1.5">
                  <span className="font-semibold text-surface-700 dark:text-surface-300">
                    {t('nutritionPlans.mealsConfigured', { count: p.meals?.length || 0 })}
                  </span>
                  {p.meals?.map((m) => (
                    <div
                      key={m.id}
                      className="p-2 rounded-lg bg-surface-50 dark:bg-surface-800/40 text-[11px] flex justify-between"
                    >
                      <span className="font-medium text-surface-800 dark:text-surface-200">
                        {m.name}
                      </span>
                      <span className="text-surface-400">{t('foods.itemsCount', { count: m.items?.length || 0 })}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-surface-100 dark:border-surface-800 flex items-center justify-between text-xs text-surface-400 mt-auto">
                  <span>{t('common.createdOn', { date: new Date(p.created_at).toLocaleDateString(i18n.resolvedLanguage || 'en') })}</span>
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

      {/* Nutrition Plan Builder Modal */}
      <Modal
        isOpen={isBuilderOpen}
        onClose={() => setIsBuilderOpen(false)}
        title={t('nutritionPlans.builder.title')}
        description={t('nutritionPlans.builderDescription')}
        maxWidth="4xl"
      >
        <form onSubmit={handleSavePlan} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={t('nutritionPlans.planName')}
              placeholder={t('nutritionPlans.planNamePlaceholder')}
              required
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
            />

            <Select
              label={t('nutritionPlans.trainee')}
              required
              placeholder={t('nutritionPlans.selectTrainee')}
              options={traineeOptions}
              value={selectedTraineeId}
              onChange={(e) => setSelectedTraineeId(e.target.value)}
            />
          </div>

          {/* Daily Targets vs Calculated */}
          <div className="p-4 rounded-2xl bg-surface-50 dark:bg-surface-800/50 border border-surface-200 dark:border-surface-700/60 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-surface-500">
                {t('nutritionPlans.dailyTargets')}
              </span>
              <div className="text-xs text-surface-500 flex items-center gap-3">
                <span>
                  {t('nutritionPlans.planned')} <strong>{plannedMacros.calories}</strong> {t('foods.kcal')}
                </span>
                <span>
                  {t('nutritionPlans.proteinShort')}: <strong>{plannedMacros.protein}</strong>g
                </span>
                <span>
                  {t('nutritionPlans.carbsShort')}: <strong>{plannedMacros.carbs}</strong>g
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Input
                type="number"
                label={t('nutritionPlans.calorieTarget')}
                value={targetCalories}
                onChange={(e) => setTargetCalories(parseInt(e.target.value) || 0)}
              />
              <Input
                type="number"
                label={t('nutritionPlans.proteinTarget')}
                value={targetProtein}
                onChange={(e) => setTargetProtein(parseInt(e.target.value) || 0)}
              />
              <Input
                type="number"
                label={t('nutritionPlans.carbsTarget')}
                value={targetCarbs}
                onChange={(e) => setTargetCarbs(parseInt(e.target.value) || 0)}
              />
            </div>
          </div>

          {/* Meals List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-surface-500 font-heading">
                {t('nutritionPlans.meals')} ({meals.length})
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addMeal}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                {t('nutritionPlans.addMeal')}
              </Button>
            </div>

            <div className="space-y-4">
              {meals.map((meal, mealIdx) => (
                <div
                  key={mealIdx}
                  className="p-4 rounded-2xl border border-surface-200 dark:border-surface-800 bg-surface-50/70 dark:bg-surface-800/30 space-y-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex-1 max-w-xs">
                      <Input
                        placeholder={t('nutritionPlans.mealNamePlaceholder')}
                        value={meal.name}
                        onChange={(e) => {
                          const updated = [...meals]
                          updated[mealIdx].name = e.target.value
                          setMeals(updated)
                        }}
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 hover:bg-rose-50"
                      onClick={() => removeMeal(mealIdx)}
                      title={t('nutritionPlans.removeMeal')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  {/* Foods in this meal */}
                  <div className="space-y-2 ps-2 border-s-2 border-energy-500/40">
                    {meal.items.map((it, itIdx) => {
                      const food = foodLibrary.find((f) => f.id === it.food_id)
                      const calc = food
                        ? foodService.calculateMacros(food, it.quantity_grams)
                        : { calories: 0, protein: 0, carbs: 0 }

                      return (
                        <div
                          key={itIdx}
                          className="flex flex-col sm:flex-row items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-700/60"
                        >
                          <div className="flex-1 w-full sm:w-auto">
                            <Select
                              placeholder={t('nutritionPlans.builder.selectFood')}
                              options={foodOptions}
                              value={it.food_id}
                              onChange={(e) => {
                                const updated = [...meals]
                                updated[mealIdx].items[itIdx].food_id = e.target.value
                                setMeals(updated)
                              }}
                            />
                          </div>

                          <div className="flex items-center gap-2 w-full sm:w-auto">
                            <div className="w-28">
                              <Input
                                type="number"
                                min="1"
                                placeholder={t('nutritionPlans.gramsPlaceholder')}
                                value={it.quantity_grams}
                                onChange={(e) => {
                                  const updated = [...meals]
                                  updated[mealIdx].items[itIdx].quantity_grams =
                                    parseFloat(e.target.value) || 0
                                  setMeals(updated)
                                }}
                              />
                            </div>

                            <span className="text-xs text-surface-500 shrink-0 min-w-[120px]">
                              {calc.calories} {t('foods.kcal')} | {calc.protein}g {t('nutritionPlans.proteinShort')} | {calc.carbs}g {t('nutritionPlans.carbsShort')}
                            </span>

                            <button
                              type="button"
                              onClick={() => removeFoodFromMeal(mealIdx, itIdx)}
                              className="p-1.5 text-surface-400 hover:text-rose-600 rounded-lg"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      )
                    })}

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => addFoodToMeal(mealIdx)}
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                      className="text-energy-600 dark:text-energy-400 mt-2"
                    >
                      {t('nutritionPlans.addFood')}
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
              {t('nutritionPlans.publish')}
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
          title={t('nutritionPlans.deleteTitle')}
          message={t('nutritionPlans.deleteConfirmation', { name: planToDelete.name })}
          confirmText={t('common.delete')}
        />
      )}
    </div>
  )
}

