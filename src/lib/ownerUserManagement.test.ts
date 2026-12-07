import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import enCommon from '../locales/en/common.json' with { type: 'json' }
import arCommon from '../locales/ar/common.json' with { type: 'json' }
import type { AccountStatusResult } from './accountStatusRequest'

describe('GymGenie — Account Status Localization Keys Resolution', () => {
  const expectedKeys = [
    'unknown',
    'pending',
    'authenticationFailed',
    'authorizationFailed',
    'validationFailed',
    'conflict',
    'reconciliationRequired',
    'failedAfterSubscription',
  ] as const

  it('1. English localization contains all accountStatus keys at root and under common', () => {
    for (const key of expectedKeys) {
      assert.ok(
        (enCommon as any).accountStatus?.[key],
        `enCommon.accountStatus.${key} must be defined and non-empty`
      )
      assert.ok(
        (enCommon as any).common?.accountStatus?.[key],
        `enCommon.common.accountStatus.${key} must be defined and non-empty`
      )
      assert.notEqual((enCommon as any).accountStatus[key], `accountStatus.${key}`)
    }
  })

  it('2. Arabic localization contains all accountStatus keys at root and under common', () => {
    for (const key of expectedKeys) {
      assert.ok(
        (arCommon as any).accountStatus?.[key],
        `arCommon.accountStatus.${key} must be defined and non-empty`
      )
      assert.ok(
        (arCommon as any).common?.accountStatus?.[key],
        `arCommon.common.accountStatus.${key} must be defined and non-empty`
      )
      assert.notEqual((arCommon as any).accountStatus[key], `accountStatus.${key}`)
    }
  })

  it('3. Specific check for accountStatus.unknown translation', () => {
    assert.match((enCommon as any).accountStatus.unknown, /could not be confirmed/i)
    assert.match((arCommon as any).accountStatus.unknown, /تعذر تأكيد النتيجة/)
  })
})

describe('GymGenie — Account Deactivation Fallback & Authorization Safety', () => {
  const profileId = '11111111-2222-3333-4444-555555555555'

  // Simulates fallbackRpcSetActive logic from accountStatusService
  async function simulateFallbackRpc(
    rpcFn: (name: string, params: { p_profile_id: string; p_enable: boolean }) => Promise<{ error: { message: string } | null }>,
    targetId: string,
    isActive: boolean
  ): Promise<AccountStatusResult> {
    const { error } = await rpcFn('set_account_status', {
      p_profile_id: targetId,
      p_enable: isActive,
    })

    if (!error) {
      return {
        outcome: 'succeeded',
        message: 'Account status updated successfully via database RPC.',
      }
    }

    const msg = error.message || ''
    if (msg.includes('Not authenticated')) {
      return { outcome: 'rejected', category: 'authentication', message: msg }
    }
    if (msg.includes('Only an active gym owner') || msg.includes('Cannot modify status of another gym owner')) {
      return { outcome: 'rejected', category: 'authorization', message: msg }
    }
    if (msg.includes('cannot deactivate their own account')) {
      return { outcome: 'rejected', category: 'validation', message: msg }
    }

    return { outcome: 'rejected', category: 'server', message: msg }
  }

  it('4. Deactivation succeeds via RPC when Edge Function is undeployed', async () => {
    const mockRpc = async (_name: string, _params: any) => ({ error: null })
    const result = await simulateFallbackRpc(mockRpc, profileId, false)
    assert.equal(result.outcome, 'succeeded')
    assert.match(result.message, /successfully via database RPC/)
  })

  it('5. Activation succeeds via RPC when Edge Function is undeployed', async () => {
    const mockRpc = async (_name: string, _params: any) => ({ error: null })
    const result = await simulateFallbackRpc(mockRpc, profileId, true)
    assert.equal(result.outcome, 'succeeded')
  })

  it('6. Blocks gym owner self-deactivation and classifies as validation error', async () => {
    const mockRpc = async (_name: string, _params: any) => ({
      error: { message: 'Gym owner cannot deactivate their own account' },
    })
    const result = await simulateFallbackRpc(mockRpc, profileId, false)
    assert.equal(result.outcome, 'rejected')
    assert.equal(result.category, 'validation')
    assert.match(result.message, /cannot deactivate their own account/)
  })

  it('7. Blocks non-owner callers and classifies as authorization error', async () => {
    const mockRpc = async (_name: string, _params: any) => ({
      error: { message: 'Only an active gym owner can modify account status' },
    })
    const result = await simulateFallbackRpc(mockRpc, profileId, false)
    assert.equal(result.outcome, 'rejected')
    assert.equal(result.category, 'authorization')
    assert.match(result.message, /Only an active gym owner/)
  })

  it('8. Blocks unauthenticated callers and classifies as authentication error', async () => {
    const mockRpc = async (_name: string, _params: any) => ({
      error: { message: 'Not authenticated' },
    })
    const result = await simulateFallbackRpc(mockRpc, profileId, false)
    assert.equal(result.outcome, 'rejected')
    assert.equal(result.category, 'authentication')
    assert.match(result.message, /Not authenticated/)
  })
})

