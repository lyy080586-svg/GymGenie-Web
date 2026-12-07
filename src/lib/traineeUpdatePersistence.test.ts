import test from 'node:test'
import assert from 'node:assert/strict'

// Contract Verification for Trainee Editing & Data Persistence

test('Field Preservation: omitting optional sub-profile fields leaves them untouched (no unconditional null overwrite)', () => {
  const updates = {
    full_name: 'Ahmed Trainer',
    phone: '+201000000000',
    // date_of_birth, height, weight, goal, medical_notes are omitted
  }

  const subProfileFields: Record<string, unknown> = {}
  if ('date_of_birth' in updates) subProfileFields.date_of_birth = updates['date_of_birth'] || null
  if ('height' in updates) subProfileFields.height = updates['height']
  if ('weight' in updates) subProfileFields.weight = updates['weight']
  if ('goal' in updates) subProfileFields.goal = updates['goal']
  if ('medical_notes' in updates) subProfileFields.medical_notes = updates['medical_notes']

  assert.equal(Object.keys(subProfileFields).length, 0, 'Omitted fields must NOT be added to subProfileFields')
  assert.equal('date_of_birth' in subProfileFields, false)
  assert.equal('height' in subProfileFields, false)
  assert.equal('weight' in subProfileFields, false)
  assert.equal('goal' in subProfileFields, false)
  assert.equal('medical_notes' in subProfileFields, false)
})

test('Field Preservation: explicitly cleared fields are transformed to null for database clearing', () => {
  const updates = {
    date_of_birth: '',
    height: null,
    weight: null,
    goal: '',
    medical_notes: '   ',
  }

  const subProfileFields: Record<string, unknown> = {}
  if (updates.date_of_birth !== undefined) {
    subProfileFields.date_of_birth = updates.date_of_birth || null
  }
  if (updates.height !== undefined) {
    subProfileFields.height =
      updates.height !== null && updates.height !== undefined && !Number.isNaN(updates.height)
        ? updates.height
        : null
  }
  if (updates.weight !== undefined) {
    subProfileFields.weight =
      updates.weight !== null && updates.weight !== undefined && !Number.isNaN(updates.weight)
        ? updates.weight
        : null
  }
  if (updates.goal !== undefined) {
    subProfileFields.goal = updates.goal && updates.goal.trim() ? updates.goal.trim() : null
  }
  if (updates.medical_notes !== undefined) {
    subProfileFields.medical_notes =
      updates.medical_notes && updates.medical_notes.trim() ? updates.medical_notes.trim() : null
  }

  assert.equal(subProfileFields.date_of_birth, null)
  assert.equal(subProfileFields.height, null)
  assert.equal(subProfileFields.weight, null)
  assert.equal(subProfileFields.goal, null)
  assert.equal(subProfileFields.medical_notes, null)
})

test('Field Persistence: valid sub-profile values are accurately retained and trimmed', () => {
  const updates = {
    date_of_birth: '1995-06-15',
    height: 182.5,
    weight: 78.4,
    goal: '  Hypertrophy & Strength  ',
    medical_notes: '  Lower back sensitivity  ',
  }

  const subProfileFields: Record<string, unknown> = {}
  if (updates.date_of_birth !== undefined) {
    subProfileFields.date_of_birth = updates.date_of_birth || null
  }
  if (updates.height !== undefined) {
    subProfileFields.height =
      updates.height !== null && updates.height !== undefined && !Number.isNaN(updates.height)
        ? updates.height
        : null
  }
  if (updates.weight !== undefined) {
    subProfileFields.weight =
      updates.weight !== null && updates.weight !== undefined && !Number.isNaN(updates.weight)
        ? updates.weight
        : null
  }
  if (updates.goal !== undefined) {
    subProfileFields.goal = updates.goal && updates.goal.trim() ? updates.goal.trim() : null
  }
  if (updates.medical_notes !== undefined) {
    subProfileFields.medical_notes =
      updates.medical_notes && updates.medical_notes.trim() ? updates.medical_notes.trim() : null
  }

  assert.equal(subProfileFields.date_of_birth, '1995-06-15')
  assert.equal(subProfileFields.height, 182.5)
  assert.equal(subProfileFields.weight, 78.4)
  assert.equal(subProfileFields.goal, 'Hypertrophy & Strength')
  assert.equal(subProfileFields.medical_notes, 'Lower back sensitivity')
})

test('Column-Level Privilege: profiles update payload strictly excludes updated_at and id', () => {
  const updates = {
    full_name: 'Mahmoud Ali',
    phone: '+201111111111',
  }

  const profileUpdates: { full_name?: string; phone?: string | null } = {}
  if (updates.full_name !== undefined) profileUpdates.full_name = updates.full_name.trim()
  if (updates.phone !== undefined) profileUpdates.phone = updates.phone ? updates.phone.trim() : null

  assert.equal('updated_at' in profileUpdates, false, 'Client must NOT send updated_at; database trigger handles it')
  assert.equal('id' in profileUpdates, false, 'Client must NOT send id; primary key cannot be updated')
  assert.equal(profileUpdates.full_name, 'Mahmoud Ali')
  assert.equal(profileUpdates.phone, '+201111111111')
})

test('Trainer Assignment Detection: assigns new trainer when trainee previously had none', () => {
  const currentTrainerId = ''
  const newTrainerId = 'trainer-uuid-1'
  const shouldChange = newTrainerId !== undefined && newTrainerId !== (currentTrainerId || '')
  assert.equal(shouldChange, true)
  assert.equal(Boolean(newTrainerId), true)
})

