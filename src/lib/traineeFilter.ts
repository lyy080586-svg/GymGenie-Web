import type { TraineeDetail } from './traineeAssignments'

/**
 * Safely filters a list of trainees by search term and optional trainer filter.
 * Guaranteed not to crash on null, undefined, or missing fields (e.g. full_name, email, goal, phone).
 */
export function filterTrainees(
  trainees: (TraineeDetail | null | undefined)[] | null | undefined,
  search: string,
  trainerFilter?: string
): TraineeDetail[] {
  if (!trainees || !Array.isArray(trainees)) return []

  const searchLower = (search || '').trim().toLowerCase()

  return trainees.filter((tr): tr is TraineeDetail => {
    if (!tr || typeof tr !== 'object') return false

    // If a trainerFilter is specified (e.g. on owner page), check assignment match
    if (trainerFilter && tr.assignment?.trainer_id !== trainerFilter) {
      return false
    }

    // If search query is empty, include all valid trainees
    if (!searchLower) return true

    const fullName = (tr.full_name ?? '').toLowerCase()
    const email = (tr.email ?? '').toLowerCase()
    const phone = (tr.phone ?? '').toLowerCase()
    const goal = (tr.trainee_profile?.goal ?? '').toLowerCase()

    return (
      fullName.includes(searchLower) ||
      email.includes(searchLower) ||
      phone.includes(searchLower) ||
      goal.includes(searchLower)
    )
  })
}
