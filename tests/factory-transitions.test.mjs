import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  MAX_FEEDBACK_CHARS,
  TransitionError,
  beginExecution,
  blockRun,
  cancelRun,
  interruptRunningAttempt,
  isActiveRunState,
  isTerminalRunState,
  isTransitionError,
  newRunRecord,
  nextScheduledAction,
  promoteAttempt,
  recordAttemptActivity,
  recordAttemptFailure,
  recordAttemptPass,
} from '../src/factory/execution/index.ts'
import { PLAN_TEMPLATE } from '../src/factory/workflow/index.ts'

const BASE_INPUT = {
  workspaceId: 'ws-1',
  workspacePath: '/workspace/ws-1',
  number: 1,
  workItemId: 'work-item-1',
  prompt: 'Build the thing.',
}

const INTERRUPTED_MESSAGE = 'Attempt was interrupted by a host or plugin restart.'

function newRecord(now = 1000, template = PLAN_TEMPLATE) {
  return newRunRecord(BASE_INPUT, template, { runId: 'run-1', owner: 'engine-1' }, now)
}

function expectRecord(result) {
  assert.ok(
    !(result instanceof TransitionError),
    result instanceof TransitionError ? `unexpected ${result.code}: ${result.message}` : '',
  )

  return result
}

function expectError(result, code) {
  assert.ok(result instanceof TransitionError, `expected TransitionError ${code}, got a record`)
  assert.equal(result.code, code)
  assert.ok(result.message.length > 0)
  assert.ok(result instanceof Error)
  assert.equal(isTransitionError(result), true)

  return result
}

function begin(record, now = 1001, overrides = {}) {
  return expectRecord(
    beginExecution(record, {
      rootSessionId: 'root-session-1',
      attemptId: 'attempt-1',
      fencingToken: 1,
      now,
      ...overrides,
    }),
  )
}

function startedRecord(now = 1000) {
  return begin(newRecord(now), now + 1)
}

function activeAttempt(record) {
  return record.attempts.find(attempt => attempt.id === record.activeAttemptId)
}

function activeStage(record) {
  return record.stages.find(stage => stage.id === record.activeStageId)
}

function promote(record, now) {
  return expectRecord(promoteAttempt(record, { attemptId: record.activeAttemptId, now }))
}

function promotedRecord(now = 1000) {
  return promote(startedRecord(now), now + 2)
}

function artifactFor(stageId, name, content, attemptId, acceptedAt) {
  const sha256 = createHash('sha256').update(content).digest('hex')
  const idHash = createHash('sha256').update(`${stageId}\n${name}\n${sha256}`).digest('hex')

  return {
    id: `art-${idHash.slice(0, 32)}`,
    name,
    format: 'markdown',
    sha256,
    bytes: Buffer.byteLength(content),
    attachmentId: `sha256:${sha256}`,
    stageId,
    attemptId,
    acceptedAt,
  }
}

function artifactsFor(stage, attemptId, now) {
  return stage.outputs.map(output =>
    artifactFor(stage.id, output.name, `${output.name} content from ${attemptId}`, attemptId, now),
  )
}

function gateResultsFor(stage, now, patch = {}) {
  return stage.gates.map(gate => ({
    gateId: gate.id,
    type: gate.type,
    status: 'pass',
    reasons: [],
    evidence: [{ kind: 'artifact', detail: 'ok' }],
    evaluatedAt: now,
    ...patch[gate.id],
  }))
}

function passInput(record, now, overrides = {}) {
  const attempt = activeAttempt(record)
  const stage = activeStage(record)

  return {
    attemptId: attempt.id,
    result: { producerStatus: 'completed', summary: `Summary for ${stage.id}.` },
    artifacts: artifactsFor(stage, attempt.id, now),
    gateResults: gateResultsFor(stage, now),
    now,
    nextAttemptId: `attempt-${record.attempts.length + 1}`,
    fencingToken: record.nextFencingToken,
    ...overrides,
  }
}

function pass(record, now, overrides = {}) {
  return expectRecord(recordAttemptPass(record, passInput(record, now, overrides)))
}

function failInput(record, now, failure, overrides = {}) {
  return {
    attemptId: record.activeAttemptId,
    failure,
    now,
    nextAttemptId: `attempt-${record.attempts.length + 1}`,
    fencingToken: record.nextFencingToken,
    ...overrides,
  }
}

function fail(record, now, failure, overrides = {}) {
  return expectRecord(recordAttemptFailure(record, failInput(record, now, failure, overrides)))
}

function interrupt(record, now, overrides = {}) {
  return expectRecord(
    interruptRunningAttempt(record, {
      now,
      nextAttemptId: `attempt-${record.attempts.length + 1}`,
      fencingToken: record.nextFencingToken,
      ...overrides,
    }),
  )
}

/** Advance a running record by passing the active stage at `now`. */
function passStage(record, now) {
  return pass(record, now)
}

function runToDesignRunning(template = PLAN_TEMPLATE, now = 1000) {
  let record = promote(begin(newRecord(now, template), now + 1), now + 2)
  record = passStage(record, now + 3)
  record = promote(record, now + 4)
  record = passStage(record, now + 5)

  return promote(record, now + 6)
}

function completePlan(now = 1000) {
  return pass(runToDesignRunning(PLAN_TEMPLATE, now), now + 7)
}

test('newRunRecord creates a queued revision-1 record with a lease and run.created', () => {
  const record = newRecord(1000)

  assert.equal(record.workspaceId, 'ws-1')
  assert.equal(record.workspacePath, '/workspace/ws-1')
  assert.equal(record.id, 'run-1')
  assert.equal(record.number, 1)
  assert.equal(record.workItemId, 'work-item-1')
  assert.equal(record.prompt, 'Build the thing.')
  assert.equal(record.templateId, 'plan')
  assert.equal(record.templateVersion, 2)
  assert.equal(record.approvalMode, 'auto')
  assert.deepEqual(record.session, { mode: 'new', mainSessionId: null })
  assert.deepEqual(record.stages, PLAN_TEMPLATE.stages)
  assert.deepEqual(record.roles, PLAN_TEMPLATE.roles)
  assert.deepEqual(record.completion, PLAN_TEMPLATE.completion)
  assert.equal(record.createdAt, 1000)
  assert.equal(record.state, 'queued')
  assert.equal(record.revision, 1)
  assert.equal(record.startedAt, null)
  assert.equal(record.finishedAt, null)
  assert.equal(record.activeStageId, null)
  assert.equal(record.activeAttemptId, null)
  assert.deepEqual(record.attempts, [])
  assert.deepEqual(record.artifacts, [])
  assert.equal(record.blocked, null)
  assert.deepEqual(record.lease, { owner: 'engine-1', epoch: 1 })
  assert.equal(record.nextFencingToken, 1)
  assert.deepEqual(record.events, [{ type: 'run.created', seq: 1, at: 1000, runId: 'run-1' }])

  assert.equal(isActiveRunState('queued'), true)
  assert.equal(isActiveRunState('running'), true)
  assert.equal(isActiveRunState('blocked'), false)
  assert.equal(isTerminalRunState('completed'), true)
  assert.equal(isTerminalRunState('failed'), true)
  assert.equal(isTerminalRunState('cancelled'), true)
  assert.equal(isTerminalRunState('queued'), false)
})

