import test from 'node:test'
import assert from 'node:assert/strict'
import {
  TransitionError,
  beginExecution,
  newRunRecord,
  promoteAttempt,
  recordAttemptActivity,
  recordAttemptFailure,
  recordAttemptNeedsRevision,
  recordAttemptPass,
} from '../src/factory/execution/index.ts'
import { projectStageViews } from '../src/factory/execution/index.ts'
import {
  FULL_TEMPLATE,
  LIGHT_TEMPLATE,
  resolveRunStages,
} from '../src/factory/workflow/index.ts'

const COMMANDS = [{ id: 'tests', argv: ['npm', 'test'], timeoutMs: 1000, maxOutputBytes: 1024 }]

const WORKTREE = {
  path: '/workspace/ws-1/.agents/worktrees/run-1',
  branch: 'factory/run-1',
  baseCommit: 'base',
  repositoryRoot: '/workspace/ws-1',
}

const SHA = 'a'.repeat(64)

function expect(result) {
  assert.ok(!(result instanceof TransitionError), result instanceof TransitionError ? result.message : '')

  return result
}

function errorOf(result) {
  assert.ok(result instanceof TransitionError, 'expected a TransitionError')

  return result
}

function artifact(stageId, attemptId, name, format, commitId) {
  return {
    id: `art-${stageId}-${name}-${attemptId}`,
    name,
    format,
    sha256: SHA,
    bytes: 10,
    attachmentId: `sha256:${SHA}`,
    stageId,
    attemptId,
    acceptedAt: 1000,
    commitId,
  }
}

function passGate(gateId, type = 'artifact') {
  return { gateId, type, status: 'pass', reasons: [], evidence: [], evaluatedAt: 1000 }
}

function templateFor(template) {
  return { ...template, stages: resolveRunStages(template.stages, COMMANDS) }
}

function makeIds() {
  let attempt = 0

  return () => `attempt-${(attempt += 1)}`
}

function startRecord(template, nextId, extras = {}) {
  const record = newRunRecord(
    {
      workspaceId: 'ws-1',
      workspacePath: '/workspace/ws-1',
      number: 1,
      workItemId: 'wi-1',
      prompt: 'Build it.',
    },
    templateFor(template),
    { runId: 'run-1', owner: 'owner-1' },
    1000,
    { worktree: WORKTREE, verification: COMMANDS },
  )

  const begun = expect(
    beginExecution(record, {
      rootSessionId: 'root-1',
      attemptId: nextId(),
      fencingToken: record.nextFencingToken,
      now: 1001,
    }),
  )

  return Object.assign(begun, extras)
}

function promote(record, now = 1002) {
  return expect(
    promoteAttempt(record, {
      attemptId: record.activeAttemptId,
      now,
    }),
  )
}

function passAttempt(record, input, now = 1003) {
  return recordAttemptPass(record, {
    attemptId: record.activeAttemptId,
    result: { producerStatus: 'completed', summary: 'done' },
    now,
    nextAttemptId: input.nextAttemptId,
    fencingToken: record.nextFencingToken,
    ...input,
  })
}

function failAttempt(record, code, message, nextAttemptId, now = 1003) {
  return recordAttemptFailure(record, {
    attemptId: record.activeAttemptId,
    failure: { code, message },
    now,
    nextAttemptId,
    fencingToken: record.nextFencingToken,
  })
}

const PLANNING = {
  brief: { name: 'brief.md', gate: 'brief.output' },
  requirement: { name: 'requirements.md', gate: 'requirement.output' },
  design: { name: 'design.md', gate: 'design.output' },
}

function passPlanningStage(record, stageId, nextId, now) {
  const running = promote(record, now)
  const attempt = running.attempts.find(candidate => candidate.id === running.activeAttemptId)
  const definition = PLANNING[stageId]

  return expect(
    passAttempt(
      running,
      {
        artifacts: [artifact(stageId, attempt.id, definition.name, 'markdown')],
        gateResults: [passGate(definition.gate)],
        nextAttemptId: nextId(),
      },
      now,
    ),
  )
}

