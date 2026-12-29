import test from 'node:test'
import assert from 'node:assert/strict'
import {
  beginExecution,
  blockRun,
  cancelRun,
  isTransitionError,
  newRunRecord,
  promoteAttempt,
  takeLease,
} from '../src/factory/execution/index.ts'
import {
  completedBriefHandler,
  completedFor,
  createRecoveryEngine,
  createSetup,
  makeStage,
  makeTemplate,
  singleStageTemplate,
  startRequest,
  validContent,
  waitFor,
} from './support/factory-test-kit.mjs'

const BASE_INPUT = {
  workspaceId: 'ws-1',
  workspacePath: '/workspace/ws-1',
  number: 1,
  workItemId: 'wi-1',
  prompt: 'Plan the work.',
}

function expectRecord(result) {
  assert.equal(isTransitionError(result), false)

  return result
}

function inputFor(overrides = {}) {
  return { ...BASE_INPUT, ...overrides }
}

const INTERRUPTED_MESSAGE = 'Attempt was interrupted by a host or plugin restart.'

// ---------------------------------------------------------------------------
// Pure lease takeover
// ---------------------------------------------------------------------------

test('takeLease advances the lease epoch for active runs and leaves terminal or blocked runs unchanged', () => {
  const template = singleStageTemplate()
  const queued = newRunRecord(BASE_INPUT, template, { runId: 'run-lease', owner: 'engine-a' }, 1000)
  assert.deepEqual(queued.lease, { owner: 'engine-a', epoch: 1 })

  const leasedQueued = takeLease(queued, { owner: 'engine-b' })
  assert.deepEqual(leasedQueued.lease, { owner: 'engine-b', epoch: 2 })
  assert.equal(leasedQueued.revision, queued.revision)
  assert.equal(leasedQueued.events, queued.events)
  assert.equal(leasedQueued.state, 'queued')
  assert.deepEqual(queued.lease, { owner: 'engine-a', epoch: 1 })

  const started = expectRecord(
    beginExecution(queued, {
      rootSessionId: 'root-1',
      attemptId: 'attempt-1',
      fencingToken: 1,
      now: 1001,
    }),
  )

  const running = expectRecord(promoteAttempt(started, { attemptId: 'attempt-1', now: 1002 }))
  const leasedRunning = takeLease(running, { owner: 'engine-c' })
  assert.deepEqual(leasedRunning.lease, { owner: 'engine-c', epoch: 2 })
  assert.equal(leasedRunning.revision, running.revision)
  assert.deepEqual(running.lease, { owner: 'engine-a', epoch: 1 })

  const withoutLease = { ...running, lease: null }
  assert.deepEqual(takeLease(withoutLease, { owner: 'engine-c' }).lease, {
    owner: 'engine-c',
    epoch: 1,
  })

  const blocked = expectRecord(
    blockRun(running, { code: 'root-unavailable', message: 'Root gone.', now: 1003 }),
  )

  const cancelled = cancelRun(running, { now: 1003 })

  const completed = {
    ...running,
    state: 'completed',
    lease: null,
    activeStageId: null,
    activeAttemptId: null,
  }

  assert.equal(blocked.lease, null)
  assert.equal(cancelled.lease, null)
  assert.equal(takeLease(blocked, { owner: 'engine-c' }), blocked)
  assert.equal(takeLease(cancelled, { owner: 'engine-c' }), cancelled)
  assert.equal(takeLease(completed, { owner: 'engine-c' }), completed)
})

// ---------------------------------------------------------------------------
// Restart boundaries
// ---------------------------------------------------------------------------