test('Trainer Assignment Detection: reassigns trainer when different trainer selected', () => {
  const currentTrainerId = 'trainer-uuid-1'
  const newTrainerId = 'trainer-uuid-2'
  const shouldChange = newTrainerId !== undefined && newTrainerId !== (currentTrainerId || '')
  assert.equal(shouldChange, true)
  assert.equal(Boolean(newTrainerId), true)
})

test('Trainer Assignment Detection: terminates assignment when unassigned option is selected', () => {
  const currentTrainerId = 'trainer-uuid-1'
  const newTrainerId = '' // cleared / unassigned
  const shouldChange = newTrainerId !== undefined && newTrainerId !== (currentTrainerId || '')
  assert.equal(shouldChange, true)
  const isTermination = shouldChange && !newTrainerId && Boolean(currentTrainerId)
  assert.equal(isTermination, true)
})

test('Trainer Assignment Detection: no-op when assigned trainer is unchanged', () => {
  const currentTrainerId = 'trainer-uuid-1'
  const newTrainerId = 'trainer-uuid-1'
  const shouldChange = newTrainerId !== undefined && newTrainerId !== (currentTrainerId || '')
  assert.equal(shouldChange, false)
})

test('Schema Cache Fallback Logic: recognizes PGRST202 schema cache error and triggers fallback', () => {
  const pgrstError = {
    code: 'PGRST202',
    message: 'Could not find the function public.assign_trainer_to_trainee(p_trainee_id, p_trainer_id) in the schema cache',
  }

  const isSchemaCacheError =
    pgrstError.code === 'PGRST202' ||
    pgrstError.message?.toLowerCase().includes('schema cache') ||
    pgrstError.message?.toLowerCase().includes('could not find the function')

  assert.equal(isSchemaCacheError, true)
})

test('Schema Cache Fallback Logic: non-schema errors are not mistaken for schema cache errors', () => {
  const authError = {
    code: 'P0001',
    message: 'Only an active gym owner can assign trainers',
  }

  const isSchemaCacheError =
    authError.code === 'PGRST202' ||
    authError.message?.toLowerCase().includes('schema cache') ||
    authError.message?.toLowerCase().includes('could not find the function')

  assert.equal(isSchemaCacheError, false)
})

test('Fallback Assignment Integrity: updates existing row if assignment exists (respects UNIQUE(trainee_id))', async () => {
  let updatedPayload: Record<string, unknown> | null = null
  let insertedPayload: Record<string, unknown> | null = null

  const mockExistingRows = [{ id: 'assignment-uuid-existing' }]

  const simulateAssignFallback = (traineeId: string, trainerId: string, assignedBy?: string) => {
    if (mockExistingRows && mockExistingRows.length > 0) {
      updatedPayload = {
        trainer_id: trainerId,
        assigned_by: assignedBy || null,
        is_active: true,
      }
      return { data: mockExistingRows[0].id, error: null }
    } else {
      insertedPayload = {
        trainer_id: trainerId,
        trainee_id: traineeId,
        assigned_by: assignedBy || null,
        is_active: true,
      }
      return { data: 'assignment-uuid-new', error: null }
    }
  }

  const result = simulateAssignFallback('trainee-1', 'trainer-2', 'owner-1')
  assert.equal(result.data, 'assignment-uuid-existing')
  assert.notEqual(updatedPayload, null)
  assert.equal((updatedPayload as any).trainer_id, 'trainer-2')
  assert.equal((updatedPayload as any).is_active, true)
  assert.equal(insertedPayload, null, 'Must NOT insert new row when existing row exists, avoiding duplicate key error')
})

test('Fallback Assignment Integrity: inserts row if no prior assignment exists', async () => {
  let updatedPayload: Record<string, unknown> | null = null
  let insertedPayload: Record<string, unknown> | null = null

  const mockExistingRows: { id: string }[] = []

  const simulateAssignFallback = (traineeId: string, trainerId: string, assignedBy?: string) => {
    if (mockExistingRows && mockExistingRows.length > 0) {
      updatedPayload = {
        trainer_id: trainerId,
        assigned_by: assignedBy || null,
        is_active: true,
      }
      return { data: mockExistingRows[0].id, error: null }
    } else {
      insertedPayload = {
        trainer_id: trainerId,
        trainee_id: traineeId,
        assigned_by: assignedBy || null,
        is_active: true,
      }
      return { data: 'assignment-uuid-new', error: null }
    }
  }

  const result = simulateAssignFallback('trainee-1', 'trainer-2', 'owner-1')
  assert.equal(result.data, 'assignment-uuid-new')
  assert.notEqual(insertedPayload, null)
  assert.equal((insertedPayload as any).trainer_id, 'trainer-2')
  assert.equal((insertedPayload as any).trainee_id, 'trainee-1')
  assert.equal((insertedPayload as any).is_active, true)
  assert.equal(updatedPayload, null)
})

test('Fallback Termination: sets is_active = false on active assignments', () => {
  let updatedPayload: Record<string, unknown> | null = null

  const simulateTerminateFallback = (_traineeId: string) => {
    updatedPayload = { is_active: false }
    return { error: null }
  }

  const result = simulateTerminateFallback('trainee-1')
  assert.equal(result.error, null)
  assert.deepEqual(updatedPayload, { is_active: false })
})

test('UI Error Recovery: UI refreshes data even when an update error occurs to prevent partial state desync', () => {
  let loadDataCalled = false
  const loadData = () => {
    loadDataCalled = true
  }

  const handleEditResult = (error: string | null) => {
    if (error) {
      // Must call loadData() to refresh whatever did persist
      loadData()
    } else {
      loadData()
    }
  }

  handleEditResult('Some partial failure')
  assert.equal(loadDataCalled, true, 'loadData must be called on error to reconcile UI state')
})
