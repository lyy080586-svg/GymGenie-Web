import { supabase, createIsolatedAuthClient } from '@/lib/supabase'
import type { Profile, Subscription, TrainerAssignment, CreateTraineeForm } from '@/types'
import { accountStatusService } from '@/services/accountStatusService'
import type { AccountStatusResult } from '@/services/accountStatusService'
import {
  isUncertainAuthSignupError,
  isValidAssignmentId,
  runTraineeSignupSetup,
  type TraineeSignupStage,
} from '@/lib/traineeSignupSetup'
import {
  type TraineeDetail,
  normalizeTraineeAssignments,
} from '@/lib/traineeAssignments'
import { safeUpdateOrInsertSubProfile } from '@/lib/safeSubProfileUpdate'

export type { TraineeDetail }
export { normalizeTraineeAssignments }

export const traineeService = {
  async getAllTrainees(): Promise<{ data: TraineeDetail[]; error: string | null }> {
    const { data: trainees, error } = await supabase
      .from('profiles')
      .select('*, trainee_profiles(*)')
      .eq('role', 'trainee')
      .order('created_at', { ascending: false })

    if (error) {
      console.error('[traineeService] Error fetching trainees:', error)
      return { data: [], error: error.message }
    }

    if (!trainees) {
      return { data: [], error: null }
    }

    // Fetch active assignments
    const { data: assignments, error: assignError } = await supabase
      .from('trainer_assignments')
      .select('*, trainer:profiles!trainer_assignments_trainer_id_fkey(*)')
      .eq('is_active', true)

    if (assignError) {
      console.warn('[traineeService] Warning fetching trainer assignments:', assignError)
    }

    // Fetch latest subscriptions
    const { data: subs, error: subError } = await supabase
      .from('subscriptions')
      .select('*')
      .order('created_at', { ascending: false })

    if (subError) {
      console.warn('[traineeService] Warning fetching subscriptions:', subError)
    }

    const assignmentMap: Record<string, TrainerAssignment> = {}
    if (assignments) {
      for (const a of assignments) {
        assignmentMap[a.trainee_id] = a as TrainerAssignment
      }
    }

    const subMap: Record<string, Subscription> = {}
    if (subs) {
      for (const s of subs) {
        if (!subMap[s.trainee_id]) {
          subMap[s.trainee_id] = s as Subscription
        }
      }
    }

    const result = trainees.map((t) => {
      const traineeProfile = Array.isArray(t.trainee_profiles)
        ? t.trainee_profiles[0]
        : t.trainee_profiles

      return {
        ...t,
        full_name: t.full_name || '',
        email: t.email || '',
        trainee_profile: traineeProfile || undefined,
        assignment: assignmentMap[t.id],
        current_subscription: subMap[t.id],
      }
    })

    return { data: result, error: null }
  },

  async getAssignedTrainees(trainerId: string): Promise<TraineeDetail[]> {
    const { data } = await this.getAssignedTraineesWithResult(trainerId)
    return data
  },

  async getAssignedTraineesWithResult(trainerId: string): Promise<{ data: TraineeDetail[]; error: string | null }> {
    const { data: assignments, error } = await supabase
      .from('trainer_assignments')
      .select('*, trainee:profiles!trainer_assignments_trainee_id_fkey(*, trainee_profiles(*))')
      .eq('trainer_id', trainerId)
      .eq('is_active', true)

    if (error) {
      console.error('[traineeService] Error fetching assigned trainees:', error)
      return { data: [], error: error.message }
    }

    if (!assignments || assignments.length === 0) {
      return { data: [], error: null }
    }

    const traineeIds = assignments.map((a) => a.trainee_id).filter(Boolean)
    if (traineeIds.length === 0) {
      return { data: [], error: null }
    }

    // Fetch subscriptions
    const { data: subs, error: subError } = await supabase
      .from('subscriptions')
      .select('*')
      .in('trainee_id', traineeIds)
      .order('created_at', { ascending: false })

    if (subError) {
      console.warn('[traineeService] Warning fetching subscriptions:', subError)
    }

    const result = normalizeTraineeAssignments(assignments, subs)
    return { data: result, error: null }
  },

  async getTraineeById(id: string): Promise<TraineeDetail | null> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*, trainee_profiles(*)')
      .eq('id', id)
      .single()

    if (error || !data) return null

    const { data: assignment } = await supabase
      .from('trainer_assignments')
      .select('*, trainer:profiles!trainer_assignments_trainer_id_fkey(*)')
      .eq('trainee_id', id)
      .eq('is_active', true)
      .maybeSingle()

    const { data: sub } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('trainee_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    const traineeProfile = Array.isArray(data.trainee_profiles)
      ? data.trainee_profiles[0]
      : data.trainee_profiles

    return {
      ...(data as Profile),
      trainee_profile: traineeProfile || undefined,
      assignment: (assignment as TrainerAssignment) || undefined,
      current_subscription: (sub as Subscription) || undefined,
    }
  },

  async createTrainee(
    form: CreateTraineeForm,
    creatorId: string
  ): Promise<{
    data: Profile | null
    error: string | null
    partial?: boolean
    uncertain?: boolean
    failedStage?: TraineeSignupStage
    recovered?: boolean
    rateLimited?: boolean
  }> {
    try {
      const normalizedEmail = form.email.trim().toLowerCase()
      let traineeId: string | null = null
      let isRecoveredAccount = false

      // 1. PRE-FLIGHT CHECK: Prevent repeated signup attempts and unnecessary email triggers
      // Check if an account with this email already exists in profiles
      const { data: existingProfile, error: profileCheckError } = await supabase
        .from('profiles')
        .select('id, role, is_active, full_name, phone')
        .eq('email', normalizedEmail)
        .maybeSingle()

      if (profileCheckError) {
        return { data: null, error: profileCheckError.message }
      }

      if (existingProfile) {
        // 1.1 Strict Role Boundaries: Never allow converting an Owner or Trainer into a Trainee
        if (existingProfile.role === 'owner') {
          return {
            data: null,
            error: 'Forbidden: An account with this email is a Gym Owner and cannot be registered as a trainee.',
          }
        }

        if (existingProfile.role === 'trainer') {
          return {
            data: null,
            error: 'Forbidden: An account with this email is a Trainer and cannot be registered as a trainee.',
          }
        }

        if (existingProfile.role !== 'trainee') {
          return {
            data: null,
            error: 'Forbidden: Role conflict. This account is registered under a different role.',
          }
        }

        // 1.2 Active Subscription Guard: Check if the trainee is already fully registered and active
        const { data: existingSub } = await supabase
          .from('subscriptions')
          .select('id')
          .eq('trainee_id', existingProfile.id)
          .eq('status', 'active')
          .maybeSingle()

        if (existingSub) {
          return {
            data: null,
            error: 'A trainee with this email address is already fully registered with an active subscription.',
          }
        }

        // 1.3 Genuine Partially Provisioned Trainee: Bypass signUp() completely!
        // This avoids calling GoTrue, avoids triggering email delivery, avoids hitting email rate limits,
        // and safely resumes setup.
        traineeId = existingProfile.id
        isRecoveredAccount = true
      } else {
        // 2. Account does not exist in profiles yet: attempt signup via isolated client
        const authClient = createIsolatedAuthClient()
        let authData: Awaited<ReturnType<typeof authClient.auth.signUp>>['data'] | undefined
        let authError: Awaited<ReturnType<typeof authClient.auth.signUp>>['error'] | undefined

        try {
          const signupResult = await authClient.auth.signUp({
            email: normalizedEmail,
            password: form.password,
            options: {
              data: {
                full_name: form.full_name.trim(),
                role: 'trainee',
                phone: form.phone ? form.phone.trim() : null,
              },
            },
          })
          authData = signupResult.data
          authError = signupResult.error
        } catch {
          return {
            data: null,
            error: 'signup_unknown',
            partial: true,
            uncertain: true,
            failedStage: 'auth_account',
          }
        }

        if (authError || !authData?.user) {
          const isDuplicate =
            authError?.message?.toLowerCase().includes('already') ||
            authError?.message?.toLowerCase().includes('registered') ||
            (authError as any)?.status === 422 ||
            (authError as any)?.code === 'user_already_exists'

          const isRateLimit =
            (authError as any)?.status === 429 ||
            (authError as any)?.code === 'over_email_send_rate_limit' ||
            authError?.message?.toLowerCase().includes('rate limit')

          if (isDuplicate || isRateLimit) {
            // Check if profile was created by the handle_new_user trigger despite rate limit / duplicate error
            const { data: lateProfile } = await supabase
              .from('profiles')
              .select('id, role, is_active, full_name, phone')
              .eq('email', normalizedEmail)
              .maybeSingle()

            if (lateProfile && lateProfile.role === 'trainee') {
              const { data: lateSub } = await supabase
                .from('subscriptions')
                .select('id')
                .eq('trainee_id', lateProfile.id)
                .eq('status', 'active')
                .maybeSingle()

              if (lateSub) {
                return {
                  data: null,
                  error: 'A trainee with this email address is already fully registered with an active subscription.',
                }
              }

              traineeId = lateProfile.id
              isRecoveredAccount = true
            } else if (isRateLimit) {
              return {
                data: null,
                error: 'email_rate_limit_exceeded',
                rateLimited: true,
              }
            } else {
              return {
                data: null,
                error: authError?.message || 'A user with this email is already registered.',
              }
            }
          } else {
            if (isUncertainAuthSignupError(authError)) {
              return {
                data: null,
                error: 'signup_unknown',
                partial: true,
                uncertain: true,
                failedStage: 'auth_account',
              }
            }
            return { data: null, error: authError?.message || 'Failed to authenticate trainee' }
          }
        } else {
          traineeId = authData.user.id
        }
      }

      const targetTraineeId = traineeId!

      // Post-auth writes: strictly honors column-level privileges and existing triggers
      const setup = await runTraineeSignupSetup([
        {
          stage: 'profile',
          run: async () => {
            // Check if profile exists (handle_new_user trigger creates it automatically on signup)
            const { data: existing, error: checkError } = await supabase
              .from('profiles')
              .select('id')
              .eq('id', targetTraineeId)
              .maybeSingle()

            if (checkError) return { error: checkError }

            if (existing) {
              // Update only permitted columns (full_name, phone).
              // Never send id, email, role, or updated_at, adhering to column-level privileges.
              return supabase
                .from('profiles')
                .update({
                  full_name: form.full_name.trim(),
                  phone: form.phone ? form.phone.trim() : null,
                })
                .eq('id', targetTraineeId)
                .select('id')
                .single()
            }

            // Fallback insert if trigger did not run
            return supabase
              .from('profiles')
              .insert({
                id: targetTraineeId,
                email: form.email.trim().toLowerCase(),
                full_name: form.full_name.trim(),
                phone: form.phone ? form.phone.trim() : null,
                role: 'trainee',
              })
              .select('id')
              .single()
          },
        },
        {
          stage: 'trainee_profile',
          run: async () => {
            const subProfileFields: Record<string, unknown> = {}
            if (form.date_of_birth) subProfileFields.date_of_birth = form.date_of_birth
            if (form.height !== undefined && form.height !== null && !Number.isNaN(form.height)) {
              subProfileFields.height = form.height
            }
            if (form.weight !== undefined && form.weight !== null && !Number.isNaN(form.weight)) {
              subProfileFields.weight = form.weight
            }
            if (form.goal) subProfileFields.goal = form.goal.trim()
            if (form.medical_notes) subProfileFields.medical_notes = form.medical_notes.trim()

            const { error: subProfileError } = await safeUpdateOrInsertSubProfile(
              supabase,
              'trainee_profiles',
              targetTraineeId,
              subProfileFields
            )

            return {
              error: subProfileError ? new Error(subProfileError) : null,
              data: { id: targetTraineeId },
            }
          },
        },
        ...(form.trainer_id
          ? [{
            stage: 'trainer_assignment' as const,
            run: async () => traineeService.assignTrainer(targetTraineeId, form.trainer_id, creatorId),
            validateData: isValidAssignmentId,
          }]
          : []),
        {
          stage: 'subscription',
          run: async () => supabase.from('subscriptions').insert({
            trainee_id: targetTraineeId,
            start_date: form.subscription_start_date,
            end_date: form.subscription_end_date,
            status: 'active',
            created_by: creatorId,
          }).select('id').single(),
        },
      ])

      if (!setup.completed) {
        return {
          data: null,
          error: 'partial_setup',
          partial: true,
          failedStage: setup.failedStage,
        }
      }

      return {
        data: {
          id: targetTraineeId,
          email: form.email.trim().toLowerCase(),
          full_name: form.full_name.trim(),
          phone: form.phone ? form.phone.trim() : null,
          role: 'trainee',
          avatar_url: null,
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        error: null,
        recovered: isRecoveredAccount,
      }
    } catch {
      return { data: null, error: 'Unexpected error creating trainee' }
    }
  },

  async assignTrainer(
    traineeId: string,
    trainerId: string,
    assignedBy?: string
  ): Promise<{ data: string | null; error: string | null }> {
    // 1. Attempt authoritative RPC first
    const { data: rpcData, error: rpcError } = await supabase.rpc('assign_trainer_to_trainee', {
      p_trainer_id: trainerId,
      p_trainee_id: traineeId,
    })

    if (!rpcError) {
      const assignmentId = typeof rpcData === 'string' ? rpcData : String(rpcData || '')
      return { data: assignmentId, error: null }
    }

    // Check if error is missing RPC in schema cache (PGRST202)
    const isSchemaCacheError =
      rpcError.code === 'PGRST202' ||
      rpcError.message?.toLowerCase().includes('schema cache') ||
      rpcError.message?.toLowerCase().includes('could not find the function')

    if (!isSchemaCacheError) {
      return { data: null, error: rpcError.message }
    }

    // 2. Direct table fallback (Owner RLS policy trainer_assignments_owner allows full CRUD)
    // Query existing record to handle UNIQUE(trainee_id) constraint safely
    const { data: existingRows, error: selectError } = await supabase
      .from('trainer_assignments')
      .select('id')
      .eq('trainee_id', traineeId)
      .limit(1)

    if (selectError) {
      return { data: null, error: selectError.message }
    }

    if (existingRows && existingRows.length > 0) {
      const { data: updated, error: updateError } = await supabase
        .from('trainer_assignments')
        .update({
          trainer_id: trainerId,
          assigned_by: assignedBy || null,
          is_active: true,
          assigned_at: new Date().toISOString(),
        })
        .eq('id', existingRows[0].id)
        .select('id')
        .single()

      if (updateError) {
        return { data: null, error: updateError.message }
      }
      return { data: updated?.id || existingRows[0].id, error: null }
    }

    const { data: inserted, error: insertError } = await supabase
      .from('trainer_assignments')
      .insert({
        trainer_id: trainerId,
        trainee_id: traineeId,
        assigned_by: assignedBy || null,
        is_active: true,
        assigned_at: new Date().toISOString(),
      })
      .select('id')
      .single()

    if (insertError) {
      return { data: null, error: insertError.message }
    }

    return { data: inserted?.id || null, error: null }
  },

  async terminateTrainerAssignment(
    traineeId: string
  ): Promise<{ error: string | null }> {
    // 1. Attempt authoritative RPC first
    const { error: rpcError } = await supabase.rpc('terminate_trainer_assignment', {
      p_trainee_id: traineeId,
    })

    if (!rpcError) {
      return { error: null }
    }

    const isSchemaCacheError =
      rpcError.code === 'PGRST202' ||
      rpcError.message?.toLowerCase().includes('schema cache') ||
      rpcError.message?.toLowerCase().includes('could not find the function')

    if (!isSchemaCacheError) {
      return { error: rpcError.message }
    }

    // 2. Direct table fallback: deactivate active assignments for this trainee
    const { error: updateError } = await supabase
      .from('trainer_assignments')
      .update({ is_active: false })
      .eq('trainee_id', traineeId)
      .eq('is_active', true)

    if (updateError) {
      return { error: updateError.message }
    }

    return { error: null }
  },

  async updateTrainee(
    id: string,
    updates: {
      full_name?: string
      phone?: string | null
      date_of_birth?: string | null
      height?: number | null
      weight?: number | null
      goal?: string | null
      medical_notes?: string | null
      trainer_id?: string
      updater_id?: string
    },
    currentTrainerId?: string | null
  ): Promise<{ error: string | null }> {
    // 1. Update profiles table (restricted to column-level permitted fields; trigger set_profiles_updated_at handles updated_at)
    if (updates.full_name !== undefined || updates.phone !== undefined) {
      const profileUpdates: { full_name?: string; phone?: string | null } = {}
      if (updates.full_name !== undefined) profileUpdates.full_name = updates.full_name.trim()
      if (updates.phone !== undefined) profileUpdates.phone = updates.phone && updates.phone.trim() ? updates.phone.trim() : null

      const { error: profileError } = await supabase
        .from('profiles')
        .update(profileUpdates)
        .eq('id', id)

      if (profileError) {
        return { error: profileError.message }
      }
    }

    // 2. Update trainee_profiles table (safe UPDATE-first, INSERT-if-missing, never touching `id`)
    // Dynamically build payload so omitted fields are preserved rather than overwritten with null
    const subProfileFields: Record<string, unknown> = {}
    if (updates.date_of_birth !== undefined) {
      subProfileFields.date_of_birth = updates.date_of_birth || null
    }
    if (updates.height !== undefined) {
      subProfileFields.height =
        updates.height !== null && updates.height !== undefined && !Number.isNaN(updates.height)
          ? updates.height
          : null
    }
    if (updates.weight !== undefined) {
      subProfileFields.weight =
        updates.weight !== null && updates.weight !== undefined && !Number.isNaN(updates.weight)
          ? updates.weight
          : null
    }
    if (updates.goal !== undefined) {
      subProfileFields.goal = updates.goal && updates.goal.trim() ? updates.goal.trim() : null
    }
    if (updates.medical_notes !== undefined) {
      subProfileFields.medical_notes =
        updates.medical_notes && updates.medical_notes.trim() ? updates.medical_notes.trim() : null
    }

    if (Object.keys(subProfileFields).length > 0) {
      const { error: subProfileError } = await safeUpdateOrInsertSubProfile(
        supabase,
        'trainee_profiles',
        id,
        subProfileFields
      )

      if (subProfileError) {
        return { error: subProfileError }
      }
    }

    // 3. Update trainer assignment only if trainer changed (concurrency-safe RPC with resilient fallback)
    if (updates.trainer_id !== undefined && updates.trainer_id !== (currentTrainerId || '')) {
      if (updates.trainer_id) {
        const { error: assignError } = await this.assignTrainer(
          id,
          updates.trainer_id,
          updates.updater_id
        )
        if (assignError) {
          return { error: assignError }
        }
      } else if (currentTrainerId) {
        const { error: terminateError } = await this.terminateTrainerAssignment(id)
        if (terminateError) {
          return { error: terminateError }
        }
      }
    }

    return { error: null }
  },

  async toggleTraineeStatus(id: string, isActive: boolean): Promise<AccountStatusResult> {
    return accountStatusService.setActive(id, isActive)
  },
}
