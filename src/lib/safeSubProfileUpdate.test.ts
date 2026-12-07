import test from 'node:test'
import assert from 'node:assert/strict'
import { safeUpdateOrInsertSubProfile, type SupabaseLikeClient } from './safeSubProfileUpdate.ts'

test('safeUpdateOrInsertSubProfile: updates existing row without passing id in update payload', async () => {
  let updatePayload: Record<string, unknown> | null = null
  let filterColumn: string | null = null
  let filterValue: string | null = null
  let insertCalled = false

  const mockClient: SupabaseLikeClient = {
    from: (_table: string) => ({
      update: (values: Record<string, unknown>) => {
        updatePayload = values
        return {
          eq: (col: string, val: string) => {
            filterColumn = col
            filterValue = val
            return {
              select: async (_cols: string) => ({
                data: [{ id: 'trainee-uuid-1' }],
                error: null,
              }),
            }
          },
        }
      },
      insert: async (_values: Record<string, unknown>) => {
        insertCalled = true
        return { error: null }
      },
    }),
  }

  const result = await safeUpdateOrInsertSubProfile(
    mockClient,
    'trainee_profiles',
    'trainee-uuid-1',
    {
      id: 'should-be-stripped',
      date_of_birth: '1995-05-15',
      height: 180,
      weight: 75,
    }
  )

  assert.equal(result.error, null)
  assert.equal(insertCalled, false, 'Should not insert if row already exists')
  assert.equal(filterColumn, 'id')
  assert.equal(filterValue, 'trainee-uuid-1')
  assert.equal(updatePayload !== null, true)
  assert.equal('id' in updatePayload!, false, 'id must NEVER be included in update payload')
  assert.equal(updatePayload!['date_of_birth'], '1995-05-15')
  assert.equal(updatePayload!['height'], 180)
  assert.equal(updatePayload!['weight'], 75)
})

test('safeUpdateOrInsertSubProfile: inserts when row is missing (0 rows updated)', async () => {
  let insertPayload: Record<string, unknown> | null = null

  const mockClient: SupabaseLikeClient = {
    from: (_table: string) => ({
      update: (_values: Record<string, unknown>) => ({
        eq: (_col: string, _val: string) => ({
          select: async (_cols: string) => ({
            data: [], // 0 rows updated
            error: null,
          }),
        }),
      }),
      insert: async (values: Record<string, unknown>) => {
        insertPayload = values
        return { error: null }
      },
    }),
  }

  const result = await safeUpdateOrInsertSubProfile(
    mockClient,
    'trainer_profiles',
    'trainer-uuid-2',
    {
      specialization: 'HIIT & Strength',
      bio: 'Experienced fitness coach',
    }
  )

  assert.equal(result.error, null)
  assert.equal(insertPayload !== null, true)
  assert.equal(insertPayload!['id'], 'trainer-uuid-2', 'id must be supplied on INSERT to link foreign key')
  assert.equal(insertPayload!['specialization'], 'HIIT & Strength')
  assert.equal(insertPayload!['bio'], 'Experienced fitness coach')
})

test('safeUpdateOrInsertSubProfile: handles duplicate-key race condition on INSERT by retrying UPDATE', async () => {
  let updateAttempts = 0

  const mockClient: SupabaseLikeClient = {
    from: (_table: string) => ({
      update: (_values: Record<string, unknown>) => {
        updateAttempts++
        return {
          eq: (_col: string, _val: string) => ({
            select: async (_cols: string) => ({
              data: updateAttempts === 1 ? [] : [{ id: 'trainer-uuid-3' }],
              error: null,
            }),
            // For retry update without chained select:
            then: (onfulfilled: (res: { error: null }) => unknown) => onfulfilled({ error: null }),
          } as any),
        }
      },
      insert: async (_values: Record<string, unknown>) => {
        // Simulate concurrent writer inserting before our INSERT
        return {
          error: {
            code: '23505',
            message: 'duplicate key value violates unique constraint "trainer_profiles_pkey"',
          },
        }
      },
    }),
  }

  const result = await safeUpdateOrInsertSubProfile(
    mockClient,
    'trainer_profiles',
    'trainer-uuid-3',
    {
      specialization: 'Pilates',
      bio: 'Certified instructor',
    }
  )

  assert.equal(result.error, null)
  assert.equal(updateAttempts >= 2, true, 'Must retry UPDATE after duplicate-key race condition')
})

test('safeUpdateOrInsertSubProfile: preserves specific Supabase error message from UPDATE failure', async () => {
  const specificMessage = 'new row violates row-level security policy for table "trainee_profiles"'

  const mockClient: SupabaseLikeClient = {
    from: (_table: string) => ({
      update: (_values: Record<string, unknown>) => ({
        eq: (_col: string, _val: string) => ({
          select: async (_cols: string) => ({
            data: null,
            error: {
              code: '42501',
              message: specificMessage,
            },
          }),
        }),
      }),
      insert: async () => ({ error: null }),
    }),
  }

  const result = await safeUpdateOrInsertSubProfile(
    mockClient,
    'trainee_profiles',
    'trainee-uuid-4',
    { height: 175 }
  )

  assert.equal(result.error, specificMessage)
})

test('safeUpdateOrInsertSubProfile: preserves specific Supabase error message from non-duplicate INSERT failure', async () => {
  const specificMessage = 'insert or update on table "trainee_profiles" violates foreign key constraint'

  const mockClient: SupabaseLikeClient = {
    from: (_table: string) => ({
      update: (_values: Record<string, unknown>) => ({
        eq: (_col: string, _val: string) => ({
          select: async (_cols: string) => ({
            data: [],
            error: null,
          }),
        }),
      }),
      insert: async () => ({
        error: {
          code: '23503',
          message: specificMessage,
        },
      }),
    }),
  }

  const result = await safeUpdateOrInsertSubProfile(
    mockClient,
    'trainee_profiles',
    'trainee-uuid-5',
    { height: 175 }
  )

  assert.equal(result.error, specificMessage)
})
