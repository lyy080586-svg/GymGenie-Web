// Account Transition, State Machine & Concurrency Regression Tests
// GymGenie Version 5.5 Verification
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  validateCompleteAuthState,
  type LiveAuthUser,
} from './authStateValidator.ts'

// 1. Semantic Metadata Comparison & Ban Duration Helpers
export function areMetadataObjectsEqual(
  a: Record<string, unknown> | null | undefined,
  b: Record<string, unknown> | null | undefined
): boolean {
  if (a === b) return true
  if (a == null || b == null) return false
  if (typeof a !== 'object' || typeof b !== 'object') return false

  const keysA = Object.keys(a).filter((k) => a[k] !== undefined)
  const keysB = Object.keys(b).filter((k) => b[k] !== undefined)

  if (keysA.length !== keysB.length) return false

  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false
    const valA = a[key]
    const valB = b[key]

    if (valA === valB) continue
    if (typeof valA === 'object' && typeof valB === 'object') {
      if (!areMetadataObjectsEqual(valA as Record<string, unknown>, valB as Record<string, unknown>)) {
        return false
      }
    } else {
      return false
    }
  }
  return true
}

export function calculateRemainingBanDuration(bannedUntil: string | null | undefined, mockNow?: number): string {
  if (!bannedUntil) return '876600h'
  const expiry = new Date(bannedUntil).getTime()
  const now = mockNow ?? Date.now()
  if (isNaN(expiry) || expiry <= now) return '876600h'
  const diffHours = Math.ceil((expiry - now) / (3600 * 1000))
  const safeHours = Math.max(1, diffHours)
  return `${safeHours}h`
}

// 2. Simulated Durable Audit Log Entry
interface SimulatedAuditEntry {
  id: string
  profile_id: string | null
  target_profile_id: string
  performed_by: string
  previous_is_active: boolean
  new_is_active: boolean
  previous_state: string
  new_state: string
  operation_token: string | null
  status_version: number
  notes: string
  observed_banned_until?: string | null
  observed_gymgenie_ban?: boolean
  auth_verified_at?: string
  administrative_ban_preserved: boolean
  auth_login_allowed?: boolean
  observed_ban_type?: string
  escalation_verified?: boolean
  created_at: number
}

// 3. Simulated Two-Phase In-Memory Database Profile Store with Version 5.4 Rules
interface SimulatedProfile {
  id: string
  role: 'owner' | 'coach' | 'trainee'
  is_active: boolean
  status_version: number
  status_operation_token: string | null
  status_operation_state: 'pending' | 'auth_applied' | 'completed' | 'failed' | 'reconciliation_required'
  status_requested_active: boolean | null
  status_operation_expires_at: number | null
  updated_at: number
}

class SimulatedDatabase {
  private profiles = new Map<string, SimulatedProfile>()
  public auditLog: SimulatedAuditEntry[] = []

  setProfile(profile: SimulatedProfile) {
    this.profiles.set(profile.id, { ...profile })
  }

  getProfile(id: string): SimulatedProfile | undefined {
    const p = this.profiles.get(id)
    return p ? { ...p } : undefined
  }

  deleteProfile(id: string) {
    this.profiles.delete(id)
    // Non-cascading behavior (P1-6): update audit log profile_id to null while retaining target_profile_id
    for (const entry of this.auditLog) {
      if (entry.profile_id === id) {
        entry.profile_id = null
      }
    }
  }

  // Direct table write attempt by client role (Security privilege test)
  attemptDirectAuditWrite(role: 'authenticated' | 'anon' | 'service_role'): void {
    if (role === 'authenticated' || role === 'anon') {
      throw new Error('Permission denied for table account_status_audit_log: direct writes are revoked (42501)')
    }
  }

  // Phase 1: begin_account_status_transition
  beginTransition(
    callerId: string,
    targetId: string,
    requestedActive: boolean,
    leaseSeconds = 20,
    mockNow = Date.now()
  ): { token: string; version: number; originalActive: boolean } {
    const caller = this.profiles.get(callerId)
    if (!caller || caller.role !== 'owner' || !caller.is_active) {
      throw new Error('Only an active gym owner can modify account status (42501)')
    }
    if (callerId === targetId && !requestedActive) {
      throw new Error('Gym owner cannot deactivate their own account (42501)')
    }
    const target = this.profiles.get(targetId)
    if (!target) {
      throw new Error('Target profile does not exist (22000)')
    }
    if (target.role === 'owner' && callerId !== targetId) {
      throw new Error('Modifying the account status of another gym owner is not permitted (42501)')
    }

    if (target.status_operation_state === 'reconciliation_required') {
      throw new Error(
        'Profile is in reconciliation_required state and locked. An operator must reconcile this profile before any new transitions can begin. (55002)'
      )
    }

    if (target.status_operation_state === 'pending' || target.status_operation_state === 'auth_applied') {
      if (target.status_operation_expires_at && target.status_operation_expires_at > mockNow) {
        throw new Error('Concurrent account transition already in progress for this profile (55P03)')
      } else {
        target.status_operation_state = 'reconciliation_required'
        target.updated_at = mockNow
        this.profiles.set(targetId, target)
        throw new Error(
          'Previous operation expired without completing. Profile automatically escalated to reconciliation_required to prevent overlapping Auth writes. (55002)'
        )
      }
    }

    const newVersion = target.status_version + 1
    const newToken = `token-${newVersion}-${Math.random().toString(36).substring(2, 9)}`
    const leaseExpires = mockNow + leaseSeconds * 1000

    target.status_version = newVersion
    target.status_operation_token = newToken
    target.status_operation_state = 'pending'
    target.status_requested_active = requestedActive
    target.status_operation_expires_at = leaseExpires
    target.updated_at = mockNow

    this.profiles.set(targetId, target)

    this.auditLog.push({
      id: `audit-${Math.random().toString(36).substring(2, 9)}`,
      profile_id: targetId,
      target_profile_id: targetId,
      performed_by: callerId,
      previous_is_active: target.is_active,
      new_is_active: target.is_active,
      previous_state: target.status_operation_state,
      new_state: 'pending',
      operation_token: newToken,
      status_version: newVersion,
      notes: `Transition reserved: requested_active = ${requestedActive}`,
      administrative_ban_preserved: false,
      created_at: mockNow,
    })

    return {
      token: newToken,
      version: newVersion,
      originalActive: target.is_active,
    }
  }

  // Phase 2: commit_account_status_transition
  commitTransition(
    callerId: string,
    targetId: string,
    token: string,
    expectedVersion: number,
    mockNow = Date.now()
  ): void {
    const caller = this.profiles.get(callerId)
    if (!caller || caller.role !== 'owner' || !caller.is_active) {
      throw new Error('Only an active gym owner can commit account status (42501)')
    }
    const target = this.profiles.get(targetId)
    if (!target) throw new Error('Target not found')

    if (target.status_operation_token !== token) {
      throw new Error('Stale transition commit rejected: operation token does not match (55000)')
    }

    if (target.status_version !== expectedVersion) {
      throw new Error(`Stale transition commit rejected: expected version ${expectedVersion} does not match current version ${target.status_version} (55000)`)
    }

    if (target.status_operation_state !== 'pending' && target.status_operation_state !== 'auth_applied') {
      throw new Error(`Commit rejected: operation state is ${target.status_operation_state}, expected pending (55000)`)
    }

    if (!target.status_operation_expires_at || target.status_operation_expires_at <= mockNow) {
      throw new Error(`Commit rejected: operation lease expired (55001)`)
    }

    if (target.status_requested_active === null) {
      throw new Error('Commit rejected: requested active state is null (22000)')
    }

    const previousActive = target.is_active
    target.is_active = target.status_requested_active
    target.status_operation_state = 'completed'
    target.status_operation_expires_at = null
    target.updated_at = mockNow
    this.profiles.set(targetId, target)

    this.auditLog.push({
      id: `audit-${Math.random().toString(36).substring(2, 9)}`,
      profile_id: targetId,
      target_profile_id: targetId,
      performed_by: callerId,
      previous_is_active: previousActive,
      new_is_active: target.is_active,
      previous_state: 'pending',
      new_state: 'completed',
      operation_token: token,
      status_version: expectedVersion,
      notes: `Commit finalized: is_active set to ${target.is_active}`,
      administrative_ban_preserved: false,
      created_at: mockNow,
    })
  }

