import test from 'node:test'
import assert from 'node:assert/strict'

// Contract & Security Tests: Owner Administrative User Management
// Features:
// 1. Permanent User Deletion (Trainer & Trainee accounts)
// 2. Owner-Assisted Password Reset (Link & Temporary Password with Mandatory First-Login Change)

interface MockProfile {
  id: string
  email: string
  role: 'owner' | 'trainer' | 'trainee'
  is_active: boolean
  avatar_url?: string | null
}

interface MockAuthUser {
  id: string
  email: string
  user_metadata: Record<string, any>
  app_metadata: Record<string, any>
}

interface MockDatabaseState {
  profiles: Map<string, MockProfile>
  authUsers: Map<string, MockAuthUser>
  workoutPlans: Array<{ id: string; trainer_id: string; trainee_id: string }>
  dietPlans: Array<{ id: string; trainer_id: string; trainee_id: string }>
  storageAvatars: Map<string, string[]>
  storageProgressPhotos: Map<string, string[]>
}

function createInitialMockState(): MockDatabaseState {
  return {
    profiles: new Map([
      ['owner-1', { id: 'owner-1', email: 'owner@gymgenie.com', role: 'owner', is_active: true }],
      ['owner-2', { id: 'owner-2', email: 'owner2@gymgenie.com', role: 'owner', is_active: true }],
      ['owner-inactive', { id: 'owner-inactive', email: 'inactive_owner@gymgenie.com', role: 'owner', is_active: false }],
      ['trainer-1', { id: 'trainer-1', email: 'trainer@gymgenie.com', role: 'trainer', is_active: true }],
      ['trainer-2', { id: 'trainer-2', email: 'trainer2@gymgenie.com', role: 'trainer', is_active: true }],
      ['trainee-1', { id: 'trainee-1', email: 'trainee@gymgenie.com', role: 'trainee', is_active: true }],
    ]),
    authUsers: new Map([
      ['owner-1', { id: 'owner-1', email: 'owner@gymgenie.com', user_metadata: { role: 'owner' }, app_metadata: { role: 'owner' } }],
      ['owner-2', { id: 'owner-2', email: 'owner2@gymgenie.com', user_metadata: { role: 'owner' }, app_metadata: { role: 'owner' } }],
      ['owner-inactive', { id: 'owner-inactive', email: 'inactive_owner@gymgenie.com', user_metadata: { role: 'owner' }, app_metadata: { role: 'owner' } }],
      ['trainer-1', { id: 'trainer-1', email: 'trainer@gymgenie.com', user_metadata: { role: 'trainer' }, app_metadata: { role: 'trainer' } }],
      ['trainer-2', { id: 'trainer-2', email: 'trainer2@gymgenie.com', user_metadata: { role: 'trainer' }, app_metadata: { role: 'trainer' } }],
      ['trainee-1', { id: 'trainee-1', email: 'trainee@gymgenie.com', user_metadata: { role: 'trainee' }, app_metadata: { role: 'trainee' } }],
    ]),
    workoutPlans: [
      { id: 'plan-1', trainer_id: 'trainer-1', trainee_id: 'trainee-1' },
      { id: 'plan-2', trainer_id: 'trainer-1', trainee_id: 'trainee-2' },
    ],
    dietPlans: [
      { id: 'diet-1', trainer_id: 'trainer-1', trainee_id: 'trainee-1' },
    ],
    storageAvatars: new Map([
      ['trainer-1', ['trainer-1-avatar.png']],
      ['trainee-1', ['trainee-1-avatar.jpg']],
    ]),
    storageProgressPhotos: new Map([
      ['trainee-1', ['trainee-1/photo1.jpg', 'trainee-1/photo2.jpg']],
    ]),
  }
}