test('beginExecution starts the run, sets the root session, and queues attempt 1', () => {
  const queued = newRecord(1000)
  const running = begin(queued, 1001)

  assert.equal(running.state, 'running')
  assert.equal(running.revision, 2)
  assert.deepEqual(running.session, { mode: 'new', mainSessionId: 'root-session-1' })
  assert.equal(running.startedAt, 1001)
  assert.equal(running.activeStageId, 'brief')
  assert.equal(running.activeAttemptId, 'attempt-1')
  assert.equal(running.nextFencingToken, 2)
  assert.equal(running.attempts.length, 1)
  assert.deepEqual(running.attempts[0], {
    id: 'attempt-1',
    stageId: 'brief',
    number: 1,
    fencingToken: 1,
    state: 'queued',
    inputRefs: [],
    feedback: null,
    notBefore: 1001,
    createdAt: 1001,
    startedAt: null,
    deadlineAt: null,
    finishedAt: null,
    result: null,
    gateResults: [],
    failure: null,
  })
  assert.deepEqual(
    running.events.map(event => [event.seq, event.type]),
    [
      [1, 'run.created'],
      [2, 'run.started'],
      [3, 'attempt.queued'],
    ],
  )
  assert.deepEqual(running.events[1], {
    type: 'run.started',
    rootSessionId: 'root-session-1',
    stageId: 'brief',
    attemptId: 'attempt-1',
    seq: 2,
    at: 1001,
    runId: 'run-1',
  })
  assert.deepEqual(running.events[2], {
    type: 'attempt.queued',
    stageId: 'brief',
    attemptId: 'attempt-1',
    seq: 3,
    at: 1001,
    runId: 'run-1',
  })

  // The input record is untouched.
  assert.equal(queued.state, 'queued')
  assert.equal(queued.revision, 1)
  assert.equal(queued.events.length, 1)
})

test('beginExecution refuses illegal starts', () => {
  const running = begin(newRecord(1000), 1001)

  expectError(
    beginExecution(running, {
      rootSessionId: 'root-2',
      attemptId: 'attempt-9',
      fencingToken: running.nextFencingToken,
      now: 1002,
    }),
    'illegal-state',
  )
  expectError(
    beginExecution(newRecord(1000), {
      rootSessionId: 'root-1',
      attemptId: 'attempt-1',
      fencingToken: 0,
      now: 1001,
    }),
    'stale-fencing-token',
  )
  expectError(
    beginExecution(newRecord(1000), {
      rootSessionId: '',
      attemptId: 'attempt-1',
      fencingToken: 1,
      now: 1001,
    }),
    'invalid-input',
  )
  expectError(
    beginExecution(newRecord(1000), {
      rootSessionId: 'root-1',
      attemptId: '',
      fencingToken: 1,
      now: 1001,
    }),
    'invalid-attempt-id',
  )
})

test('promoteAttempt moves queued to running and sets the deadline from both limits', () => {
  const running = begin(newRecord(1000), 1001)
  const promoted = promote(running, 1002)
  const attempt = promoted.attempts[0]

  assert.equal(promoted.state, 'running')
  assert.equal(promoted.revision, 3)
  assert.equal(attempt.state, 'running')
  assert.equal(attempt.startedAt, 1002)
  assert.equal(attempt.deadlineAt, 1002 + 600_000)
  assert.deepEqual(
    promoted.events.map(event => [event.seq, event.type]),
    [
      [1, 'run.created'],
      [2, 'run.started'],
      [3, 'attempt.queued'],
      [4, 'attempt.started'],
    ],
  )
  assert.deepEqual(promoted.events[3], {
    type: 'attempt.started',
    stageId: 'brief',
    attemptId: 'attempt-1',
    seq: 4,
    at: 1002,
    runId: 'run-1',
  })

  // notBefore is respected for retries.
  const afterTransient = fail(promoted, 1003, { code: 'execution-failed', message: 'boom' })

  assert.equal(afterTransient.attempts[1].notBefore, 3003)
  expectError(
    promoteAttempt(afterTransient, { attemptId: 'attempt-2', now: 3002 }),
    'not-before',
  )

  const promotedAgain = promote(afterTransient, 3003)

  assert.equal(promotedAgain.attempts[1].state, 'running')
  assert.equal(promotedAgain.attempts[1].startedAt, 3003)
  assert.equal(promotedAgain.attempts[1].deadlineAt, 3003 + 600_000)
})

test('promoteAttempt clamps the deadline to the remaining stage wall clock', () => {
  const promoted = promotedRecord(1000)

  assert.equal(promoted.attempts[0].startedAt, 1002)

  const repair = fail(promoted, 1_500_000, { code: 'invalid-result', message: 'bad' })

  assert.equal(repair.state, 'running')
  assert.equal(repair.attempts[1].notBefore, 1_500_000)

  const promotedAgain = promote(repair, 1_500_000)
  const stageDeadline = 1002 + 1_800_000

  assert.equal(promotedAgain.attempts[1].deadlineAt, stageDeadline)
  assert.equal(promotedAgain.attempts[1].deadlineAt, 1_801_002)
})

test('promoteAttempt refuses illegal transitions', () => {
  const started = startedRecord(1000)

  expectError(promoteAttempt(newRecord(1000), { attemptId: 'attempt-1', now: 1002 }), 'illegal-state')
  expectError(promoteAttempt(started, { attemptId: 'attempt-99', now: 1002 }), 'illegal-state')

  const promoted = promote(started, 1002)

  expectError(promoteAttempt(promoted, { attemptId: 'attempt-1', now: 1003 }), 'illegal-state')
})

test('recording a pass queues the successor stage with resolved input artifacts', () => {
  const promoted = promotedRecord(1000)
  const afterBrief = pass(promoted, 1003)
  const briefAttempt = afterBrief.attempts[0]
  const briefArtifact = briefAttempt.result.outputs[0]

  assert.equal(afterBrief.state, 'running')
  assert.equal(afterBrief.revision, promoted.revision + 1)
  assert.equal(afterBrief.activeStageId, 'requirement')
  assert.equal(afterBrief.activeAttemptId, 'attempt-2')
  assert.equal(afterBrief.nextFencingToken, 3)
  assert.equal(briefAttempt.state, 'passed')
  assert.equal(briefAttempt.finishedAt, 1003)
  assert.equal(briefAttempt.failure, null)
  assert.equal(briefAttempt.result.attemptId, 'attempt-1')
  assert.equal(briefAttempt.result.producerStatus, 'completed')
  assert.equal(briefAttempt.result.summary, 'Summary for brief.')
  assert.equal(briefAttempt.result.acceptedAt, 1003)
  assert.deepEqual(briefAttempt.result.outputs, briefArtifact ? [briefArtifact] : [])
  assert.equal(briefArtifact.name, 'brief.md')
  assert.equal(briefAttempt.gateResults.length, 1)
  assert.equal(briefAttempt.gateResults[0].gateId, 'brief.output')
  assert.equal(briefAttempt.gateResults[0].status, 'pass')
  assert.deepEqual(afterBrief.artifacts, [briefArtifact])

  const requirementAttempt = afterBrief.attempts[1]

  assert.equal(requirementAttempt.id, 'attempt-2')
  assert.equal(requirementAttempt.stageId, 'requirement')
  assert.equal(requirementAttempt.number, 1)
  assert.equal(requirementAttempt.fencingToken, 2)
  assert.equal(requirementAttempt.state, 'queued')
  assert.deepEqual(requirementAttempt.inputRefs, [briefArtifact])
  assert.equal(requirementAttempt.feedback, null)
  assert.equal(requirementAttempt.notBefore, 1003)
  assert.equal(requirementAttempt.createdAt, 1003)

  const tail = afterBrief.events.slice(promoted.events.length)

  assert.deepEqual(tail.map(event => event.type), [
    'gate.evaluated',
    'artifact.accepted',
    'attempt.passed',
    'attempt.queued',
  ])
  assert.deepEqual(tail[0], {
    type: 'gate.evaluated',
    stageId: 'brief',
    attemptId: 'attempt-1',
    gateId: 'brief.output',
    status: 'pass',
    seq: 5,
    at: 1003,
    runId: 'run-1',
  })
  assert.equal(tail[1].artifactId, briefArtifact.id)
  assert.equal(tail[1].name, 'brief.md')
  assert.equal(tail[1].sha256, briefArtifact.sha256)
  assert.equal(tail[1].bytes, briefArtifact.bytes)
  assert.deepEqual(tail[3], {
    type: 'attempt.queued',
    stageId: 'requirement',
    attemptId: 'attempt-2',
    seq: 8,
    at: 1003,
    runId: 'run-1',
  })

  // Requirement's inputs are brief.md, resolved from accepted artifacts.
  const requirementPromoted = promote(afterBrief, 1004)
  const afterRequirement = pass(requirementPromoted, 1005)
  const designAttempt = afterRequirement.attempts[2]

  assert.equal(afterRequirement.activeStageId, 'design')
  assert.equal(afterRequirement.activeAttemptId, 'attempt-3')
  assert.deepEqual(
    designAttempt.inputRefs.map(ref => ref.name),
    ['brief.md', 'requirements.md'],
  )
  assert.equal(designAttempt.number, 1)
  assert.equal(designAttempt.fencingToken, 3)
  assert.equal(afterRequirement.nextFencingToken, 4)
  assert.equal(afterRequirement.artifacts.length, 2)
  assert.equal(afterRequirement.attempts[1].state, 'passed')
  assert.equal(afterRequirement.attempts[1].result.outputs[0].name, 'requirements.md')
})