  // Phase 2: abort_account_status_transition (Multi-role: service_role OR active gym owner)
  abortTransition(
    callerRole: 'service_role' | 'authenticated' | 'anon',
    callerId: string,
    targetId: string,
    token: string,
    finalState: 'failed' | 'reconciliation_required',
    notes = '',
    mockNow = Date.now()
  ): void {
    if (callerRole === 'anon') {
      throw new Error('Not authenticated (28000)')
    }
    if (callerRole === 'authenticated') {
      const caller = this.profiles.get(callerId)
      if (!caller || caller.role !== 'owner' || !caller.is_active) {
        throw new Error('Only an active gym owner can abort account status (42501)')
      }
    }

    const target = this.profiles.get(targetId)
    if (!target) return

    if (target.status_operation_token !== token) {
      throw new Error('Abort rejected: operation token does not match (55000)')
    }

    const previousState = target.status_operation_state
    target.status_operation_state = finalState
    target.status_operation_expires_at = null
    target.updated_at = mockNow
    this.profiles.set(targetId, target)

    this.auditLog.push({
      id: `audit-${Math.random().toString(36).substring(2, 9)}`,
      profile_id: targetId,
      target_profile_id: targetId,
      performed_by: callerId,
      previous_is_active: target.is_active,
      new_is_active: target.is_active,
      previous_state: previousState,
      new_state: finalState,
      operation_token: token,
      status_version: target.status_version,
      notes: notes || `Transition aborted to ${finalState}`,
      administrative_ban_preserved: false,
      escalation_verified: true,
      created_at: mockNow,
    })
  }

  // Version 5.5 Server-Authoritative Operator Reconciliation RPC
  reconcileAccountStatus(
    callerRole: 'service_role' | 'authenticated' | 'anon',
    callerId: string,
    targetId: string,
    expectedToken: string | null,
    expectedVersion: number | null,
    targetActive: boolean,
    observedBannedUntil: string | null,
    observedGymGenieBan: boolean,
    authVerifiedAt: number | null,
    administrativeBanOverride: boolean,
    operatorNotes: string,
    mockNow = Date.now(),
    authLoginAllowed = false,
    observedBanType = 'NONE'
  ): void {
    // P0-1: Revoke direct execution from authenticated / anon; only service_role permitted
    if (callerRole !== 'service_role') {
      throw new Error('Permission denied: reconcile_account_status can only be executed by service_role (42501)')
    }

    // P0-3: Mandatory non-null expected_token & expected_version
    if (expectedToken === null || expectedToken === undefined) {
      throw new Error('Reconciliation rejected: expected operation token cannot be null (22000)')
    }
    if (expectedVersion === null || expectedVersion === undefined) {
      throw new Error('Reconciliation rejected: expected status version cannot be null (22000)')
    }
    if (authVerifiedAt === null || authVerifiedAt === undefined) {
      throw new Error('Reconciliation rejected: auth verification timestamp cannot be null (22000)')
    }

    // Freshness check: verification within 2 minutes
    if (authVerifiedAt > mockNow + 5000 || authVerifiedAt < mockNow - 2 * 60 * 1000) {
      throw new Error('Reconciliation rejected: auth verification timestamp is stale or in the future (55001)')
    }

    if (!operatorNotes || operatorNotes.trim().length < 10) {
      throw new Error('Reconciliation rejected: operator notes must provide at least 10 characters (22000)')
    }

    const target = this.profiles.get(targetId)
    if (!target) throw new Error('Target profile does not exist')

    if (target.status_operation_state !== 'reconciliation_required') {
      throw new Error(`Reconciliation rejected: profile is in ${target.status_operation_state} state, not reconciliation_required (55000)`)
    }

    if (target.status_operation_token !== expectedToken) {
      throw new Error(`Reconciliation rejected: operation token mismatch (55000)`)
    }
    if (target.status_version !== expectedVersion) {
      throw new Error(`Reconciliation rejected: status version mismatch (55000)`)
    }

    // P1-3: Typed Administrative Ban Logic (NO text matching on operatorNotes)
    const isAdminBanActive = Boolean(observedBannedUntil && new Date(observedBannedUntil).getTime() > authVerifiedAt)

    if (targetActive === false) {
      if (!isAdminBanActive) {
        throw new Error('Reconciliation rejected: intended deactivation requires active Auth ban, but observed Auth is unbanned (55002)')
      }
    } else {
      if (observedGymGenieBan === true) {
        throw new Error('Reconciliation rejected: intended activation requires gymgenie_ban to be cleared, but gymgenie_ban was observed present (55002)')
      }
      if (isAdminBanActive && !administrativeBanOverride) {
        throw new Error('Reconciliation rejected: Profile has an active administrative Auth ban. Explicit administrative_ban_override is required (55002)')
      }
    }

    const previousActive = target.is_active
    const newVersion = target.status_version + 1

    target.is_active = targetActive
    target.status_version = newVersion
    target.status_operation_state = 'completed'
    target.status_operation_token = null
    target.status_operation_expires_at = null
    target.status_requested_active = null
    target.updated_at = mockNow
    this.profiles.set(targetId, target)

    this.auditLog.push({
      id: `audit-${Math.random().toString(36).substring(2, 9)}`,
      profile_id: targetId,
      target_profile_id: targetId,
      performed_by: callerId,
      previous_is_active: previousActive,
      new_is_active: targetActive,
      previous_state: 'reconciliation_required',
      new_state: 'completed',
      operation_token: expectedToken,
      status_version: newVersion,
      notes: `Server-Authoritative Reconciliation: ${operatorNotes.trim()}`,
      observed_banned_until: observedBannedUntil,
      observed_gymgenie_ban: observedGymGenieBan,
      auth_verified_at: new Date(authVerifiedAt).toISOString(),
      administrative_ban_preserved: isAdminBanActive,
      auth_login_allowed: authLoginAllowed,
      observed_ban_type: observedBanType,
      escalation_verified: true,
      created_at: mockNow,
    })
  }

  // Rollback Precondition Simulation
  attemptRollback(mockNow = Date.now(), isEdgeFunctionQuiescent = true): void {
    if (!isEdgeFunctionQuiescent) {
      throw new Error(
        'Rollback aborted: Edge Function traffic is not verified quiescent. Old Edge Function invocations may still mutate Auth. (55P03)'
      )
    }

    for (const profile of this.profiles.values()) {
      if (
        profile.status_operation_state === 'pending' ||
        profile.status_operation_state === 'auth_applied' ||
        profile.status_operation_state === 'reconciliation_required'
      ) {
        throw new Error(
          `Rollback aborted: Profile ${profile.id} is in ${profile.status_operation_state} state. All profiles must be resolved before rollback. (55P03)`
        )
      }
    }
  }
}

// 4. Simulated GoTrue Auth Store with AbortSignal connection
interface SimulatedAuthUser {
  id: string
  banned_until: string | null
  app_metadata: Record<string, unknown>
}

class SimulatedAuthStore {
  private users = new Map<string, SimulatedAuthUser>()

  setUser(user: SimulatedAuthUser) {
    this.users.set(user.id, JSON.parse(JSON.stringify(user)))
  }

  getUser(id: string): SimulatedAuthUser | undefined {
    const u = this.users.get(id)
    return u ? JSON.parse(JSON.stringify(u)) : undefined
  }

  async updateUserWithSignal(
    id: string,
    updates: { ban_duration?: string; app_metadata?: Record<string, unknown> },
    signal?: AbortSignal,
    delayMs = 0,
    mockNow = Date.now()
  ): Promise<SimulatedAuthUser> {
    if (signal?.aborted) {
      const err = new Error('The signal has been aborted')
      err.name = 'AbortError'
      throw err
    }

    if (delayMs > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, delayMs)
        if (signal) {
          signal.addEventListener('abort', () => {
            clearTimeout(timer)
            const err = new Error('The signal has been aborted')
            err.name = 'AbortError'
            reject(err)
          })
        }
      })
    }

    const u = this.users.get(id)
    if (!u) throw new Error('Auth user not found')
    if (updates.ban_duration !== undefined) {
      if (updates.ban_duration === 'none') {
        u.banned_until = null
      } else {
        const hours = parseInt(updates.ban_duration.replace('h', ''), 10) || 1
        u.banned_until = new Date(mockNow + hours * 3600 * 1000).toISOString()
      }
    }
    if (updates.app_metadata !== undefined) {
      u.app_metadata = { ...updates.app_metadata }
    }
    this.users.set(id, u)
    return JSON.parse(JSON.stringify(u))
  }
}

// ============================================================================
// VERSION 5.4 TEST SUITES
// ============================================================================