// Simulates the contract enforced by the admin-delete-user Edge Function
function simulateAdminDeleteUser(
  callerId: string | null,
  targetUserId: string,
  state: MockDatabaseState
): { status: number; body: { success?: boolean; error?: string } } {
  if (!callerId) {
    return { status: 401, body: { error: 'Missing authorization header' } }
  }

  const callerProfile = state.profiles.get(callerId)
  if (!callerProfile) {
    return { status: 403, body: { error: 'Caller profile not found' } }
  }

  if (callerProfile.role !== 'owner' || !callerProfile.is_active) {
    return { status: 403, body: { error: 'Forbidden: Only active gym owners can delete user accounts.' } }
  }

  if (targetUserId === callerId) {
    return { status: 403, body: { error: 'Forbidden: Gym Owners cannot delete their own account.' } }
  }

  const targetProfile = state.profiles.get(targetUserId)
  if (targetProfile && targetProfile.role === 'owner') {
    return { status: 403, body: { error: 'Forbidden: Owner accounts can never be deleted.' } }
  }

  const targetAuth = state.authUsers.get(targetUserId)
  if (targetAuth && (targetAuth.app_metadata?.role === 'owner' || targetAuth.user_metadata?.role === 'owner')) {
    return { status: 403, body: { error: 'Forbidden: Owner accounts can never be deleted.' } }
  }

  const role = targetProfile?.role || 'trainee'

  // STAGE 1: Storage cleanup
  state.storageAvatars.delete(targetUserId)
  if (role === 'trainee') {
    state.storageProgressPhotos.delete(targetUserId)
  }

  // STAGE 2: Trainer preservation (transfer to owner)
  if (role === 'trainer') {
    for (const plan of state.workoutPlans) {
      if (plan.trainer_id === targetUserId) {
        plan.trainer_id = callerId
      }
    }
    for (const diet of state.dietPlans) {
      if (diet.trainer_id === targetUserId) {
        diet.trainer_id = callerId
      }
    }
  }

  // STAGE 3: Relational & Auth deletion
  state.profiles.delete(targetUserId)
  state.authUsers.delete(targetUserId)

  return { status: 200, body: { success: true } }
}

// Simulates the contract enforced by the admin-reset-password Edge Function
function simulateAdminResetPassword(
  callerId: string | null,
  targetUserId: string,
  action: 'send_reset_link' | 'set_temporary_password',
  customPassword: string | undefined,
  state: MockDatabaseState
): {
  status: number
  body: {
    success?: boolean
    method?: string
    temporary_password?: string
    error?: string
  }
} {
  if (!callerId) {
    return { status: 401, body: { error: 'Missing authorization header' } }
  }

  const callerProfile = state.profiles.get(callerId)
  if (!callerProfile) {
    return { status: 403, body: { error: 'Caller profile not found' } }
  }

  if (callerProfile.role !== 'owner' || !callerProfile.is_active) {
    return { status: 403, body: { error: 'Forbidden: Only active gym owners can reset user passwords.' } }
  }

  if (targetUserId === callerId) {
    return { status: 403, body: { error: 'Forbidden: Gym Owners cannot reset their own password via this administrative endpoint.' } }
  }

  const targetProfile = state.profiles.get(targetUserId)
  if (targetProfile && targetProfile.role === 'owner') {
    return { status: 403, body: { error: 'Forbidden: Gym Owner passwords cannot be reset via this administrative endpoint.' } }
  }

  const targetAuth = state.authUsers.get(targetUserId)
  if (!targetAuth) {
    return { status: 404, body: { error: 'User auth account not found' } }
  }

  if (action === 'send_reset_link') {
    return {
      status: 200,
      body: { success: true, method: 'send_reset_link' },
    }
  } else if (action === 'set_temporary_password') {
    const tempPassword = customPassword || 'TempPass123!Secure'
    if (tempPassword.length < 6) {
      return { status: 400, body: { error: 'Password must be at least 6 characters' } }
    }

    // Set mandatory password change flags in GoTrue user metadata
    targetAuth.user_metadata.must_change_password = true
    targetAuth.app_metadata.must_change_password = true

    return {
      status: 200,
      body: {
        success: true,
        method: 'set_temporary_password',
        temporary_password: tempPassword,
      },
    }
  }

  return { status: 400, body: { error: 'Invalid action' } }
}