test('passing the final stage verifies the completion artifact and completes the run', () => {
  const designRunning = runToDesignRunning(PLAN_TEMPLATE, 1000)
  const designArtifacts = artifactsFor(activeStage(designRunning), 'attempt-3', 1007)
  const completed = pass(designRunning, 1007)

  assert.equal(completed.state, 'completed')
  assert.equal(completed.finishedAt, 1007)
  assert.equal(completed.activeStageId, null)
  assert.equal(completed.activeAttemptId, null)
  assert.equal(completed.blocked, null)
  assert.equal(completed.lease, null)
  assert.equal(completed.revision, designRunning.revision + 1)
  assert.equal(completed.nextFencingToken, designRunning.nextFencingToken)
  assert.equal(completed.attempts.length, 3)
  assert.equal(completed.attempts[2].state, 'passed')
  assert.equal(completed.attempts[2].finishedAt, 1007)
  assert.equal(completed.attempts.filter(attempt => attempt.state === 'queued').length, 0)
  assert.deepEqual(
    completed.artifacts.map(artifact => artifact.name),
    ['brief.md', 'requirements.md', 'design.md'],
  )
  assert.equal(completed.attempts[2].result.outputs[0].name, 'design.md')

  const tail = completed.events.slice(designRunning.events.length)

  assert.deepEqual(tail.map(event => event.type), [
    'gate.evaluated',
    'artifact.accepted',
    'attempt.passed',
    'run.completed',
  ])
  assert.equal(tail[3].artifactId, designArtifacts[0].id)

  // Events remain contiguous across the whole run.
  assert.deepEqual(
    completed.events.map(event => event.seq),
    Array.from({ length: completed.events.length }, (_, index) => index + 1),
  )
  assert.equal(completed.events.length, 18)

  for (let index = 1; index < completed.events.length; index += 1) {
    assert.ok(completed.events[index].at >= completed.events[index - 1].at)
    assert.equal(completed.events[index].runId, 'run-1')
  }
})

test('completion requires the completion stage and its final artifact', () => {
  const wrongArtifact = structuredClone(PLAN_TEMPLATE)

  wrongArtifact.completion = { stageId: 'design', artifact: 'other.md' }

  const designRunning = runToDesignRunning(wrongArtifact, 1000)

  const artifactError = expectError(
    recordAttemptPass(designRunning, passInput(designRunning, 1007)),
    'completion-artifact-missing',
  )

  assert.match(artifactError.message, /other\.md/)
  assert.equal(designRunning.state, 'running')
  assert.equal(designRunning.attempts[2].state, 'running')

  const wrongStage = structuredClone(PLAN_TEMPLATE)

  wrongStage.completion = { stageId: 'requirement', artifact: 'requirements.md' }

  const designRunningAgain = runToDesignRunning(wrongStage, 1000)

  expectError(
    recordAttemptPass(designRunningAgain, passInput(designRunningAgain, 1007)),
    'completion-invalid',
  )
})

test('a failed final stage never completes the run', () => {
  const designRunning = runToDesignRunning(PLAN_TEMPLATE, 1000)

  const afterFailure = fail(designRunning, 1007, {
    code: 'gate-failed',
    message: 'Required gate "design.output" did not pass: too short.',
  })

  assert.notEqual(afterFailure.state, 'completed')
  assert.equal(afterFailure.state, 'running')
  assert.equal(afterFailure.attempts[2].state, 'failed')
  assert.equal(afterFailure.activeStageId, 'design')
  assert.equal(afterFailure.activeAttemptId, 'attempt-4')
  assert.equal(afterFailure.finishedAt, null)
})

test('gate results must cover every required gate once and all must pass', () => {
  const promoted = promotedRecord(1000)
  const stage = activeStage(promoted)
  const base = passInput(promoted, 1003)

  expectError(recordAttemptPass(promoted, { ...base, gateResults: [] }), 'gate-missing')

  const failedGate = gateResultsFor(stage, 1003, {
    'brief.output': { status: 'fail', reasons: ['too short'] },
  })

  const gateFailure = expectError(
    recordAttemptPass(promoted, { ...base, gateResults: failedGate }),
    'gate-failed',
  )

  assert.match(gateFailure.message, /too short/)
  assert.equal(promoted.attempts[0].state, 'running')

  expectError(
    recordAttemptPass(promoted, {
      ...base,
      gateResults: [
        ...base.gateResults,
        {
          gateId: 'brief.extra',
          type: 'artifact',
          status: 'pass',
          reasons: [],
          evidence: [],
          evaluatedAt: 1003,
        },
      ],
    }),
    'gate-unknown',
  )

  expectError(
    recordAttemptPass(promoted, { ...base, gateResults: [...base.gateResults, ...base.gateResults] }),
    'gate-duplicate',
  )

  expectError(
    recordAttemptPass(promoted, {
      ...base,
      gateResults: [{ ...base.gateResults[0], type: 'command' }],
    }),
    'gate-type-mismatch',
  )

  // A failing gate becomes a gate-failed attempt failure and opens a repair.
  const repaired = fail(promoted, 1003, {
    code: 'gate-failed',
    message: 'Required gate "brief.output" did not pass: too short.',
  })

  assert.equal(repaired.state, 'running')
  assert.equal(repaired.activeAttemptId, 'attempt-2')
  assert.equal(repaired.attempts[0].state, 'failed')
  assert.equal(repaired.attempts[0].failure.code, 'gate-failed')
  assert.equal(repaired.attempts[1].notBefore, 1003)
})

test('accepted artifacts must be exactly the declared outputs of the attempt', () => {
  const promoted = promotedRecord(1000)
  const stage = activeStage(promoted)
  const base = passInput(promoted, 1003)

  expectError(recordAttemptPass(promoted, { ...base, artifacts: [] }), 'artifact-missing')
  expectError(
    recordAttemptPass(promoted, {
      ...base,
      artifacts: [...base.artifacts, artifactFor(stage.id, 'extra.md', 'x', 'attempt-1', 1003)],
    }),
    'artifact-unknown',
  )
  expectError(
    recordAttemptPass(promoted, { ...base, artifacts: [...base.artifacts, base.artifacts[0]] }),
    'artifact-duplicate',
  )
  expectError(
    recordAttemptPass(promoted, {
      ...base,
      artifacts: base.artifacts.map(artifact => ({ ...artifact, attemptId: 'attempt-9' })),
    }),
    'artifact-invalid',
  )
  expectError(
    recordAttemptPass(promoted, {
      ...base,
      artifacts: base.artifacts.map(artifact => ({ ...artifact, stageId: 'design' })),
    }),
    'artifact-invalid',
  )
  expectError(
    recordAttemptPass(promoted, {
      ...base,
      result: { producerStatus: 'needs_input', summary: 'More input needed.' },
    }),
    'invalid-result',
  )

  // Errors never change the record.
  assert.equal(promoted.state, 'running')
  assert.equal(promoted.attempts[0].state, 'running')
  assert.deepEqual(promoted.artifacts, [])
})