function passPlanningStages(record, nextId, stageIds) {
  let next = record
  let now = 1001

  for (const stageId of stageIds) {
    next = passPlanningStage(next, stageId, nextId, now)
    now += 1
  }

  return next
}

function runningLight(nextId) {
  const planned = passPlanningStage(startRecord(LIGHT_TEMPLATE, nextId), 'brief', nextId, 1001)
  const running = promote(planned, 1002)
  const implement = running.attempts.find(candidate => candidate.id === running.activeAttemptId)

  const passed = passAttempt(running, {
    artifacts: [
      artifact('implement', implement.id, 'implementation.md', 'markdown', 'c1'),
      artifact('implement', implement.id, 'implement.diff', 'text', 'c1'),
    ],
    gateResults: [passGate('implement.output')],
    commitId: 'c1',
    nextAttemptId: nextId(),
  })

  return expect(passed)
}

test('a checks gate failure routes to implement, supersedes evidence, and bounds feedback', () => {
  const nextId = makeIds()
  let record = runningLight(nextId)

  assert.equal(record.activeStageId, 'test')
  assert.equal(record.headCommit, 'c1')
  assert.equal(record.artifacts.length, 3, 'the brief joins the implementation evidence')

  record = promote(record, 1010)

  const failed = failAttempt(record, 'gate-failed', 'Gate "verify.tests" failed: exit 1', nextId(), 1011)

  record = expect(failed)

  assert.equal(record.state, 'running')
  assert.equal(record.repairRounds, 1)
  assert.equal(record.activeStageId, 'implement')
  assert.equal(record.attempts.find(attempt => attempt.stageId === 'test').state, 'failed')
  assert.deepEqual(
    record.artifacts.filter(artifact => artifact.superseded !== true).map(artifact => artifact.name),
    ['brief.md'],
    'the planning artifact stays current across a repair',
  )
  assert.equal(
    record.artifacts
      .filter(artifact => artifact.name !== 'brief.md')
      .every(artifact => artifact.superseded === true),
    true,
  )
  assert.equal(record.artifacts.length, 3, 'failed checks never add a test report')

  const repair = record.attempts[record.attempts.length - 1]

  assert.equal(repair.stageId, 'implement')
  assert.equal(repair.number, 2)
  assert.equal(repair.state, 'queued')
  assert.match(repair.feedback, /verify\.tests/)
  assert.deepEqual(repair.inputRefs.map(ref => ref.name), ['brief.md'])

  const events = record.events.slice(-2).map(event => event.type)

  assert.deepEqual(events, ['attempt.failed', 'attempt.queued'])
})

test('checks failures stop at the repair-round cap with repair-limit', () => {
  const nextId = makeIds()
  const record = runningLight(nextId)
  const running = promote(record, 1010)
  const capped = { ...running, repairRounds: 2 }

  const result = failAttempt(capped, 'gate-failed', 'still failing', nextId(), 1011)

  assert.equal(result.state, 'blocked')
  assert.equal(result.blocked.code, 'repair-limit')
  assert.match(result.blocked.message, /repair-round limit of 2/)
  assert.equal(result.activeStageId, 'test')
})