test('recovery after an attempt is queued schedules the attempt with its preserved backoff and a new lease', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [5000] } })
  const setup = createSetup({ templates: [template] })
  let call = 0
  setup.agent.handler = input => {
    call += 1

    if (call === 1) return { result: { stopReason: 'error', diagnostic: 'flaky provider' } }

    return { result: completedFor(input, [{ name: 'brief.md', content: validContent() }]) }
  }

  const run = await setup.engine.start(startRequest())
  await waitFor(() => {
    const current = setup.store.records.get(run.id)

    return current !== undefined && current.attempts.length === 2 && current.attempts[1].state === 'queued'
  }, 'queued retry attempt')

  const queued = setup.store.records.get(run.id)
  const queuedAttemptId = queued.attempts[1].id
  const notBefore = queued.attempts[1].notBefore
  assert.equal(queued.state, 'running')
  assert.equal(queued.activeAttemptId, queuedAttemptId)
  assert.equal(queued.attempts[0].state, 'failed')
  assert.equal(queued.attempts[0].failure.code, 'execution-failed')
  assert.equal(queued.attempts[1].feedback.includes('flaky provider'), true)
  assert.deepEqual(queued.lease, { owner: 'owner-1', epoch: 1 })
  assert.equal(setup.agent.starts.length, 1)
  await setup.engine.dispose()

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await waitFor(() => setup.clock.pendingTimers() >= 1, 'queued retry timer')

  const recovered = await recoveredEngine.get(run.id)
  assert.equal(recovered.state, 'running')
  assert.equal(recovered.activeAttemptId, queuedAttemptId)
  assert.equal(recovered.attempts.length, 2)
  assert.equal(recovered.attempts[0].state, 'failed')
  assert.equal(recovered.attempts[1].state, 'queued')
  assert.equal(recovered.attempts[1].notBefore, notBefore)
  assert.deepEqual(recovered.lease, { owner: 'owner-1', epoch: 2 })
  assert.deepEqual(setup.agent.resumeCalls, ['root-1'])
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.equal(setup.agent.starts.length, 1)

  const recoveredEvents = recovered.events.filter(event => event.type === 'run.recovered')
  assert.equal(recoveredEvents.length, 1)
  assert.equal(recoveredEvents[0].stageId, 'brief')
  assert.equal(recoveredEvents[0].attemptId, null)

  setup.clock.advance(notBefore - setup.clock.now())
  await recoveredEngine.whenIdle()

  const completed = await recoveredEngine.get(run.id)
  assert.equal(completed.state, 'completed')
  assert.equal(completed.attempts.length, 2)
  assert.equal(completed.attempts[1].state, 'passed')
  assert.equal(completed.attempts[1].id, queuedAttemptId)
  assert.equal(setup.agent.starts.length, 2)
  assert.equal(setup.agent.starts[1].attemptId, queuedAttemptId)
  assert.equal(completed.lease, null)
})