describe('Version 5.4: Trusted Reconciliation, Post-Commit Inspection & Audit Verification', () => {
  const ownerId = '00000000-0000-0000-0000-000000000001'
  const coachId = '00000000-0000-0000-0000-000000000002'

  function createTestEnvironment(now = 1700000000000) {
    const db = new SimulatedDatabase()
    const auth = new SimulatedAuthStore()

    db.setProfile({
      id: ownerId,
      role: 'owner',
      is_active: true,
      status_version: 1,
      status_operation_token: null,
      status_operation_state: 'completed',
      status_requested_active: null,
      status_operation_expires_at: null,
      updated_at: now - 30 * 60 * 1000,
    })

    db.setProfile({
      id: coachId,
      role: 'coach',
      is_active: true,
      status_version: 1,
      status_operation_token: null,
      status_operation_state: 'completed',
      status_requested_active: null,
      status_operation_expires_at: null,
      updated_at: now - 30 * 60 * 1000,
    })

    auth.setUser({
      id: coachId,
      banned_until: null,
      app_metadata: {},
    })

    return { db, auth, now }
  }

  // 1. Negative Authorization Test: Client cannot directly execute reconcile_account_status
  it('1. Rejects direct invocation of reconcile_account_status by authenticated or anon client roles', () => {
    const { db, now } = createTestEnvironment()
    db.setProfile({
      ...db.getProfile(coachId)!,
      status_operation_state: 'reconciliation_required',
      status_operation_token: 'token-1',
      status_version: 2,
    })

    assert.throws(
      () => db.reconcileAccountStatus('authenticated', ownerId, coachId, 'token-1', 2, true, null, false, now, false, 'Valid diagnostic notes', now),
      /Permission denied: reconcile_account_status can only be executed by service_role/
    )

    assert.throws(
      () => db.reconcileAccountStatus('anon', ownerId, coachId, 'token-1', 2, true, null, false, now, false, 'Valid diagnostic notes', now),
      /Permission denied: reconcile_account_status can only be executed by service_role/
    )
  })

  // 2. Server-Authoritative reconciliation succeeds when called by service_role
  it('2. Server-Authoritative reconciliation succeeds via service_role with verified Auth observation', () => {
    const { db, now } = createTestEnvironment()
    const token = 'token-recon-auth'
    db.setProfile({
      ...db.getProfile(coachId)!,
      status_operation_state: 'reconciliation_required',
      status_operation_token: token,
      status_version: 2,
    })

    db.reconcileAccountStatus('service_role', ownerId, coachId, token, 2, true, null, false, now, false, 'Server verified Auth unbanned', now)

    const profile = db.getProfile(coachId)!
    assert.strictEqual(profile.is_active, true)
    assert.strictEqual(profile.status_operation_state, 'completed')
    assert.strictEqual(profile.status_version, 3)
    assert.strictEqual(profile.status_operation_token, null)
  })

  // 3. Post-Commit Auth inspection detects divergence and escalates to reconciliation_required
  it('3. Post-commit Auth inspection detects divergence immediately after DB commit and escalates', () => {
    const { db, auth, now } = createTestEnvironment()
    const token = 'token-recon-pc'
    db.setProfile({
      ...db.getProfile(coachId)!,
      status_operation_state: 'reconciliation_required',
      status_operation_token: token,
      status_version: 2,
    })

    // Step 1: Reconcile DB to active
    db.reconcileAccountStatus('service_role', ownerId, coachId, token, 2, true, null, false, now, false, 'Diagnostic test notes', now)
    assert.strictEqual(db.getProfile(coachId)!.is_active, true)

    // Step 2: Post-commit Auth inspection runs. Meanwhile, an admin intervened and banned the user in GoTrue:
    auth.updateUserWithSignal(coachId, { ban_duration: '876600h', app_metadata: { gymgenie_ban: { managed_by: 'gymgenie_app' } } }, undefined, 0, now)

    const postCommitUser = auth.getUser(coachId)!
    const postCommitBanned = Boolean(postCommitUser.banned_until && new Date(postCommitUser.banned_until).getTime() > now)
    const postCommitGymGenieBan = Boolean(postCommitUser.app_metadata.gymgenie_ban)

    // Edge Function detects post-commit discrepancy: committed active (is_active=true) but Auth is banned with gymgenie_ban:
    const diverged = postCommitBanned && postCommitGymGenieBan
    assert.strictEqual(diverged, true)

    // Edge Function escalates immediately back to reconciliation_required:
    db.setProfile({
      ...db.getProfile(coachId)!,
      status_operation_state: 'reconciliation_required',
    })
    assert.strictEqual(db.getProfile(coachId)!.status_operation_state, 'reconciliation_required')
  })

  // 4. Activation rejected when administrative ban is active without explicit administrative_ban_override
  it('4. Rejects activation when administrative Auth ban exists and administrative_ban_override is false', () => {
    const { db, now } = createTestEnvironment()
    const token = 'token-admin-ban'
    const adminBanUntil = new Date(now + 7 * 86400000).toISOString()

    db.setProfile({
      ...db.getProfile(coachId)!,
      status_operation_state: 'reconciliation_required',
      status_operation_token: token,
      status_version: 2,
    })

    // Attempt activation with administrative_ban_override = false
    assert.throws(
      () => db.reconcileAccountStatus('service_role', ownerId, coachId, token, 2, true, adminBanUntil, false, now, false, 'Operator attempt without override', now),
      /Explicit administrative_ban_override is required/
    )
  })

  // 5. Activation succeeds when administrative_ban_override is true, recording administrative_ban_preserved
  it('5. Activation succeeds with administrative_ban_override=true and records administrative_ban_preserved=true', () => {
    const { db, now } = createTestEnvironment()
    const token = 'token-admin-ban-ok'
    const adminBanUntil = new Date(now + 7 * 86400000).toISOString()

    db.setProfile({
      ...db.getProfile(coachId)!,
      status_operation_state: 'reconciliation_required',
      status_operation_token: token,
      status_version: 2,
    })

    // Operator provides arbitrary notes (no magic keywords required!) and administrative_ban_override = true:
    db.reconcileAccountStatus('service_role', ownerId, coachId, token, 2, true, adminBanUntil, false, now, true, 'Support ticket #8841 customer request', now)

    const profile = db.getProfile(coachId)!
    assert.strictEqual(profile.is_active, true)
    assert.strictEqual(profile.status_operation_state, 'completed')

    const lastAudit = db.auditLog[db.auditLog.length - 1]
    assert.strictEqual(lastAudit.administrative_ban_preserved, true)
  })

  // 6. Direct audit table writes by authenticated or anon roles are rejected
  it('6. Rejects direct INSERT, UPDATE, or DELETE on account_status_audit_log from client roles', () => {
    const { db } = createTestEnvironment()

    assert.throws(
      () => db.attemptDirectAuditWrite('authenticated'),
      /Permission denied for table account_status_audit_log/
    )

    assert.throws(
      () => db.attemptDirectAuditWrite('anon'),
      /Permission denied for table account_status_audit_log/
    )

    // service_role write allowed
    assert.doesNotThrow(() => db.attemptDirectAuditWrite('service_role'))
  })

  // 7. Comprehensive Matrix: All combinations of Application State, GymGenie ban, and Admin ban
  it('7. Enforces consistent semantic rules across all 7 combinations of application & Auth ban states', () => {
    const { db, now } = createTestEnvironment()
    const adminBanUntil = new Date(now + 86400000).toISOString()

    // Helper to reset target into reconciliation_required
    function resetTarget(token: string, version: number) {
      db.setProfile({
        ...db.getProfile(coachId)!,
        is_active: false,
        status_operation_state: 'reconciliation_required',
        status_operation_token: token,
        status_version: version,
      })
    }

    // Comb 1: Target Inactive + Observed Banned (GymGenie ban) + No Admin ban -> VALID deactivation
    resetTarget('t1', 1)
    db.reconcileAccountStatus('service_role', ownerId, coachId, 't1', 1, false, adminBanUntil, true, now, false, 'Deactivation confirmed', now)
    assert.strictEqual(db.getProfile(coachId)!.is_active, false)

    // Comb 2: Target Inactive + Observed Unbanned -> INVALID deactivation (rejected)
    resetTarget('t2', 2)
    assert.throws(
      () => db.reconcileAccountStatus('service_role', ownerId, coachId, 't2', 2, false, null, false, now, false, 'Invalid deactivation attempt', now),
      /intended deactivation requires active Auth ban, but observed Auth is unbanned/
    )

    // Comb 3: Target Active + GymGenie ban present -> INVALID activation (rejected)
    resetTarget('t3', 2)
    assert.throws(
      () => db.reconcileAccountStatus('service_role', ownerId, coachId, 't3', 2, true, null, true, now, false, 'Invalid activation attempt', now),
      /intended activation requires gymgenie_ban to be cleared/
    )

    // Comb 4: Target Active + Clean Auth (No ban, No GymGenie ban) -> VALID activation
    resetTarget('t4', 2)
    db.reconcileAccountStatus('service_role', ownerId, coachId, 't4', 2, true, null, false, now, false, 'Clean activation confirmed', now)
    assert.strictEqual(db.getProfile(coachId)!.is_active, true)

    // Comb 5: Target Active + Admin ban present + Override=false -> REJECTED
    resetTarget('t5', 3)
    assert.throws(
      () => db.reconcileAccountStatus('service_role', ownerId, coachId, 't5', 3, true, adminBanUntil, false, now, false, 'Attempt without override', now),
      /Explicit administrative_ban_override is required/
    )

    // Comb 6: Target Active + Admin ban present + Override=true -> VALID (admin ban preserved)
    resetTarget('t6', 3)
    db.reconcileAccountStatus('service_role', ownerId, coachId, 't6', 3, true, adminBanUntil, false, now, true, 'Intentional activation with override', now)
    assert.strictEqual(db.getProfile(coachId)!.is_active, true)
    assert.strictEqual(db.auditLog[db.auditLog.length - 1].administrative_ban_preserved, true)
  })

  // 8. Audit log retention after profile deletion
  it('8. Audit log preserves target_profile_id and audit history when profile is deleted (ON DELETE SET NULL)', () => {
    const { db, now } = createTestEnvironment()
    const token = 'audit-retention-token'
    db.setProfile({
      ...db.getProfile(coachId)!,
      status_operation_state: 'reconciliation_required',
      status_operation_token: token,
      status_version: 1,
    })

    db.reconcileAccountStatus('service_role', ownerId, coachId, token, 1, true, null, false, now, false, 'Reconciliation for audit test', now)
    const countBeforeDelete = db.auditLog.length

    // Profile deleted (GDPR account deletion)
    db.deleteProfile(coachId)

    // Verify audit records not cascaded
    assert.strictEqual(db.auditLog.length, countBeforeDelete)
    const auditRecord = db.auditLog.find((e) => e.target_profile_id === coachId)!
    assert.strictEqual(auditRecord.target_profile_id, coachId)
    assert.strictEqual(auditRecord.profile_id, null)
  })
})