test('repair failures queue the next attempt immediately with feedback', () => {
  for (const code of ['invalid-result', 'gate-failed', 'producer-failed']) {
    const promoted = promotedRecord(1000)
    const failure = { code, message: `failure-${code}` }
    const next = fail(promoted, 1003, failure)
    const failedAttempt = next.attempts[0]
    const retry = next.attempts[1]

    assert.equal(next.state, 'running')
    assert.equal(next.activeStageId, 'brief')
    assert.equal(next.activeAttemptId, 'attempt-2')
    assert.equal(failedAttempt.state, 'failed')
    assert.equal(failedAttempt.finishedAt, 1003)
    assert.deepEqual(failedAttempt.failure, failure)
    assert.equal(failedAttempt.result, null)
    assert.equal(retry.state, 'queued')
    assert.equal(retry.stageId, 'brief')
    assert.equal(retry.number, 2)
    assert.equal(retry.fencingToken, promoted.nextFencingToken)
    assert.equal(retry.notBefore, 1003)
    assert.equal(retry.feedback, failure.message)
    assert.equal(retry.createdAt, 1003)
    assert.equal(next.nextFencingToken, promoted.nextFencingToken + 1)
    assert.deepEqual(
      next.events.slice(promoted.events.length).map(event => event.type),
      ['attempt.failed', 'attempt.queued'],
    )
    assert.deepEqual(nextScheduledAction(next, 1003), {
      type: 'promote-attempt',
      attemptId: 'attempt-2',
    })
  }
})

test('transient failures wait for the backoff list', () => {
  const promoted = promotedRecord(1000)
  const afterFirst = fail(promoted, 1003, { code: 'execution-failed', message: 'network' })
  const firstRetry = afterFirst.attempts[1]

  assert.equal(firstRetry.notBefore, 3003)
  assert.equal(firstRetry.feedback, 'network')
  assert.deepEqual(nextScheduledAction(afterFirst, 1003), { type: 'wait-until', at: 3003 })
  assert.deepEqual(nextScheduledAction(afterFirst, 3002), { type: 'wait-until', at: 3003 })
  assert.deepEqual(nextScheduledAction(afterFirst, 3003), {
    type: 'promote-attempt',
    attemptId: 'attempt-2',
  })

  const secondPromoted = promote(afterFirst, 3003)
  const afterSecond = fail(secondPromoted, 3004, { code: 'execution-timeout', message: 'slow' })

  assert.equal(afterSecond.attempts[2].number, 3)
  assert.equal(afterSecond.attempts[2].notBefore, 3004 + 8000)

  // Interrupted recorded through recordAttemptFailure is transient too.
  const afterInterrupted = fail(promoted, 1003, { code: 'interrupted', message: 'restart' })

  assert.equal(afterInterrupted.attempts[1].notBefore, 3003)
})

test('the attempt cap blocks the run and keeps the failing stage active', () => {
  let record = promotedRecord(1000)

  record = fail(record, 1003, { code: 'invalid-result', message: 'bad-1' })
  record = promote(record, 1004)
  record = fail(record, 1005, { code: 'invalid-result', message: 'bad-2' })

  assert.equal(record.attempts.length, 3)
  assert.equal(record.attempts[2].state, 'queued')

  record = promote(record, 1006)

  const blocked = fail(record, 1007, { code: 'invalid-result', message: 'bad-3' })

  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.blocked.code, 'attempt-limit')
  assert.match(blocked.blocked.message, /attempt limit of 3/)
  assert.equal(blocked.finishedAt, 1007)
  assert.equal(blocked.activeStageId, 'brief')
  assert.equal(blocked.activeAttemptId, null)
  assert.equal(blocked.lease, null)
  assert.equal(blocked.attempts.length, 3)
  assert.equal(blocked.attempts[2].state, 'failed')
  assert.equal(blocked.attempts[2].failure.code, 'invalid-result')
  assert.equal(blocked.attempts.filter(attempt => attempt.state === 'queued').length, 0)
  assert.equal(blocked.nextFencingToken, record.nextFencingToken)

  const tail = blocked.events.slice(record.events.length)

  assert.deepEqual(tail.map(event => event.type), ['attempt.failed', 'run.blocked'])
  assert.equal(tail[1].code, 'attempt-limit')
  assert.deepEqual(nextScheduledAction(blocked, 9999), { type: 'none' })
})

test('the attempt cap counts a stage after the first and keeps that stage id', () => {
  let record = promote(pass(promotedRecord(1000), 1003), 1004)

  assert.equal(record.activeStageId, 'requirement')

  record = fail(record, 1005, { code: 'gate-failed', message: 'bad-1' })
  record = promote(record, 1006)
  record = fail(record, 1007, { code: 'gate-failed', message: 'bad-2' })
  record = promote(record, 1008)

  const blocked = fail(record, 1009, { code: 'gate-failed', message: 'bad-3' })

  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.blocked.code, 'attempt-limit')
  assert.equal(blocked.activeStageId, 'requirement')
  assert.deepEqual(blocked.artifacts.map(artifact => artifact.name), ['brief.md'])
  assert.equal(blocked.attempts.filter(attempt => attempt.stageId === 'requirement').length, 3)

  // Attempt limit wins over the wall clock when both are exceeded.
  let late = promote(pass(promotedRecord(1000), 1003), 1004)

  late = fail(late, 1005, { code: 'gate-failed', message: 'bad-1' })
  late = promote(late, 1006)
  late = fail(late, 1007, { code: 'gate-failed', message: 'bad-2' })
  late = promote(late, 1008)

  const lateBlocked = fail(late, 5_000_000, { code: 'gate-failed', message: 'bad-3' })

  assert.equal(lateBlocked.blocked.code, 'attempt-limit')
})

test('the stage wall clock blocks when the next attempt cannot start in time', () => {
  const promoted = promotedRecord(1000)

  assert.equal(promoted.attempts[0].startedAt, 1002)

  // Stage wall clock: 1002 + 1_800_000 = 1_801_002. Backoff 2000 pushes the
  // next attempt to 1_802_500, beyond the budget.
  const blockedByTransient = fail(promoted, 1_800_500, {
    code: 'execution-failed',
    message: 'timeout',
  })

  assert.equal(blockedByTransient.state, 'blocked')
  assert.equal(blockedByTransient.blocked.code, 'stage-time-limit')
  assert.match(blockedByTransient.blocked.message, /stage time limit/)
  assert.equal(blockedByTransient.activeStageId, 'brief')
  assert.equal(blockedByTransient.activeAttemptId, null)
  assert.equal(blockedByTransient.lease, null)
  assert.deepEqual(
    blockedByTransient.events.slice(promoted.events.length).map(event => event.type),
    ['attempt.failed', 'run.blocked'],
  )

  // A repair at exactly the deadline blocks: no time remains.
  const blockedAtDeadline = fail(promoted, 1_801_002, {
    code: 'invalid-result',
    message: 'late',
  })

  assert.equal(blockedAtDeadline.blocked.code, 'stage-time-limit')

  // One millisecond before the deadline a repair still queues, but its
  // deadline is clamped to the stage deadline.
  const nearDeadline = fail(promoted, 1_801_001, { code: 'invalid-result', message: 'late' })

  assert.equal(nearDeadline.state, 'running')
  assert.equal(nearDeadline.activeAttemptId, 'attempt-2')
  assert.equal(nearDeadline.attempts[1].notBefore, 1_801_001)

  const promotedNearDeadline = promote(nearDeadline, 1_801_001)

  assert.equal(promotedNearDeadline.attempts[1].deadlineAt, 1_801_002)
})

