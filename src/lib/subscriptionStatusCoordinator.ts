import type { AccountStatusResult } from './accountStatusRequest'

export type SubscriptionUpdateOutcome =
  | 'updated'
  | 'zero_rows'
  | 'multiple_rows'
  | 'rejected'
  | 'authentication'
  | 'authorization'
  | 'validation'
  | 'network'
  | 'timeout'
  | 'unknown'

export interface SubscriptionTransitionResult {
  error: string | null
  historyError: string | null
  subscriptionOutcome?: SubscriptionUpdateOutcome
  accountStatus?: AccountStatusResult
}

/** Verify the representation returned by PostgREST, never treating null as success. */
export function classifyUpdatedSubscriptionRows(
  rows: Array<{ id?: unknown }> | null,
  expectedSubscriptionId: string
): SubscriptionUpdateOutcome {
  if (!Array.isArray(rows)) return 'unknown'
  if (rows.length === 0) return 'zero_rows'
  if (rows.length > 1) return 'multiple_rows'
  return rows[0]?.id === expectedSubscriptionId ? 'updated' : 'unknown'
}

export function classifySubscriptionUpdateError(error: unknown): SubscriptionUpdateOutcome {
  if (!error || typeof error !== 'object') return 'unknown'

  const detail = error as { name?: unknown; message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown }
  const name = typeof detail.name === 'string' ? detail.name : ''
  const message = typeof detail.message === 'string' ? detail.message.toLowerCase() : ''
  const code = typeof detail.code === 'string' ? detail.code : ''
  const status = typeof detail.status === 'number'
    ? detail.status
    : typeof detail.statusCode === 'number'
    ? detail.statusCode
    : undefined

  if (name === 'TimeoutError' || name === 'AbortError' || message.includes('timeout') || message.includes('timed out')) return 'timeout'
  if (status === 401 || code === 'PGRST301') return 'authentication'
  if (status === 403 || code === '42501' || code === 'PGRST302') return 'authorization'
  if (status === 400 || status === 422 || /^22|^23/.test(code)) return 'validation'
  if (status !== undefined && status >= 500) return 'unknown'
  if (code) return 'rejected'
  if (name === 'TypeError' || message.includes('fetch')) return 'network'
  return 'unknown'
}

/** Run non-status follow-up work only after one expected row was confirmed updated. */
export async function runHistoryForConfirmedSubscriptionUpdate(
  outcome: SubscriptionUpdateOutcome,
  saveHistory: () => Promise<unknown>
): Promise<boolean> {
  if (outcome !== 'updated') return false
  await saveHistory()
  return true
}

export async function coordinateSubscriptionStatusChange(
  updateSubscription: () => Promise<{ outcome: SubscriptionUpdateOutcome; error?: string | null }>,
  saveHistory: () => Promise<{ error: string | null }>,
  requestAccountStatus: () => Promise<AccountStatusResult>
): Promise<SubscriptionTransitionResult> {
  let subscriptionResult: { outcome: SubscriptionUpdateOutcome; error?: string | null }
  try {
    subscriptionResult = await updateSubscription()
  } catch (error) {
    const outcome = classifySubscriptionUpdateError(error)
    return {
      error: 'The subscription update result could not be confirmed.',
      historyError: null,
      subscriptionOutcome: outcome,
    }
  }

  if (subscriptionResult.outcome !== 'updated') {
    return {
      error: subscriptionResult.error || 'The subscription was not confirmed as updated.',
      historyError: null,
      subscriptionOutcome: subscriptionResult.outcome,
    }
  }

  let historyError: string | null
  try {
    historyError = (await saveHistory()).error
  } catch {
    historyError = 'The subscription history write result could not be confirmed.'
  }

  let accountStatus: AccountStatusResult
  try {
    accountStatus = await requestAccountStatus()
  } catch {
    accountStatus = {
      outcome: 'unknown',
      category: 'network',
      message: 'The account status result could not be confirmed.',
    }
  }

  return {
    error: null,
    historyError,
    subscriptionOutcome: 'updated',
    accountStatus,
  }
}
