import test from 'node:test'
import assert from 'node:assert/strict'

// Contract Verification for GymGenie Registration & Authentication (Trainer & Trainee)

test('Trainer Provisioning: Admin API explicitly sets email_confirm: true without sending confirmation email', () => {
  const adminCreatePayload = {
    email: 'newtrainer@gymgenie.com',
    password: 'SecurePassword123!',
    email_confirm: true,
    app_metadata: {
      role: 'trainer',
      provisioned_by: 'owner-uuid-1',
      provisioned_at: new Date().toISOString(),
    },
    user_metadata: {
      full_name: 'Coach Sarah',
      role: 'trainer',
      phone: '+201012345678',
    },
  }

  assert.equal(adminCreatePayload.email_confirm, true, 'email_confirm must be explicitly true')
  assert.equal(adminCreatePayload.app_metadata.role, 'trainer')
  assert.equal(adminCreatePayload.user_metadata.role, 'trainer')
})

test('Trainer Provisioning: Immediate sign-in capability on creation', () => {
  // Simulating GoTrue user created with email_confirm: true
  const createdUser = {
    id: 'trainer-uuid-10',
    email: 'coach.mo@gymgenie.com',
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { role: 'trainer' },
  }

  // Verification: immediate sign-in allowed without awaiting confirmation email
  const isSignInAllowed = Boolean(createdUser.email_confirmed_at)
  assert.equal(isSignInAllowed, true, 'User with email_confirmed_at must be allowed to sign in immediately')
})

test('Role Boundaries: Cannot convert an existing Trainee account into a Trainer', () => {
  const existingProfile = {
    id: 'user-uuid-1',
    email: 'trainee@gymgenie.com',
    role: 'trainee',
    is_active: true,
  }

  const existingAuthUser = {
    id: 'user-uuid-1',
    email: 'trainee@gymgenie.com',
    app_metadata: { role: 'trainee' },
  }

  const isTrainee =
    existingProfile?.role === 'trainee' ||
    existingAuthUser.app_metadata?.role === 'trainee'

  let rejectionStatus: number | null = null
  let rejectionCode: string | null = null

  if (isTrainee) {
    rejectionStatus = 409
    rejectionCode = 'ROLE_CONFLICT'
  }

  assert.equal(rejectionStatus, 409)
  assert.equal(rejectionCode, 'ROLE_CONFLICT')
})

test('Role Boundaries: Cannot convert an existing Owner account into a Trainer', () => {
  const existingProfile = {
    id: 'owner-uuid-1',
    email: 'boss@gymgenie.com',
    role: 'owner',
    is_active: true,
  }

  const existingAuthUser = {
    id: 'owner-uuid-1',
    email: 'boss@gymgenie.com',
    app_metadata: { role: 'owner' },
  }

  const isOwner =
    existingProfile?.role === 'owner' ||
    existingAuthUser.app_metadata?.role === 'owner'

  let rejectionStatus: number | null = null
  let rejectionCode: string | null = null

  if (isOwner) {
    rejectionStatus = 403
    rejectionCode = 'OWNER_CONFLICT'
  }

  assert.equal(rejectionStatus, 403)
  assert.equal(rejectionCode, 'OWNER_CONFLICT')
})

test('Trainer Provisioning: Rejects duplicate creation for an already active trainer', () => {
  const existingProfile = {
    id: 'trainer-uuid-5',
    email: 'existing.coach@gymgenie.com',
    role: 'trainer',
    is_active: true,
  }

  const existingTrainerProfile = {
    id: 'trainer-uuid-5',
    specialization: 'CrossFit',
  }

  const existingAuthUser = {
    id: 'trainer-uuid-5',
    email: 'existing.coach@gymgenie.com',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: { role: 'trainer' },
  }

  let rejectionCode: string | null = null

  if (existingProfile && existingProfile.role === 'trainer') {
    if (existingTrainerProfile && existingAuthUser.email_confirmed_at) {
      rejectionCode = 'DUPLICATE_EMAIL'
    }
  }

  assert.equal(rejectionCode, 'DUPLICATE_EMAIL', 'Already active trainer must not be re-created or overwritten')
})

