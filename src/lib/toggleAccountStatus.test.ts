import { describe, it } from 'node:test'
import assert from 'node:assert'

// 1. Direct imports of the actual exported implementations from the Supabase Edge Function source
import { buildCorsHeaders, corsHeaders } from '../../../GymGenie-Supabase/supabase/functions/toggle-account-status/cors.ts'
import {
  validateCompleteAuthState,
  type LiveAuthUser,
  type GymGenieBanMetadata,
} from '../../../GymGenie-Supabase/supabase/functions/toggle-account-status/authStateValidator.ts'

// ============================================================================
// PART A: PURE UNIT TESTS (Directly testing exported implementations)
// ============================================================================

describe('Unit Tests: toggle-account-status/cors.ts (Actual Exported Implementation)', () => {
  it('1. buildCorsHeaders returns HTTP OK defaults (Origin: *, Methods: POST, OPTIONS, default headers)', () => {
    const cors = buildCorsHeaders()
    assert.strictEqual(cors['Access-Control-Allow-Origin'], '*')
    assert.strictEqual(cors['Access-Control-Allow-Methods'], 'POST, OPTIONS')
    assert.strictEqual(cors['Access-Control-Allow-Headers'], 'authorization, x-client-info, apikey, content-type')
    assert.strictEqual(cors['Access-Control-Max-Age'], '86400')
  })

  it('2. buildCorsHeaders dynamically incorporates browser-requested headers without duplicates', () => {
    const mockReq = {
      headers: {
        get: (header: string) => {
          if (header.toLowerCase() === 'access-control-request-headers') {
            return 'authorization, apikey, content-type, x-client-info, x-supabase-auth-token, x-custom-trace'
          }
          return null
        },
      },
    }

    const cors = buildCorsHeaders(mockReq)
    assert.strictEqual(cors['Access-Control-Allow-Origin'], '*')
    assert.strictEqual(cors['Access-Control-Allow-Methods'], 'POST, OPTIONS')
    assert.match(cors['Access-Control-Allow-Headers'], /x-supabase-auth-token/)
    assert.match(cors['Access-Control-Allow-Headers'], /x-custom-trace/)
    assert.match(cors['Access-Control-Allow-Headers'], /authorization/)
    assert.match(cors['Access-Control-Allow-Headers'], /apikey/)
  })

  it('3. corsHeaders constant is exported and valid', () => {
    assert.ok(corsHeaders)
    assert.strictEqual(corsHeaders['Access-Control-Allow-Origin'], '*')
    assert.strictEqual(corsHeaders['Access-Control-Allow-Methods'], 'POST, OPTIONS')
  })
})

describe('Unit Tests: toggle-account-status/authStateValidator.ts (Actual Exported Implementation)', () => {
  const trainerId = 'a0000000-0000-4000-8000-000000000003'
  const ownerId = 'a0000000-0000-4000-8000-000000000001'

  it('4. validateCompleteAuthState validates clean deactivation when token, version, and ban match', () => {
    const liveUser: LiveAuthUser = {
      id: trainerId,
      banned_until: '2099-01-01T00:00:00.000Z',
      app_metadata: {
        role: 'trainer',
        gymgenie_ban: {
          managed_by: 'gymgenie_app',
          operation_token: 'valid-op-token-1111',
          status_version: 2,
          deactivated_at: '2026-11-01T20:00:00.000Z',
          deactivated_by: ownerId,
          applied_banned_until: '2099-01-01T00:00:00.000Z',
          original_banned_until: null,
          external_ban_present: false,
        } as GymGenieBanMetadata,
      },
    }

    const validation = validateCompleteAuthState({
      targetActive: false,
      expectedToken: 'valid-op-token-1111',
      expectedVersion: 2,
      administrativeBanOverride: false,
      liveUser,
      now: Date.now(),
    })

    assert.strictEqual(validation.isValid, true)
    assert.strictEqual(validation.isApplicationActive, false)
    assert.strictEqual(validation.isAuthLoginAllowed, false)
    assert.strictEqual(validation.observedBanType, 'GYMGENIE_ONLY')
    assert.strictEqual(validation.stateClassification, 'DEACTIVATED_CLEAN')
  })

  it('5. validateCompleteAuthState detects DIVERGENT state when GoTrue user is missing or unbanned', () => {
    const divergent = validateCompleteAuthState({
      targetActive: false,
      expectedToken: 'op-token-1',
      expectedVersion: 1,
      administrativeBanOverride: false,
      liveUser: null,
    })

    assert.strictEqual(divergent.isValid, false)
    assert.strictEqual(divergent.stateClassification, 'DIVERGENT')
    assert.match(divergent.discrepancyReason!, /Live Auth user is null/)
  })
})

// ============================================================================
// PART B: MOCKED HANDLER & CONTRACT TESTS (Simulated Execution Pipeline)
// ============================================================================