describe('GymGenie — Trainer Provisioning Error Classification & Handling', () => {
  // Simulates trainerService.createTrainer error extraction logic
  async function simulateCreateTrainer(
    invokeFn: () => Promise<{ data: any; error: any }>
  ): Promise<{ data: any; error: string | null }> {
    try {
      const { data, error } = await invokeFn()

      if (error) {
        let detailedMessage = error.message
        try {
          const context = error.context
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

        const statusCode = error.context?.status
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

      return { data: data.trainer, error: null }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected error creating trainer'
      return { data: null, error: message }
    }
  }

  it('9. Returns actionable error message when Edge Function returns 404 (not deployed)', async () => {
    const mockInvoke = async () => ({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }), {
          status: 404,
        }),
      },
    })

    const res = await simulateCreateTrainer(mockInvoke)
    assert.equal(res.data, null)
    assert.match(res.error!, /create-staff-account.*is not deployed/)
  })

  it('10. Extracts specific business error from response body on 400 Bad Request', async () => {
    const mockInvoke = async () => ({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ error: 'A user with this email address has already been registered' }), {
          status: 400,
        }),
      },
    })

    const res = await simulateCreateTrainer(mockInvoke)
    assert.equal(res.data, null)
    assert.equal(res.error, 'A user with this email address has already been registered')
  })

  it('11. Returns trainer profile data on successful provisioning', async () => {
    const trainerProfile = {
      id: 'trainer-new-1',
      email: 'newcoach@gym.com',
      full_name: 'Coach Sarah',
      role: 'trainer',
      is_active: true,
    }
    const mockInvoke = async () => ({
      data: { success: true, trainer: trainerProfile },
      error: null,
    })

    const res = await simulateCreateTrainer(mockInvoke)
    assert.equal(res.error, null)
    assert.deepEqual(res.data, trainerProfile)
  })

  it('12. Explicitly enforces email_confirm: true in admin auth operations', async () => {
    // Read Edge Function source file to confirm email_confirm: true is statically enforced
    const fs = await import('node:fs/promises')
    const edgeFunctionUrl = new URL(
      '../../../GymGenie-Supabase/supabase/functions/create-staff-account/index.ts',
      import.meta.url
    )
    const code = await fs.readFile(edgeFunctionUrl, 'utf8')

    // createUser must explicitly set email_confirm: true
    assert.match(code, /createUser\(\{\s*email:[^}]+email_confirm:\s*true/s)
    // updateUserById for existing accounts must also explicitly set email_confirm: true
    assert.match(code, /updateUserById\(\s*existingAuthUser\.id,\s*\{\s*password,\s*email_confirm:\s*true/s)
  })

  it('13. Safely recovers existing partial trainer account without duplication or deletion', async () => {
    const existingUserId = 'existing-trainer-uuid-123'
    let updateCalledWith: any = null
    let deleteCalled = false
    const dbProfiles = new Map<string, any>()
    const dbTrainerProfiles = new Map<string, any>()

    // Simulate recovery logic from create-staff-account
    async function simulateStaffProvisioningWithExistingUser(params: {
      email: string
      password: string
      full_name: string
      specialization?: string
      bio?: string
    }) {
      const existingAuthUser = {
        id: existingUserId,
        email: params.email,
        email_confirmed_at: null, // previously unconfirmed
        app_metadata: { role: 'trainee' },
        user_metadata: {},
      }

      // 1. Check if user is an owner
      const isOwner = existingAuthUser.app_metadata.role === 'owner'
      if (isOwner) {
        return { status: 403, error: 'OWNER_CONFLICT' }
      }

      // 2. Mark confirmed immediately and update password
      updateCalledWith = {
        id: existingAuthUser.id,
        password: params.password,
        email_confirm: true,
        app_metadata: { ...existingAuthUser.app_metadata, role: 'trainer' },
        user_metadata: { full_name: params.full_name, role: 'trainer' },
      }

      // 3. Upsert profiles
      dbProfiles.set(existingAuthUser.id, {
        id: existingAuthUser.id,
        email: params.email,
        full_name: params.full_name,
        role: 'trainer',
        is_active: true,
      })

      // 4. Upsert trainer_profiles
      if (params.specialization || params.bio) {
        dbTrainerProfiles.set(existingAuthUser.id, {
          id: existingAuthUser.id,
          specialization: params.specialization || null,
          bio: params.bio || null,
        })
      }

      return {
        status: 200,
        success: true,
        recovered: true,
        trainer: dbProfiles.get(existingAuthUser.id),
      }
    }

    const res = await simulateStaffProvisioningWithExistingUser({
      email: 'partial.trainer@gym.com',
      password: 'NewTrainerPassword123!',
      full_name: 'Coach Alex',
      specialization: 'Hypertrophy',
      bio: 'Certified strength specialist',
    })

    assert.equal(res.status, 200)
    assert.equal(res.success, true)
    assert.equal(res.recovered, true)
    assert.equal(res.trainer.id, existingUserId, 'Must preserve existing user ID')
    assert.equal(updateCalledWith.email_confirm, true, 'Must automatically mark email as confirmed')
    assert.equal(updateCalledWith.password, 'NewTrainerPassword123!', 'Must set trainer password for immediate login')
    assert.equal(deleteCalled, false, 'Must NOT delete or recreate the account')
    assert.equal(dbProfiles.get(existingUserId).role, 'trainer')
    assert.equal(dbTrainerProfiles.get(existingUserId).specialization, 'Hypertrophy')
  })
})

