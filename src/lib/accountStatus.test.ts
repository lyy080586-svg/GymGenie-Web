import test from 'node:test'
import assert from 'node:assert'

interface GymGenieBanMetadata {
  managed_by: 'gymgenie_app'
  operation_token: string
  status_version: number
  deactivated_at: string
  deactivated_by: string
  applied_banned_until: string
  original_banned_until: string | null
  external_ban_present: boolean
}

interface AuthUserSnapshot {
  id: string
  banned_until: string | null
  app_metadata: Record<string, unknown>
}

// Logic under test: State Classifier
function classifyLiveState(params: {
  baselineBannedUntil: string | null
  baselineGymGenieBan: GymGenieBanMetadata | undefined
  currentOperationToken: string
  liveUser: AuthUserSnapshot | null
  inspectionError?: string | null
}): 'SUCCESS' | 'FAILURE' | 'UNKNOWN' {
  if (params.inspectionError || !params.liveUser) {
    return 'UNKNOWN'
  }

  const liveBannedUntil = params.liveUser.banned_until
  const liveMeta = params.liveUser.app_metadata?.gymgenie_ban as GymGenieBanMetadata | undefined

  const isConfirmedSuccess = Boolean(
    liveBannedUntil &&
    new Date(liveBannedUntil) > new Date() &&
    liveMeta?.operation_token === params.currentOperationToken
  )

  if (isConfirmedSuccess) {
    return 'SUCCESS'
  }

  const isProvenFailure = Boolean(
    liveBannedUntil === params.baselineBannedUntil &&
    liveMeta?.operation_token !== params.currentOperationToken &&
    JSON.stringify(liveMeta) === JSON.stringify(params.baselineGymGenieBan)
  )

  if (isProvenFailure) {
    return 'FAILURE'
  }

  return 'UNKNOWN'
}

// Logic under test: Concurrency Token Guard
function isOperationSuperseded(currentDbToken: string, requestToken: string): boolean {
  return currentDbToken !== requestToken
}

// Logic under test: Independent Admin Ban Modification Detector
function shouldPreserveAuthBanOnActivation(params: {
  liveBannedUntil: string | null
  existingGymGenieBan: GymGenieBanMetadata | undefined
}): { preserve: boolean; reason: string | null } {
  const isBanned = Boolean(params.liveBannedUntil && new Date(params.liveBannedUntil) > new Date())
  if (!isBanned) {
    return { preserve: false, reason: null }
  }

  if (!params.existingGymGenieBan) {
    return { preserve: true, reason: 'Unmanaged administrative Auth ban detected.' }
  }

  const hadExternalBan = params.existingGymGenieBan.external_ban_present === true
  const origUntil = params.existingGymGenieBan.original_banned_until
  if (hadExternalBan && origUntil && new Date(origUntil) > new Date()) {
    return { preserve: true, reason: `External ban active until ${origUntil}.` }
  }

  if (
    params.existingGymGenieBan.applied_banned_until &&
    params.liveBannedUntil !== params.existingGymGenieBan.applied_banned_until
  ) {
    return { preserve: true, reason: 'Independent administrative Auth ban modification detected.' }
  }

  return { preserve: false, reason: null }
}

test('Reconciliation: Ban applied but metadata update failed -> UNKNOWN (critical desync)', () => {
  const baseline = {
    baselineBannedUntil: null,
    baselineGymGenieBan: undefined,
    currentOperationToken: 'token-op-1',
  }

  // Live user has a ban timestamp, but metadata was never updated (still undefined)
  const liveUser: AuthUserSnapshot = {
    id: 'user-1',
    banned_until: '2126-01-01T00:00:00Z',
    app_metadata: {},
  }

  const result = classifyLiveState({
    ...baseline,
    liveUser,
  })

  assert.strictEqual(result, 'UNKNOWN')
})