test('recovery after a running attempt before spawn interrupts and retries it under a new lease', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [5000] } })
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()

  let disposePromise = null
  setup.store.afterUpdate = (current, next) => {
    if (disposePromise !== null) return

    const active = next.attempts.find(attempt => attempt.id === next.activeAttemptId)

    if (next.state === 'running' && active !== undefined && active.state === 'running') {
      disposePromise = setup.engine.dispose()
    }
  }

  const run = await setup.engine.start(startRequest())
  await waitFor(() => disposePromise !== null, 'promotion commit')
  await disposePromise

  const persisted = setup.store.records.get(run.id)
  assert.equal(persisted.state, 'running')
  assert.equal(persisted.attempts.length, 1)
  assert.equal(persisted.attempts[0].state, 'running')
  assert.deepEqual(persisted.lease, { owner: 'owner-1', epoch: 1 })
  assert.equal(setup.agent.starts.length, 0)
  const interruptedAttemptId = persisted.activeAttemptId

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await waitFor(() => setup.clock.pendingTimers() >= 1, 'interrupted retry timer')

  const interrupted = setup.store.records.get(run.id)
  assert.equal(interrupted.state, 'running')
  assert.equal(interrupted.attempts.length, 2)
  assert.equal(interrupted.attempts[0].id, interruptedAttemptId)
  assert.equal(interrupted.attempts[0].state, 'failed')
  assert.deepEqual(interrupted.attempts[0].failure, {
    code: 'interrupted',
    message: INTERRUPTED_MESSAGE,
  })
  assert.equal(interrupted.attempts[1].state, 'queued')
  assert.equal(interrupted.attempts[1].number, 2)
  assert.equal(interrupted.attempts[1].fencingToken, 2)
  assert.equal(interrupted.attempts[1].notBefore, interrupted.attempts[0].finishedAt + 5000)
  assert.equal(interrupted.attempts[1].feedback, INTERRUPTED_MESSAGE)
  assert.deepEqual(interrupted.lease, { owner: 'owner-1', epoch: 2 })

  const recoveredEvents = interrupted.events.filter(event => event.type === 'run.recovered')
  assert.equal(recoveredEvents.length, 1)
  assert.equal(recoveredEvents[0].attemptId, interruptedAttemptId)
  assert.equal(recoveredEvents[0].stageId, 'brief')

  assert.deepEqual(setup.agent.resumeCalls, ['root-1'])
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.equal(setup.agent.starts.length, 0)

  setup.clock.advance(5000)
  await recoveredEngine.whenIdle()

  const completed = await recoveredEngine.get(run.id)
  assert.equal(completed.state, 'completed')
  assert.equal(completed.attempts.length, 2)
  assert.equal(completed.attempts[1].state, 'passed')
  assert.equal(completed.attempts[1].number, 2)
  assert.equal(completed.attempts[1].id !== interruptedAttemptId, true)
  assert.equal(setup.agent.starts.length, 1)
  assert.equal(setup.agent.starts[0].attemptId, completed.attempts[1].id)
  assert.equal(completed.artifacts.length, 1)
  assert.equal(completed.artifacts[0].attemptId, completed.attempts[1].id)
  assert.equal(completed.lease, null)
})

test('recovery after gate and artifact work but before the transition commit re-runs the attempt', async () => {
  const template = makeTemplate([
    makeStage('brief', {
      gates: [
        {
          id: 'brief.output',
          type: 'artifact',
          required: true,
          artifact: 'brief.md',
          checks: { nonEmpty: true, maxBytes: 65_536, minChars: 10, requiredSections: [] },
        },
        {
          id: 'brief.command',
          type: 'command',
          required: true,
          argv: ['verify'],
          timeoutMs: 1000,
          maxOutputBytes: 1024,
        },
      ],
      retry: { maxAttempts: 2, backoffMs: [5000] },
    }),
  ])

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()

  let crashed = false
  setup.store.beforeUpdate = (current, next) => {
    if (crashed || next.state !== 'completed') return null

    crashed = true

    return 'crash'
  }

  const run = await setup.engine.start(startRequest())
  await waitFor(
    () => setup.diagnostics.some(diagnostic => diagnostic.message === 'Attempt result processing failed.'),
    'storage failure diagnostic',
  )

  const uncommitted = setup.store.records.get(run.id)
  assert.equal(crashed, true)
  assert.equal(uncommitted.state, 'running')
  assert.equal(uncommitted.attempts.length, 1)
  assert.equal(uncommitted.attempts[0].state, 'running')
  assert.equal(uncommitted.attempts[0].result, null)
  assert.equal(uncommitted.attempts[0].gateResults.length, 0)
  assert.equal(uncommitted.artifacts.length, 0)
  assert.equal(uncommitted.events.some(event => event.type === 'run.completed'), false)
  // Gate and blob work happened before the failed transition write.
  assert.equal(setup.commands.calls.length, 1)
  assert.equal(setup.artifacts.putCalls.length, 1)
  assert.equal(setup.artifacts.blobs.size, 1)
  const uncommittedRevision = uncommitted.revision
  const oldAttemptId = uncommitted.activeAttemptId
  await setup.engine.dispose()

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await waitFor(() => setup.clock.pendingTimers() >= 1, 'interrupted retry timer')

  const interrupted = setup.store.records.get(run.id)
  assert.equal(interrupted.state, 'running')
  assert.equal(interrupted.revision > uncommittedRevision, true)
  assert.equal(interrupted.attempts.length, 2)
  assert.equal(interrupted.attempts[0].id, oldAttemptId)
  assert.equal(interrupted.attempts[0].state, 'failed')
  assert.equal(interrupted.attempts[0].failure.code, 'interrupted')
  assert.equal(interrupted.attempts[1].state, 'queued')
  assert.equal(interrupted.attempts[1].notBefore, interrupted.attempts[0].finishedAt + 5000)
  assert.deepEqual(interrupted.lease, { owner: 'owner-1', epoch: 2 })
  const recoveredEvents = interrupted.events.filter(event => event.type === 'run.recovered')
  assert.equal(recoveredEvents.at(-1).attemptId, oldAttemptId)
  assert.equal(interrupted.artifacts.length, 0)

  setup.clock.advance(5000)
  await recoveredEngine.whenIdle()

  const completed = await recoveredEngine.get(run.id)
  assert.equal(completed.state, 'completed')
  assert.equal(completed.attempts.length, 2)
  assert.equal(completed.attempts[1].state, 'passed')
  assert.equal(completed.artifacts.length, 1)
  assert.equal(completed.artifacts[0].attemptId, completed.attempts[1].id)
  assert.equal(setup.commands.calls.length, 2)
  assert.equal(setup.artifacts.putCalls.length, 2)
  // The orphan blob from the uncommitted attempt is the same content object.
  assert.equal(setup.artifacts.blobs.size, 1)
})