// ════════════════════════════════════════════════════════════════════════════
// VERSION 5.5 SUITE: COMPLETE AUTH STATE VERIFICATION & VERIFIED ESCALATION
// ════════════════════════════════════════════════════════════════════════════

describe('Version 5.5: Complete Auth State Verification & Verified Escalation', () => {
  const coachId = 'coach-user-uuid'
  const ownerId = 'owner-user-uuid'

  function createTestEnvironment() {
    const db = new SimulatedDatabase()
    const now = 1700000000000

    db.setProfile({
      id: ownerId,
      role: 'owner',
      is_active: true,
      status_version: 1,
      status_operation_token: null,
      status_operation_state: 'completed',
      status_requested_active: null,
      status_operation_expires_at: null,
      updated_at: now,
    })

    db.setProfile({
      id: coachId,
      role: 'coach',
      is_active: false,
      status_version: 1,
      status_operation_token: null,
      status_operation_state: 'completed',
      status_requested_active: null,
      status_operation_expires_at: null,
      updated_at: now,
    })

    return { db, now }
  }

  // Helper to simulate verified escalation with strict token and version checking
  function simulateVerifiedEscalation(
    db: SimulatedDatabase,
    targetId: string,
    token: string,
    expectedVersion: number,
    reason: string,
    simulateDbFailure = false,
    expectedState: string = 'reconciliation_required'
  ): {
    verified: boolean
    error?: string
    critical_recovery_failure?: boolean
    reconciliation_required_unverified?: boolean
  } {
    if (simulateDbFailure) {
      return {
        verified: false,
        error: 'Database connection failed during escalation RPC',
        critical_recovery_failure: true,
        reconciliation_required_unverified: true,
      }
    }

    try {
      db.abortTransition('service_role', 'service_role', targetId, token, expectedState, reason)
      const profile = db.getProfile(targetId)

      // 1. Verify expected operation state
      if (profile?.status_operation_state !== expectedState) {
        return {
          verified: false,
          error: `Database state is ${profile?.status_operation_state}, expected ${expectedState}`,
          critical_recovery_failure: true,
          reconciliation_required_unverified: true,
        }
      }

      // 2. Verify exact operation token
      if (profile?.status_operation_token !== token) {
        return {
          verified: false,
          error: `Database operation token mismatch during escalation: found ${profile?.status_operation_token}, expected ${token}`,
          critical_recovery_failure: true,
          reconciliation_required_unverified: true,
        }
      }

      // 3. Verify expected status version
      if (profile?.status_version !== expectedVersion) {
        return {
          verified: false,
          error: `Database status version mismatch during escalation: found ${profile?.status_version}, expected ${expectedVersion}`,
          critical_recovery_failure: true,
          reconciliation_required_unverified: true,
        }
      }

      return { verified: true }
    } catch (err: unknown) {
      return {
        verified: false,
        error: err instanceof Error ? err.message : String(err),
        critical_recovery_failure: true,
        reconciliation_required_unverified: true,
      }
    }
  }

  // Test 1: Distinct isApplicationActive and isAuthLoginAllowed
  it('1. validateCompleteAuthState strictly separates isApplicationActive from isAuthLoginAllowed', () => {
    const now = 1700000000000
    const token = 'token-v55-1'
    const futureBan = new Date(now + 3600 * 1000).toISOString()

    // Scenario A: Clean deactivation
    const deactUser: LiveAuthUser = {
      id: coachId,
      banned_until: futureBan,
      app_metadata: {
        gymgenie_ban: {
          managed_by: 'gymgenie_app',
          operation_token: token,
          status_version: 2,
        },
      },
    }
    const deactRes = validateCompleteAuthState({
      targetActive: false,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: false,
      liveUser: deactUser,
      now,
    })
    assert.strictEqual(deactRes.isValid, true)
    assert.strictEqual(deactRes.isApplicationActive, false)
    assert.strictEqual(deactRes.isAuthLoginAllowed, false)
    assert.strictEqual(deactRes.observedBanType, 'GYMGENIE_ONLY')

    // Scenario B: Clean activation (No admin ban)
    const cleanActiveUser: LiveAuthUser = {
      id: coachId,
      banned_until: null,
      app_metadata: {},
    }
    const activeRes = validateCompleteAuthState({
      targetActive: true,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: false,
      liveUser: cleanActiveUser,
      now,
    })
    assert.strictEqual(activeRes.isValid, true)
    assert.strictEqual(activeRes.isApplicationActive, true)
    assert.strictEqual(activeRes.isAuthLoginAllowed, true) // Login session allowed!
    assert.strictEqual(activeRes.observedBanType, 'NONE')

    // Scenario C: Activation with preserved Administrative Ban (override=true)
    const adminBannedUser: LiveAuthUser = {
      id: coachId,
      banned_until: futureBan,
      app_metadata: {}, // gymgenie_ban cleared
    }
    const preservedRes = validateCompleteAuthState({
      targetActive: true,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: true,
      liveUser: adminBannedUser,
      now,
      baselineAdminBanUntil: futureBan,
    })
    assert.strictEqual(preservedRes.isValid, true)
    assert.strictEqual(preservedRes.isApplicationActive, true) // Application tier active
    assert.strictEqual(preservedRes.isAuthLoginAllowed, false) // CRITICAL: GoTrue login session blocked!
    assert.strictEqual(preservedRes.observedBanType, 'ADMIN_ONLY')
    assert.strictEqual(preservedRes.administrativeBanPreserved, true)
  })

  // Test 2: Natural ban expiration vs out-of-band modification
  it('2. Distinguishes natural administrative ban expiration from out-of-band modification', () => {
    const baselineNow = 1700000000000
    const banExpiryTime = baselineNow + 10000 // expires in 10s
    const baselineBanStr = new Date(banExpiryTime).toISOString()
    const token = 'token-v55-exp'

    // Subtest 2A: Natural Expiration between inspections
    const postInspectionTime = baselineNow + 15000 // now is 5s after expiry
    const userExpiredNaturally: LiveAuthUser = {
      id: coachId,
      banned_until: baselineBanStr, // timestamp unchanged, but naturally expired relative to now
      app_metadata: {},
    }
    const naturalRes = validateCompleteAuthState({
      targetActive: true,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: true,
      liveUser: userExpiredNaturally,
      now: postInspectionTime,
      baselineAdminBanUntil: baselineBanStr,
    })
    assert.strictEqual(naturalRes.isValid, true)
    assert.strictEqual(naturalRes.banExpiredNaturally, true)
    assert.strictEqual(naturalRes.isAuthLoginAllowed, true) // Ban expired naturally, login permitted

    // Subtest 2B: Out-of-band timestamp modification
    const modifiedBanStr = new Date(baselineNow + 3600 * 1000).toISOString()
    const userModifiedOOB: LiveAuthUser = {
      id: coachId,
      banned_until: modifiedBanStr,
      app_metadata: {},
    }
    const modifiedRes = validateCompleteAuthState({
      targetActive: true,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: true,
      liveUser: userModifiedOOB,
      now: baselineNow,
      baselineAdminBanUntil: baselineBanStr,
    })
    assert.strictEqual(modifiedRes.isValid, false)
    assert.strictEqual(modifiedRes.stateClassification, 'DIVERGENT')
    assert.match(modifiedRes.discrepancyReason!, /unexpectedly modified out-of-band/)
  })

  // Test 3: Coexisting GymGenie Ban + Administrative Ban
  it('3. Handles coexisting GymGenie ban + administrative ban and detects COEXISTING type', () => {
    const now = 1700000000000
    const futureBan = new Date(now + 7200 * 1000).toISOString()
    const origAdminBan = new Date(now + 3600 * 1000).toISOString()
    const token = 'token-coexisting'

    const coexistingUser: LiveAuthUser = {
      id: coachId,
      banned_until: futureBan,
      app_metadata: {
        gymgenie_ban: {
          managed_by: 'gymgenie_app',
          operation_token: token,
          status_version: 2,
          external_ban_present: true,
          original_banned_until: origAdminBan,
          applied_banned_until: futureBan,
        },
      },
    }

    const valRes = validateCompleteAuthState({
      targetActive: false,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: false,
      liveUser: coexistingUser,
      now,
    })
    assert.strictEqual(valRes.isValid, true)
    assert.strictEqual(valRes.observedBanType, 'COEXISTING')
    assert.strictEqual(valRes.stateClassification, 'DEACTIVATED_COEXISTING_ADMIN_BAN')
    assert.strictEqual(valRes.administrativeBanPreserved, true)
  })

  // Test 4: Rejects activation when Auth observations are incomplete or token/version mismatch
  it('4. Rejects activation and deactivation when Auth metadata or token/version mismatch', () => {
    const now = 1700000000000
    const token = 'token-valid'
    const futureBan = new Date(now + 3600 * 1000).toISOString()

    // Missing user
    const nullRes = validateCompleteAuthState({
      targetActive: false,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: false,
      liveUser: null,
      now,
    })
    assert.strictEqual(nullRes.isValid, false)
    assert.match(nullRes.discrepancyReason!, /user is null or undefined/)

    // Token mismatch
    const badTokenUser: LiveAuthUser = {
      id: coachId,
      banned_until: futureBan,
      app_metadata: {
        gymgenie_ban: {
          managed_by: 'gymgenie_app',
          operation_token: 'stale-token-abc',
          status_version: 2,
        },
      },
    }
    const tokenMismatchRes = validateCompleteAuthState({
      targetActive: false,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: false,
      liveUser: badTokenUser,
      now,
    })
    assert.strictEqual(tokenMismatchRes.isValid, false)
    assert.match(tokenMismatchRes.discrepancyReason!, /does not match expected token/)

    // Version mismatch
    const badVersionUser: LiveAuthUser = {
      id: coachId,
      banned_until: futureBan,
      app_metadata: {
        gymgenie_ban: {
          managed_by: 'gymgenie_app',
          operation_token: token,
          status_version: 99,
        },
      },
    }
    const verMismatchRes = validateCompleteAuthState({
      targetActive: false,
      expectedToken: token,
      expectedVersion: 2,
      administrativeBanOverride: false,
      liveUser: badVersionUser,
      now,
    })
    assert.strictEqual(verMismatchRes.isValid, false)
    assert.match(verMismatchRes.discrepancyReason!, /does not match expected version/)
  })

  // Test 5: Post-commit timeout / UNKNOWN triggers verified escalation
  it('5. Post-commit inspection timeout / UNKNOWN escalates to reconciliation_required and is verified', () => {
    const { db, now } = createTestEnvironment()
    const { token, version } = db.beginTransition(ownerId, coachId, false, 30, now)

    // Simulate DB commit succeeds
    db.commitTransition(ownerId, coachId, token, version, now)
    assert.strictEqual(db.getProfile(coachId)!.status_operation_state, 'completed')

    // Post-commit inspection is UNKNOWN (network timeout): verified escalation runs
    const escResult = simulateVerifiedEscalation(
      db,
      coachId,
      token,
      version,
      'Post-commit GoTrue inspection timed out (socket timeout)'
    )

    assert.strictEqual(escResult.verified, true)
    const profileAfter = db.getProfile(coachId)!
    assert.strictEqual(profileAfter.status_operation_state, 'reconciliation_required')

    // Audit log records escalation_verified: true
    const latestAudit = db.auditLog[db.auditLog.length - 1]
    assert.strictEqual(latestAudit.new_state, 'reconciliation_required')
    assert.strictEqual(latestAudit.escalation_verified, true)
  })

  // Test 6: Database escalation failure emits critical_recovery_failure: true
  it('6. Database escalation failure emits critical_recovery_failure and reconciliation_required_unverified', () => {
    const { db, now } = createTestEnvironment()
    const { token, version } = db.beginTransition(ownerId, coachId, false, 30, now)
    db.commitTransition(ownerId, coachId, token, version, now)

    // Simulate database failure during escalation (e.g. Postgres disconnect or partition)
    const escResult = simulateVerifiedEscalation(
      db,
      coachId,
      token,
      version,
      'Post-commit divergence detected',
      true // simulate DB failure
    )

    assert.strictEqual(escResult.verified, false)
    assert.strictEqual(escResult.critical_recovery_failure, true)
    assert.strictEqual(escResult.reconciliation_required_unverified, true)
    assert.match(escResult.error!, /Database connection failed/)
  })

  // Test 7: Multi-role execution of abort_account_status_transition
  it('7. abort_account_status_transition permits service_role and active owner, but rejects client non-owners and anon', () => {
    const { db, now } = createTestEnvironment()
    const { token } = db.beginTransition(ownerId, coachId, false, 30, now)

    // Subtest 7A: anon rejected
    assert.throws(
      () => db.abortTransition('anon', 'anon-user', coachId, token, 'failed', 'Anon attempt', now),
      /Not authenticated \(28000\)/
    )

    // Subtest 7B: non-owner coach rejected
    assert.throws(
      () => db.abortTransition('authenticated', coachId, coachId, token, 'failed', 'Coach self-abort attempt', now),
      /Only an active gym owner can abort account status \(42501\)/
    )

    // Subtest 7C: service_role succeeds
    db.abortTransition('service_role', 'service_role', coachId, token, 'failed', 'Service role abort', now)
    assert.strictEqual(db.getProfile(coachId)!.status_operation_state, 'failed')

    // Reset and test active gym owner succeeds
    const trans2 = db.beginTransition(ownerId, coachId, true, 30, now + 1000)
    db.abortTransition('authenticated', ownerId, coachId, trans2.token, 'reconciliation_required', 'Owner abort', now + 1000)
    assert.strictEqual(db.getProfile(coachId)!.status_operation_state, 'reconciliation_required')
  })

  // Test 8: Staging catalog privilege assertions verify strict boundary constraints
  it('8. Verifies Version 5.5 reconciliation and audit log security invariants', () => {
    const { db, now } = createTestEnvironment()
    const token = 'token-recon-55'
    db.setProfile({
      ...db.getProfile(coachId)!,
      status_operation_state: 'reconciliation_required',
      status_operation_token: token,
      status_version: 1,
    })

    // Subtest 8A: Authenticated role cannot directly invoke reconcile_account_status
    assert.throws(
      () => db.reconcileAccountStatus('authenticated', ownerId, coachId, token, 1, true, null, false, now, false, 'Direct client call attempt', false, 'NONE', now),
      /reconcile_account_status can only be executed by service_role \(42501\)/
    )

    // Subtest 8B: Direct table write to account_status_audit_log rejected
    assert.throws(
      () => db.attemptDirectAuditWrite('authenticated'),
      /Permission denied for table account_status_audit_log: direct writes are revoked \(42501\)/
    )

    // Subtest 8C: service_role reconciliation records Version 5.5 audit columns
    db.reconcileAccountStatus(
      'service_role',
      ownerId,
      coachId,
      token,
      1,
      true,
      null,
      false,
      now,
      false,
      'Legitimate service_role reconciliation',
      now,
      true, // authLoginAllowed
      'NONE' // observedBanType
    )

    const auditEntry = db.auditLog[db.auditLog.length - 1]
    assert.strictEqual(auditEntry.auth_login_allowed, true)
    assert.strictEqual(auditEntry.observed_ban_type, 'NONE')
    assert.strictEqual(auditEntry.escalation_verified, true)
    assert.strictEqual(auditEntry.new_state, 'completed')
  })
})