test('a review needs_revision transition marks the attempt, repairs, and supersedes all evidence', () => {
  const nextId = makeIds()

  let record = passPlanningStages(startRecord(FULL_TEMPLATE, nextId), nextId, [
    'brief',
    'requirement',
    'design',
  ])

  record = promote(record, 1004)

  const implement = record.attempts.find(candidate => candidate.id === record.activeAttemptId)

  record = expect(
    passAttempt(record, {
      artifacts: [
        artifact('implement', implement.id, 'implementation.md', 'markdown', 'c1'),
        artifact('implement', implement.id, 'implement.diff', 'text', 'c1'),
      ],
      gateResults: [passGate('implement.output')],
      commitId: 'c1',
      nextAttemptId: nextId(),
    }, 1005),
  )
  record = promote(record, 1006)

  const test = record.attempts.find(candidate => candidate.id === record.activeAttemptId)

  record = expect(
    passAttempt(record, {
      artifacts: [artifact('test', test.id, 'test-report.md', 'markdown', 'c1')],
      gateResults: [passGate('test.output'), passGate('verify.tests', 'command')],
      nextAttemptId: nextId(),
    }, 1007),
  )
  record = promote(record, 1008)

  const review = record.attempts.find(candidate => candidate.id === record.activeAttemptId)

  assert.equal(record.activeStageId, 'review')

  const decided = recordAttemptNeedsRevision(record, {
    attemptId: review.id,
    result: { producerStatus: 'completed', summary: 'review' },
    artifacts: [artifact('review', review.id, 'review.md', 'markdown', 'c1')],
    gateResults: [passGate('review.output')],
    feedback: 'Review decision needs_revision: add a guard clause.',
    now: 1009,
    nextAttemptId: nextId(),
    fencingToken: record.nextFencingToken,
    commitId: 'c1',
  })

  record = expect(decided)

  assert.equal(record.state, 'running')
  assert.equal(record.repairRounds, 1)
  assert.equal(record.activeStageId, 'implement')

  const reviewAttempt = record.attempts.find(attempt => attempt.stageId === 'review')

  assert.equal(reviewAttempt.state, 'needs_revision')
  assert.equal(reviewAttempt.failure.code, 'needs-revision')
  assert.equal(reviewAttempt.result.producerStatus, 'completed')
  assert.deepEqual(reviewAttempt.result.outputs.map(output => output.name), ['review.md'])
  assert.equal(record.artifacts.length, 7)
  assert.deepEqual(
    record.artifacts.filter(artifact => artifact.superseded !== true).map(artifact => artifact.name),
    ['brief.md', 'requirements.md', 'design.md'],
    'planning artifacts stay current across a repair',
  )
  assert.equal(
    record.artifacts
      .filter(artifact => !['brief.md', 'requirements.md', 'design.md'].includes(artifact.name))
      .every(artifact => artifact.superseded === true),
    true,
  )

  const repair = record.attempts[record.attempts.length - 1]

  assert.equal(repair.stageId, 'implement')
  assert.equal(repair.number, 2)
  assert.match(repair.feedback, /guard clause/)

  const types = record.events.map(event => event.type)

  assert.ok(types.includes('attempt.needs_revision'))
  assert.equal(record.events[record.events.length - 1].type, 'attempt.queued')
})

test('needs_revision stops at the repair cap and requires a review/repair contract', () => {
  const nextId = makeIds()

  let record = passPlanningStages(startRecord(FULL_TEMPLATE, nextId), nextId, [
    'brief',
    'requirement',
    'design',
  ])

  record = promote(record, 1004)

  const implement = record.attempts.find(candidate => candidate.id === record.activeAttemptId)

  record = expect(
    passAttempt(record, {
      artifacts: [
        artifact('implement', implement.id, 'implementation.md', 'markdown', 'c1'),
        artifact('implement', implement.id, 'implement.diff', 'text', 'c1'),
      ],
      gateResults: [passGate('implement.output')],
      commitId: 'c1',
      nextAttemptId: nextId(),
    }, 1005),
  )
  record = promote(record, 1006)

  const test = record.attempts.find(candidate => candidate.id === record.activeAttemptId)

  record = expect(
    passAttempt(record, {
      artifacts: [artifact('test', test.id, 'test-report.md', 'markdown', 'c1')],
      gateResults: [passGate('test.output'), passGate('verify.tests', 'command')],
      nextAttemptId: nextId(),
    }, 1007),
  )

  // An attempt that is no longer active is a no-op, never a revision.
  const stale = recordAttemptNeedsRevision(record, {
    attemptId: implement.id,
    result: { producerStatus: 'completed', summary: 'review' },
    artifacts: [],
    gateResults: [],
    feedback: 'nope',
    now: 1008,
    nextAttemptId: nextId(),
    fencingToken: record.nextFencingToken,
  })

  assert.equal(stale, record)

  // A stage without a review/repair contract cannot request a revision even
  // when its attempt is the active running one.
  const lightIds = makeIds()
  const lightRunning = promote(startRecord(LIGHT_TEMPLATE, lightIds), 1002)

  const wrongContract = recordAttemptNeedsRevision(lightRunning, {
    attemptId: lightRunning.activeAttemptId,
    result: { producerStatus: 'completed', summary: 'review' },
    artifacts: [],
    gateResults: [],
    feedback: 'nope',
    now: 1003,
    nextAttemptId: lightIds(),
    fencingToken: lightRunning.nextFencingToken,
  })

  assert.equal(wrongContract instanceof TransitionError, true)
  assert.equal(wrongContract.code, 'invalid-repair')

  record = promote(record, 1010)

  const review = record.attempts.find(candidate => candidate.id === record.activeAttemptId)
  const capped = { ...record, repairRounds: 2 }

  const result = recordAttemptNeedsRevision(capped, {
    attemptId: review.id,
    result: { producerStatus: 'completed', summary: 'review' },
    artifacts: [artifact('review', review.id, 'review.md', 'markdown', 'c1')],
    gateResults: [passGate('review.output')],
    feedback: 'still needs revision',
    now: 1011,
    nextAttemptId: nextId(),
    fencingToken: capped.nextFencingToken,
    commitId: 'c1',
  })

  assert.equal(result.state, 'blocked')
  assert.equal(result.blocked.code, 'repair-limit')
  assert.equal(result.activeStageId, 'review')
})