// Simulates the complete-mandatory-password-change Edge Function
function simulateCompleteMandatoryPasswordChange(
  callerId: string | null,
  newPassword: string | undefined,
  state: MockDatabaseState
): { status: number; body: { success?: boolean; error?: string } } {
  if (!callerId) {
    return { status: 401, body: { error: 'Missing authorization header' } }
  }

  const targetAuth = state.authUsers.get(callerId)
  if (!targetAuth) {
    return { status: 404, body: { error: 'User account not found' } }
  }

  if (!newPassword || newPassword.trim().length < 6) {
    return { status: 400, body: { error: 'Password must be at least 6 characters long' } }
  }

  // Authoritatively clear both app_metadata and user_metadata server-side
  targetAuth.app_metadata.must_change_password = false
  targetAuth.user_metadata.must_change_password = false
  targetAuth.user_metadata.password_changed_at = new Date().toISOString()

  return { status: 200, body: { success: true } }
}

test('Owner Administrative User Management & Deletion Security', async (t) => {
  await t.test('1. Authorizes active gym owners to delete trainer or trainee accounts', () => {
    const state = createInitialMockState()
    const result = simulateAdminDeleteUser('owner-1', 'trainee-1', state)
    assert.equal(result.status, 200)
    assert.equal(result.body.success, true)
    assert.equal(state.profiles.has('trainee-1'), false)
    assert.equal(state.authUsers.has('trainee-1'), false)
  })

  await t.test('2. Rejects unauthenticated callers with 401 Unauthorized', () => {
    const state = createInitialMockState()
    const result = simulateAdminDeleteUser(null, 'trainer-1', state)
    assert.equal(result.status, 401)
    assert.match(result.body.error || '', /Missing authorization header/i)
  })

  await t.test('3. Rejects non-owner callers (trainer or trainee) with 403 Forbidden', () => {
    const state = createInitialMockState()
    const trainerAttempt = simulateAdminDeleteUser('trainer-1', 'trainee-1', state)
    assert.equal(trainerAttempt.status, 403)
    assert.match(trainerAttempt.body.error || '', /Only active gym owners/i)

    const traineeAttempt = simulateAdminDeleteUser('trainee-1', 'trainer-1', state)
    assert.equal(traineeAttempt.status, 403)
    assert.match(traineeAttempt.body.error || '', /Only active gym owners/i)
  })

  await t.test('4. Rejects deactivated gym owners with 403 Forbidden', () => {
    const state = createInitialMockState()
    const result = simulateAdminDeleteUser('owner-inactive', 'trainer-1', state)
    assert.equal(result.status, 403)
    assert.match(result.body.error || '', /Only active gym owners/i)
  })

  await t.test('5. Self-Deletion Protection: strictly blocks Gym Owner from deleting own account', () => {
    const state = createInitialMockState()
    const result = simulateAdminDeleteUser('owner-1', 'owner-1', state)
    assert.equal(result.status, 403)
    assert.match(result.body.error || '', /cannot delete their own account/i)
    assert.equal(state.profiles.has('owner-1'), true)
  })

  await t.test('6. Owner Protection: strictly blocks deleting another Gym Owner account', () => {
    const state = createInitialMockState()
    const result = simulateAdminDeleteUser('owner-1', 'owner-2', state)
    assert.equal(result.status, 403)
    assert.match(result.body.error || '', /Owner accounts can never be deleted/i)
    assert.equal(state.profiles.has('owner-2'), true)
  })

  await t.test('7. Trainer Deletion Plan Preservation: transfers workout and diet plans to Owner to preserve routines', () => {
    const state = createInitialMockState()
    // Verify initial plans point to trainer-1
    assert.equal(state.workoutPlans[0].trainer_id, 'trainer-1')
    assert.equal(state.dietPlans[0].trainer_id, 'trainer-1')

    const result = simulateAdminDeleteUser('owner-1', 'trainer-1', state)
    assert.equal(result.status, 200)

    // Verify plans have been transferred to callerUser (owner-1)
    assert.equal(state.workoutPlans[0].trainer_id, 'owner-1')
    assert.equal(state.workoutPlans[1].trainer_id, 'owner-1')
    assert.equal(state.dietPlans[0].trainer_id, 'owner-1')

    // Confirm trainer is purged from profiles and auth
    assert.equal(state.profiles.has('trainer-1'), false)
    assert.equal(state.authUsers.has('trainer-1'), false)
  })

  await t.test('8. Trainee Deletion: cleans up progress photos and avatar storage', () => {
    const state = createInitialMockState()
    assert.equal(state.storageProgressPhotos.has('trainee-1'), true)
    assert.equal(state.storageAvatars.has('trainee-1'), true)

    const result = simulateAdminDeleteUser('owner-1', 'trainee-1', state)
    assert.equal(result.status, 200)

    assert.equal(state.storageProgressPhotos.has('trainee-1'), false)
    assert.equal(state.storageAvatars.has('trainee-1'), false)
  })
})

