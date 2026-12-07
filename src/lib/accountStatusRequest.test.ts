import test from 'node:test'
import assert from 'node:assert/strict'
import { invokeAccountStatus } from './accountStatusRequest.ts'

test('confirms activation and deactivation only from the Edge Function success contract', async () => {
  for (const isActive of [true, false]) {
    let requestBody: { profile_id: string; is_active: boolean } | undefined
    const result = await invokeAccountStatus(async (body) => {
      requestBody = body
      return { data: { success: true, operation_token: 'opaque-token', status_version: 4 }, error: null, httpOk: true }
    }, 'profile-id', isActive)

    assert.equal(result.outcome, 'succeeded')
    assert.deepEqual(requestBody, { profile_id: 'profile-id', is_active: isActive })
    assert.equal(result.operationToken, 'opaque-token')
    assert.equal(result.statusVersion, 4)
  }
})

test('classifies authentication, authorization, validation, and conflict responses', async () => {
  for (const [status, category] of [
    [401, 'authentication'],
    [403, 'authorization'],
    [400, 'validation'],
    [423, 'conflict'],
  ] as const) {
    const result = await invokeAccountStatus(async () => ({
      data: null,
      error: { context: new Response(JSON.stringify({ error: 'rejected' }), { status }) },
    }), 'profile-id', false)

    assert.equal(result.outcome, 'rejected')
    assert.equal(result.category, category)
  }
})

test('reports reconciliation-required responses distinctly', async () => {
  const result = await invokeAccountStatus(async () => ({
    data: null,
    error: {
      context: new Response(JSON.stringify({ reconciliation_required: true, operation_token: 'token-2' }), {
        status: 500,
      }),
    },
    httpOk: false,
  }), 'profile-id', false)

  assert.equal(result.outcome, 'reconciliation_required')
  assert.equal(result.operationToken, 'token-2')
})

test('never retries after a timeout or ambiguous server response', async () => {
  let calls = 0
  const timedOut = await invokeAccountStatus(async () => {
    calls += 1
    throw new Error('timeout')
  }, 'profile-id', false)

  assert.equal(timedOut.outcome, 'unknown')
  assert.equal(calls, 1)

  const serverError = await invokeAccountStatus(async () => {
    calls += 1
    return { data: null, error: { context: new Response('unavailable', { status: 503 }) } }
  }, 'profile-id', false)

  assert.equal(serverError.outcome, 'unknown')
  assert.equal(calls, 2)
})

test('does not claim success for malformed or unconfirmed responses', async () => {
  const malformed = await invokeAccountStatus(async () => ({ data: { error: 'unexpected' }, error: null, httpOk: true }), 'profile-id', true)
  assert.equal(malformed.outcome, 'unknown')

  const missingStatus = await invokeAccountStatus(async () => ({ data: { success: true }, error: null }), 'profile-id', true)
  assert.equal(missingStatus.outcome, 'unknown')
})

test('never accepts success from an HTTP error response', async () => {
  const result = await invokeAccountStatus(async () => ({
    data: null,
    error: { context: new Response(JSON.stringify({ success: true }), { status: 500 }) },
    httpOk: false,
  }), 'profile-id', true)

  assert.equal(result.outcome, 'unknown')
  assert.notEqual(result.outcome, 'succeeded')
})