test('evidence bound to an old implementation commit cannot pass the next stage', () => {
  const nextId = makeIds()
  let record = runningLight(nextId)

  record = promote(record, 1010)

  // Simulate a head that moved past the evidence the test attempt carried.
  const moved = { ...record, headCommit: 'c2' }
  const testAttempt = moved.attempts.find(attempt => attempt.stageId === 'test')

  const result = passAttempt(
    moved,
    {
      artifacts: [artifact('test', testAttempt.id, 'test-report.md', 'markdown', 'c1')],
      gateResults: [passGate('test.output'), passGate('verify.tests', 'command')],
      nextAttemptId: nextId(),
    },
    1011,
  )

  const error = errorOf(result)

  assert.equal(error.code, 'stale-evidence')
  assert.match(error.message, /commit c1, but the current implementation commit is c2/)
})

test('a newer implementation commit changes the evidence binding of the queued test', () => {
  const nextId = makeIds()
  let record = runningLight(nextId)

  record = promote(record, 1010)

  const failed = expect(
    failAttempt(record, 'gate-failed', 'verify.tests failed', nextId(), 1011),
  )

  record = promote(failed, 1012)

  const secondImplement = record.attempts[record.attempts.length - 1]

  record = expect(
    passAttempt(record, {
      artifacts: [
        artifact('implement', secondImplement.id, 'implementation.md', 'markdown', 'c2'),
        artifact('implement', secondImplement.id, 'implement.diff', 'text', 'c2'),
      ],
      gateResults: [passGate('implement.output')],
      commitId: 'c2',
      nextAttemptId: nextId(),
    }, 1013),
  )

  assert.equal(record.headCommit, 'c2')

  const queuedTest = record.attempts[record.attempts.length - 1]

  assert.equal(queuedTest.stageId, 'test')
  assert.equal(queuedTest.inputRefs.length, 1)
  assert.equal(queuedTest.inputRefs[0].name, 'implement.diff')
  assert.equal(queuedTest.inputRefs[0].commitId, 'c2')
  assert.equal(record.artifacts.some(artifact => artifact.superseded !== true && artifact.commitId === 'c1'), false)
})