test('recovery after a committed pass/next-stage transition resumes the queued stage without rerunning the passed stage', async () => {
  const template = makeTemplate([
    makeStage('brief', { onPass: 'requirement' }),
    makeStage('requirement'),
  ])

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: validContent() }]) }
    }

    return {}
  }

  let disposePromise = null
  setup.store.afterUpdate = (current, next) => {
    if (disposePromise !== null) return

    const active = next.attempts.find(attempt => attempt.id === next.activeAttemptId)

    if (
      next.state === 'running' &&
      next.activeStageId === 'requirement' &&
      active !== undefined &&
      active.state === 'queued'
    ) {
      disposePromise = setup.engine.dispose()
    }
  }

  const run = await setup.engine.start(startRequest())
  await waitFor(() => disposePromise !== null, 'pass transition commit')
  await disposePromise

  const persisted = setup.store.records.get(run.id)
  assert.equal(persisted.state, 'running')
  assert.equal(persisted.activeStageId, 'requirement')
  assert.equal(persisted.attempts.length, 2)
  assert.equal(persisted.attempts[0].state, 'passed')
  assert.equal(persisted.attempts[1].state, 'queued')
  assert.equal(persisted.artifacts.length, 1)
  assert.deepEqual(persisted.lease, { owner: 'owner-1', epoch: 1 })
  assert.equal(setup.agent.starts.length, 1)
  assert.equal(setup.agent.starts[0].stageId, 'brief')
  const briefAttemptId = persisted.attempts[0].id

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await waitFor(() => setup.agent.starts.length === 2, 'requirement activation start')

  const resumed = await recoveredEngine.get(run.id)
  assert.equal(resumed.state, 'running')
  assert.equal(resumed.attempts.length, 2)
  assert.equal(resumed.attempts[0].id, briefAttemptId)
  assert.equal(resumed.attempts[0].state, 'passed')
  assert.equal(resumed.attempts[1].state, 'running')
  assert.equal(resumed.attempts[1].stageId, 'requirement')
  assert.equal(resumed.activeAttemptId, resumed.attempts[1].id)
  assert.deepEqual(resumed.lease, { owner: 'owner-1', epoch: 2 })
  assert.deepEqual(setup.agent.resumeCalls, ['root-1'])
  assert.equal(setup.agent.createRootCalls.length, 1)

  const recoveredEvents = resumed.events.filter(event => event.type === 'run.recovered')
  assert.equal(recoveredEvents.length, 1)
  assert.equal(recoveredEvents[0].stageId, 'requirement')
  assert.equal(recoveredEvents[0].attemptId, null)

  // The passed brief stage is not restarted: only the requirement child was spawned after recovery.
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), ['brief', 'requirement'])

  const requirementStart = setup.agent.starts[1]

  const requirementActivation = setup.agent.activations.find(
    activation => activation.attemptId === requirementStart.attemptId,
  )

  requirementActivation.resolve(
    completedFor(requirementStart, [{ name: 'requirement.md', content: validContent() }]),
  )
  await recoveredEngine.whenIdle()

  const completed = await recoveredEngine.get(run.id)
  assert.equal(completed.state, 'completed')
  assert.equal(completed.attempts.length, 2)
  assert.deepEqual(completed.attempts.map(attempt => attempt.state), ['passed', 'passed'])
  assert.equal(completed.attempts[0].id, briefAttemptId)
  assert.equal(completed.artifacts.length, 2)
  assert.equal(completed.lease, null)
  assert.equal(setup.agent.starts.length, 2)
})

