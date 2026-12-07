import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { filterTrainees } from './traineeFilter.ts'
import { normalizeTraineeAssignments, type TraineeDetail } from './traineeAssignments.ts'

describe('GymGenie — Trainee Search & Filtering Safety', () => {
  const completeTrainee: TraineeDetail = {
    id: 'trainee-001',
    email: 'alex.smith@example.com',
    full_name: 'Alex Smith',
    role: 'trainee',
    is_active: true,
    phone: '+15551234567',
    avatar_url: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    trainee_profile: {
      id: 'trainee-001',
      date_of_birth: '1995-05-15',
      height: 180,
      weight: 75,
      goal: 'Hypertrophy and strength',
      medical_notes: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
    assignment: {
      id: 'assign-001',
      trainer_id: 'trainer-abc',
      trainee_id: 'trainee-001',
      assigned_at: '2026-01-01T00:00:00Z',
      assigned_by: 'owner-001',
      is_active: true,
    },
  }

  // Defective / Sparse Trainees that previously caused Cannot read properties of undefined (reading 'toLowerCase')
  const traineeWithUndefinedName = {
    ...completeTrainee,
    id: 'trainee-undef-name',
    full_name: undefined as unknown as string,
    email: 'sarah.connor@example.com',
  }

  const traineeWithNullName = {
    ...completeTrainee,
    id: 'trainee-null-name',
    full_name: null as unknown as string,
    email: 'john.doe@example.com',
  }

  const traineeWithUndefinedEmail = {
    ...completeTrainee,
    id: 'trainee-undef-email',
    full_name: 'Kyle Reese',
    email: undefined as unknown as string,
  }

  const traineeWithNullEmail = {
    ...completeTrainee,
    id: 'trainee-null-email',
    full_name: 'Marcus Wright',
    email: null as unknown as string,
  }

  const traineeWithoutProfile = {
    ...completeTrainee,
    id: 'trainee-no-profile',
    full_name: 'Ellen Ripley',
    email: 'ripley@weyland.corp',
    trainee_profile: undefined,
  }

  const traineeWithNullGoal = {
    ...completeTrainee,
    id: 'trainee-null-goal',
    full_name: 'Arthur Dallas',
    email: 'dallas@nostromo.space',
    trainee_profile: {
      ...completeTrainee.trainee_profile!,
      goal: null as unknown as string,
    },
  }

  it('1. Does NOT crash when full_name is undefined or null', () => {
    assert.doesNotThrow(() => {
      const results = filterTrainees([traineeWithUndefinedName, traineeWithNullName], 'alex')
      assert.equal(results.length, 0)
    })

    // Searching for their email should still work
    const results = filterTrainees([traineeWithUndefinedName, traineeWithNullName], 'sarah')
    assert.equal(results.length, 1)
    assert.equal(results[0].id, 'trainee-undef-name')
  })

  it('2. Does NOT crash when email is undefined or null', () => {
    assert.doesNotThrow(() => {
      const results = filterTrainees([traineeWithUndefinedEmail, traineeWithNullEmail], 'test')
      assert.equal(results.length, 0)
    })

    // Searching for their name should still work
    const results = filterTrainees([traineeWithUndefinedEmail, traineeWithNullEmail], 'kyle')
    assert.equal(results.length, 1)
    assert.equal(results[0].id, 'trainee-undef-email')
  })

  it('3. Does NOT crash when trainee_profile or goal is missing or null', () => {
    assert.doesNotThrow(() => {
      const results = filterTrainees([traineeWithoutProfile, traineeWithNullGoal], 'hypertrophy')
      assert.equal(results.length, 0)
    })

    const results = filterTrainees([traineeWithoutProfile, traineeWithNullGoal], 'ripley')
    assert.equal(results.length, 1)
    assert.equal(results[0].id, 'trainee-no-profile')
  })

  it('4. Handles null or undefined entries inside trainees array without crashing', () => {
    const mixedList = [
      null,
      undefined,
      completeTrainee,
      null,
      traineeWithUndefinedName,
    ] as TraineeDetail[]

    assert.doesNotThrow(() => {
      const results = filterTrainees(mixedList, 'alex')
      assert.equal(results.length, 1)
      assert.equal(results[0].id, 'trainee-001')
    })
  })

  it('5. Handles null or undefined trainees collection gracefully', () => {
    assert.deepEqual(filterTrainees(null, 'test'), [])
    assert.deepEqual(filterTrainees(undefined, 'test'), [])
  })

  it('6. Supports case-insensitive search across name, email, phone, and goal', () => {
    // Upper-case query matching lower-case data
    assert.equal(filterTrainees([completeTrainee], 'ALEX').length, 1)
    assert.equal(filterTrainees([completeTrainee], 'SMITH').length, 1)
    assert.equal(filterTrainees([completeTrainee], 'EXAMPLE.COM').length, 1)
    assert.equal(filterTrainees([completeTrainee], '5551234').length, 1)
    assert.equal(filterTrainees([completeTrainee], 'HYPERTROPHY').length, 1)
  })

  it('7. Trims whitespace and returns all valid records on empty search', () => {
    const list = [completeTrainee, traineeWithoutProfile]
    assert.equal(filterTrainees(list, '').length, 2)
    assert.equal(filterTrainees(list, '   ').length, 2)
  })

  it('8. Supports trainerFilter when used on owner page', () => {
    const otherTrainerTrainee: TraineeDetail = {
      ...completeTrainee,
      id: 'trainee-other',
      full_name: 'Other Trainee',
      assignment: {
        ...completeTrainee.assignment!,
        trainer_id: 'trainer-xyz',
      },
    }

    const list = [completeTrainee, otherTrainerTrainee]
    const filteredForAbc = filterTrainees(list, '', 'trainer-abc')
    assert.equal(filteredForAbc.length, 1)
    assert.equal(filteredForAbc[0].id, 'trainee-001')

    const filteredForXyz = filterTrainees(list, '', 'trainer-xyz')
    assert.equal(filteredForXyz.length, 1)
    assert.equal(filteredForXyz[0].id, 'trainee-other')
  })
})

describe('GymGenie — Supabase Relationship Normalization (Array vs Object)', () => {
  const baseAssignment = {
    id: 'assign-100',
    trainer_id: 'trainer-1',
    trainee_id: 'trainee-1',
    is_active: true,
    assigned_at: '2026-01-01T00:00:00Z',
  }

  const baseProfile = {
    id: 'trainee-1',
    full_name: 'Jordan Miller',
    email: 'jordan@example.com',
    role: 'trainee',
    is_active: true,
  }

  const baseSubscription = {
    id: 'sub-1',
    trainee_id: 'trainee-1',
    status: 'active',
    start_date: '2026-01-01',
    end_date: '2026-02-01',
  }

  it('1. Correctly normalizes when Supabase returns trainee as a singular OBJECT', () => {
    const assignments = [
      {
        ...baseAssignment,
        trainee: {
          ...baseProfile,
          trainee_profiles: [{ goal: 'Fat loss', height: 170 }],
        },
      },
    ]

    const normalized = normalizeTraineeAssignments(assignments, [baseSubscription])
    assert.equal(normalized.length, 1)
    assert.equal(normalized[0].id, 'trainee-1')
    assert.equal(normalized[0].full_name, 'Jordan Miller')
    assert.equal(normalized[0].email, 'jordan@example.com')
    assert.equal(normalized[0].trainee_profile?.goal, 'Fat loss')
    assert.equal(normalized[0].current_subscription?.status, 'active')
  })

  it('2. Correctly normalizes when Supabase returns trainee as an ARRAY (PostgREST relation format)', () => {
    // This is the primary defect trigger: PostgREST returning an array for joined table
    const assignments = [
      {
        ...baseAssignment,
        trainee: [
          {
            ...baseProfile,
            trainee_profiles: [{ goal: 'Muscle Gain', height: 185 }],
          },
        ],
      },
    ]

    const normalized = normalizeTraineeAssignments(assignments, [baseSubscription])
    assert.equal(normalized.length, 1)
    // Properties must be lifted to top level, NOT left under key '0'
    assert.equal(normalized[0].id, 'trainee-1')
    assert.equal(normalized[0].full_name, 'Jordan Miller')
    assert.equal(normalized[0].email, 'jordan@example.com')
    assert.equal(normalized[0].trainee_profile?.goal, 'Muscle Gain')
    assert.equal(normalized[0].current_subscription?.status, 'active')
  })

  it('3. Safely skips assignments where trainee profile is NULL (RLS restriction or orphaned assignment)', () => {
    const assignments = [
      {
        ...baseAssignment,
        trainee: null, // RLS denied or deleted
      },
    ]

    const normalized = normalizeTraineeAssignments(assignments, [baseSubscription])
    // Inaccessible/orphaned assignment should be safely filtered, preventing ghost trainee rows with undefined properties
    assert.equal(normalized.length, 0)
  })

  it('4. Handles trainee_profiles whether returned as array, object, or null', () => {
    const assignments = [
      {
        ...baseAssignment,
        id: 'a1',
        trainee_id: 't1',
        trainee: { ...baseProfile, id: 't1', trainee_profiles: [{ goal: 'Array Goal' }] },
      },
      {
        ...baseAssignment,
        id: 'a2',
        trainee_id: 't2',
        trainee: { ...baseProfile, id: 't2', trainee_profiles: { goal: 'Object Goal' } },
      },
      {
        ...baseAssignment,
        id: 'a3',
        trainee_id: 't3',
        trainee: { ...baseProfile, id: 't3', trainee_profiles: null },
      },
    ]

    const normalized = normalizeTraineeAssignments(assignments)
    assert.equal(normalized.length, 3)
    assert.equal(normalized[0].trainee_profile?.goal, 'Array Goal')
    assert.equal(normalized[1].trainee_profile?.goal, 'Object Goal')
    assert.equal(normalized[2].trainee_profile, undefined)
  })

  it('5. Guarantees full_name and email are string fallbacks when missing from profile', () => {
    const assignments = [
      {
        ...baseAssignment,
        trainee: {
          id: 't-sparse',
          role: 'trainee',
          is_active: true,
          full_name: null,
          email: null,
        },
      },
    ]

    const normalized = normalizeTraineeAssignments(assignments)
    assert.equal(normalized.length, 1)
    assert.equal(typeof normalized[0].full_name, 'string')
    assert.equal(normalized[0].full_name, '')
    assert.equal(typeof normalized[0].email, 'string')
    assert.equal(normalized[0].email, '')
  })

  it('6. Handles null, undefined, or empty assignments gracefully', () => {
    assert.deepEqual(normalizeTraineeAssignments(null), [])
    assert.deepEqual(normalizeTraineeAssignments(undefined), [])
    assert.deepEqual(normalizeTraineeAssignments([]), [])
  })
})