test('a repair re-entry starts a fresh stage cycle instead of inheriting the old implement clock', () => {
  const nextId = makeIds()
  let record = passPlanningStage(startRecord(LIGHT_TEMPLATE, nextId), 'brief', nextId, 1001)

  record = promote(record, 1002)

  const implement = record.attempts.find(candidate => candidate.id === record.activeAttemptId)

  record = expect(
    passAttempt(record, {
      artifacts: [
        artifact('implement', implement.id, 'implementation.md', 'markdown', 'c1'),
        artifact('implement', implement.id, 'implement.diff', 'text', 'c1'),
      ],
      gateResults: [passGate('implement.output')],
      commitId: 'c1',
      nextAttemptId: nextId(),
    }, 1003),
  )
  record = promote(record, 1004)

  // Long after the first implement cycle's 45-minute stage limit, Test fails.
  const late = 1004 + 3_000_000

  record = expect(failAttempt(record, 'gate-failed', 'verify.tests failed', nextId(), late))

  const repair = record.attempts[record.attempts.length - 1]

  assert.equal(repair.stageId, 'implement')
  assert.equal(repair.state, 'queued')
  assert.equal(repair.stageCycleStartedAt, late)

  const promoted = promote(record, late)
  const repairRunning = promoted.attempts[promoted.attempts.length - 1]
  const implementStage = promoted.stages.find(stage => stage.id === 'implement')

  assert.equal(repairRunning.state, 'running')
  assert.equal(repairRunning.deadlineAt, late + implementStage.limits.maxAttemptMs)
  assert.equal(promoted.state, 'running')
})

test('a transient same-stage retry keeps its cycle start', () => {
  const nextId = makeIds()
  let record = passPlanningStage(startRecord(LIGHT_TEMPLATE, nextId), 'brief', nextId, 1001)

  record = promote(record, 1002)
  record = expect(failAttempt(record, 'execution-failed', 'child failed', nextId(), 1003))

  const retry = record.attempts[record.attempts.length - 1]

  assert.equal(retry.stageId, 'implement')
  assert.equal(retry.stageCycleStartedAt, 1001)
})

test('a repaired implement stage no longer shows as passed while it is rerunning', () => {
  const nextId = makeIds()
  let record = runningLight(nextId)

  record = promote(record, 1010)
  record = expect(failAttempt(record, 'gate-failed', 'verify.tests failed', nextId(), 1011))

  const views = projectStageViews(record)
  const implement = views.find(stage => stage.id === 'implement')
  const test = views.find(stage => stage.id === 'test')

  assert.equal(record.activeStageId, 'implement')
  assert.equal(implement.state, 'queued')
  assert.equal(test.state, 'failed')

  record = promote(record, 1012)

  assert.equal(projectStageViews(record).find(stage => stage.id === 'implement').state, 'running')
})

test('a v3 retry inherits stageActivityAt and promotion anchors to it', () => {
  const nextId = makeIds()
  let record = passPlanningStage(startRecord(LIGHT_TEMPLATE, nextId), 'brief', nextId, 1001)

  record = promote(record, 1002)

  const implement = record.attempts.find(attempt => attempt.id === record.activeAttemptId)
  const stage = record.stages.find(candidate => candidate.id === 'implement')
  const activityAt = 500_000

  assert.equal(implement.stageId, 'implement')
  assert.equal(implement.stageCycleStartedAt, 1001)

  record = expect(recordAttemptActivity(record, { attemptId: implement.id, now: activityAt }))

  const activeImplement = record.attempts.find(attempt => attempt.id === implement.id)

  assert.equal(activeImplement.stageActivityAt, activityAt)
  assert.equal(activeImplement.deadlineAt, activityAt + stage.limits.maxAttemptMs)

  record = expect(
    failAttempt(record, 'execution-failed', 'child failed', nextId(), activityAt + 500_000),
  )

  const retry = record.attempts[record.attempts.length - 1]

  assert.equal(retry.stageId, 'implement')
  assert.equal(retry.state, 'queued')
  assert.equal(retry.stageActivityAt, activityAt)
  assert.equal(retry.stageCycleStartedAt, activityAt)
  assert.equal(retry.notBefore, activityAt + 500_000 + 2000)

  const promotedByAttemptCap = promote(record, retry.notBefore)
  const retryByAttemptCap = promotedByAttemptCap.attempts[promotedByAttemptCap.attempts.length - 1]

  assert.equal(retryByAttemptCap.deadlineAt, retry.notBefore + stage.limits.maxAttemptMs)

  // The original cycle start (1001) would clamp this deadline to
  // 1001 + 2_700_000; the activity anchor allows the later stage budget.
  const lateNow = activityAt + stage.limits.maxStageMs - 100_000
  const promotedByStageBudget = promote(record, lateNow)
  const retryByStageBudget = promotedByStageBudget.attempts[promotedByStageBudget.attempts.length - 1]

  assert.equal(retryByStageBudget.deadlineAt, activityAt + stage.limits.maxStageMs)
  assert.notEqual(retryByStageBudget.deadlineAt, 1001 + stage.limits.maxStageMs)
})

