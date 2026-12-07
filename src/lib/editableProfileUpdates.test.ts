import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEditableProfileUpdates } from './editableProfileUpdates.ts'

test('allows existing profile settings and avatar fields', () => {
  assert.deepEqual(validateEditableProfileUpdates({ full_name: 'Member', phone: null, avatar_url: '/avatar.png' }), {
    valid: true,
    updates: { full_name: 'Member', phone: null, avatar_url: '/avatar.png' },
  })
})

test('rejects status, role, transition, and unexpected runtime fields', () => {
  for (const field of [
    'role',
    'is_active',
    'status_version',
    'status_operation_token',
    'status_operation_state',
    'status_requested_active',
    'status_operation_expires_at',
    'email',
  ]) {
    assert.deepEqual(validateEditableProfileUpdates({ [field]: true }), { valid: false }, field)
  }
})

test('rejects non-object and empty runtime values safely', () => {
  assert.deepEqual(validateEditableProfileUpdates(null), { valid: false })
  assert.deepEqual(validateEditableProfileUpdates([]), { valid: false })
  assert.deepEqual(validateEditableProfileUpdates('invalid'), { valid: false })
})
