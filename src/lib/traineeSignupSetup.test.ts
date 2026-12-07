import test from 'node:test'
import assert from 'node:assert/strict'
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import {
  isUncertainAuthSignupError,
  isValidAssignmentId,
  runTraineeSignupSetup,
} from './traineeSignupSetup.ts'

const stages = ['profile', 'trainee_profile', 'trainer_assignment', 'subscription'] as const

test('runs signup writes sequentially and stops at the first failed write', async () => {
  for (const failedStage of stages) {
    const calls: string[] = []
    const result = await runTraineeSignupSetup(stages.map((stage) => ({
      stage,
      run: async () => {
        calls.push(stage)
        return { error: stage === failedStage ? new Error('write failed') : null }
      },
    })))

    assert.deepEqual(result, { completed: false, failedStage })
    assert.deepEqual(calls, stages.slice(0, stages.indexOf(failedStage) + 1))
  }
})

test('reports a thrown write as partial setup and performs no later writes', async () => {
  const calls: string[] = []
  const result = await runTraineeSignupSetup([
    { stage: 'profile', run: async () => { calls.push('profile'); return { error: null } } },
    { stage: 'trainee_profile', run: async () => { calls.push('trainee_profile'); throw new Error('timeout') } },
    { stage: 'subscription', run: async () => { calls.push('subscription'); return { error: null } } },
  ])

  assert.deepEqual(result, { completed: false, failedStage: 'trainee_profile' })
  assert.deepEqual(calls, ['profile', 'trainee_profile'])
})

test('reports completion only after all requested writes succeed', async () => {
  const result = await runTraineeSignupSetup([
    { stage: 'profile', run: async () => ({ error: null }) },
    { stage: 'subscription', run: async () => ({ error: null }) },
  ])

  assert.deepEqual(result, { completed: true })
})

test('treats a null trainer assignment result without an RPC error as setup failure', async () => {
  const result = await runTraineeSignupSetup([
    {
      stage: 'trainer_assignment',
      run: async () => ({ error: null, data: null }),
      validateData: isValidAssignmentId,
    },
  ])

  assert.deepEqual(result, { completed: false, failedStage: 'trainer_assignment' })
})

test('accepts only a non-empty UUID assignment ID', () => {
  assert.equal(isValidAssignmentId('0f2d7b10-8c60-4f0a-ae7f-8a9d9c5eb77a'), true)
  assert.equal(isValidAssignmentId(null), false)
  assert.equal(isValidAssignmentId(''), false)
  assert.equal(isValidAssignmentId('assignment-id'), false)
})

test('recognizes returned Supabase retryable Auth errors as uncertain signup results', () => {
  assert.equal(isUncertainAuthSignupError(new AuthRetryableFetchError('temporary network issue', 0)), true)
  assert.equal(isUncertainAuthSignupError(new Error('invalid signup credentials')), false)
})