test('producer needs_input and blocked block the run immediately', () => {
  for (const code of ['producer-needs-input', 'producer-blocked']) {
    const promoted = promotedRecord(1000)
    const failure = { code, message: 'Need the API contract.' }
    const blocked = fail(promoted, 1003, failure)

    assert.equal(blocked.state, 'blocked')
    assert.deepEqual(blocked.blocked, failure)
    assert.equal(blocked.finishedAt, 1003)
    assert.equal(blocked.activeStageId, 'brief')
    assert.equal(blocked.activeAttemptId, null)
    assert.equal(blocked.lease, null)
    assert.equal(blocked.attempts.length, 1)
    assert.equal(blocked.attempts[0].state, 'blocked')
    assert.deepEqual(blocked.attempts[0].failure, failure)
    assert.equal(blocked.attempts[0].finishedAt, 1003)
    assert.deepEqual(
      blocked.events.slice(promoted.events.length).map(event => event.type),
      ['attempt.blocked', 'run.blocked'],
    )
    assert.equal(blocked.events[blocked.events.length - 1].code, code)
    assert.deepEqual(nextScheduledAction(blocked, 9999), { type: 'none' })
  }
})

test('recordAttemptFailure rejects cancelled codes and non-running attempts', () => {
  const promoted = promotedRecord(1000)

  expectError(
    recordAttemptFailure(promoted, failInput(promoted, 1003, { code: 'cancelled', message: 'x' })),
    'invalid-failure',
  )

  const started = startedRecord(1000)

  expectError(
    recordAttemptFailure(started, failInput(started, 1002, { code: 'invalid-result', message: 'x' })),
    'illegal-state',
  )
})

test('retry feedback is bounded to 8000 characters', () => {
  assert.equal(MAX_FEEDBACK_CHARS, 8000)

  const promoted = promotedRecord(1000)
  const longMessage = 'x'.repeat(MAX_FEEDBACK_CHARS + 500)
  const next = fail(promoted, 1003, { code: 'invalid-result', message: longMessage })

  assert.equal(next.attempts[1].feedback.length, MAX_FEEDBACK_CHARS)
  assert.equal(next.attempts[1].feedback, 'x'.repeat(MAX_FEEDBACK_CHARS))

  const emojiNext = fail(promoted, 1003, {
    code: 'gate-failed',
    message: '😀'.repeat(MAX_FEEDBACK_CHARS + 10),
  })

  assert.equal([...emojiNext.attempts[1].feedback].length, MAX_FEEDBACK_CHARS)

  const emptyNext = fail(promoted, 1003, { code: 'producer-failed', message: '' })

  assert.equal(emptyNext.attempts[1].feedback, 'producer-failed')
})

test('stale and duplicate results cannot change the record', () => {
  const promoted = promotedRecord(1000)

  const stalePass = recordAttemptPass(promoted, {
    ...passInput(promoted, 1003),
    attemptId: 'attempt-99',
  })

  assert.equal(stalePass, promoted)

  const staleFailure = recordAttemptFailure(promoted, {
    ...failInput(promoted, 1003, { code: 'invalid-result', message: 'x' }),
    attemptId: 'attempt-99',
  })

  assert.equal(staleFailure, promoted)

  const afterBrief = pass(promoted, 1003)
  const duplicatePass = recordAttemptPass(afterBrief, passInput(promoted, 1004))

  assert.equal(duplicatePass, afterBrief)

  const duplicateFailure = recordAttemptFailure(afterBrief, failInput(promoted, 1004, {
    code: 'invalid-result',
    message: 'late',
  }))

  assert.equal(duplicateFailure, afterBrief)
  assert.equal(afterBrief.attempts[0].state, 'passed')

  // A queued attempt cannot be passed or failed before promotion.
  const started = startedRecord(1000)

  expectError(recordAttemptPass(started, passInput(started, 1002)), 'illegal-state')
  expectError(
    recordAttemptFailure(started, failInput(started, 1002, { code: 'invalid-result', message: 'x' })),
    'illegal-state',
  )

  // A completed run ignores old result ids entirely.
  const completed = completePlan(1000)

  assert.equal(recordAttemptPass(completed, passInput(promoted, 2000)), completed)
  assert.equal(
    recordAttemptFailure(completed, failInput(promoted, 2000, { code: 'invalid-result', message: 'x' })),
    completed,
  )
})

test('attempt ids must be new and fencing tokens must be monotonic', () => {
  const promoted = promotedRecord(1000)

  expectError(
    recordAttemptPass(promoted, { ...passInput(promoted, 1003), nextAttemptId: 'attempt-1' }),
    'duplicate-attempt-id',
  )
  expectError(
    recordAttemptPass(promoted, { ...passInput(promoted, 1003), fencingToken: 1 }),
    'stale-fencing-token',
  )
  expectError(
    recordAttemptPass(promoted, { ...passInput(promoted, 1003), nextAttemptId: '' }),
    'invalid-attempt-id',
  )

  // A token ahead of the record's next token is accepted and moves the counter.
  const ahead = pass(promoted, 1003, { fencingToken: 5 })

  assert.equal(ahead.attempts[1].fencingToken, 5)
  assert.equal(ahead.nextFencingToken, 6)

  // Tokens are strictly increasing across stages for a normal run.
  const designRunning = runToDesignRunning(PLAN_TEMPLATE, 1000)

  assert.deepEqual(
    designRunning.attempts.map(attempt => attempt.fencingToken),
    [1, 2, 3],
  )
  assert.equal(designRunning.nextFencingToken, 4)
  assert.equal(new Set(designRunning.attempts.map(attempt => attempt.id)).size, 3)
})

test('interruptRunningAttempt fails a running attempt as interrupted and retries it', () => {
  const promoted = promotedRecord(1000)
  const interrupted = interrupt(promoted, 1003)
  const failedAttempt = interrupted.attempts[0]
  const retry = interrupted.attempts[1]

  assert.equal(interrupted.state, 'running')
  assert.equal(interrupted.activeStageId, 'brief')
  assert.equal(interrupted.activeAttemptId, 'attempt-2')
  assert.equal(interrupted.lease, promoted.lease)
  assert.equal(failedAttempt.state, 'failed')
  assert.equal(failedAttempt.finishedAt, 1003)
  assert.deepEqual(failedAttempt.failure, { code: 'interrupted', message: INTERRUPTED_MESSAGE })
  assert.equal(retry.state, 'queued')
  assert.equal(retry.notBefore, 3003)
  assert.equal(retry.feedback, INTERRUPTED_MESSAGE)
  assert.equal(retry.fencingToken, 2)

  const tail = interrupted.events.slice(promoted.events.length)

  assert.deepEqual(tail.map(event => event.type), ['run.recovered', 'attempt.failed', 'attempt.queued'])
  assert.deepEqual(tail[0], {
    type: 'run.recovered',
    stageId: 'brief',
    attemptId: 'attempt-1',
    seq: promoted.events.length + 1,
    at: 1003,
    runId: 'run-1',
  })
  assert.equal(tail[1].code, 'interrupted')
})