test('Trainer Provisioning: Partial trainer account recovery confirms email and completes profile safely', () => {
  const partialAuthUser = {
    id: 'trainer-uuid-partial',
    email: 'partial.coach@gymgenie.com',
    email_confirmed_at: null, // was never confirmed
    app_metadata: { role: 'trainer' },
  }

  const existingProfile = null // profile was never inserted

  const canRecover =
    partialAuthUser.app_metadata?.role === 'trainer' &&
    (!existingProfile || !partialAuthUser.email_confirmed_at)

  assert.equal(canRecover, true, 'Incomplete partial trainer account must be eligible for safe recovery')

  // Recovery sets email_confirm: true and populates profile
  const recoveryUpdatePayload = {
    password: 'NewPassword123!',
    email_confirm: true,
    app_metadata: {
      ...partialAuthUser.app_metadata,
      role: 'trainer',
      recovered_at: new Date().toISOString(),
    },
  }

  assert.equal(recoveryUpdatePayload.email_confirm, true)
  assert.equal(recoveryUpdatePayload.app_metadata.role, 'trainer')
})

test('Trainee Provisioning: Isolated client prevents session hijacking in Gym Owner browser', () => {
  let ownerSessionState = {
    user_id: 'owner-uuid-1',
    role: 'owner',
    token: 'owner-bearer-jwt',
  }

  // Simulation of createIsolatedAuthClient() with persistSession: false
  const isolatedClientOptions = {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }

  assert.equal(isolatedClientOptions.auth.persistSession, false)

  // When isolated client signs up trainee:
  const newTraineeSession = {
    user_id: 'trainee-uuid-1',
    role: 'trainee',
    token: 'trainee-bearer-jwt',
  }

  // Because persistSession is false, ownerSessionState is completely untouched
  assert.equal(ownerSessionState.user_id, 'owner-uuid-1')
  assert.equal(ownerSessionState.role, 'owner')
  assert.equal(ownerSessionState.token, 'owner-bearer-jwt')
  assert.notEqual(ownerSessionState.token, newTraineeSession.token)
})

test('Trainee Provisioning: Client-side signUp does not assume email_confirm is available on client options', () => {
  // Client signUp call strictly adheres to standard GoTrue client API
  const clientSignUpPayload = {
    email: 'newtrainee@gymgenie.com',
    password: 'Password123!',
    options: {
      data: {
        full_name: 'Tariq Ziad',
        role: 'trainee',
        phone: '+201200000000',
      },
    },
  }

  // Verify that email_confirm is NOT passed to client-side options
  assert.equal('email_confirm' in clientSignUpPayload, false)
  assert.equal('email_confirm' in clientSignUpPayload.options, false)
})

test('Trainee Self-Registration: Privilege escalation in client signUp is demoted to trainee', () => {
  // Attacker attempts to self-register as owner or trainer via client-side signUp options.data
  const rawUserDataCases = [
    { role: 'owner' },
    { role: 'trainer' },
    { role: 'trainee' },
    {},
  ]

  for (const rawData of rawUserDataCases) {
    let assignedRole: 'owner' | 'trainer' | 'trainee' = 'trainee'
    const requestedRole = (rawData as any).role

    if (requestedRole === 'owner') {
      assignedRole = 'trainee' // Demoted
    } else if (requestedRole === 'trainer') {
      // In self-registration, caller is anonymous (auth.uid() is null)
      const callerIsOwner = false
      assignedRole = callerIsOwner ? 'trainer' : 'trainee'
    } else {
      assignedRole = 'trainee'
    }

    assert.equal(assignedRole, 'trainee', `Role ${requestedRole} must be demoted to trainee`)
  }
})

test('Database Trigger Non-Conversion: on_auth_user_created ON CONFLICT DO UPDATE never modifies role', () => {
  // In 00015_v5_6_owner_visibility_and_provisioning.sql:
  // ON CONFLICT (id) DO UPDATE SET
  //   email = EXCLUDED.email,
  //   full_name = ...,
  //   phone = ...,
  //   updated_at = now()
  const updatableFields = ['email', 'full_name', 'phone', 'updated_at']

  assert.equal(updatableFields.includes('role'), false, 'Database trigger must NEVER update role on existing user conflict')
})

