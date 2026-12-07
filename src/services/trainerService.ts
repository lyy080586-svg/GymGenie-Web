import { supabase } from '@/lib/supabase'
import type { Profile, CreateTrainerForm, TrainerWithStats } from '@/types'
import { accountStatusService } from '@/services/accountStatusService'
import type { AccountStatusResult } from '@/services/accountStatusService'
import { safeUpdateOrInsertSubProfile } from '@/lib/safeSubProfileUpdate'

export type { TrainerWithStats }

export const trainerService = {
  async getAllTrainers(): Promise<{ data: TrainerWithStats[]; error: string | null }> {
    // In our single-gym deployment architecture (confirmed in setup guide), RLS policies
    // (profiles_select) authorize the gym owner to view all profiles, including inactive trainers,
    // email, and phone, while non-owners are strictly limited to their own or assigned relations.
    // Querying profiles directly (with joined trainer_profiles) ensures owners can manage inactive
    // trainers and view complete contact info, unlike the sanitized public trainer_directory view.
    const { data: trainers, error } = await supabase
      .from('profiles')
      .select('*, trainer_profiles(*)')
      .eq('role', 'trainer')
      .order('full_name', { ascending: true })

    if (error) {
      console.error('[trainerService] Error fetching trainers from profiles:', error)
      return { data: [], error: error.message }
    }

    if (!trainers) {
      return { data: [], error: null }
    }

    // Fetch trainee counts for active assignments
    const { data: assignments, error: assignError } = await supabase
      .from('trainer_assignments')
      .select('trainer_id')
      .eq('is_active', true)

    if (assignError) {
      console.warn('[trainerService] Warning fetching trainer assignment counts:', assignError)
    }

    const counts: Record<string, number> = {}
    if (assignments) {
      for (const a of assignments) {
        counts[a.trainer_id] = (counts[a.trainer_id] || 0) + 1
      }
    }

    const result: TrainerWithStats[] = trainers.map((t: any) => {
      const tp = Array.isArray(t.trainer_profiles) ? t.trainer_profiles[0] : t.trainer_profiles
      return {
        id: t.id,
        full_name: t.full_name,
        avatar_url: t.avatar_url,
        is_active: t.is_active,
        specialization: tp?.specialization || null,
        bio: tp?.bio || null,
        email: t.email,
        phone: t.phone,
        trainee_count: counts[t.id] || 0,
        trainer_profile: tp || undefined,
      }
    })

    return { data: result, error: null }
  },

  async getTrainerById(id: string): Promise<TrainerWithStats | null> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*, trainer_profiles(*)')
      .eq('id', id)
      .single()

    if (error || !data) return null

    const { count } = await supabase
      .from('trainer_assignments')
      .select('*', { count: 'exact', head: true })
      .eq('trainer_id', id)
      .eq('is_active', true)

    const trainerProfile = Array.isArray(data.trainer_profiles)
      ? data.trainer_profiles[0]
      : data.trainer_profiles

    return {
      id: data.id,
      full_name: data.full_name,
      avatar_url: data.avatar_url,
      is_active: data.is_active,
      specialization: trainerProfile?.specialization || null,
      bio: trainerProfile?.bio || null,
      email: data.email,
      phone: data.phone,
      trainee_count: count || 0,
      trainer_profile: trainerProfile || undefined,
    }
  },

  async createTrainer(form: CreateTrainerForm): Promise<{ data: Profile | null; error: string | null }> {
    try {
      // Provision via trusted server-authoritative Edge Function.
      // This preserves the active Gym Owner's browser session, verifies the owner's active status,
      // sets trusted app_metadata to avoid rogue trainee records, and avoids client-side session replacement.
      const { data, error } = await supabase.functions.invoke('create-staff-account', {
        body: {
          email: form.email,
          password: form.password,
          full_name: form.full_name,
          role: 'trainer',
          phone: form.phone || null,
          specialization: form.specialization || null,
          bio: form.bio || null,
        },
      })

      if (error) {
        let detailedMessage = error.message
        try {
          const context = (error as { context?: Response })?.context
          if (context && typeof context.clone === 'function') {
            const body = await context.clone().json()
            if (body?.error) {
              detailedMessage = body.error
            } else if (body?.message) {
              detailedMessage = body.message
            }
          }
        } catch {
          // Keep error.message
        }

        const statusCode = (error as { context?: { status?: number } })?.context?.status
        if (
          statusCode === 404 ||
          detailedMessage?.includes('not found') ||
          detailedMessage?.includes('Requested function was not found')
        ) {
          detailedMessage =
            'Staff creation Edge Function ("create-staff-account") is not deployed on this Supabase project. Deployment is required to securely provision staff accounts.'
        }

        return { data: null, error: detailedMessage || 'Edge function error provisioning trainer' }
      }

      if (data?.error) {
        return { data: null, error: data.error }
      }

      return { data: data.trainer as Profile, error: null }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected error creating trainer'
      return { data: null, error: message }
    }
  },

  async updateTrainer(
    id: string,
    updates: {
      full_name?: string
      phone?: string | null
      specialization?: string | null
      bio?: string | null
    }
  ): Promise<{ error: string | null }> {
    if (updates.full_name !== undefined || updates.phone !== undefined) {
      const profileUpdates: { full_name?: string; phone?: string | null } = {}
      if (updates.full_name !== undefined) profileUpdates.full_name = updates.full_name
      if (updates.phone !== undefined) profileUpdates.phone = updates.phone

      const { error } = await supabase
        .from('profiles')
        .update(profileUpdates)
        .eq('id', id)

      if (error) return { error: error.message }
    }

    if (updates.specialization !== undefined || updates.bio !== undefined) {
      const subProfileFields: Record<string, unknown> = {}
      if (updates.specialization !== undefined) {
        subProfileFields.specialization = updates.specialization ? updates.specialization.trim() : null
      }
      if (updates.bio !== undefined) {
        subProfileFields.bio = updates.bio ? updates.bio.trim() : null
      }

      if (Object.keys(subProfileFields).length > 0) {
        const { error: subProfileError } = await safeUpdateOrInsertSubProfile(
          supabase,
          'trainer_profiles',
          id,
          subProfileFields
        )

        if (subProfileError) return { error: subProfileError }
      }
    }

    return { error: null }
  },

  async toggleTrainerStatus(id: string, isActive: boolean): Promise<AccountStatusResult> {
    return accountStatusService.setActive(id, isActive)
  },
}
