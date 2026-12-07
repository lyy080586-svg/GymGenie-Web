export type AccountStatusOutcome =
  | 'succeeded'
  | 'rejected'
  | 'reconciliation_required'
  | 'unknown'

export interface AccountStatusResult {
  outcome: AccountStatusOutcome
  message: string
  operationToken?: string
  statusVersion?: number
  category?: 'authentication' | 'authorization' | 'validation' | 'conflict' | 'server' | 'network'
}

type FunctionPayload = {
  success?: unknown
  error?: unknown
  reconciliation_required?: unknown
  reconciliation_required_unverified?: unknown
  operation_token?: unknown
  status_version?: unknown
}

type FunctionErrorLike = {
  message?: string
  context?: unknown
}

async function readErrorPayload(error: unknown): Promise<FunctionPayload | null> {
  const context = (error as FunctionErrorLike | null)?.context
  if (!(context instanceof Response)) return null
  try {
    return (await context.clone().json()) as FunctionPayload
  } catch {
    return null
  }
}

function resultFromPayload(payload: FunctionPayload): AccountStatusResult | null {
  const operationToken = typeof payload.operation_token === 'string' ? payload.operation_token : undefined
  const statusVersion = typeof payload.status_version === 'number' ? payload.status_version : undefined

  if (payload.reconciliation_required === true || payload.reconciliation_required_unverified === true) {
    return {
      outcome: 'reconciliation_required',
      message: 'The account status needs administrator reconciliation before another change.',
      operationToken,
      statusVersion,
      category: 'server',
    }
  }

  if (payload.success === true) {
    return {
      outcome: 'succeeded',
      message: 'The server confirmed the account status change.',
      operationToken,
      statusVersion,
    }
  }

  return null
}

function categoryForStatus(status: number): AccountStatusResult['category'] {
  if (status === 401) return 'authentication'
  if (status === 403) return 'authorization'
  if (status === 400 || status === 422) return 'validation'
  if (status === 409 || status === 423) return 'conflict'
  if (status >= 500) return 'server'
  return undefined
}

export async function invokeAccountStatus(
  invoke: (body: { profile_id: string; is_active: boolean }) => Promise<{
    data: FunctionPayload | null
    error: unknown
    /** True only when the transport/SDK confirms an HTTP 2xx response. */
    httpOk?: boolean
  }>,
  profileId: string,
  isActive: boolean
): Promise<AccountStatusResult> {
  try {
    // Exactly one mutation request. The current Edge Function contract does not accept
    // a client idempotency token, so ambiguous results must never trigger a second write.
    const { data, error, httpOk } = await invoke({ profile_id: profileId, is_active: isActive })

    if (data && httpOk === true && !error) {
      if (data.success === true) {
        const confirmed = resultFromPayload(data)
        if (confirmed) return confirmed
      }
      return {
        outcome: 'unknown',
        message: 'The server response did not confirm the account status. Check the account before taking further action.',
      }
    }

    const payload = await readErrorPayload(error)
    if (payload) {
      // Reconciliation is a failure state that must remain visible even on HTTP 5xx.
      if (payload.reconciliation_required === true || payload.reconciliation_required_unverified === true) {
        const transitionResult = resultFromPayload(payload)
        if (transitionResult) return transitionResult
      }
    }

    const status = (error as { context?: Response } | null)?.context?.status
    const category = typeof status === 'number' ? categoryForStatus(status) : 'network'
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return {
        outcome: 'rejected',
        category,
        message: status === 401
          ? 'Your session has expired. Sign in again before changing account status.'
          : status === 403
          ? 'You are not authorized to change this account status.'
          : status === 409 || status === 423
          ? 'This account has a conflicting or unresolved status operation.'
          : 'The account status request was rejected. Review the account and request details.',
      }
    }

    if (!error && data?.success === true && httpOk !== true) {
      return {
        outcome: 'unknown',
        category: 'network',
        message: 'The HTTP result could not be confirmed. Check the account before taking further action.',
      }
    }

    return {
      outcome: 'unknown',
      category,
      message: 'The result could not be confirmed. Do not submit another status change until the account has been checked.',
    }
  } catch {
    return {
      outcome: 'unknown',
      category: 'network',
      message: 'The connection ended before the result could be confirmed. Do not submit another status change until the account has been checked.',
    }
  }
}