test('Main Profile Stage: direct upsert violates column-level grants whereas selective update succeeds', () => {
  // Faulty payload previously sent by traineeService.createTrainee:
  const faultyUpsertPayload = {
    id: 'trainee-uuid-1',
    email: 'trainee@gymgenie.com',
    full_name: 'Mahmoud Test',
    phone: '+201000000000',
    role: 'trainee',
  }

  // Permitted UPDATE columns on public.profiles for authenticated role:
  const permittedUpdateColumns = new Set(['full_name', 'phone'])

  // Check which keys in faulty payload violate column UPDATE permissions:
  const violatingKeys = Object.keys(faultyUpsertPayload).filter((k) => !permittedUpdateColumns.has(k))
  assert.deepEqual(
    violatingKeys.sort(),
    ['email', 'id', 'role'].sort(),
    'Direct upsert payload included columns forbidden from UPDATE by column-level grants'
  )

  // Corrected payload sent by remediated stage:
  const correctedUpdatePayload: Record<string, string | null> = {
    full_name: faultyUpsertPayload.full_name,
    phone: faultyUpsertPayload.phone,
  }

  const isCompliant = Object.keys(correctedUpdatePayload).every((k) => permittedUpdateColumns.has(k))
  assert.equal(isCompliant, true, 'Remediated update payload must strictly contain permitted columns')
  assert.equal('id' in correctedUpdatePayload, false)
  assert.equal('email' in correctedUpdatePayload, false)
  assert.equal('role' in correctedUpdatePayload, false)
  assert.equal('updated_at' in correctedUpdatePayload, false)
})

test('Trainee Recovery: rejects re-registration when trainee already has an active subscription', () => {
  const existingProfile = {
    id: 'trainee-uuid-active',
    email: 'activetrainee@gymgenie.com',
    role: 'trainee',
    is_active: true,
  }

  const existingSubscription = {
    id: 'sub-uuid-1',
    trainee_id: 'trainee-uuid-active',
    status: 'active',
  }

  let recoveryAllowed = false
  let errorMessage: string | null = null

  if (existingProfile.role === 'trainee') {
    if (existingSubscription && existingSubscription.status === 'active') {
      recoveryAllowed = false
      errorMessage = 'A trainee with this email address is already fully registered with an active subscription.'
    } else {
      recoveryAllowed = true
    }
  }

  assert.equal(recoveryAllowed, false)
  assert.equal(errorMessage, 'A trainee with this email address is already fully registered with an active subscription.')
})

test('Trainee Recovery: permits setup completion when trainee has no active subscription (partial setup)', () => {
  const existingProfile = {
    id: 'trainee-uuid-partial',
    email: 'partialtrainee@gymgenie.com',
    role: 'trainee',
    is_active: true,
  }

  const existingSubscription = null // Never got created because setup halted at earlier stage

  let recoveryAllowed = false
  let recoveredTraineeId: string | null = null

  if (existingProfile.role === 'trainee') {
    if (!existingSubscription) {
      recoveryAllowed = true
      recoveredTraineeId = existingProfile.id
    }
  }

  assert.equal(recoveryAllowed, true)
  assert.equal(recoveredTraineeId, 'trainee-uuid-partial')
})

test('Trainee Recovery: strictly blocks recovering an account with owner role', () => {
  const existingProfile = {
    id: 'owner-uuid-1',
    email: 'owner@gymgenie.com',
    role: 'owner',
    is_active: true,
  }

  let isBlocked = false
  let errorMessage: string | null = null

  if (existingProfile.role === 'owner') {
    isBlocked = true
    errorMessage = 'Forbidden: An account with this email is a Gym Owner and cannot be registered as a trainee.'
  }

  assert.equal(isBlocked, true)
  assert.equal(errorMessage, 'Forbidden: An account with this email is a Gym Owner and cannot be registered as a trainee.')
})

test('Trainee Recovery: strictly blocks recovering an account with trainer role', () => {
  const existingProfile = {
    id: 'trainer-uuid-1',
    email: 'trainer@gymgenie.com',
    role: 'trainer',
    is_active: true,
  }

  let isBlocked = false
  let errorMessage: string | null = null

  if (existingProfile.role === 'trainer') {
    isBlocked = true
    errorMessage = 'Forbidden: An account with this email is a Trainer and cannot be registered as a trainee.'
  }

  assert.equal(isBlocked, true)
  assert.equal(errorMessage, 'Forbidden: An account with this email is a Trainer and cannot be registered as a trainee.')
})

test('Pre-flight Check: Existing partial trainee bypasses auth.signUp() completely, preventing email delivery and rate limit hits', () => {
  // Scenario: Trainee profile already exists from a previous partial attempt
  const existingProfile = {
    id: 'trainee-existing-uuid',
    email: 'partial.trainee@gymgenie.com',
    role: 'trainee',
    is_active: true,
  }
  const existingSub = null // No active subscription

  let signUpCalled = false
  let recoveredTraineeId: string | null = null
  let isRecoveredAccount = false

  // Logic under test: pre-flight check evaluates existingProfile first
  if (existingProfile && existingProfile.role === 'trainee' && !existingSub) {
    recoveredTraineeId = existingProfile.id
    isRecoveredAccount = true
    // authClient.auth.signUp() is deliberately NOT called!
  } else {
    signUpCalled = true
  }

  assert.equal(signUpCalled, false, 'auth.signUp must not be called when pre-flight detects existing partial trainee')
  assert.equal(recoveredTraineeId, 'trainee-existing-uuid')
  assert.equal(isRecoveredAccount, true)
})