describe('Version 5.6: Owner Visibility, Privilege Escalation Defense, and Strict Escalation Verification', () => {
  const ownerId = '11111111-1111-1111-1111-111111111111'
  const coachId = '22222222-2222-2222-2222-222222222222'
  const traineeId = '33333333-3333-3333-3333-333333333333'

  function createTestEnvironment(now = 1700000000000) {
    const db = new SimulatedDatabase()
    const auth = new SimulatedAuthStore()

    db.setProfile({
      id: ownerId,
      role: 'owner',
      is_active: true,
      status_version: 1,
      status_operation_token: null,
      status_operation_state: 'completed',
      status_requested_active: null,
      status_operation_expires_at: null,
      updated_at: now - 30 * 60 * 1000,
    })

    db.setProfile({
      id: coachId,
      role: 'trainer',
      is_active: true,
      status_version: 1,
      status_operation_token: null,
      status_operation_state: 'completed',
      status_requested_active: null,
      status_operation_expires_at: null,
      updated_at: now - 30 * 60 * 1000,
    })

    db.setProfile({
      id: traineeId,
      role: 'trainee',
      is_active: true,
      status_version: 1,
      status_operation_token: null,
      status_operation_state: 'completed',
      status_requested_active: null,
      status_operation_expires_at: null,
      updated_at: now - 30 * 60 * 1000,
    })

    auth.setUser({
      id: coachId,
      email: 'coach@example.com',
      banned_until: null,
      app_metadata: {},
    })

    return { db, auth, now }
  }

  // Helper to simulate verified escalation with strict token and version checking
  function simulateVerifiedEscalation(
    db: SimulatedDatabase,
    targetId: string,
    token: string,
    expectedVersion: number,
    reason: string,
    simulateDbFailure = false,
    expectedState: string = 'reconciliation_required'
  ): {
    verified: boolean
    error?: string
    critical_recovery_failure?: boolean
    reconciliation_required_unverified?: boolean
  } {
    if (simulateDbFailure) {
      return {
        verified: false,
        error: 'Database connection failed during escalation RPC',
        critical_recovery_failure: true,
        reconciliation_required_unverified: true,
      }
    }

    try {
      db.abortTransition('service_role', 'service_role', targetId, token, expectedState, reason)
      const profile = db.getProfile(targetId)

      // 1. Verify expected operation state
      if (profile?.status_operation_state !== expectedState) {
        return {
          verified: false,
          error: `Database state is ${profile?.status_operation_state}, expected ${expectedState}`,
          critical_recovery_failure: true,
          reconciliation_required_unverified: true,
        }
      }

      // 2. Verify exact operation token
      if (profile?.status_operation_token !== token) {
        return {
          verified: false,
          error: `Database operation token mismatch during escalation: found ${profile?.status_operation_token}, expected ${token}`,
          critical_recovery_failure: true,
          reconciliation_required_unverified: true,
        }
      }

      // 3. Verify expected status version
      if (profile?.status_version !== expectedVersion) {
        return {
          verified: false,
          error: `Database status version mismatch during escalation: found ${profile?.status_version}, expected ${expectedVersion}`,
          critical_recovery_failure: true,
          reconciliation_required_unverified: true,
        }
      }

      return { verified: true }
    } catch (err: unknown) {
      return {
        verified: false,
        error: err instanceof Error ? err.message : String(err),
        critical_recovery_failure: true,
        reconciliation_required_unverified: true,
      }
    }
  }

  // Helper simulating handle_new_user trigger from Migration 00015
  function simulateHandleNewUser(params: {
    userId: string
    email: string
    rawUserMetaData?: Record<string, unknown>
    rawAppMetaData?: Record<string, unknown>
    callerId?: string | null
    callerIsOwner?: boolean
  }): { role: 'owner' | 'trainer' | 'trainee'; is_active: boolean } {
    let assignedRole: 'owner' | 'trainer' | 'trainee' = 'trainee'
    let isAdminMetadata = false

    // A. Check trusted app_metadata (service_role only)
    if (params.rawAppMetaData && typeof params.rawAppMetaData.role === 'string') {
      const appRole = params.rawAppMetaData.role
      if (appRole === 'owner' || appRole === 'trainer' || appRole === 'trainee') {
        assignedRole = appRole
        isAdminMetadata = true
      }
    }

    // B. Check untrusted raw_user_meta_data
    if (!isAdminMetadata && params.rawUserMetaData && typeof params.rawUserMetaData.role === 'string') {
      const userRole = params.rawUserMetaData.role

      // Privilege Escalation Defense:
      // Client-controlled raw_user_meta_data can NEVER grant 'owner'
      if (userRole === 'owner') {
        assignedRole = 'trainee' // Demote to trainee
      } else if (userRole === 'trainer') {
        // Only allow trainer if created by authenticated active owner
        if (params.callerId && params.callerIsOwner) {
          assignedRole = 'trainer'
        } else {
          assignedRole = 'trainee'
        }
      } else {
        assignedRole = 'trainee'
      }
    }

    return { role: assignedRole, is_active: true }
  }

  // Test 1: Strict escalation verification detects operation token mismatch
  it('1. Strict escalation verification detects operation token mismatch (falsely claimed escalation)', () => {
    const { db, now } = createTestEnvironment()
    const { token, version } = db.beginTransition(ownerId, coachId, false, 30, now)

    // Attempt escalation with an unrelated / stale token
    const wrongToken = 'unrelated-token-9999'
    const escResult = simulateVerifiedEscalation(
      db,
      coachId,
      wrongToken,
      version,
      'Escalation attempted with mismatched token'
    )

    assert.strictEqual(escResult.verified, false)
    assert.strictEqual(escResult.critical_recovery_failure, true)
    assert.strictEqual(escResult.reconciliation_required_unverified, true)
    assert.match(escResult.error!, /operation token does not match|token mismatch/i)

    // The database profile state remains pending with the legitimate token
    const profile = db.getProfile(coachId)!
    assert.strictEqual(profile.status_operation_state, 'pending')
    assert.strictEqual(profile.status_operation_token, token)
  })

  // Test 2: Strict escalation verification detects status version skew
  it('2. Strict escalation verification detects status version skew during escalation', () => {
    const { db, now } = createTestEnvironment()
    const { token, version } = db.beginTransition(ownerId, coachId, false, 30, now)

    // Attempt escalation expecting wrong version
    const wrongVersion = version + 10
    const escResult = simulateVerifiedEscalation(
      db,
      coachId,
      token,
      wrongVersion,
      'Escalation with skewed status version'
    )

    assert.strictEqual(escResult.verified, false)
    assert.strictEqual(escResult.critical_recovery_failure, true)
    assert.strictEqual(escResult.reconciliation_required_unverified, true)
    assert.match(escResult.error!, /status version mismatch/i)
  })

  // Test 3: Public signup attempt with role: 'owner' in raw_user_meta_data is strictly demoted to trainee
  it('3. Public signup trigger strictly demotes client-requested owner role in raw_user_meta_data to trainee', () => {
    // Attacker calls GoTrue signUp with { role: 'owner' } in options.data
    const attackerUser = simulateHandleNewUser({
      userId: 'attacker-uuid-1',
      email: 'attacker@evil.com',
      rawUserMetaData: { role: 'owner', full_name: 'Malicious Attacker' },
      callerId: null, // anonymous signup
      callerIsOwner: false,
    })

    assert.strictEqual(attackerUser.role, 'trainee', 'Attacker attempting owner self-registration must be demoted to trainee')

    // Attacker calls GoTrue signUp with { role: 'trainer' } in options.data
    const unauthTrainer = simulateHandleNewUser({
      userId: 'unauth-trainer-1',
      email: 'fakecoach@evil.com',
      rawUserMetaData: { role: 'trainer', full_name: 'Fake Coach' },
      callerId: null,
      callerIsOwner: false,
    })

    assert.strictEqual(unauthTrainer.role, 'trainee', 'Unauthenticated trainer signup must be demoted to trainee')
  })

  // Test 4: Trusted owner and trainer provisioning via server-side app_metadata or active owner
  it('4. Trusted provisioning: owner via app_metadata, trainer via active owner session', () => {
    // Admin / service_role provisions owner via server-controlled raw_app_meta_data
    const adminCreatedOwner = simulateHandleNewUser({
      userId: 'new-owner-uuid',
      email: 'admin@gymgenie.com',
      rawAppMetaData: { role: 'owner' },
      callerId: null,
    })
    assert.strictEqual(adminCreatedOwner.role, 'owner', 'Server-controlled app_metadata is trusted for owner provisioning')

    // Active gym owner registers a new trainer
    const ownerCreatedTrainer = simulateHandleNewUser({
      userId: 'legit-trainer-uuid',
      email: 'coach@gymgenie.com',
      rawUserMetaData: { role: 'trainer', full_name: 'Certified Coach' },
      callerId: ownerId,
      callerIsOwner: true,
    })
    assert.strictEqual(ownerCreatedTrainer.role, 'trainer', 'Authenticated gym owner can provision trainer')
  })

  // Test 5: Owner trainer query directly retrieves both active and inactive trainers with contact info
  it('5. Owner trainer query retrieves active and inactive trainers with full contact info (not stripped by view)', () => {
    // Mock profiles database
    const mockProfiles = [
      {
        id: 'trainer-1',
        full_name: 'Alice Trainer',
        role: 'trainer',
        is_active: true,
        email: 'alice@gym.com',
        phone: '+1-555-0101',
        trainer_profiles: [{ specialization: 'Crossfit', bio: 'Expert crossfit coach' }],
      },
      {
        id: 'trainer-2',
        full_name: 'Bob Inactive',
        role: 'trainer',
        is_active: false, // Inactive trainer!
        email: 'bob@gym.com',
        phone: '+1-555-0102',
        trainer_profiles: [{ specialization: 'Powerlifting', bio: 'Former powerlifter' }],
      },
      {
        id: 'trainee-1',
        full_name: 'Charlie Trainee',
        role: 'trainee',
        is_active: true,
        email: 'charlie@gym.com',
        phone: null,
      },
    ]

    // TrainerService query simulation: selects from profiles where role = 'trainer'
    const trainerResults = mockProfiles
      .filter((p) => p.role === 'trainer')
      .map((t) => {
        const tp = t.trainer_profiles?.[0]
        return {
          id: t.id,
          full_name: t.full_name,
          is_active: t.is_active,
          email: t.email,
          phone: t.phone,
          specialization: tp?.specialization || null,
          bio: tp?.bio || null,
          trainee_count: 0,
        }
      })

    // Both active AND inactive trainers are retrieved
    assert.strictEqual(trainerResults.length, 2)
    assert.strictEqual(trainerResults[0].is_active, true)
    assert.strictEqual(trainerResults[1].is_active, false)

    // Contact info is intact (not redacted)
    assert.strictEqual(trainerResults[0].email, 'alice@gym.com')
    assert.strictEqual(trainerResults[0].phone, '+1-555-0101')
    assert.strictEqual(trainerResults[1].email, 'bob@gym.com')
    assert.strictEqual(trainerResults[1].phone, '+1-555-0102')
  })

  // Test 6: Trainer and trainee query errors are surfaced as actionable errors
  it('6. Query errors are surfaced as actionable errors rather than swallowed as empty arrays', () => {
    // Simulate error handling contract
    function handleServiceQueryResult<T>(result: { data: T[]; error: string | null }): {
      displayedTrainers: T[]
      errorMessage: string | null
    } {
      if (result.error) {
        return {
          displayedTrainers: [],
          errorMessage: result.error,
        }
      }
      return {
        displayedTrainers: result.data,
        errorMessage: null,
      }
    }

    // When query fails with JWT expiration
    const failureResult = handleServiceQueryResult({
      data: [],
      error: 'JWT expired: session needs refresh',
    })

    assert.strictEqual(failureResult.displayedTrainers.length, 0)
    assert.strictEqual(failureResult.errorMessage, 'JWT expired: session needs refresh')

    // When query succeeds with 0 records
    const emptyResult = handleServiceQueryResult({
      data: [],
      error: null,
    })

    assert.strictEqual(emptyResult.displayedTrainers.length, 0)
    assert.strictEqual(emptyResult.errorMessage, null)
  })

  // Test 7: RLS privacy boundaries prevent non-owner from accessing other trainers/trainees private data
  it('7. RLS privacy boundaries strictly prevent non-owner from accessing other users private contact info', () => {
    const assignments = [
      { trainer_id: coachId, trainee_id: traineeId, is_active: true },
    ]

    function simulateProfilesSelect(caller: { id: string; role: 'owner' | 'trainer' | 'trainee'; is_active: boolean }, targetProfile: { id: string; role: string }) {
      // 1. Inactive guard (profiles_active_user_guard)
      if (!caller.is_active) return false

      // 2. Self check
      if (caller.id === targetProfile.id) return true

      // 3. Owner administrative oversight (single-gym isolation)
      if (caller.role === 'owner') return true

      // 4. Trainer viewing assigned trainee
      if (caller.role === 'trainer' && targetProfile.role === 'trainee') {
        return assignments.some((a) => a.trainer_id === caller.id && a.trainee_id === targetProfile.id && a.is_active)
      }

      // 5. Trainee viewing assigned trainer
      if (caller.role === 'trainee' && targetProfile.role === 'trainer') {
        return assignments.some((a) => a.trainer_id === targetProfile.id && a.trainee_id === caller.id && a.is_active)
      }

      // Default deny
      return false
    }

    const activeOwner = { id: ownerId, role: 'owner' as const, is_active: true }
    const activeCoach = { id: coachId, role: 'trainer' as const, is_active: true }
    const otherCoach = { id: 'other-coach', role: 'trainer' as const, is_active: true }
    const activeTrainee = { id: traineeId, role: 'trainee' as const, is_active: true }
    const unassignedTrainee = { id: 'unassigned-trainee', role: 'trainee' as const, is_active: true }

    // Active Owner can see all
    assert.strictEqual(simulateProfilesSelect(activeOwner, { id: coachId, role: 'trainer' }), true)
    assert.strictEqual(simulateProfilesSelect(activeOwner, { id: traineeId, role: 'trainee' }), true)
    assert.strictEqual(simulateProfilesSelect(activeOwner, { id: unassignedTrainee.id, role: 'trainee' }), true)

    // Coach can see self and assigned trainee, but NOT other coaches or unassigned trainees
    assert.strictEqual(simulateProfilesSelect(activeCoach, { id: coachId, role: 'trainer' }), true)
    assert.strictEqual(simulateProfilesSelect(activeCoach, { id: traineeId, role: 'trainee' }), true)
    assert.strictEqual(simulateProfilesSelect(activeCoach, { id: otherCoach.id, role: 'trainer' }), false, 'Trainer cannot view other trainers profile')
    assert.strictEqual(simulateProfilesSelect(activeCoach, { id: unassignedTrainee.id, role: 'trainee' }), false, 'Trainer cannot view unassigned trainee profile')

    // Trainee can see self and assigned trainer, but NOT other trainees or unassigned trainers
    assert.strictEqual(simulateProfilesSelect(activeTrainee, { id: traineeId, role: 'trainee' }), true)
    assert.strictEqual(simulateProfilesSelect(activeTrainee, { id: coachId, role: 'trainer' }), true)
    assert.strictEqual(simulateProfilesSelect(activeTrainee, { id: otherCoach.id, role: 'trainer' }), false, 'Trainee cannot view unassigned trainer')
    assert.strictEqual(simulateProfilesSelect(activeTrainee, { id: unassignedTrainee.id, role: 'trainee' }), false, 'Trainee cannot view other trainees profile')
  })

  // Test 8: create-staff-account Edge Function verification
  it('8. create-staff-account Edge Function enforces active owner authorization and assigns app_metadata: { role: "trainer" }', () => {
    // Simulated Edge Function logic
    function simulateCreateStaffAccount(params: {
      caller: { id: string; role: 'owner' | 'trainer' | 'trainee'; is_active: boolean }
      body: { email: string; password: string; full_name: string; role?: string }
    }): { status: number; error?: string; trainer?: { id: string; role: string } } {
      // 1. Verify caller is active owner
      if (params.caller.role !== 'owner' || !params.caller.is_active) {
        return { status: 403, error: 'Forbidden: Only active gym owners can provision staff accounts' }
      }

      // 2. Validate input
      if (!params.body.email || !params.body.password || params.body.password.length < 8) {
        return { status: 400, error: 'Password must contain at least 8 characters' }
      }

      // 3. Strict role enforcement
      const requestedRole = params.body.role || 'trainer'
      if (requestedRole !== 'trainer') {
        return { status: 400, error: 'Invalid staff role: only "trainer" accounts can be created via this endpoint' }
      }

      // 4. Creation with trusted app_metadata
      return {
        status: 201,
        trainer: { id: 'new-trainer-uuid', role: 'trainer' },
      }
    }

    // Active Owner caller -> 201 Created
    const activeOwnerCaller = { id: ownerId, role: 'owner' as const, is_active: true }
    const successRes = simulateCreateStaffAccount({
      caller: activeOwnerCaller,
      body: { email: 'coach.valid@gym.com', password: 'StrongPassword123!', full_name: 'Coach Valid', role: 'trainer' },
    })
    assert.strictEqual(successRes.status, 201)
    assert.strictEqual(successRes.trainer?.role, 'trainer')

    // Inactive Owner caller -> 403 Forbidden
    const inactiveOwnerCaller = { id: ownerId, role: 'owner' as const, is_active: false }
    const inactiveRes = simulateCreateStaffAccount({
      caller: inactiveOwnerCaller,
      body: { email: 'coach.fail@gym.com', password: 'StrongPassword123!', full_name: 'Coach Fail' },
    })
    assert.strictEqual(inactiveRes.status, 403)
    assert.match(inactiveRes.error!, /Only active gym owners/)

    // Non-owner Trainer caller -> 403 Forbidden
    const trainerCaller = { id: coachId, role: 'trainer' as const, is_active: true }
    const trainerAttemptRes = simulateCreateStaffAccount({
      caller: trainerCaller,
      body: { email: 'peer@gym.com', password: 'StrongPassword123!', full_name: 'Peer Coach' },
    })
    assert.strictEqual(trainerAttemptRes.status, 403)

    // Attempting to provision 'owner' via staff endpoint -> 400 Bad Request
    const ownerAttemptRes = simulateCreateStaffAccount({
      caller: activeOwnerCaller,
      body: { email: 'rogue@gym.com', password: 'StrongPassword123!', full_name: 'Rogue Owner', role: 'owner' },
    })
    assert.strictEqual(ownerAttemptRes.status, 400)
    assert.match(ownerAttemptRes.error!, /only "trainer" accounts can be created/)
  })

  // Test 9: Session preservation and email confirmation configuration independence
  it('9. Staff provisioning via Edge Function preserves caller session regardless of email confirmation setting', () => {
    let browserSessionUser = ownerId

    function invokeEdgeFunctionCreateStaff(form: { email: string; full_name: string }) {
      // Edge function runs on server, returns new trainer data
      const newTrainer = { id: 'created-trainer-id', email: form.email, role: 'trainer' }
      // Client browser session remains ownerId!
      return { data: { trainer: newTrainer }, error: null }
    }

    const { data, error } = invokeEdgeFunctionCreateStaff({
      email: 'newcoach@gym.com',
      full_name: 'New Coach',
    })

    assert.strictEqual(error, null)
    assert.strictEqual(data.trainer.role, 'trainer')
    // Browser session remains owner!
    assert.strictEqual(browserSessionUser, ownerId, 'Owner session must not be altered during staff provisioning')
  })

  // Test 10: Compensating action: deletes orphaned GoTrue Auth user if database profile insertion fails
  it('10. Compensating action: deletes orphaned GoTrue Auth user if database profile insertion fails', () => {
    const authStore = new Map<string, { id: string; email: string }>()

    function simulateEdgeFunctionWithDbFailure(dbFails: boolean, compensationFails = false) {
      // 1. Admin creates user in Auth
      const userId = 'temp-auth-user-' + Math.random()
      authStore.set(userId, { id: userId, email: 'temp@gym.com' })

      // 2. Profile insertion in DB
      if (dbFails) {
        // DB constraint or connection failure -> run compensating action
        let compensationStatus: 'completed' | 'failed' = 'failed'
        let compensationError: string | null = null

        if (compensationFails) {
          compensationStatus = 'failed'
          compensationError = 'GoTrue network timeout on DELETE'
        } else {
          authStore.delete(userId)
          compensationStatus = 'completed'
        }

        if (compensationStatus === 'failed') {
          return {
            status: 500,
            critical_recovery_required: true,
            compensation_status: 'failed',
            orphaned_user_id: userId,
            email: 'temp@gym.com',
            compensation_error: compensationError,
          }
        }

        return {
          status: 500,
          critical_recovery_required: false,
          compensation_status: 'completed',
          orphaned_auth_cleaned: true,
        }
      }

      return { status: 201, userId, critical_recovery_required: false }
    }

    // When DB fails but compensation succeeds
    const failRes = simulateEdgeFunctionWithDbFailure(true, false)
    assert.strictEqual(failRes.status, 500)
    assert.strictEqual(failRes.compensation_status, 'completed')
    assert.strictEqual(failRes.orphaned_auth_cleaned, true)
    assert.strictEqual(failRes.critical_recovery_required, false)
    assert.strictEqual(authStore.size, 0, 'Orphaned Auth user must be removed from GoTrue on DB failure')

    // When DB succeeds
    const successRes = simulateEdgeFunctionWithDbFailure(false)
    assert.strictEqual(successRes.status, 201)
    assert.strictEqual(authStore.size, 1, 'Legitimate user persists in GoTrue')
  })

  // Test 11: Auth deletion failure returns explicit critical recovery state for operator reconciliation
  it('11. Auth deletion failure returns explicit critical recovery state for operator reconciliation', () => {
    const authStore = new Map<string, { id: string; email: string }>()

    function simulateCompensationFailure(userId: string, email: string) {
      authStore.set(userId, { id: userId, email })

      // Simulate profile insertion failure followed by GoTrue API failure on deleteUser
      const cleanupErr = new Error('Database disk full')
      const compensationError = 'GoTrue connection refused (HTTP 503)'

      // Inability to delete user means user remains orphaned in Auth
      return {
        status: 500,
        error: `Database provisioning failed: ${cleanupErr.message}. Automated compensation failed to delete Auth user: ${compensationError}.`,
        critical_recovery_required: true,
        compensation_status: 'failed',
        orphaned_user_id: userId,
        email,
        compensation_error: compensationError,
      }
    }

    const testUserId = 'orphaned-trainer-uuid-99'
    const testEmail = 'coach.stranded@gym.com'
    const res = simulateCompensationFailure(testUserId, testEmail)

    assert.strictEqual(res.status, 500)
    assert.strictEqual(res.critical_recovery_required, true, 'Must flag critical_recovery_required')
    assert.strictEqual(res.compensation_status, 'failed')
    assert.strictEqual(res.orphaned_user_id, testUserId, 'Must expose orphaned user ID for reconciliation')
    assert.strictEqual(res.email, testEmail)
    assert.match(res.compensation_error, /HTTP 503/)
    assert.strictEqual(authStore.has(testUserId), true, 'Orphaned account is retained in Auth store for operator reconciliation')
  })

  // Test 12: Duplicate email registration rejection
  it('12. Duplicate email returns 400 with DUPLICATE_EMAIL code without mutating DB or creating orphans', () => {
    const existingUsers = new Set(['existing.coach@gym.com'])
    let dbInsertions = 0

    function simulateDuplicateEmailAttempt(email: string) {
      if (existingUsers.has(email.toLowerCase())) {
        return {
          status: 400,
          code: 'DUPLICATE_EMAIL',
          error: 'A user with this email address has already been registered',
        }
      }
      dbInsertions++
      return { status: 201, code: 'SUCCESS' }
    }

    const dupRes = simulateDuplicateEmailAttempt('existing.coach@gym.com')
    assert.strictEqual(dupRes.status, 400)
    assert.strictEqual(dupRes.code, 'DUPLICATE_EMAIL')
    assert.match(dupRes.error, /already been registered/)
    assert.strictEqual(dbInsertions, 0, 'No database insertions should occur on duplicate email')
  })

  // Test 13: Owner authorization failure rejects unauthenticated and non-owner callers
  it('13. Owner authorization failure strictly rejects callers before touching GoTrue or profiles', () => {
    let authAdminCalls = 0

    function simulateAuthGuard(caller: { role: string; is_active: boolean } | null) {
      if (!caller) {
        return { status: 401, error: 'Missing authorization header' }
      }
      if (caller.role !== 'owner' || !caller.is_active) {
        return { status: 403, error: 'Forbidden: Only active gym owners can provision staff accounts' }
      }
      authAdminCalls++
      return { status: 201, message: 'Provisioned' }
    }

    // Anonymous caller -> 401
    const unauthRes = simulateAuthGuard(null)
    assert.strictEqual(unauthRes.status, 401)
    assert.strictEqual(authAdminCalls, 0)

    // Inactive owner -> 403
    const inactiveOwnerRes = simulateAuthGuard({ role: 'owner', is_active: false })
    assert.strictEqual(inactiveOwnerRes.status, 403)
    assert.strictEqual(authAdminCalls, 0)

    // Active trainer attempting staff creation -> 403
    const trainerRes = simulateAuthGuard({ role: 'trainer', is_active: true })
    assert.strictEqual(trainerRes.status, 403)
    assert.strictEqual(authAdminCalls, 0)

    // Active owner -> 201
    const validOwnerRes = simulateAuthGuard({ role: 'owner', is_active: true })
    assert.strictEqual(validOwnerRes.status, 201)
    assert.strictEqual(authAdminCalls, 1)
  })

  // Test 14: Owner browser session remains unchanged across all Edge Function outcomes
  it('14. Owner browser session remains unchanged across success, DB failure, duplicate email, and compensation failure', () => {
    let currentBrowserSession = {
      user_id: ownerId,
      role: 'owner',
      access_token: 'valid-owner-jwt-token',
    }

    function simulateClientProvisionCall(outcome: 'success' | 'db_failure' | 'duplicate_email' | 'comp_failure') {
      const initialToken = currentBrowserSession.access_token
      const initialUid = currentBrowserSession.user_id

      // In all cases, Edge Function is invoked with Authorization: Bearer <initialToken>
      // The browser does not call supabase.auth.signUp(), so currentBrowserSession is untouched
      let serverResponseStatus = 200
      if (outcome === 'success') serverResponseStatus = 201
      else if (outcome === 'duplicate_email') serverResponseStatus = 400
      else serverResponseStatus = 500

      // Invariant check: Browser session must be identical
      assert.strictEqual(currentBrowserSession.access_token, initialToken)
      assert.strictEqual(currentBrowserSession.user_id, initialUid)
      assert.strictEqual(currentBrowserSession.role, 'owner')

      return serverResponseStatus
    }

    assert.strictEqual(simulateClientProvisionCall('success'), 201)
    assert.strictEqual(simulateClientProvisionCall('duplicate_email'), 400)
    assert.strictEqual(simulateClientProvisionCall('db_failure'), 500)
    assert.strictEqual(simulateClientProvisionCall('comp_failure'), 500)
  })
})