test('interruptRunningAttempt leaves queued attempts and terminal runs to the scheduler', () => {
  const started = startedRecord(1000)

  const queuedAttemptInput = {
    now: 1002,
    nextAttemptId: 'attempt-2',
    fencingToken: started.nextFencingToken,
  }

  assert.equal(interruptRunningAttempt(started, queuedAttemptInput), started)

  const queuedRun = newRecord(1000)

  const queuedRunInput = {
    now: 1001,
    nextAttemptId: 'attempt-1',
    fencingToken: 1,
  }

  assert.equal(interruptRunningAttempt(queuedRun, queuedRunInput), queuedRun)

  const completed = completePlan(1000)

  const completedInput = {
    now: 5000,
    nextAttemptId: 'attempt-4',
    fencingToken: completed.nextFencingToken,
  }

  assert.equal(interruptRunningAttempt(completed, completedInput), completed)

  const blocked = expectRecord(
    blockRun(newRecord(1000), { code: 'capability-unavailable', message: 'No.', now: 1001 }),
  )

  assert.equal(interruptRunningAttempt(blocked, queuedRunInput), blocked)

  // Interrupting the last allowed attempt blocks at the attempt limit.
  let record = promotedRecord(1000)

  record = fail(record, 1003, { code: 'invalid-result', message: 'bad-1' })
  record = promote(record, 1004)
  record = fail(record, 1005, { code: 'invalid-result', message: 'bad-2' })
  record = promote(record, 1006)

  const capBlocked = interrupt(record, 1007)

  assert.equal(capBlocked.state, 'blocked')
  assert.equal(capBlocked.blocked.code, 'attempt-limit')
  assert.equal(capBlocked.activeAttemptId, null)
  assert.deepEqual(
    capBlocked.events.slice(record.events.length).map(event => event.type),
    ['run.recovered', 'attempt.failed', 'run.blocked'],
  )
})

test('blockRun blocks a queued run before any attempt exists', () => {
  const queued = newRecord(1000)

  const blocked = expectRecord(
    blockRun(queued, { code: 'capability-unavailable', message: 'No provider.', now: 1001 }),
  )

  assert.equal(blocked.state, 'blocked')
  assert.deepEqual(blocked.blocked, { code: 'capability-unavailable', message: 'No provider.' })
  assert.equal(blocked.finishedAt, 1001)
  assert.equal(blocked.activeStageId, null)
  assert.equal(blocked.activeAttemptId, null)
  assert.deepEqual(blocked.attempts, [])
  assert.equal(blocked.lease, null)
  assert.equal(blocked.revision, queued.revision + 1)
  assert.deepEqual(blocked.events.slice(queued.events.length).map(event => event.type), ['run.blocked'])
  assert.equal(blocked.events[blocked.events.length - 1].code, 'capability-unavailable')
  assert.equal(blocked.events[blocked.events.length - 1].message, 'No provider.')
})

test('blockRun settles an active attempt and clears the active pointer', () => {
  const promoted = promotedRecord(1000)

  const blocked = expectRecord(
    blockRun(promoted, { code: 'root-unavailable', message: 'Root session missing.', now: 1003 }),
  )

  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.activeStageId, 'brief')
  assert.equal(blocked.activeAttemptId, null)
  assert.equal(blocked.lease, null)
  assert.equal(blocked.attempts[0].state, 'failed')
  assert.equal(blocked.attempts[0].finishedAt, 1003)
  assert.deepEqual(blocked.attempts[0].failure, {
    code: 'interrupted',
    message: 'Root session missing.',
  })
  assert.deepEqual(
    blocked.events.slice(promoted.events.length).map(event => event.type),
    ['attempt.failed', 'run.blocked'],
  )

  const started = startedRecord(1000)

  const blockedWhileQueued = expectRecord(
    blockRun(started, { code: 'capability-unavailable', message: 'No capability.', now: 1002 }),
  )

  assert.equal(blockedWhileQueued.state, 'blocked')
  assert.equal(blockedWhileQueued.activeAttemptId, null)
  assert.equal(blockedWhileQueued.activeStageId, 'brief')
  assert.equal(blockedWhileQueued.attempts[0].state, 'cancelled')
  assert.deepEqual(blockedWhileQueued.attempts[0].failure, {
    code: 'cancelled',
    message: 'Run blocked before the attempt started.',
  })
  assert.deepEqual(
    blockedWhileQueued.events.slice(started.events.length).map(event => event.type),
    ['attempt.cancelled', 'run.blocked'],
  )
})

test('blockRun refuses terminal or already-blocked runs', () => {
  expectError(
    blockRun(completePlan(1000), { code: 'invalid-state', message: 'x', now: 2000 }),
    'illegal-state',
  )

  const blocked = expectRecord(
    blockRun(newRecord(1000), { code: 'capability-unavailable', message: 'No.', now: 1001 }),
  )

  expectError(blockRun(blocked, { code: 'invalid-state', message: 'x', now: 1002 }), 'illegal-state')

  const cancelled = cancelRun(newRecord(1000), { now: 1001 })

  expectError(blockRun(cancelled, { code: 'invalid-state', message: 'x', now: 1002 }), 'illegal-state')
})

test('cancelRun cancels queued, running, and blocked runs and clears active state', () => {
  const queued = newRecord(1000)
  const cancelledQueued = cancelRun(queued, { now: 1001 })

  assert.equal(cancelledQueued.state, 'cancelled')
  assert.equal(cancelledQueued.finishedAt, 1001)
  assert.equal(cancelledQueued.activeStageId, null)
  assert.equal(cancelledQueued.activeAttemptId, null)
  assert.equal(cancelledQueued.lease, null)
  assert.equal(cancelledQueued.blocked, null)
  assert.equal(cancelledQueued.attempts.length, 0)
  assert.equal(cancelledQueued.revision, queued.revision + 1)
  assert.deepEqual(cancelledQueued.events.slice(queued.events.length).map(event => event.type), [
    'run.cancelled',
  ])

  const promoted = promotedRecord(1000)
  const cancelled = cancelRun(promoted, { now: 1003 })

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(cancelled.finishedAt, 1003)
  assert.equal(cancelled.activeStageId, null)
  assert.equal(cancelled.activeAttemptId, null)
  assert.equal(cancelled.lease, null)
  assert.equal(cancelled.attempts[0].state, 'cancelled')
  assert.equal(cancelled.attempts[0].finishedAt, 1003)
  assert.deepEqual(cancelled.attempts[0].failure, { code: 'cancelled', message: 'Run cancelled.' })
  assert.deepEqual(
    cancelled.events.slice(promoted.events.length).map(event => event.type),
    ['attempt.cancelled', 'run.cancelled'],
  )

  const blocked = expectRecord(
    blockRun(newRecord(1000), { code: 'capability-unavailable', message: 'No.', now: 1001 }),
  )

  const cancelledBlocked = cancelRun(blocked, { now: 1002 })

  assert.equal(cancelledBlocked.state, 'cancelled')
  assert.equal(cancelledBlocked.blocked, null)
  assert.equal(cancelledBlocked.finishedAt, 1002)
  assert.deepEqual(cancelledBlocked.events.slice(blocked.events.length).map(event => event.type), [
    'run.cancelled',
  ])

  // Terminal runs are returned unchanged.
  const completed = completePlan(1000)

  assert.equal(cancelRun(completed, { now: 2000 }), completed)
  assert.equal(cancelRun(cancelled, { now: 2000 }), cancelled)

  // A cancelled run cannot be promoted.
  expectError(
    promoteAttempt(cancelled, { attemptId: 'attempt-1', now: 1004 }),
    'illegal-state',
  )
})