test('a v3 repair re-entry does not inherit stageActivityAt and starts a fresh clock', () => {
  const nextId = makeIds()
  let record = promote(runningLight(nextId), 1010)
  const testAttempt = record.attempts.find(attempt => attempt.id === record.activeAttemptId)
  const implementStage = record.stages.find(stage => stage.id === 'implement')
  const activityAt = 1_000_000

  record = expect(recordAttemptActivity(record, { attemptId: testAttempt.id, now: activityAt }))
  record = expect(
    failAttempt(record, 'gate-failed', 'verify.tests failed', nextId(), activityAt + 500_000),
  )

  const failedTest = record.attempts.find(attempt => attempt.id === testAttempt.id)
  const repair = record.attempts[record.attempts.length - 1]

  assert.equal(record.activeStageId, 'implement')
  assert.equal(record.repairRounds, 1)
  assert.equal(failedTest.stageActivityAt, activityAt)
  assert.equal(repair.stageId, 'implement')
  assert.equal(repair.state, 'queued')
  assert.equal(repair.stageActivityAt, undefined)
  assert.equal(repair.stageCycleStartedAt, activityAt + 500_000)

  const nextNow = 3_000_000
  const promoted = promote(record, nextNow)
  const repairRunning = promoted.attempts[promoted.attempts.length - 1]

  assert.equal(repairRunning.stageActivityAt, undefined)
  assert.equal(repairRunning.deadlineAt, nextNow + implementStage.limits.maxAttemptMs)
  assert.notEqual(repairRunning.deadlineAt, activityAt + implementStage.limits.maxStageMs)
})

test('a v3 successor stage attempt does not inherit stageActivityAt', () => {
  const nextId = makeIds()

  let record = promote(
    passPlanningStage(startRecord(LIGHT_TEMPLATE, nextId), 'brief', nextId, 1001),
    1002,
  )

  const implement = record.attempts.find(attempt => attempt.id === record.activeAttemptId)
  const activityAt = 500_000
  const passAt = 600_000

  record = expect(recordAttemptActivity(record, { attemptId: implement.id, now: activityAt }))
  record = expect(
    passAttempt(record, {
      artifacts: [
        artifact('implement', implement.id, 'implementation.md', 'markdown', 'c1'),
        artifact('implement', implement.id, 'implement.diff', 'text', 'c1'),
      ],
      gateResults: [passGate('implement.output')],
      commitId: 'c1',
      nextAttemptId: nextId(),
    }, passAt),
  )

  const passedImplement = record.attempts.find(attempt => attempt.id === implement.id)
  const successor = record.attempts[record.attempts.length - 1]
  const stage = record.stages.find(candidate => candidate.id === 'test')

  assert.equal(record.activeStageId, 'test')
  assert.equal(passedImplement.stageActivityAt, activityAt)
  assert.equal(successor.stageId, 'test')
  assert.equal(successor.state, 'queued')
  assert.equal(successor.stageActivityAt, undefined)
  assert.equal(successor.stageCycleStartedAt, passAt)

  // The successor cycle starts at passAt: an inherited implement activity
  // anchor would clamp this deadline to activityAt + 2_400_000.
  const lateNow = 2_500_000
  const promoted = promote(record, lateNow)
  const successorAttempt = promoted.attempts[promoted.attempts.length - 1]

  assert.equal(successorAttempt.deadlineAt, passAt + stage.limits.maxStageMs)
  assert.notEqual(successorAttempt.deadlineAt, activityAt + stage.limits.maxStageMs)
})