test('recovery starts a queued run that never began, takes a new lease, and appends run.recovered', async () => {
  const template = singleStageTemplate()
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})
  const seeded = newRunRecord(BASE_INPUT, template, { runId: 'run-queued', owner: 'engine-old' }, 500)
  assert.deepEqual(seeded.lease, { owner: 'engine-old', epoch: 1 })
  setup.store.records.set(seeded.id, seeded)

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await waitFor(() => setup.agent.starts.length === 1, 'first activation start')

  const started = await recoveredEngine.get('run-queued')
  assert.equal(started.state, 'running')
  assert.equal(started.attempts.length, 1)
  assert.equal(started.attempts[0].state, 'running')
  assert.deepEqual(started.lease, { owner: 'owner-1', epoch: 2 })
  assert.deepEqual(setup.agent.resumeCalls, [])
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.deepEqual(setup.agent.createRootCalls[0], { sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/ws-1' })
  const recoveredEvents = started.events.filter(event => event.type === 'run.recovered')
  assert.equal(recoveredEvents.length, 1)
  assert.equal(recoveredEvents[0].stageId, null)
  assert.equal(recoveredEvents[0].attemptId, null)

  setup.agent.activations[0].resolve(
    completedFor(setup.agent.starts[0], [{ name: 'brief.md', content: validContent() }]),
  )
  await recoveredEngine.whenIdle()

  const completed = await recoveredEngine.get('run-queued')
  assert.equal(completed.state, 'completed')
  assert.equal(completed.lease, null)
  assert.deepEqual(setup.agent.releaseCalls, [], 'the Captain session stays live until dispose')
})

// ---------------------------------------------------------------------------
// Unavailable root, stale results, terminal records, and retry policy
// ---------------------------------------------------------------------------