test('Owner Password Reset & Mandatory First-Login Password Change Contract', async (t) => {
  await t.test('1. Rejects resetting passwords without owner authorization', () => {
    const state = createInitialMockState()
    const unauthRes = simulateAdminResetPassword(null, 'trainer-1', 'send_reset_link', undefined, state)
    assert.equal(unauthRes.status, 401)

    const nonOwnerRes = simulateAdminResetPassword('trainer-1', 'trainee-1', 'send_reset_link', undefined, state)
    assert.equal(nonOwnerRes.status, 403)
  })

  await t.test('2. Rejects resetting Owner accounts and self-reset via administrative endpoint', () => {
    const state = createInitialMockState()
    const selfRes = simulateAdminResetPassword('owner-1', 'owner-1', 'send_reset_link', undefined, state)
    assert.equal(selfRes.status, 403)
    assert.match(selfRes.body.error || '', /cannot reset their own password/i)

    const otherOwnerRes = simulateAdminResetPassword('owner-1', 'owner-2', 'send_reset_link', undefined, state)
    assert.equal(otherOwnerRes.status, 403)
    assert.match(otherOwnerRes.body.error || '', /Gym Owner passwords cannot be reset/i)
  })

  await t.test('3. Method A (Send Reset Link) succeeds and returns send_reset_link method', () => {
    const state = createInitialMockState()
    const res = simulateAdminResetPassword('owner-1', 'trainer-1', 'send_reset_link', undefined, state)
    assert.equal(res.status, 200)
    assert.equal(res.body.success, true)
    assert.equal(res.body.method, 'send_reset_link')
  })

  await t.test('4. Method B (Set Temporary Password) sets must_change_password flag in user_metadata and app_metadata', () => {
    const state = createInitialMockState()
    const res = simulateAdminResetPassword('owner-1', 'trainee-1', 'set_temporary_password', undefined, state)
    assert.equal(res.status, 200)
    assert.equal(res.body.success, true)
    assert.equal(res.body.method, 'set_temporary_password')
    assert.ok(res.body.temporary_password)

    // Verify metadata was updated
    const targetAuth = state.authUsers.get('trainee-1')!
    assert.equal(targetAuth.user_metadata.must_change_password, true)
    assert.equal(targetAuth.app_metadata.must_change_password, true)
  })

  await t.test('5. Regression: Both metadata flags initially true after admin reset', () => {
    const state = createInitialMockState()
    simulateAdminResetPassword('owner-1', 'trainer-1', 'set_temporary_password', undefined, state)
    const trainerAuth = state.authUsers.get('trainer-1')!

    assert.equal(trainerAuth.user_metadata.must_change_password, true)
    assert.equal(trainerAuth.app_metadata.must_change_password, true)
  })

  await t.test('6. Security Invariant: User CANNOT bypass mandatory screen by editing user_metadata', () => {
    const state = createInitialMockState()
    simulateAdminResetPassword('owner-1', 'trainer-1', 'set_temporary_password', undefined, state)
    const trainerAuth = state.authUsers.get('trainer-1')!

    // Malicious user sends client-side updateUser({ data: { must_change_password: false } })
    trainerAuth.user_metadata.must_change_password = false
    // app_metadata CANNOT be modified by client updateUser in GoTrue
    assert.equal(trainerAuth.app_metadata.must_change_password, true)

    // Route guard checks authoritative app_metadata
    const evaluateRouteAccess = (user: MockAuthUser) => {
      const mustChange = Boolean(user.app_metadata?.must_change_password) || Boolean(user.user_metadata?.must_change_password)
      return mustChange ? 'REDIRECT_RESET_PASSWORD' : 'ALLOW_DASHBOARD'
    }

    assert.equal(evaluateRouteAccess(trainerAuth), 'REDIRECT_RESET_PASSWORD')
  })

  await t.test('7. Regression: Failed password change does NOT clear authoritative flag', () => {
    const state = createInitialMockState()
    simulateAdminResetPassword('owner-1', 'trainer-1', 'set_temporary_password', undefined, state)

    // Attempt password change with invalid short password (< 6 chars)
    const failRes = simulateCompleteMandatoryPasswordChange('trainer-1', '123', state)
    assert.equal(failRes.status, 400)

    const trainerAuth = state.authUsers.get('trainer-1')!
    assert.equal(trainerAuth.app_metadata.must_change_password, true)
    assert.equal(trainerAuth.user_metadata.must_change_password, true)

    const evaluateRouteAccess = (user: MockAuthUser) => {
      const mustChange = Boolean(user.app_metadata?.must_change_password) || Boolean(user.user_metadata?.must_change_password)
      return mustChange ? 'REDIRECT_RESET_PASSWORD' : 'ALLOW_DASHBOARD'
    }
    assert.equal(evaluateRouteAccess(trainerAuth), 'REDIRECT_RESET_PASSWORD')
  })

  await t.test('8. Regression: Authoritative server operation clears BOTH app_metadata and user_metadata', () => {
    const state = createInitialMockState()
    simulateAdminResetPassword('owner-1', 'trainer-1', 'set_temporary_password', undefined, state)

    const successRes = simulateCompleteMandatoryPasswordChange('trainer-1', 'MyBrandNewPassword123!', state)
    assert.equal(successRes.status, 200)
    assert.equal(successRes.body.success, true)

    const trainerAuth = state.authUsers.get('trainer-1')!
    assert.equal(trainerAuth.app_metadata.must_change_password, false)
    assert.equal(trainerAuth.user_metadata.must_change_password, false)
  })

  await t.test('9. Regression: Web and Flutter routes become accessible immediately after flag is cleared', () => {
    const state = createInitialMockState()
    simulateAdminResetPassword('owner-1', 'trainer-1', 'set_temporary_password', undefined, state)

    // Complete password change
    simulateCompleteMandatoryPasswordChange('trainer-1', 'MyBrandNewPassword123!', state)
    const trainerAuth = state.authUsers.get('trainer-1')!

    // Web route guard evaluation
    const checkWebAccess = (user: MockAuthUser) => {
      const mustChange = Boolean(user.app_metadata?.must_change_password) || Boolean(user.user_metadata?.must_change_password)
      return !mustChange
    }

    // Flutter AppAuthState getter evaluation
    const checkFlutterAccess = (user: MockAuthUser) => {
      const mustChange = (user.app_metadata['must_change_password'] == true) || (user.user_metadata['must_change_password'] == true)
      return !mustChange
    }

    assert.equal(checkWebAccess(trainerAuth), true)
    assert.equal(checkFlutterAccess(trainerAuth), true)
  })
})

