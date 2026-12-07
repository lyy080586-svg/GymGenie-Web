import { supabase } from '@/lib/supabase'
import type {
  WorkoutPlan,
  WorkoutDay,
  WorkoutPlanExercise,
  WorkoutSession,
  StartWorkoutSessionInput,
  CompleteWorkoutSessionInput,
  MonthlyWorkoutSummary,
} from '@/types'

export interface CreateWorkoutPlanInput {
  name: string
  trainee_id: string
  trainer_id: string
  duration_type: 'weekly' | 'monthly'
  start_date?: string
  end_date?: string
  days: {
    day_of_week: number
    name?: string
    exercises: {
      exercise_id: string
      sets: number
      repetitions: number
      notes?: string
      sort_order: number
    }[]
  }[]
}

export const workoutService = {
  async getPlansByTrainer(trainerId: string): Promise<WorkoutPlan[]> {
    const { data, error } = await supabase
      .from('workout_plans')
      .select('*, trainee:profiles!workout_plans_trainee_id_fkey(*), workout_days(*, workout_plan_exercises(*, exercise:exercises(*)))')
      .eq('trainer_id', trainerId)
      .order('created_at', { ascending: false })

    if (error || !data) return []
    return data as unknown as WorkoutPlan[]
  },

  async getPlansByTrainee(traineeId: string): Promise<WorkoutPlan[]> {
    const { data, error } = await supabase
      .from('workout_plans')
      .select('*, trainer:profiles!workout_plans_trainer_id_fkey(*), workout_days(*, workout_plan_exercises(*, exercise:exercises(*)))')
      .eq('trainee_id', traineeId)
      .order('created_at', { ascending: false })

    if (error || !data) return []
    return data as unknown as WorkoutPlan[]
  },

  async getPlanById(id: string): Promise<WorkoutPlan | null> {
    const { data, error } = await supabase
      .from('workout_plans')
      .select('*, trainee:profiles!workout_plans_trainee_id_fkey(*), trainer:profiles!workout_plans_trainer_id_fkey(*), workout_days(*, workout_plan_exercises(*, exercise:exercises(*)))')
      .eq('id', id)
      .single()

    if (error || !data) return null
    return data as unknown as WorkoutPlan
  },

  async createPlan(input: CreateWorkoutPlanInput): Promise<{ data: WorkoutPlan | null; error: string | null }> {
    try {
      // 1. Insert workout_plan
      const { data: plan, error: planError } = await supabase
        .from('workout_plans')
        .insert({
          name: input.name,
          trainee_id: input.trainee_id,
          trainer_id: input.trainer_id,
          duration_type: input.duration_type,
          start_date: input.start_date || null,
          end_date: input.end_date || null,
          is_active: true,
        })
        .select()
        .single()

      if (planError || !plan) {
        return { data: null, error: planError?.message || 'Failed to create plan' }
      }

      // 2. Insert days and exercises
      const createdDays: WorkoutDay[] = []

      for (let i = 0; i < input.days.length; i++) {
        const d = input.days[i]
        const { data: day, error: dayError } = await supabase
          .from('workout_days')
          .insert({
            workout_plan_id: plan.id,
            day_of_week: d.day_of_week,
            name: d.name || null,
            sort_order: i,
          })
          .select()
          .single()

        if (dayError || !day) continue

        let createdExercises: WorkoutPlanExercise[] = []
        if (d.exercises && d.exercises.length > 0) {
          // Explicitly omit `id` and `created_at` from payload so PostgreSQL generates them via column defaults
          const exercisesToInsert = d.exercises.map((ex, exIdx) => ({
            workout_day_id: day.id,
            exercise_id: ex.exercise_id,
            sets: ex.sets,
            repetitions: ex.repetitions,
            notes: ex.notes || null,
            sort_order: ex.sort_order ?? exIdx,
          }))

          // Execute insert and select the database-generated records (including id and created_at)
          const { data: insertedExercises, error: exercisesError } = await supabase
            .from('workout_plan_exercises')
            .insert(exercisesToInsert)
            .select('*')

          if (exercisesError) {
            console.error('Failed to insert workout plan exercises:', exercisesError)
          } else if (insertedExercises) {
            createdExercises = insertedExercises as unknown as WorkoutPlanExercise[]
          }
        }

        createdDays.push({
          ...(day as unknown as WorkoutDay),
          exercises: createdExercises,
        })
      }

      // 3. Notify trainee
      await supabase.from('notifications').insert({
        user_id: input.trainee_id,
        type: 'workout_plan',
        title: 'New Workout Plan Assigned',
        body: `Your trainer created a new workout plan: ${input.name}`,
        link: '/trainee/workout-plans',
      })

      const fullPlan: WorkoutPlan = {
        ...(plan as unknown as WorkoutPlan),
        workout_days: createdDays,
      }

      return { data: fullPlan, error: null }
    } catch {
      return { data: null, error: 'Unexpected error creating workout plan' }
    }
  },

  async deletePlan(id: string): Promise<{ error: string | null }> {
    const { error } = await supabase.from('workout_plans').delete().eq('id', id)
    return { error: error?.message || null }
  },

  // Performance tracking: Last 30 days sessions
  async getRecentWorkoutSessions(traineeId: string, days = 30): Promise<WorkoutSession[]> {
    const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

    const { data, error } = await supabase
      .from('workout_sessions')
      .select('*, exercise_logs:workout_exercise_logs(*, exercise:exercises(*), set_logs:workout_set_logs(*))')
      .eq('trainee_id', traineeId)
      .gte('created_at', cutoffDate)
      .order('created_at', { ascending: false })

    if (error || !data) return []
    return data as unknown as WorkoutSession[]
  },

  // Get active in-progress workout session
  async getActiveSession(traineeId?: string): Promise<WorkoutSession | null> {
    let targetTraineeId = traineeId
    if (!targetTraineeId) {
      const { data: authData } = await supabase.auth.getUser()
      if (!authData?.user) return null
      targetTraineeId = authData.user.id
    }

    const { data, error } = await supabase
      .from('workout_sessions')
      .select('*, exercise_logs:workout_exercise_logs(*, exercise:exercises(*), set_logs:workout_set_logs(*))')
      .eq('trainee_id', targetTraineeId)
      .is('completed_at', null)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error || !data) return null
    return data as unknown as WorkoutSession
  },

  // Get single workout session by ID
  async getSessionById(id: string): Promise<WorkoutSession | null> {
    const { data, error } = await supabase
      .from('workout_sessions')
      .select('*, exercise_logs:workout_exercise_logs(*, exercise:exercises(*), set_logs:workout_set_logs(*))')
      .eq('id', id)
      .maybeSingle()

    if (error || !data) return null
    return data as unknown as WorkoutSession
  },

  // Start a new workout session (Trainee only)
  async startSession(
    input: StartWorkoutSessionInput
  ): Promise<{ data: WorkoutSession | null; error: string | null }> {
    try {
      // 1. Authenticate user - trainee_id MUST come from auth session
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError || !authData?.user) {
        return { data: null, error: 'Unauthorized: User is not authenticated' }
      }
      const authenticatedUserId = authData.user.id

      // 2. Validate that the workout plan belongs to authenticated trainee and is active
      const { data: plan, error: planError } = await supabase
        .from('workout_plans')
        .select('id, trainee_id, is_active')
        .eq('id', input.workout_plan_id)
        .maybeSingle()

      if (planError || !plan) {
        return { data: null, error: 'Workout plan not found' }
      }

      if (plan.trainee_id !== authenticatedUserId) {
        return { data: null, error: 'Forbidden: Workout plan does not belong to the authenticated trainee' }
      }

      if (!plan.is_active) {
        return { data: null, error: 'Cannot start a session for an inactive workout plan' }
      }

      // 3. If workout_day_id is provided, verify it belongs to the selected workout_plan_id
      if (input.workout_day_id) {
        const { data: day, error: dayError } = await supabase
          .from('workout_days')
          .select('id, workout_plan_id')
          .eq('id', input.workout_day_id)
          .maybeSingle()

        if (dayError || !day || day.workout_plan_id !== input.workout_plan_id) {
          return { data: null, error: 'Invalid workout day: day does not belong to the selected plan' }
        }
      }

      // 4. Prevent accidental duplicate active session creation
      const { data: existingActive } = await supabase
        .from('workout_sessions')
        .select('id, started_at')
        .eq('trainee_id', authenticatedUserId)
        .is('completed_at', null)
        .limit(1)
        .maybeSingle()

      if (existingActive) {
        return {
          data: null,
          error: 'An active workout session is already in progress. Complete or cancel it before starting a new one.',
        }
      }

      // 5. Construct payload: Omit id and created_at (PostgreSQL defaults generate them).
      // Keep completed_at null. Preserve started_at only if provided, else omit for DB default now().
      const insertPayload: {
        trainee_id: string
        workout_plan_id: string
        workout_day_id?: string | null
        started_at?: string
      } = {
        trainee_id: authenticatedUserId,
        workout_plan_id: input.workout_plan_id,
        workout_day_id: input.workout_day_id || null,
        ...(input.started_at ? { started_at: input.started_at } : {}),
      }

      // 6. Execute INSERT and retrieve database-generated record
      const { data: newSession, error: insertError } = await supabase
        .from('workout_sessions')
        .insert(insertPayload)
        .select('*, exercise_logs:workout_exercise_logs(*, exercise:exercises(*), set_logs:workout_set_logs(*))')
        .single()

      if (insertError || !newSession) {
        return { data: null, error: insertError?.message || 'Failed to start workout session' }
      }

      return { data: newSession as unknown as WorkoutSession, error: null }
    } catch {
      return { data: null, error: 'Unexpected error starting workout session' }
    }
  },

  // Complete a workout session (Trainee only - modifies ONLY completed_at)
  async completeSession(
    id: string,
    input?: CompleteWorkoutSessionInput
  ): Promise<{ data: WorkoutSession | null; error: string | null }> {
    try {
      // 1. Authenticate user
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError || !authData?.user) {
        return { data: null, error: 'Unauthorized: User is not authenticated' }
      }
      const authenticatedUserId = authData.user.id

      // 2. Strict UPDATE payload: only modify completed_at (never id, trainee_id, workout_plan_id, etc.)
      const completionTimestamp = input?.completed_at || new Date().toISOString()
      const updatePayload = {
        completed_at: completionTimestamp,
      }

      // 3. Execute UPDATE enforced by session ownership
      const { data: updatedSession, error: updateError } = await supabase
        .from('workout_sessions')
        .update(updatePayload)
        .eq('id', id)
        .eq('trainee_id', authenticatedUserId)
        .select('*, exercise_logs:workout_exercise_logs(*, exercise:exercises(*), set_logs:workout_set_logs(*))')
        .single()

      if (updateError || !updatedSession) {
        return { data: null, error: updateError?.message || 'Failed to complete workout session' }
      }

      return { data: updatedSession as unknown as WorkoutSession, error: null }
    } catch {
      return { data: null, error: 'Unexpected error completing workout session' }
    }
  },

  // Delete a workout session (Trainee can delete own session; trainers/owners cannot delete trainee sessions)
  async deleteSession(id: string): Promise<{ error: string | null }> {
    try {
      // 1. Authenticate user
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError || !authData?.user) {
        return { error: 'Unauthorized: User is not authenticated' }
      }
      const authenticatedUserId = authData.user.id

      // 2. Execute DELETE enforced by session ownership
      const { error } = await supabase
        .from('workout_sessions')
        .delete()
        .eq('id', id)
        .eq('trainee_id', authenticatedUserId)

      return { error: error?.message || null }
    } catch {
      return { error: 'Unexpected error deleting workout session' }
    }
  },

  // Monthly workout summaries
  async getMonthlySummaries(traineeId: string, year = new Date().getFullYear()): Promise<MonthlyWorkoutSummary[]> {
    const { data, error } = await supabase
      .from('monthly_workout_summaries')
      .select('*')
      .eq('trainee_id', traineeId)
      .eq('year', year)
      .order('month', { ascending: true })

    if (error || !data) return []
    return data as unknown as MonthlyWorkoutSummary[]
  },
}