test('nextScheduledAction classifies queued, waiting, runnable, and idle runs', () => {
  assert.deepEqual(nextScheduledAction(newRecord(1000), 1000), { type: 'start-run' })

  const started = startedRecord(1000)

  assert.deepEqual(nextScheduledAction(started, 1000), { type: 'wait-until', at: 1001 })
  assert.deepEqual(nextScheduledAction(started, 1001), {
    type: 'promote-attempt',
    attemptId: 'attempt-1',
  })

  const promoted = promote(started, 1001)

  assert.deepEqual(nextScheduledAction(promoted, 1002), { type: 'none' })

  const afterTransient = fail(promoted, 1002, { code: 'execution-failed', message: 'x' })

  assert.deepEqual(nextScheduledAction(afterTransient, 1002), { type: 'wait-until', at: 3002 })
  assert.deepEqual(nextScheduledAction(afterTransient, 3001), { type: 'wait-until', at: 3002 })
  assert.deepEqual(nextScheduledAction(afterTransient, 3002), {
    type: 'promote-attempt',
    attemptId: 'attempt-2',
  })

  assert.deepEqual(nextScheduledAction(completePlan(1000), 9999), { type: 'none' })

  const blocked = expectRecord(
    blockRun(newRecord(1000), { code: 'capability-unavailable', message: 'No.', now: 1001 }),
  )

  assert.deepEqual(nextScheduledAction(blocked, 9999), { type: 'none' })
  assert.deepEqual(nextScheduledAction(cancelRun(newRecord(1000), { now: 1001 }), 9999), {
    type: 'none',
  })
})

test('events stay contiguous and records stay immutable across a driven run', () => {
  const sequence = []
  let record = newRecord(1000)

  sequence.push(record)
  record = begin(record, 1001)
  sequence.push(record)
  record = promote(record, 1002)
  sequence.push(record)

  const beforeFailure = structuredClone(record)

  record = fail(record, 1003, { code: 'invalid-result', message: 'bad result' })
  sequence.push(record)

  assert.deepEqual(beforeFailure, promotedRecord(1000))

  record = promote(record, 1004)
  sequence.push(record)

  const beforePass = structuredClone(record)

  record = pass(record, 1005)
  sequence.push(record)

  assert.deepEqual(promotedRecord(1000).attempts[0].state, 'running')
  assert.equal(beforePass.activeAttemptId, 'attempt-2')

  const beforeSuccessorPass = structuredClone(record)

  record = promote(record, 1006)
  sequence.push(record)
  record = pass(record, 1007)
  sequence.push(record)
  record = promote(record, 1008)
  sequence.push(record)
  record = pass(record, 1009)
  sequence.push(record)

  assert.equal(record.state, 'completed')
  assert.equal(beforeSuccessorPass.state, 'running')

  for (const [index, entry] of sequence.entries()) {
    assert.equal(entry.revision, index + 1)
    assert.deepEqual(
      entry.events.map(event => event.seq),
      entry.events.map((_, eventIndex) => eventIndex + 1),
    )

    for (const event of entry.events) {
      assert.equal(event.runId, 'run-1')
    }
  }

  assert.deepEqual(sequence[0], newRecord(1000))
  assert.equal(sequence[1].state, 'running')
})

test('recordAttemptActivity extends the active attempt deadline without appending an event', () => {
  const promoted = promotedRecord(1000)
  const before = promoted.attempts[0]
  const stage = activeStage(promoted)

  const activity = expectRecord(
    recordAttemptActivity(promoted, { attemptId: 'attempt-1', now: 100_000 }),
  )

  const attempt = activity.attempts[0]

  assert.equal(activity.revision, promoted.revision + 1)
  assert.deepEqual(activity.events, promoted.events)
  assert.equal(activity.events.length, promoted.events.length)
  assert.equal(activity.state, 'running')
  assert.equal(activity.activeStageId, 'brief')
  assert.equal(activity.activeAttemptId, 'attempt-1')
  assert.equal(attempt.state, 'running')
  assert.equal(attempt.startedAt, before.startedAt)
  assert.equal(attempt.finishedAt, null)
  assert.equal(attempt.stageActivityAt, 100_000)
  assert.equal(attempt.deadlineAt, 100_000 + stage.limits.maxAttemptMs)
  assert.equal(attempt.deadlineAt, 700_000)

  // The input record is untouched.
  assert.equal(promoted.revision, 3)
  assert.equal(before.stageActivityAt, undefined)
  assert.equal(before.deadlineAt, 601_002)

  // Later activity moves both the marker and the deadline forward again.
  const later = expectRecord(
    recordAttemptActivity(activity, { attemptId: 'attempt-1', now: 500_000 }),
  )

  assert.equal(later.revision, activity.revision + 1)
  assert.equal(later.attempts[0].stageActivityAt, 500_000)
  assert.equal(later.attempts[0].deadlineAt, 500_000 + stage.limits.maxAttemptMs)
  assert.deepEqual(later.events, promoted.events)
})

test('recordAttemptActivity is a no-op for settled, inactive, missing, and queued attempts', () => {
  const promoted = promotedRecord(1000)
  const afterBrief = pass(promoted, 1003)

  const cases = [
    ['queued run', newRecord(1000), 'attempt-1'],
    ['completed run', completePlan(1000), 'attempt-1'],
    [
      'blocked run',
      expectRecord(
        blockRun(promoted, { code: 'capability-unavailable', message: 'No provider.', now: 1003 }),
      ),
      'attempt-1',
    ],
    ['cancelled run', cancelRun(promoted, { now: 1003 }), 'attempt-1'],
    ['queued active attempt', startedRecord(1000), 'attempt-1'],
    ['superseded attempt', afterBrief, 'attempt-1'],
    ['missing active attempt', { ...promoted, attempts: [] }, 'attempt-1'],
  ]

  for (const [label, record, attemptId] of cases) {
    const activity = recordAttemptActivity(record, { attemptId, now: 500_000 })

    assert.equal(activity, record, label)
    assert.equal(activity.revision, record.revision, label)
    assert.deepEqual(activity.events, record.events, label)
  }

  // A record can still point at an attempt that has already settled.
  for (const state of ['passed', 'failed', 'blocked']) {
    const settledAttempt = {
      ...promoted,
      attempts: [{ ...promoted.attempts[0], state }],
    }

    const activity = recordAttemptActivity(settledAttempt, { attemptId: 'attempt-1', now: 500_000 })

    assert.equal(activity, settledAttempt, `settled attempt state ${state}`)
    assert.equal(activity.revision, settledAttempt.revision, `settled attempt state ${state}`)
    assert.deepEqual(activity.events, settledAttempt.events, `settled attempt state ${state}`)
  }
})

test('promotion after activity uses stageActivityAt as the stage anchor', () => {
  const promoted = promotedRecord(1000)
  const stage = activeStage(promoted)
  const activityAt = 500_000

  const activity = expectRecord(
    recordAttemptActivity(promoted, { attemptId: 'attempt-1', now: activityAt }),
  )

  const retryRecord = fail(activity, activityAt + 1, {
    code: 'invalid-result',
    message: 'bad result',
  })

  const retry = retryRecord.attempts[1]

  assert.equal(retry.state, 'queued')
  assert.equal(retry.stageActivityAt, activityAt)
  assert.equal(retry.notBefore, activityAt + 1)

  // Attempt cap first: the retry's deadline is now + maxAttemptMs.
  const promotedRetry = promote(retryRecord, retry.notBefore)

  assert.equal(
    promotedRetry.attempts[1].deadlineAt,
    Math.min(retry.notBefore + stage.limits.maxAttemptMs, activityAt + stage.limits.maxStageMs),
  )
  assert.equal(promotedRetry.attempts[1].deadlineAt, retry.notBefore + stage.limits.maxAttemptMs)
  assert.equal(promotedRetry.attempts[1].stageActivityAt, activityAt)

  // Stage idle budget first: only the activity anchor allows this deadline. The
  // original stage start (1002 + 1_800_000 = 1_801_002) would have clamped it.
  const lateNow = activityAt + stage.limits.maxStageMs - 1
  const promotedLate = promote(retryRecord, lateNow)

  assert.equal(promotedLate.attempts[1].startedAt, lateNow)
  assert.equal(promotedLate.attempts[1].deadlineAt, activityAt + stage.limits.maxStageMs)
  assert.equal(promotedLate.attempts[1].deadlineAt, 2_300_000)
  assert.notEqual(promotedLate.attempts[1].deadlineAt, 1_801_002)
})