test('recovery blocks with root-unavailable when the persisted root cannot resume and never creates a replacement', async () => {
  const template = singleStageTemplate()
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()
  const seeded = newRunRecord(inputFor({ number: 1 }), template, { runId: 'run-lost', owner: 'engine-old' }, 1000)

  const started = expectRecord(
    beginExecution(seeded, {
      rootSessionId: 'root-lost',
      attemptId: 'attempt-lost',
      fencingToken: 1,
      now: 1001,
    }),
  )

  const running = expectRecord(promoteAttempt(started, { attemptId: 'attempt-lost', now: 1002 }))
  setup.store.records.set(running.id, running)

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await recoveredEngine.whenIdle()

  const record = await recoveredEngine.get('run-lost')
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'root-unavailable')
  assert.equal(record.blocked.message.includes('root-lost'), true)
  assert.equal(record.lease, null)
  assert.equal(record.activeAttemptId, null)
  assert.equal(record.activeStageId, 'brief')
  assert.equal(record.attempts.length, 1)
  assert.equal(record.attempts[0].state, 'failed')
  assert.equal(record.attempts[0].failure.code, 'interrupted')
  assert.equal(record.events.at(-1).type, 'run.blocked')
  assert.equal(record.events.at(-1).code, 'root-unavailable')
  assert.equal(record.events.some(event => event.type === 'run.completed'), false)
  assert.equal(record.events.some(event => event.type === 'run.recovered'), false)

  assert.deepEqual(setup.agent.resumeCalls, ['root-lost'])
  assert.equal(setup.agent.createRootCalls.length, 0)
  assert.equal(setup.agent.starts.length, 0)
  assert.equal(setup.agent.releaseCalls.length, 0)
})

test('recovery keeps an interrupted attempt at the attempt cap and blocks at the attempt limit', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 1, backoffMs: [] } })
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()
  const seeded = newRunRecord(BASE_INPUT, template, { runId: 'run-cap', owner: 'owner-1' }, 1000)

  const started = expectRecord(
    beginExecution(seeded, {
      rootSessionId: 'root-cap',
      attemptId: 'attempt-cap',
      fencingToken: 1,
      now: 1001,
    }),
  )

  const running = expectRecord(promoteAttempt(started, { attemptId: 'attempt-cap', now: 1002 }))
  setup.agent.persisted.add('root-cap')
  setup.store.records.set(running.id, running)

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await recoveredEngine.whenIdle()

  const record = await recoveredEngine.get('run-cap')
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'attempt-limit')
  assert.equal(record.attempts.length, 1)
  assert.equal(record.attempts[0].state, 'failed')
  assert.equal(record.attempts[0].failure.code, 'interrupted')
  assert.equal(record.lease, null)
  assert.deepEqual(
    record.events.slice(running.events.length).map(event => event.type),
    ['run.recovered', 'attempt.failed', 'run.blocked'],
  )
  assert.equal(record.events[running.events.length].attemptId, 'attempt-cap')

  assert.deepEqual(setup.agent.resumeCalls, ['root-cap'])
  assert.equal(setup.agent.createRootCalls.length, 0)
  assert.equal(setup.agent.starts.length, 0)
  assert.deepEqual(setup.agent.releaseCalls, [], 'the blocked Captain session stays live until dispose')
})

test('an old activation result is stale after recovery and writes nothing', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [5000] } })
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})
  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const running = await setup.engine.get(run.id)
  const oldAttemptId = running.activeAttemptId

  const oldEnvelope = completedFor(setup.agent.starts[0], [
    { name: 'brief.md', content: validContent() },
  ])

  await setup.engine.dispose()

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()

  const recovered = await recoveredEngine.get(run.id)
  assert.equal(recovered.attempts.length, 2)
  assert.equal(recovered.attempts[0].id, oldAttemptId)
  assert.equal(recovered.attempts[0].state, 'failed')
  assert.equal(recovered.attempts[0].failure.code, 'interrupted')
  assert.equal(recovered.attempts[1].state, 'queued')
  assert.deepEqual(recovered.lease, { owner: 'owner-1', epoch: 2 })

  const updates = setup.store.updateCalls
  const outcome = await recoveredEngine.acceptExecutionResult(oldAttemptId, oldEnvelope)
  assert.equal(outcome, 'stale')
  assert.equal(setup.store.updateCalls, updates)
  assert.equal(await recoveredEngine.get(run.id), recovered)

  await recoveredEngine.dispose()
})

