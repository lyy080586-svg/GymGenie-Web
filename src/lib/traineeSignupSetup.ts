import { isAuthRetryableFetchError } from '@supabase/supabase-js'

export type TraineeSignupStage = 'auth_account' | 'profile' | 'trainee_profile' | 'trainer_assignment' | 'subscription'

export interface TraineeSignupStep {
  stage: TraineeSignupStage
  run: () => Promise<{ error: unknown | null; data?: unknown }>
  validateData?: (data: unknown) => boolean
}

export type TraineeSignupSetupResult =
  | { completed: true }
  | { completed: false; failedStage: TraineeSignupStage }

/**
 * Runs post-auth signup writes sequentially. This is deliberately not transactional:
 * the caller must report partial setup and leave recovery to an explicit follow-up.
 */
export async function runTraineeSignupSetup(steps: TraineeSignupStep[]): Promise<TraineeSignupSetupResult> {
  for (const step of steps) {
    try {
      const result = await step.run()
      if (result.error) return { completed: false, failedStage: step.stage }
      if (step.validateData && !step.validateData(result.data)) {
        return { completed: false, failedStage: step.stage }
      }
    } catch {
      return { completed: false, failedStage: step.stage }
    }
  }

  return { completed: true }
}

export function isValidAssignmentId(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}
export function isUncertainAuthSignupError(error: unknown): boolean {
  return isAuthRetryableFetchError(error)
}
