import type { Profile, TraineeProfile, Subscription, TrainerAssignment } from '../types'

export interface TraineeDetail extends Profile {
  trainee_profile?: TraineeProfile
  assignment?: TrainerAssignment
  current_subscription?: Subscription
}

/**
 * Normalizes trainee assignments joined with profiles and subscriptions.
 * Safely handles both object and array response formats from Supabase PostgREST,
 * filters inaccessible/orphaned records, and guarantees non-null string fields.
 */
export function normalizeTraineeAssignments(
  assignments: any[] | null | undefined,
  subscriptions: any[] | null | undefined = []
): TraineeDetail[] {
  if (!assignments || !Array.isArray(assignments)) return []

  const subMap: Record<string, Subscription> = {}
  if (Array.isArray(subscriptions)) {
    for (const s of subscriptions) {
      if (s && s.trainee_id && !subMap[s.trainee_id]) {
        subMap[s.trainee_id] = s as Subscription
      }
    }
  }

  const result: TraineeDetail[] = []

  for (const a of assignments) {
    if (!a || typeof a !== 'object') continue

    // Supabase relationship unpacking: handle both object and array response formats from PostgREST
    const rawTrainee = (Array.isArray(a.trainee) ? a.trainee[0] : a.trainee) as (Profile & {
      trainee_profiles?: TraineeProfile | TraineeProfile[]
    }) | null | undefined

    if (!rawTrainee || typeof rawTrainee !== 'object') {
      console.warn(`[traineeService] Assignment ${a.id} has no accessible profile for trainee ${a.trainee_id}`)
      continue
    }

    // Handle trainee_profiles as either an array or a single object
    const rawTraineeProfile = Array.isArray(rawTrainee.trainee_profiles)
      ? rawTrainee.trainee_profiles[0]
      : rawTrainee.trainee_profiles

    result.push({
      ...rawTrainee,
      id: rawTrainee.id || a.trainee_id || '',
      full_name: rawTrainee.full_name || '',
      email: rawTrainee.email || '',
      trainee_profile:
        rawTraineeProfile && typeof rawTraineeProfile === 'object' ? rawTraineeProfile : undefined,
      assignment: a as TrainerAssignment,
      current_subscription: subMap[a.trainee_id],
    })
  }

  return result
}