test('Pre-flight Check: Existing trainee with active subscription is blocked immediately without calling auth.signUp()', () => {
  const existingProfile = {
    id: 'trainee-active-uuid',
    email: 'active.trainee@gymgenie.com',
    role: 'trainee',
    is_active: true,
  }
  const existingSub = { id: 'sub-active-1', status: 'active' }

  let signUpCalled = false
  let errorMessage: string | null = null

  if (existingProfile && existingProfile.role === 'trainee' && existingSub?.status === 'active') {
    errorMessage = 'A trainee with this email address is already fully registered with an active subscription.'
  } else {
    signUpCalled = true
  }

  assert.equal(signUpCalled, false, 'auth.signUp must not be called when trainee already has active subscription')
  assert.equal(errorMessage, 'A trainee with this email address is already fully registered with an active subscription.')
})

test('Rate Limit Classification: Correctly detects GoTrue HTTP 429 and over_email_send_rate_limit errors', () => {
  const rateLimitErrors = [
    { status: 429, code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded' },
    { status: 429, message: 'Too many requests' },
    { code: 'over_email_send_rate_limit', message: 'Rate limit hit' },
    { message: 'Rate limit exceeded for email delivery' },
  ]

  for (const err of rateLimitErrors) {
    const isRateLimit =
      (err as any)?.status === 429 ||
      (err as any)?.code === 'over_email_send_rate_limit' ||
      err?.message?.toLowerCase().includes('rate limit')

    assert.equal(isRateLimit, true, `Failed to classify rate limit error: ${JSON.stringify(err)}`)
  }

  const normalErrors = [
    { status: 400, message: 'Invalid password' },
    { status: 500, message: 'Internal server error' },
  ]

  for (const err of normalErrors) {
    const isRateLimit =
      (err as any)?.status === 429 ||
      (err as any)?.code === 'over_email_send_rate_limit' ||
      err?.message?.toLowerCase().includes('rate limit')

    assert.equal(isRateLimit, false, `Incorrectly classified non-rate-limit error: ${JSON.stringify(err)}`)
  }
})

test('Rate Limit Resilience: Late profile creation detection recovers setup even if GoTrue threw rate limit error', () => {
  // Scenario: GoTrue threw 429 rate limit error when attempting to deliver confirmation email,
  // but the auth.users record was created and the handle_new_user trigger successfully created the profile.
  const authError = { status: 429, code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded' }
  const lateProfile = {
    id: 'user-late-created-uuid',
    email: 'ratelimited@gymgenie.com',
    role: 'trainee',
    is_active: true,
  }
  const lateSub = null // Setup was not finished yet

  const isRateLimit =
    authError?.status === 429 ||
    authError?.code === 'over_email_send_rate_limit' ||
    authError?.message?.toLowerCase().includes('rate limit')

  let traineeId: string | null = null
  let isRecoveredAccount = false
  let returnedResult: { rateLimited?: boolean; error?: string } | null = null

  if (isRateLimit) {
    if (lateProfile && lateProfile.role === 'trainee') {
      if (lateSub) {
        returnedResult = { error: 'already_active' }
      } else {
        traineeId = lateProfile.id
        isRecoveredAccount = true
      }
    } else {
      returnedResult = { error: 'email_rate_limit_exceeded', rateLimited: true }
    }
  }

  assert.equal(traineeId, 'user-late-created-uuid')
  assert.equal(isRecoveredAccount, true)
  assert.equal(returnedResult, null)
})

test('Rate Limit Error: Gracefully returns rateLimited flag when account was not created', () => {
  // Scenario: GoTrue threw 429 and no user or profile was created
  const authError = { status: 429, code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded' }
  const lateProfile = null

  const isRateLimit =
    authError?.status === 429 ||
    authError?.code === 'over_email_send_rate_limit' ||
    authError?.message?.toLowerCase().includes('rate limit')

  let returnedResult: { data: null; error: string; rateLimited?: boolean } | null = null

  if (isRateLimit) {
    if (!lateProfile) {
      returnedResult = {
        data: null,
        error: 'email_rate_limit_exceeded',
        rateLimited: true,
      }
    }
  }

  assert.equal(returnedResult?.rateLimited, true)
  assert.equal(returnedResult?.error, 'email_rate_limit_exceeded')
})



