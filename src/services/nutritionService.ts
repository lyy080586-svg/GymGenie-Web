import { supabase } from '@/lib/supabase'
import type { DietPlan, MonthlyNutritionSummary, MealLog } from '@/types'

export interface CreateDietPlanInput {
  name: string
  trainee_id: string
  trainer_id: string
  daily_calorie_target?: number
  daily_protein_target?: number
  daily_carbs_target?: number
  start_date?: string
  end_date?: string
  meals: {
    name: string
    day_of_week?: number
    items: {
      food_id: string
      quantity_grams: number
      sort_order: number
    }[]
  }[]
}

export const nutritionService = {
  async getPlansByTrainer(trainerId: string): Promise<DietPlan[]> {
    const { data, error } = await supabase
      .from('diet_plans')
      .select('*, trainee:profiles!diet_plans_trainee_id_fkey(*), meals:diet_plan_meals(*, items:diet_meal_items(*, food:foods(*)))')
      .eq('trainer_id', trainerId)
      .order('created_at', { ascending: false })

    if (error || !data) return []
    return data as unknown as DietPlan[]
  },

  async getPlansByTrainee(traineeId: string): Promise<DietPlan[]> {
    const { data, error } = await supabase
      .from('diet_plans')
      .select('*, trainer:profiles!diet_plans_trainer_id_fkey(*), meals:diet_plan_meals(*, items:diet_meal_items(*, food:foods(*)))')
      .eq('trainee_id', traineeId)
      .order('created_at', { ascending: false })

    if (error || !data) return []
    return data as unknown as DietPlan[]
  },

  async createDietPlan(input: CreateDietPlanInput): Promise<{ data: DietPlan | null; error: string | null }> {
    try {
      const { data: plan, error: planError } = await supabase
        .from('diet_plans')
        .insert({
          name: input.name,
          trainee_id: input.trainee_id,
          trainer_id: input.trainer_id,
          daily_calorie_target: input.daily_calorie_target || null,
          daily_protein_target: input.daily_protein_target || null,
          daily_carbs_target: input.daily_carbs_target || null,
          start_date: input.start_date || null,
          end_date: input.end_date || null,
          is_active: true,
        })
        .select()
        .single()

      if (planError || !plan) {
        return { data: null, error: planError?.message || 'Failed to create nutrition plan' }
      }

      for (let i = 0; i < input.meals.length; i++) {
        const m = input.meals[i]
        const { data: meal, error: mealError } = await supabase
          .from('diet_plan_meals')
          .insert({
            diet_plan_id: plan.id,
            name: m.name,
            day_of_week: m.day_of_week ?? null,
            sort_order: i,
          })
          .select()
          .single()

        if (mealError || !meal) continue

        if (m.items && m.items.length > 0) {
          const itemsToInsert = m.items.map((it, idx) => ({
            meal_id: meal.id,
            food_id: it.food_id,
            quantity_grams: it.quantity_grams,
            sort_order: it.sort_order ?? idx,
          }))

          await supabase.from('diet_meal_items').insert(itemsToInsert)
        }
      }

      // Notify trainee
      await supabase.from('notifications').insert({
        user_id: input.trainee_id,
        type: 'nutrition_plan',
        title: 'New Nutrition Plan Published',
        body: `Your trainer published a new nutrition plan: ${input.name}`,
        link: '/trainee/nutrition-plans',
      })

      return { data: plan as unknown as DietPlan, error: null }
    } catch {
      return { data: null, error: 'Unexpected error creating nutrition plan' }
    }
  },

  async deleteDietPlan(id: string): Promise<{ error: string | null }> {
    const { error } = await supabase.from('diet_plans').delete().eq('id', id)
    return { error: error?.message || null }
  },

  // Nutrition compliance: Last 30 days actual meal logs for assigned trainee
  async getRecentMealLogs(traineeId: string, days = 30): Promise<MealLog[]> {
    const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

    const { data, error } = await supabase
      .from('meal_logs')
      .select('*, food:foods(*)')
      .eq('trainee_id', traineeId)
      .gte('logged_at', cutoffDate)
      .order('logged_at', { ascending: false })

    if (error || !data) return []
    return data as unknown as MealLog[]
  },

  // Monthly nutrition summaries
  async getMonthlySummaries(traineeId: string, year = new Date().getFullYear()): Promise<MonthlyNutritionSummary[]> {
    const { data, error } = await supabase
      .from('monthly_nutrition_summaries')
      .select('*')
      .eq('trainee_id', traineeId)
      .eq('year', year)
      .order('month', { ascending: true })

    if (error || !data) return []
    return data as unknown as MonthlyNutritionSummary[]
  },
}