test('a v3 stage-time-limit blocks after activity when attempts remain', () => {
  const nextId = makeIds()
  let record = passPlanningStage(startRecord(LIGHT_TEMPLATE, nextId), 'brief', nextId, 1001)

  record = promote(record, 1002)

  const stage = record.stages.find(candidate => candidate.id === 'implement')
  const activityAt = 500_000

  record = expect(
    recordAttemptActivity(record, { attemptId: record.activeAttemptId, now: activityAt }),
  )
  record = expect(
    failAttempt(record, 'execution-failed', 'child failed', nextId(), activityAt + 500_000),
  )

  const retry = record.attempts[record.attempts.length - 1]

  assert.equal(retry.stageActivityAt, activityAt)
  assert.equal(retry.stageCycleStartedAt, activityAt)

  record = promote(record, retry.notBefore)

  const blocked = expect(
    failAttempt(
      record,
      'execution-failed',
      'still idle',
      nextId(),
      activityAt + stage.limits.maxStageMs,
    ),
  )

  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.blocked.code, 'stage-time-limit')
  assert.match(blocked.blocked.message, /stage time limit/)
  assert.equal(blocked.activeStageId, 'implement')
  assert.equal(blocked.activeAttemptId, null)
  assert.equal(blocked.lease, null)

  const implementAttempts = blocked.attempts.filter(attempt => attempt.stageId === 'implement')

  assert.equal(implementAttempts.length, 2)
  assert.ok(implementAttempts.length < stage.retry.maxAttempts)
})

test('without activity, v3 retry, repair, and promotion deadlines are unchanged', () => {
  const nextId = makeIds()
  let record = promote(startRecord(LIGHT_TEMPLATE, nextId), 1001)
  const briefStage = record.stages.find(stage => stage.id === 'brief')
  let attempt = record.attempts.find(candidate => candidate.id === record.activeAttemptId)

  assert.equal(attempt.stageActivityAt, undefined)
  assert.equal(attempt.stageCycleStartedAt, 1001)
  assert.equal(attempt.deadlineAt, 1001 + briefStage.limits.maxAttemptMs)

  record = expect(failAttempt(record, 'execution-failed', 'child failed', nextId(), 1002))

  const retry = record.attempts[record.attempts.length - 1]

  assert.equal(retry.stageActivityAt, null)
  assert.equal(retry.stageCycleStartedAt, 1001)
  assert.equal(retry.notBefore, 3002)

  record = promote(record, 3002)
  attempt = record.attempts.find(candidate => candidate.id === record.activeAttemptId)
  assert.equal(attempt.deadlineAt, 3002 + briefStage.limits.maxAttemptMs)

  // A repair still restarts the implement cycle at the failure time.
  const lightNext = makeIds()
  let light = promote(runningLight(lightNext), 1010)
  const testAttempt = light.attempts.find(candidate => candidate.id === light.activeAttemptId)
  const testStage = light.stages.find(stage => stage.id === 'test')
  const implementStage = light.stages.find(stage => stage.id === 'implement')

  assert.equal(testAttempt.stageActivityAt, undefined)
  assert.equal(testAttempt.stageCycleStartedAt, 1003)
  assert.equal(testAttempt.deadlineAt, 1010 + testStage.limits.maxAttemptMs)

  light = expect(failAttempt(light, 'gate-failed', 'verify.tests failed', lightNext(), 1011))

  const repair = light.attempts[light.attempts.length - 1]

  assert.equal(repair.stageActivityAt, undefined)
  assert.equal(repair.stageCycleStartedAt, 1011)

  light = promote(light, 1011)

  const repairAttempt = light.attempts[light.attempts.length - 1]

  assert.equal(repairAttempt.deadlineAt, 1011 + implementStage.limits.maxAttemptMs)
})