test('a transient retry inherits the failed attempt stageActivityAt and idle budget', () => {
  const promoted = promotedRecord(1000)
  const stage = activeStage(promoted)
  const activityAt = 500_000

  const activity = expectRecord(
    recordAttemptActivity(promoted, { attemptId: 'attempt-1', now: activityAt }),
  )

  const afterFailure = fail(activity, activityAt + 1, {
    code: 'execution-failed',
    message: 'network',
  })

  const retry = afterFailure.attempts[1]

  assert.equal(retry.state, 'queued')
  assert.equal(retry.stageId, 'brief')
  assert.equal(retry.stageActivityAt, activityAt)
  assert.equal(retry.notBefore, activityAt + 1 + stage.retry.backoffMs[0])
  assert.equal(afterFailure.attempts[0].stageActivityAt, activityAt)
  assert.ok(retry.notBefore < activityAt + stage.limits.maxStageMs)

  const promotedRetry = promote(afterFailure, retry.notBefore)

  assert.equal(promotedRetry.attempts[1].stageActivityAt, activityAt)
  assert.equal(
    promotedRetry.attempts[1].deadlineAt,
    Math.min(retry.notBefore + stage.limits.maxAttemptMs, activityAt + stage.limits.maxStageMs),
  )
})

test('a successor stage attempt does not inherit stageActivityAt', () => {
  const promoted = promotedRecord(1000)
  const activityAt = 500_000

  const activity = expectRecord(
    recordAttemptActivity(promoted, { attemptId: 'attempt-1', now: activityAt }),
  )

  const afterBrief = pass(activity, 600_000)
  const successor = afterBrief.attempts[1]
  const stage = activeStage(afterBrief)

  assert.equal(afterBrief.activeStageId, 'requirement')
  assert.equal(successor.stageId, 'requirement')
  assert.equal(successor.stageActivityAt, undefined)
  assert.equal(afterBrief.attempts[0].stageActivityAt, activityAt)

  // The successor starts its own stage clock at its first promotion, so a later
  // promotion is not clamped by the previous stage's activity.
  const lateNow = 2_500_000
  const promotedSuccessor = promote(afterBrief, lateNow)
  const successorAttempt = promotedSuccessor.attempts[1]

  assert.equal(successorAttempt.startedAt, lateNow)
  assert.equal(successorAttempt.deadlineAt, lateNow + stage.limits.maxAttemptMs)
  assert.notEqual(successorAttempt.deadlineAt, activityAt + stage.limits.maxStageMs)
})

test('stage-time-limit blocks when the idle budget is exhausted even with attempt capacity', () => {
  // Without activity: the original stage start anchors the idle budget.
  const promoted = promotedRecord(1000)
  const stage = activeStage(promoted)
  const noActivity = fail(promoted, 1_800_500, { code: 'execution-failed', message: 'idle' })

  assert.equal(noActivity.state, 'blocked')
  assert.equal(noActivity.blocked.code, 'stage-time-limit')
  assert.equal(noActivity.attempts.length, 1)
  assert.ok(noActivity.attempts.length < stage.retry.maxAttempts)

  // With activity: the idle budget moves to the activity anchor and still
  // blocks once that budget is exhausted, although attempts remain.
  const activityAt = 500_000

  const activity = expectRecord(
    recordAttemptActivity(promoted, { attemptId: 'attempt-1', now: activityAt }),
  )

  const firstFailure = fail(activity, activityAt + 1, {
    code: 'execution-failed',
    message: 'child failed',
  })

  const retry = firstFailure.attempts[1]

  assert.equal(retry.state, 'queued')

  const promotedRetry = promote(firstFailure, retry.notBefore)

  const secondFailure = fail(promotedRetry, activityAt + stage.limits.maxStageMs, {
    code: 'execution-failed',
    message: 'still idle',
  })

  assert.equal(secondFailure.state, 'blocked')
  assert.equal(secondFailure.blocked.code, 'stage-time-limit')
  assert.equal(secondFailure.activeStageId, 'brief')
  assert.equal(secondFailure.activeAttemptId, null)
  assert.equal(secondFailure.lease, null)
  assert.equal(secondFailure.attempts.length, 2)
  assert.ok(secondFailure.attempts.length < stage.retry.maxAttempts)
})

test('recordAttemptFailure can anchor the stage idle budget to newer observed activity', () => {
  const promoted = promotedRecord(1000)
  const stage = activeStage(promoted)
  const observedAt = 1_800_000

  // The persisted anchor alone would block past the old stage deadline; the
  // newer observation keeps the retry inside the extended idle budget.
  const failed = fail(
    promoted,
    1_800_500,
    { code: 'execution-failed', message: 'network' },
    { stageActivityAt: observedAt },
  )

  assert.equal(failed.state, 'running')
  assert.equal(failed.blocked, null)
  assert.equal(failed.attempts.length, 2)
  assert.equal(failed.attempts[0].stageActivityAt, observedAt)
  assert.equal(failed.attempts[1].state, 'queued')
  assert.equal(failed.attempts[1].stageActivityAt, observedAt)
  assert.equal(failed.attempts[1].notBefore, 1_800_500 + stage.retry.backoffMs[0])

  const promotedRetry = promote(failed, failed.attempts[1].notBefore)

  assert.equal(
    promotedRetry.attempts[1].deadlineAt,
    Math.min(
      failed.attempts[1].notBefore + stage.limits.maxAttemptMs,
      observedAt + stage.limits.maxStageMs,
    ),
  )

  // An older observation never moves the persisted anchor backwards.
  const activity = expectRecord(
    recordAttemptActivity(promoted, { attemptId: 'attempt-1', now: observedAt + 1000 }),
  )

  const newer = fail(
    activity,
    observedAt + 1001,
    { code: 'execution-failed', message: 'network' },
    { stageActivityAt: observedAt },
  )

  assert.equal(newer.attempts[0].stageActivityAt, observedAt + 1000)
  assert.equal(newer.attempts[1].stageActivityAt, observedAt + 1000)
})

test('without activity, promotion, retry, and stage-limit values stay unchanged', () => {
  const promoted = promotedRecord(1000)
  const stage = activeStage(promoted)
  const first = promoted.attempts[0]

  assert.equal('stageActivityAt' in first, false)
  assert.equal(first.deadlineAt, 1002 + stage.limits.maxAttemptMs)

  const afterTransient = fail(promoted, 1003, { code: 'execution-failed', message: 'network' })
  const retry = afterTransient.attempts[1]

  assert.equal(retry.stageActivityAt, null)
  assert.equal(retry.notBefore, 3003)

  const promotedRetry = promote(afterTransient, 3003)

  assert.equal(promotedRetry.attempts[1].stageActivityAt, null)
  assert.equal(promotedRetry.attempts[1].deadlineAt, 3003 + stage.limits.maxAttemptMs)

  const blocked = fail(promoted, 1_801_002, { code: 'invalid-result', message: 'late' })

  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.blocked.code, 'stage-time-limit')
  assert.match(blocked.blocked.message, /stage time limit of 1800000 ms/)
})

test('execution modules are pure: relative imports only, no React/DOM/DSH/Node', () => {
  const directory = fileURLToPath(new URL('../src/factory/execution/', import.meta.url))

  for (const file of ['records.ts', 'transitions.ts', 'index.ts']) {
    const source = readFileSync(join(directory, file), 'utf8')
    const specifiers = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1])

    for (const specifier of specifiers) {
      assert.ok(specifier.startsWith('.'), `${file} imports non-local module ${specifier}`)
    }

    assert.doesNotMatch(source, /@deepseek-ai\//, `${file} must not import DSH`)
    assert.doesNotMatch(source, /['"]react['"]/, `${file} must not import React`)
    assert.doesNotMatch(source, /['"]node:/, `${file} must not import Node modules`)
    assert.doesNotMatch(source, /\brequire\s*\(/, `${file} must not use require`)
  }
})
