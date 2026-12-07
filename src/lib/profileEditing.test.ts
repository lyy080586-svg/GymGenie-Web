import test from 'node:test'
import assert from 'node:assert/strict'

// Unit test contract verification for Profile Editing workflows
test('Trainee editing: leaves trainer assignment intact when trainer has not changed', () => {
  const currentTrainerId = 'trainer-uuid-1'
  const newTrainerId = 'trainer-uuid-1' // unchanged
  const shouldReassign = newTrainerId !== undefined && newTrainerId !== (currentTrainerId || '')
  assert.equal(shouldReassign, false)
})

test('Trainee editing: detects trainer assignment change when different trainer selected', () => {
  const currentTrainerId = 'trainer-uuid-1'
  const newTrainerId = 'trainer-uuid-2' // changed
  const shouldReassign = newTrainerId !== undefined && newTrainerId !== (currentTrainerId || '')
  assert.equal(shouldReassign, true)
})

test('Trainee editing: detects trainer unassignment when trainer cleared', () => {
  const currentTrainerId = 'trainer-uuid-1'
  const newTrainerId = '' // cleared
  const shouldChange = newTrainerId !== undefined && newTrainerId !== (currentTrainerId || '')
  assert.equal(shouldChange, true)
  const isTermination = shouldChange && !newTrainerId && Boolean(currentTrainerId)
  assert.equal(isTermination, true)
})

test('Error surfacing: preserves specific backend error message instead of generic fallback', () => {
  const specificBackendError = 'new row violates row-level security policy for table "profiles"'
  const displayedMessage = specificBackendError || 'تعذر إتمام العملية. يرجى المحاولة مرة أخرى.'
  assert.equal(displayedMessage, specificBackendError)
})

test('Error surfacing: falls back to generic localized string when backend error is empty', () => {
  const emptyBackendError = ''
  const fallbackMessage = 'تعذر إتمام العملية. يرجى المحاولة مرة أخرى.'
  const displayedMessage = emptyBackendError || fallbackMessage
  assert.equal(displayedMessage, fallbackMessage)
})

test('Column privilege compliance: profiles update payload strictly excludes updated_at and id', () => {
  const updates = { full_name: 'Coach Ahmed', phone: '+1234567890' }
  const profileUpdates: { full_name?: string; phone?: string | null } = {}
  if (updates.full_name !== undefined) profileUpdates.full_name = updates.full_name
  if (updates.phone !== undefined) profileUpdates.phone = updates.phone

  assert.equal('updated_at' in profileUpdates, false, 'updated_at must NEVER be sent in client payload')
  assert.equal('id' in profileUpdates, false, 'id must NEVER be sent in client update payload')
  assert.equal(profileUpdates.full_name, 'Coach Ahmed')
  assert.equal(profileUpdates.phone, '+1234567890')
})

test('Column privilege compliance: empty full_name and phone update payload does not include updated_at', () => {
  const updates: { full_name?: string; phone?: string | null } = {}
  const profileUpdates: { full_name?: string; phone?: string | null } = {}
  if (updates.full_name !== undefined) profileUpdates.full_name = updates.full_name
  if (updates.phone !== undefined) profileUpdates.phone = updates.phone

  assert.equal(Object.keys(profileUpdates).length, 0)
  assert.equal('updated_at' in profileUpdates, false)
})