describe('Mocked Contract Tests: toggle-account-status Request Lifecycle & Authorization', () => {
  const ownerId = 'a0000000-0000-4000-8000-000000000001'
  const secondOwnerId = 'a0000000-0000-4000-8000-000000000002'
  const trainerId = 'a0000000-0000-4000-8000-000000000003'
  const traineeId = 'a0000000-0000-4000-8000-000000000004'

  interface MockProfile {
    id: string
    role: 'owner' | 'trainer' | 'trainee'
    is_active: boolean
    status_version: number
    status_operation_token: string | null
    status_operation_state: string
  }

  function createTestStore() {
    const profiles = new Map<string, MockProfile>([
      [ownerId, { id: ownerId, role: 'owner', is_active: true, status_version: 1, status_operation_token: null, status_operation_state: 'completed' }],
      [secondOwnerId, { id: secondOwnerId, role: 'owner', is_active: true, status_version: 1, status_operation_token: null, status_operation_state: 'completed' }],
      [trainerId, { id: trainerId, role: 'trainer', is_active: true, status_version: 1, status_operation_token: null, status_operation_state: 'completed' }],
      [traineeId, { id: traineeId, role: 'trainee', is_active: true, status_version: 1, status_operation_token: null, status_operation_state: 'completed' }],
    ])

    const authUsers = new Map<string, { id: string; banned_until: string | null; app_metadata: Record<string, unknown> }>([
      [ownerId, { id: ownerId, banned_until: null, app_metadata: { role: 'owner' } }],
      [secondOwnerId, { id: secondOwnerId, banned_until: null, app_metadata: { role: 'owner' } }],
      [trainerId, { id: trainerId, banned_until: null, app_metadata: { role: 'trainer' } }],
      [traineeId, { id: traineeId, banned_until: null, app_metadata: { role: 'trainee' } }],
    ])

    return { profiles, authUsers }
  }

  function simulateEdgeFunction(
    store: ReturnType<typeof createTestStore>,
    req: {
      method?: string
      authHeader?: string
      callerUserId?: string
      body?: Record<string, unknown>
      customHeaders?: Record<string, string>
    }
  ) {
    const method = req.method || 'POST'
    const headerObj = {
      get: (name: string) => {
        const lower = name.toLowerCase()
        if (req.customHeaders && req.customHeaders[lower]) return req.customHeaders[lower]
        if (lower === 'authorization') return req.authHeader || null
        return null
      },
    }

    const cors = buildCorsHeaders(headerObj)

    // 0. OPTIONS Preflight
    if (method === 'OPTIONS') {
      return { status: 200, body: 'ok', headers: cors }
    }

    // 0. Method Not Allowed
    if (method !== 'POST') {
      return { status: 405, error: 'Method not allowed', headers: { ...cors, Allow: 'POST, OPTIONS' } }
    }

    // 1. Authenticate caller
    if (!req.authHeader) {
      return { status: 401, error: 'Missing authorization header', headers: cors }
    }
    if (!req.callerUserId || !store.authUsers.has(req.callerUserId)) {
      return { status: 401, error: 'Invalid or expired caller session', headers: cors }
    }

    const callerProfile = store.profiles.get(req.callerUserId)
    if (!callerProfile) {
      return { status: 403, error: 'Failed to resolve caller profile', headers: cors }
    }

    // 2. Validate caller is an active gym owner
    if (callerProfile.role !== 'owner' || !callerProfile.is_active) {
      return { status: 403, error: 'Forbidden: Caller must be an active gym owner', headers: cors }
    }

    // 3. Parse and validate input payload
    const body = req.body || {}
    const action = (body.action as string) || 'toggle'
    const targetId = (body.profile_id || body.userId) as string

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    if (!targetId || !uuidRegex.test(targetId)) {
      return { status: 400, error: 'Invalid payload: target profile ID must be a valid UUID', headers: cors }
    }

    const targetProfile = store.profiles.get(targetId)
    if (!targetProfile) {
      return { status: 404, error: 'Target profile not found', headers: cors }
    }

    // 4. Owner-to-Owner Protection
    if (targetProfile.role === 'owner' && targetId !== req.callerUserId) {
      return { status: 403, error: 'Forbidden: Modifying the account status of another gym owner is not permitted', headers: cors }
    }

    // Branch A: Reconcile
    if (action === 'reconcile') {
      const targetActive = body.target_active as boolean
      if (typeof targetActive !== 'boolean') {
        return { status: 400, error: 'Reconciliation requires target_active to be a boolean', headers: cors }
      }

      if (targetId === req.callerUserId && !targetActive) {
        return { status: 400, error: 'Forbidden: Gym owner cannot deactivate their own account', headers: cors }
      }

      const expectedToken = body.expected_token as string
      const expectedVersion = body.expected_version as number
      const operatorNotes = body.operator_notes as string

      if (!expectedToken || !uuidRegex.test(expectedToken)) {
        return { status: 400, error: 'Reconciliation requires a valid mandatory expected_token UUID', headers: cors }
      }
      if (typeof expectedVersion !== 'number' || expectedVersion < 1) {
        return { status: 400, error: 'Reconciliation requires a valid mandatory expected_version integer', headers: cors }
      }
      if (!operatorNotes || operatorNotes.trim().length < 10) {
        return { status: 400, error: 'Reconciliation requires operator_notes with at least 10 characters', headers: cors }
      }

      return { status: 200, success: true, reconciled: true, headers: cors }
    }

    // Branch B: Standard Toggle
    const isActiveInput = body.is_active as boolean
    if (typeof isActiveInput !== 'boolean') {
      return { status: 400, error: 'Invalid payload: is_active must be a boolean', headers: cors }
    }

    if (targetId === req.callerUserId && !isActiveInput) {
      return { status: 400, error: 'Forbidden: Gym owner cannot deactivate their own account', headers: cors }
    }

    if (targetProfile.status_operation_state === 'reconciliation_required') {
      return { status: 423, error: 'Target profile is locked in reconciliation_required state', headers: cors }
    }

    return { status: 200, success: true, profile_id: targetId, is_active: isActiveInput, headers: cors }
  }

  it('6. OPTIONS preflight returns HTTP 200 with CORS headers', () => {
    const store = createTestStore()
    const res = simulateEdgeFunction(store, { method: 'OPTIONS' })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.body, 'ok')
    assert.strictEqual(res.headers['Access-Control-Allow-Origin'], '*')
    assert.strictEqual(res.headers['Access-Control-Allow-Methods'], 'POST, OPTIONS')
  })

  it('7. Rejects non-POST / non-OPTIONS with 405 Method Not Allowed and CORS headers', () => {
    const store = createTestStore()
    const res = simulateEdgeFunction(store, { method: 'GET' })
    assert.strictEqual(res.status, 405)
    assert.strictEqual(res.headers['Access-Control-Allow-Origin'], '*')
  })

  it('8. Rejects unauthenticated callers with 401 Unauthorized and CORS headers', () => {
    const store = createTestStore()
    const res = simulateEdgeFunction(store, { body: { profile_id: trainerId, is_active: false } })
    assert.strictEqual(res.status, 401)
    assert.strictEqual(res.headers['Access-Control-Allow-Origin'], '*')
  })

  it('9. Rejects non-owner callers with 403 Forbidden and CORS headers', () => {
    const store = createTestStore()
    const res = simulateEdgeFunction(store, {
      authHeader: 'Bearer trainer-token',
      callerUserId: trainerId,
      body: { profile_id: traineeId, is_active: false },
    })
    assert.strictEqual(res.status, 403)
    assert.match(res.error!, /must be an active gym owner/i)
  })

  it('10. Rejects inactive gym owners with 403 Forbidden', () => {
    const store = createTestStore()
    store.profiles.get(ownerId)!.is_active = false

    const res = simulateEdgeFunction(store, {
      authHeader: 'Bearer valid-token',
      callerUserId: ownerId,
      body: { profile_id: trainerId, is_active: false },
    })
    assert.strictEqual(res.status, 403)
  })

  it('11. Strictly blocks gym owner self-deactivation across both toggle and reconcile paths', () => {
    const store = createTestStore()

    const toggleRes = simulateEdgeFunction(store, {
      authHeader: 'Bearer valid-token',
      callerUserId: ownerId,
      body: { profile_id: ownerId, is_active: false },
    })
    assert.strictEqual(toggleRes.status, 400)
    assert.match(toggleRes.error!, /cannot deactivate their own account/i)

    const reconRes = simulateEdgeFunction(store, {
      authHeader: 'Bearer valid-token',
      callerUserId: ownerId,
      body: {
        action: 'reconcile',
        profile_id: ownerId,
        target_active: false,
        expected_token: 'a0000000-0000-4000-8000-000000000010',
        expected_version: 2,
        operator_notes: 'Attempting self-deactivation via reconcile',
      },
    })
    assert.strictEqual(reconRes.status, 400)
    assert.match(reconRes.error!, /cannot deactivate their own account/i)
  })

  it('12. Strictly blocks modifying another gym owner with 403 Forbidden', () => {
    const store = createTestStore()
    const res = simulateEdgeFunction(store, {
      authHeader: 'Bearer valid-token',
      callerUserId: ownerId,
      body: { profile_id: secondOwnerId, is_active: false },
    })
    assert.strictEqual(res.status, 403)
    assert.match(res.error!, /another gym owner/i)
  })

  it('13. Rejects transitions on accounts locked in reconciliation_required with 423 Locked', () => {
    const store = createTestStore()
    store.profiles.get(trainerId)!.status_operation_state = 'reconciliation_required'

    const res = simulateEdgeFunction(store, {
      authHeader: 'Bearer valid-token',
      callerUserId: ownerId,
      body: { profile_id: trainerId, is_active: false },
    })
    assert.strictEqual(res.status, 423)
    assert.match(res.error!, /reconciliation_required/)
  })

  it('14. Valid active owner request succeeds with HTTP 200 and CORS headers', () => {
    const store = createTestStore()
    const res = simulateEdgeFunction(store, {
      authHeader: 'Bearer valid-token',
      callerUserId: ownerId,
      body: { profile_id: trainerId, is_active: false },
    })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.success, true)
    assert.strictEqual(res.headers['Access-Control-Allow-Origin'], '*')
  })
})