test('Reconciliation: Metadata changed but ban did not apply -> UNKNOWN (critical desync)', () => {
  const baseline = {
    baselineBannedUntil: null,
    baselineGymGenieBan: undefined,
    currentOperationToken: 'token-op-1',
  }

  // Live user has metadata matching the op, but banned_until remained null
  const liveUser: AuthUserSnapshot = {
    id: 'user-1',
    banned_until: null,
    app_metadata: {
      gymgenie_ban: {
        operation_token: 'token-op-1',
        managed_by: 'gymgenie_app',
      },
    },
  }

  const result = classifyLiveState({
    ...baseline,
    liveUser,
  })

  assert.strictEqual(result, 'UNKNOWN')
})

test('Reconciliation: Auth state differs from both original and requested states -> UNKNOWN', () => {
  const baseline = {
    baselineBannedUntil: null,
    baselineGymGenieBan: undefined,
    currentOperationToken: 'token-op-1',
  }

  // Live user was modified by a completely unrelated operation or admin
  const liveUser: AuthUserSnapshot = {
    id: 'user-1',
    banned_until: '2026-12-01T00:00:00Z', // Different date
    app_metadata: {
      gymgenie_ban: {
        operation_token: 'token-unrelated-99',
      },
    },
  }

  const result = classifyLiveState({
    ...baseline,
    liveUser,
  })

  assert.strictEqual(result, 'UNKNOWN')
})

test('Reconciliation: Inspection returns error object -> UNKNOWN', () => {
  const result = classifyLiveState({
    baselineBannedUntil: null,
    baselineGymGenieBan: undefined,
    currentOperationToken: 'token-op-1',
    liveUser: null,
    inspectionError: 'HTTP 500 Network Timeout to GoTrue',
  })

  assert.strictEqual(result, 'UNKNOWN')
})

test('Reconciliation: Proven FAILURE restores baseline cleanly -> FAILURE', () => {
  const baseline = {
    baselineBannedUntil: null,
    baselineGymGenieBan: undefined,
    currentOperationToken: 'token-op-1',
  }

  // Live user is completely unchanged from baseline
  const liveUser: AuthUserSnapshot = {
    id: 'user-1',
    banned_until: null,
    app_metadata: {},
  }

  const result = classifyLiveState({
    ...baseline,
    liveUser,
  })

  assert.strictEqual(result, 'FAILURE')
})

test('Reconciliation: Fully confirmed state -> SUCCESS', () => {
  const baseline = {
    baselineBannedUntil: null,
    baselineGymGenieBan: undefined,
    currentOperationToken: 'token-op-1',
  }

  const liveUser: AuthUserSnapshot = {
    id: 'user-1',
    banned_until: '2126-01-01T00:00:00Z',
    app_metadata: {
      gymgenie_ban: {
        operation_token: 'token-op-1',
        managed_by: 'gymgenie_app',
      },
    },
  }

  const result = classifyLiveState({
    ...baseline,
    liveUser,
  })

  assert.strictEqual(result, 'SUCCESS')
})

test('Concurrency: Stale request detects superseded token and halts', () => {
  const requestA_Token = 'token-req-A'
  const currentDbToken = 'token-req-B' // Request B won the database transition lock

  const isSuperseded = isOperationSuperseded(currentDbToken, requestA_Token)
  assert.strictEqual(isSuperseded, true)
})

test('Provenance: Detects independent admin ban modification even with metadata present', () => {
  const liveUser: AuthUserSnapshot = {
    id: 'user-1',
    banned_until: '2027-06-01T00:00:00Z', // Modified by admin in dashboard
    app_metadata: {
      gymgenie_ban: {
        managed_by: 'gymgenie_app',
        operation_token: 'token-1',
        status_version: 2,
        deactivated_at: '2026-11-01T00:00:00Z',
        deactivated_by: 'owner-1',
        applied_banned_until: '2126-11-01T00:00:00Z', // Original 100yr timestamp
        original_banned_until: null,
        external_ban_present: false,
      },
    },
  }

  const decision = shouldPreserveAuthBanOnActivation({
    liveBannedUntil: liveUser.banned_until,
    existingGymGenieBan: liveUser.app_metadata.gymgenie_ban as unknown as GymGenieBanMetadata,
  })

  assert.strictEqual(decision.preserve, true)
  assert.match(decision.reason!, /Independent administrative Auth ban modification detected/)
})

