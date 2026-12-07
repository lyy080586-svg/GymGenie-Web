import { supabase } from '@/lib/supabase'
import type { OwnerDashboardStats, TrainerDashboardStats, Profile, WorkoutPlan, Message } from '@/types'

export const dashboardService = {
  async getOwnerStats(): Promise<OwnerDashboardStats> {
    try {
      // 1. Total trainers
      const { count: totalTrainers } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('role', 'trainer')

      // 2. Total trainees
      const { count: totalTrainees } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('role', 'trainee')

      // 3. Active trainees
      const { count: activeTrainees } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('role', 'trainee')
        .eq('is_active', true)

      // 4. Subscriptions stats
      const { count: expiredSubs } = await supabase
        .from('subscriptions')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'expired')

      const { count: pausedSubs } = await supabase
        .from('subscriptions')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'paused')

      // Upcoming expirations (next 7 days)
      const now = new Date()
      const in7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      const todayStr = now.toISOString().split('T')[0]
      const nextWeekStr = in7Days.toISOString().split('T')[0]

      const { count: upcomingExp } = await supabase
        .from('subscriptions')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'active')
        .gte('end_date', todayStr)
        .lte('end_date', nextWeekStr)

      // 5. Trainees grouped by trainer
      const { data: assignments } = await supabase
        .from('trainer_assignments')
        .select('trainer_id, trainer:profiles!trainer_assignments_trainer_id_fkey(*)')
        .eq('is_active', true)

      const trainerMap: Record<string, { trainer: Profile; count: number }> = {}
      if (assignments) {
        assignments.forEach((a: any) => {
          if (a.trainer) {
            if (!trainerMap[a.trainer_id]) {
              trainerMap[a.trainer_id] = { trainer: a.trainer, count: 0 }
            }
            trainerMap[a.trainer_id].count++
          }
        })
      }

      // Also include trainers with 0 trainees
      const { data: allTrainers } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'trainer')
        .eq('is_active', true)

      if (allTrainers) {
        allTrainers.forEach((t: any) => {
          if (!trainerMap[t.id]) {
            trainerMap[t.id] = { trainer: t, count: 0 }
          }
        })
      }

      // 6. Recent activity (recent subscriptions / registrations)
      const { data: recentProfiles } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5)

      const recentActivity = (recentProfiles || []).map((p: any) => ({
        id: p.id,
        type: 'user_created',
        description: `New ${p.role} registered: ${p.full_name}`,
        timestamp: p.created_at,
        user: p,
      }))

      return {
        totalTrainers: totalTrainers || 0,
        totalTrainees: totalTrainees || 0,
        activeTrainees: activeTrainees || 0,
        expiredSubscriptions: expiredSubs || 0,
        pausedSubscriptions: pausedSubs || 0,
        upcomingExpirations: upcomingExp || 0,
        traineesByTrainer: Object.values(trainerMap),
        recentActivity,
      }
    } catch {
      return {
        totalTrainers: 0,
        totalTrainees: 0,
        activeTrainees: 0,
        expiredSubscriptions: 0,
        pausedSubscriptions: 0,
        upcomingExpirations: 0,
        traineesByTrainer: [],
        recentActivity: [],
      }
    }
  },

  async getTrainerStats(trainerId: string): Promise<TrainerDashboardStats> {
    try {
      // 1. Assigned trainees
      const { data: assignments } = await supabase
        .from('trainer_assignments')
        .select('trainee_id, trainee:profiles!trainer_assignments_trainee_id_fkey(*)')
        .eq('trainer_id', trainerId)
        .eq('is_active', true)

      const traineeIds = (assignments || []).map((a: any) => a.trainee_id)
      const assignedCount = traineeIds.length

      // 2. Active trainees
      const activeCount = (assignments || []).filter((a: any) => a.trainee?.is_active).length

      // 3. Upcoming subscription expirations for assigned trainees
      let upcomingExp = 0
      if (traineeIds.length > 0) {
        const todayStr = new Date().toISOString().split('T')[0]
        const in7DaysStr = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

        const { count } = await supabase
          .from('subscriptions')
          .select('*', { count: 'exact', head: true })
          .in('trainee_id', traineeIds)
          .eq('status', 'active')
          .gte('end_date', todayStr)
          .lte('end_date', in7DaysStr)

        upcomingExp = count || 0
      }

      // 4. Today's scheduled workouts
      const todayDayOfWeek = new Date().getDay()
      const { data: plans } = await supabase
        .from('workout_plans')
        .select('*, trainee:profiles!workout_plans_trainee_id_fkey(*), workout_days(*)')
        .eq('trainer_id', trainerId)
        .eq('is_active', true)

      const todaysWorkouts = (plans || []).filter((p: any) =>
        p.workout_days?.some((d: any) => d.day_of_week === todayDayOfWeek)
      )

      // 5. Recent messages
      const { data: recentMsgs } = await supabase
        .from('messages')
        .select('*, sender:profiles!messages_sender_id_fkey(*)')
        .order('created_at', { ascending: false })
        .limit(5)

      return {
        assignedTrainees: assignedCount,
        activeTrainees: activeCount,
        upcomingExpirations: upcomingExp,
        todaysWorkouts: (todaysWorkouts as unknown as WorkoutPlan[]) || [],
        recentMessages: (recentMsgs as unknown as Message[]) || [],
      }
    } catch {
      return {
        assignedTrainees: 0,
        activeTrainees: 0,
        upcomingExpirations: 0,
        todaysWorkouts: [],
        recentMessages: [],
      }
    }
  },
}

