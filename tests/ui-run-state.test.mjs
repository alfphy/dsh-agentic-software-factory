import test from 'node:test'
import assert from 'node:assert/strict'
import { FACTORY_LOCALE_MESSAGES } from '../src/ui/locale.ts'
import {
  attemptStateLabelKey,
  attemptStateTone,
  blockLabelKey,
  failureLabelKey,
  gateStatusLabelKey,
  gateStatusTone,
  gateTypeLabelKey,
  isCancellableRunState,
  planApprovalLabelKey,
  planRoleViolation,
  planRoleViolationLabelKey,
  taskMergeLabelKey,
  shortDigest,
  stageStateLabelKey,
  stageStateTone,
  stateLabelKey,
  stateTone,
} from '../src/ui/run/runState.ts'

const RUN_STATES = [
  'queued',
  'running',
  'awaiting_approval',
  'awaiting_decision',
  'blocked',
  'completed',
  'failed',
  'cancelled',
]

const STAGE_STATES = ['queued', 'running', 'passed', 'failed', 'blocked', 'cancelled']

const ATTEMPT_STATES = [
  'queued',
  'running',
  'passed',
  'failed',
  'needs_revision',
  'blocked',
  'cancelled',
]

const FAILURE_CODES = [
  'invalid-result',
  'gate-failed',
  'execution-failed',
  'execution-timeout',
  'producer-failed',
  'producer-needs-input',
  'producer-blocked',
  'interrupted',
  'cancelled',
]

const BLOCK_CODES = [
  ...FAILURE_CODES,
  'attempt-limit',
  'stage-time-limit',
  'capability-unavailable',
  'root-unavailable',
  'invalid-state',
]

const TONES = ['queued', 'running', 'awaiting', 'done', 'failed', 'blocked', 'cancelled']

function assertLocaleKey(key) {
  for (const locale of ['en', 'zh']) {
    assert.ok(
      Object.hasOwn(FACTORY_LOCALE_MESSAGES[locale], key),
      `${key} must exist in the ${locale} dictionary`,
    )
    assert.ok(FACTORY_LOCALE_MESSAGES[locale][key].length > 0, `${key} must not be empty in ${locale}`)
  }
}

test('every host run state maps to a dictionary label and a known tone', () => {
  for (const state of RUN_STATES) {
    assert.equal(stateLabelKey(state), `run.state.${state}`)
    assertLocaleKey(stateLabelKey(state))
    assert.ok(TONES.includes(stateTone(state)), `${state} has a known tone`)
  }

  assert.equal(stateLabelKey('blocked'), 'run.state.blocked')
  assert.equal(stateTone('blocked'), 'blocked')
  assert.equal(stateLabelKey('awaiting_decision'), 'run.state.awaiting_decision')
  assert.equal(stateTone('awaiting_decision'), 'awaiting')
})

test('Cancel is offered for queued, running, and blocked runs only', () => {
  for (const state of ['queued', 'running', 'blocked', 'awaiting_approval']) {
    assert.equal(isCancellableRunState(state), true, state)
  }

  for (const state of ['awaiting_decision', 'completed', 'failed', 'cancelled']) {
    assert.equal(isCancellableRunState(state), false, state)
  }
})

test('stage view states have their own labels and tones', () => {
  const tones = {
    queued: 'queued',
    running: 'running',
    passed: 'done',
    failed: 'failed',
    blocked: 'blocked',
    cancelled: 'cancelled',
  }

  for (const state of STAGE_STATES) {
    assert.equal(stageStateLabelKey(state), `run.stageState.${state}`)
    assert.equal(stageStateTone(state), tones[state], state)
    assertLocaleKey(stageStateLabelKey(state))
  }
})

test('attempt states have labels and tones, with needs_revision shown as a failure tone', () => {
  const tones = {
    queued: 'queued',
    running: 'running',
    passed: 'done',
    failed: 'failed',
    needs_revision: 'failed',
    blocked: 'blocked',
    cancelled: 'cancelled',
  }

  for (const state of ATTEMPT_STATES) {
    assert.equal(attemptStateLabelKey(state), `run.attemptState.${state}`)
    assert.equal(attemptStateTone(state), tones[state], state)
    assertLocaleKey(attemptStateLabelKey(state))
  }
})

