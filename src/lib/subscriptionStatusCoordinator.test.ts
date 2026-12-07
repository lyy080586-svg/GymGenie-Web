import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifySubscriptionUpdateError,
  classifyUpdatedSubscriptionRows,
  coordinateSubscriptionStatusChange,
  runHistoryForConfirmedSubscriptionUpdate,
} from './subscriptionStatusCoordinator.ts'
import type { AccountStatusResult } from './accountStatusRequest.ts'

const succeeded: AccountStatusResult = { outcome: 'succeeded', message: 'confirmed' }
const unknown: AccountStatusResult = { outcome: 'unknown', message: 'unconfirmed' }

test('accepts exactly the intended updated subscription row', () => {
  assert.equal(classifyUpdatedSubscriptionRows([{ id: 'sub-1' }], 'sub-1'), 'updated')
})

test('treats null and zero rows as unconfirmed or no-op, never as updated', () => {
  assert.equal(classifyUpdatedSubscriptionRows(null, 'sub-1'), 'unknown')
  assert.equal(classifyUpdatedSubscriptionRows([], 'sub-1'), 'zero_rows')
})

test('detects unexpected multiple rows and mismatched row identity', () => {
  assert.equal(classifyUpdatedSubscriptionRows([{ id: 'sub-1' }, { id: 'sub-1' }], 'sub-1'), 'multiple_rows')
  assert.equal(classifyUpdatedSubscriptionRows([{ id: 'sub-2' }], 'sub-1'), 'unknown')
})

test('pause/resume history follow-up runs only for a confirmed update', async () => {
  for (const outcome of [
    classifyUpdatedSubscriptionRows(null, 'sub-1'),
    classifyUpdatedSubscriptionRows([{ id: 'different-subscription' }], 'sub-1'),
    'zero_rows' as const,
    'multiple_rows' as const,
  ]) {
    let historyCalls = 0
    const saved = await runHistoryForConfirmedSubscriptionUpdate(outcome, async () => { historyCalls += 1 })
    assert.equal(saved, false)
    assert.equal(historyCalls, 0)
  }

  let historyCalls = 0
  const saved = await runHistoryForConfirmedSubscriptionUpdate('updated', async () => { historyCalls += 1 })
  assert.equal(saved, true)
  assert.equal(historyCalls, 1)
})

test('cancellation reports subscription and successful deactivation separately', async () => {
  const calls: string[] = []
  const result = await coordinateSubscriptionStatusChange(
    async () => { calls.push('subscription'); return { outcome: 'updated' } },
    async () => { calls.push('history'); return { error: null } },
    async () => { calls.push('deactivation'); return succeeded }
  )

  assert.deepEqual(calls, ['subscription', 'history', 'deactivation'])
  assert.equal(result.error, null)
  assert.equal(result.accountStatus?.outcome, 'succeeded')
})

test('stops before history and account-status mutation when zero rows were updated', async () => {
  const calls: string[] = []
  const result = await coordinateSubscriptionStatusChange(
    async () => { calls.push('subscription'); return { outcome: 'zero_rows' } },
    async () => { calls.push('history'); return { error: null } },
    async () => { calls.push('account-status'); return succeeded }
  )

  assert.deepEqual(calls, ['subscription'])
  assert.equal(result.subscriptionOutcome, 'zero_rows')
  assert.notEqual(result.error, null)
  assert.equal(result.accountStatus, undefined)
})

test('stops downstream mutations after an unexpected multiple-row result', async () => {
  const calls: string[] = []
  const result = await coordinateSubscriptionStatusChange(
    async () => { calls.push('subscription'); return { outcome: 'multiple_rows' } },
    async () => { calls.push('history'); return { error: null } },
    async () => { calls.push('account-status'); return succeeded }
  )

  assert.deepEqual(calls, ['subscription'])
  assert.equal(result.subscriptionOutcome, 'multiple_rows')
  assert.equal(result.accountStatus, undefined)
})

test('stops history and account-status mutation for null results and mismatched IDs', async () => {
  for (const rows of [null, [{ id: 'different-subscription' }]]) {
    const calls: string[] = []
    const result = await coordinateSubscriptionStatusChange(
      async () => {
        calls.push('subscription')
        return { outcome: classifyUpdatedSubscriptionRows(rows, 'sub-1') }
      },
      async () => { calls.push('history'); return { error: null } },
      async () => { calls.push('account-status'); return succeeded }
    )

    assert.deepEqual(calls, ['subscription'])
    assert.equal(result.subscriptionOutcome, 'unknown')
    assert.notEqual(result.error, null)
    assert.equal(result.accountStatus, undefined)
  }
})

test('preserves a successful subscription update when account status fails', async () => {
  const result = await coordinateSubscriptionStatusChange(
    async () => ({ outcome: 'updated' }),
    async () => ({ error: null }),
    async () => unknown
  )

  assert.equal(result.error, null)
  assert.equal(result.subscriptionOutcome, 'updated')
  assert.equal(result.accountStatus?.outcome, 'unknown')
})

test('does not call history or account status after a definite subscription rejection', async () => {
  let historyCalls = 0
  let statusCalls = 0
  const result = await coordinateSubscriptionStatusChange(
    async () => ({ outcome: 'rejected' }),
    async () => { historyCalls += 1; return { error: null } },
    async () => { statusCalls += 1; return succeeded }
  )

  assert.equal(result.subscriptionOutcome, 'rejected')
  assert.notEqual(result.error, null)
  assert.equal(historyCalls, 0)
  assert.equal(statusCalls, 0)
})

test('classifies database and transport failures without calling later operations', async () => {
  assert.equal(classifySubscriptionUpdateError({ status: 401 }), 'authentication')
  assert.equal(classifySubscriptionUpdateError({ code: '42501' }), 'authorization')
  assert.equal(classifySubscriptionUpdateError({ code: '23514' }), 'validation')
  assert.equal(classifySubscriptionUpdateError(new TypeError('Failed to fetch')), 'network')
  assert.equal(classifySubscriptionUpdateError(new Error('Request timeout')), 'timeout')
  assert.equal(classifySubscriptionUpdateError({ code: 'XX000' }), 'rejected')

  let historyCalls = 0
  let statusCalls = 0
  const result = await coordinateSubscriptionStatusChange(
    async () => { throw new TypeError('Failed to fetch') },
    async () => { historyCalls += 1; return { error: null } },
    async () => { statusCalls += 1; return succeeded }
  )

  assert.equal(result.subscriptionOutcome, 'network')
  assert.equal(historyCalls, 0)
  assert.equal(statusCalls, 0)
})

test('history failure is reported while account-status transition still runs', async () => {
  const result = await coordinateSubscriptionStatusChange(
    async () => ({ outcome: 'updated' }),
    async () => ({ error: 'history insert failed' }),
    async () => succeeded
  )

  assert.equal(result.error, null)
  assert.equal(result.historyError, 'history insert failed')
  assert.equal(result.accountStatus?.outcome, 'succeeded')
})