test('recovery ignores persisted blocked, completed, cancelled, and failed runs', async () => {
  const template = singleStageTemplate()
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()
  const completedRun = await setup.engine.start(startRequest())
  await setup.engine.whenIdle()
  const completed = setup.store.records.get(completedRun.id)
  assert.equal(completed.state, 'completed')
  assert.equal(completed.lease, null)
  await setup.engine.dispose()

  const blockedSeed = newRunRecord(
    inputFor({ number: 2, workItemId: 'wi-blocked', prompt: 'Blocked run.' }),
    template,
    { runId: 'run-blocked', owner: 'engine-old' },
    1000,
  )

  const blockedStarted = expectRecord(
    beginExecution(blockedSeed, {
      rootSessionId: 'root-blocked',
      attemptId: 'attempt-blocked',
      fencingToken: 1,
      now: 1001,
    }),
  )

  const blocked = expectRecord(
    blockRun(blockedStarted, { code: 'capability-unavailable', message: 'No capability.', now: 1002 }),
  )

  setup.agent.persisted.add('root-blocked')
  setup.store.records.set(blocked.id, blocked)

  const cancelledSeed = newRunRecord(
    inputFor({ number: 3, workItemId: 'wi-cancelled', prompt: 'Cancelled run.' }),
    template,
    { runId: 'run-cancelled', owner: 'engine-old' },
    1000,
  )

  const cancelledStarted = expectRecord(
    beginExecution(cancelledSeed, {
      rootSessionId: 'root-cancelled',
      attemptId: 'attempt-cancelled',
      fencingToken: 1,
      now: 1001,
    }),
  )

  const cancelled = cancelRun(cancelledStarted, { now: 1002 })
  setup.agent.persisted.add('root-cancelled')
  setup.store.records.set(cancelled.id, cancelled)

  const failedSeed = newRunRecord(
    inputFor({ number: 4, workItemId: 'wi-failed', prompt: 'Failed run.' }),
    template,
    { runId: 'run-failed', owner: 'engine-old' },
    1000,
  )

  const failedStarted = expectRecord(
    beginExecution(failedSeed, {
      rootSessionId: 'root-failed',
      attemptId: 'attempt-failed',
      fencingToken: 1,
      now: 1001,
    }),
  )

  const failed = {
    ...failedStarted,
    state: 'failed',
    finishedAt: 1002,
    activeStageId: null,
    activeAttemptId: null,
    lease: null,
  }

  setup.agent.persisted.add('root-failed')
  setup.store.records.set(failed.id, failed)

  assert.equal(blocked.lease, null)
  assert.equal(cancelled.lease, null)
  assert.equal(failed.lease, null)
  assert.equal(blocked.session.mainSessionId, 'root-blocked')
  assert.equal(cancelled.session.mainSessionId, 'root-cancelled')
  assert.equal(failed.session.mainSessionId, 'root-failed')

  const snapshots = new Map(setup.store.records)
  const creates = setup.store.createCalls
  const updates = setup.store.updateCalls
  const rootsCreated = setup.agent.createRootCalls.length
  const starts = setup.agent.starts.length

  const { engine: recoveredEngine, diagnostics } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await recoveredEngine.whenIdle()

  assert.equal(setup.store.createCalls, creates)
  assert.equal(setup.store.updateCalls, updates)
  assert.equal(setup.agent.createRootCalls.length, rootsCreated)
  assert.equal(setup.agent.starts.length, starts)
  assert.deepEqual(setup.agent.resumeCalls, [])
  assert.equal(diagnostics.length, 0)

  for (const [runId, snapshot] of snapshots) {
    assert.equal(setup.store.records.get(runId), snapshot)
    assert.equal(setup.store.records.get(runId).lease, null)
    assert.equal(setup.store.records.get(runId).events.some(event => event.type === 'run.recovered'), false)
  }

  assert.equal((await recoveredEngine.get(completedRun.id)).revision, completed.revision)
  assert.equal((await recoveredEngine.get('run-blocked')).revision, blocked.revision)
  assert.equal((await recoveredEngine.get('run-cancelled')).revision, cancelled.revision)
  assert.equal((await recoveredEngine.get('run-failed')).revision, failed.revision)
})