test('gate outcomes and gate types have pass/fail labels', () => {
  assert.equal(gateStatusLabelKey('pass'), 'run.gatePass')
  assert.equal(gateStatusLabelKey('fail'), 'run.gateFail')
  assert.equal(gateStatusTone('pass'), 'done')
  assert.equal(gateStatusTone('fail'), 'failed')
  assert.equal(gateTypeLabelKey('artifact'), 'run.gateType.artifact')
  assert.equal(gateTypeLabelKey('command'), 'run.gateType.command')

  for (const key of ['run.gatePass', 'run.gateFail', 'run.gateType.artifact', 'run.gateType.command']) {
    assertLocaleKey(key)
  }
})

test('every failure code and block code has a localized label', () => {
  for (const code of FAILURE_CODES) {
    assertLocaleKey(failureLabelKey(code))
  }

  for (const code of BLOCK_CODES) {
    assertLocaleKey(blockLabelKey(code))
  }

  for (const code of FAILURE_CODES) {
    assert.equal(blockLabelKey(code), failureLabelKey(code), `block code ${code} shares the failure label`)
  }

  assert.equal(blockLabelKey('root-unavailable'), 'run.block.rootUnavailable')
  assert.equal(blockLabelKey('attempt-limit'), 'run.block.attemptLimit')
  assert.equal(blockLabelKey('capability-unavailable'), 'run.block.capabilityUnavailable')
  assert.equal(blockLabelKey('stage-time-limit'), 'run.block.stageTimeLimit')
  assert.equal(blockLabelKey('invalid-state'), 'run.block.invalidState')
})

test('shortDigest shows the first eight hex characters of a content hash', () => {
  assert.equal(shortDigest('0123456789abcdef0123456789abcdef'), '01234567')
  assert.equal(shortDigest('abcdef'), 'abcdef')
  assert.equal(shortDigest(''), '')
})

test('en and zh dictionaries stay balanced after the run-detail labels', () => {
  assert.deepEqual(
    Object.keys(FACTORY_LOCALE_MESSAGES.en).sort(),
    Object.keys(FACTORY_LOCALE_MESSAGES.zh).sort(),
  )
})

test('plan approval label follows the open request and recorded decisions', () => {
  const base = {
    revision: 1,
    graph: { tasks: [], roles: [] },
    roleModels: {},
    planHash: 'hash',
    requestId: null,
    requestedAt: null,
    approvedAt: null,
    approvalSource: null,
    decisions: [],
    spec: [],
  }

  assert.equal(planApprovalLabelKey({ ...base, requestId: 'req-1' }), 'run.plan.pending')
  assert.equal(planApprovalLabelKey({ ...base, approvedAt: 1, approvalSource: 'human' }), 'run.plan.approved')
  assert.equal(planApprovalLabelKey({ ...base, approvedAt: 1, approvalSource: 'auto' }), 'run.plan.approvedAuto')
  assert.equal(
    planApprovalLabelKey({ ...base, decisions: [{ outcome: 'request_changes' }] }),
    'run.plan.changesRequested',
  )
  assert.equal(planApprovalLabelKey({ ...base, decisions: [{ outcome: 'reject' }] }), 'run.plan.rejected')
  assert.equal(planApprovalLabelKey(base), 'run.plan.notApproved')
})

test('plan role validation reports the specific blocking reason', () => {
  const role = {
    id: 'core',
    name: 'Core',
    description: 'Core role',
    preset: 'impl',
    instructions: 'Do it',
    capability: 'workspace',
  }

  const support = {
    presets: [{ preset: 'impl', capability: 'workspace' }],
    models: [{ provider: 'test', model: 'a' }],
    defaultModel: 'test/a',
  }

  const keys = new Set(['test/a'])

  assert.equal(planRoleViolation(role, undefined, support, keys), 'missingModel')
  assert.equal(planRoleViolation(role, 'test/b', support, keys), 'unsupportedModel')
  assert.equal(planRoleViolation(role, 'test/a', { ...support, presets: [] }, keys), 'missingPreset')
  assert.equal(
    planRoleViolation(role, 'test/a', { ...support, presets: [{ preset: 'impl', capability: 'readOnly' }] }, keys),
    'capabilityMismatch',
  )
  assert.equal(planRoleViolation(role, 'test/a', support, keys), null)
  assert.equal(planRoleViolationLabelKey('missingModel'), 'run.plan.roleReason.missingModel')
  assert.equal(taskMergeLabelKey('merged'), 'run.plan.merge.merged')
})
