import test from 'node:test'
import assert from 'node:assert/strict'
import { EngineError, cancelRun, newRunRecord } from '../src/factory/execution/index.ts'
import {
  completedBriefHandler,
  completedFor,
  createRecoveryEngine,
  createSetup,
  flushMicrotasks,
  hashPort,
  isEngineError,
  makeStage,
  makeTemplate,
  planAgentHandler,
  planBrief,
  planDesign,
  planRequirements,
  producerFor,
  singleStageTemplate,
  startRequest,
  utf8Bytes,
  validContent,
  waitFor,
  withPlanningStages,
} from './support/factory-test-kit.mjs'
import { LIGHT_TEMPLATE } from '../src/factory/workflow/index.ts'

// ---------------------------------------------------------------------------
// End-to-end runs
// ---------------------------------------------------------------------------

test('end-to-end Plan run validates gates, stores artifacts, and completes', async () => {
  const setup = createSetup()
  setup.agent.handler = planAgentHandler()

  const started = await setup.engine.start(startRequest())
  assert.equal(started.state, 'queued')
  assert.equal(started.number, 1)
  assert.equal(started.revision, 1)
  assert.equal(started.events[0].type, 'run.created')

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)
  assert.equal(record.state, 'completed')
  assert.equal(record.revision > started.revision, true)
  assert.equal(record.activeStageId, null)
  assert.equal(record.activeAttemptId, null)
  assert.equal(record.finishedAt !== null, true)
  assert.equal(record.blocked, null)
  assert.equal(record.lease, null)
  assert.equal(record.session.mainSessionId, 'root-1')

  assert.deepEqual(
    record.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ['brief', 1, 'passed'],
      ['requirement', 1, 'passed'],
      ['design', 1, 'passed'],
    ],
  )
  assert.deepEqual(
    record.attempts.map(attempt => attempt.fencingToken),
    [1, 2, 3],
  )
  assert.deepEqual(
    record.artifacts.map(artifact => artifact.name),
    ['brief.md', 'requirements.md', 'design.md'],
  )

  const contents = [planBrief(), planRequirements(), planDesign()]

  for (const [index, artifact] of record.artifacts.entries()) {
    assert.match(artifact.id, /^art-[0-9a-f]{32}$/)
    assert.match(artifact.sha256, /^[0-9a-f]{64}$/)
    assert.equal(artifact.attachmentId, `sha256:${artifact.sha256}`)
    assert.equal(artifact.bytes, utf8Bytes(contents[index]))
    assert.equal(artifact.sha256, await hashPort.sha256Hex(contents[index]))
    assert.equal(artifact.stageId, record.attempts[index].stageId)
    assert.equal(artifact.attemptId, record.attempts[index].id)
    assert.equal(artifact.format, 'markdown')
    assert.equal(artifact.acceptedAt, setup.clock.now())
  }

  record.events.forEach((event, index) => {
    assert.equal(event.seq, index + 1)
    assert.equal(event.runId, record.id)
  })
  assert.equal(record.events.at(-1).type, 'run.completed')
  assert.equal(record.events.at(-1).artifactId, record.artifacts[2].id)
  assert.equal(record.events.filter(event => event.type === 'run.created').length, 1)
  assert.equal(record.events.filter(event => event.type === 'run.started').length, 1)
  assert.equal(record.events.filter(event => event.type === 'gate.evaluated').length, 3)
  assert.equal(record.events.filter(event => event.type === 'artifact.accepted').length, 3)
  assert.equal(record.events.filter(event => event.type === 'attempt.started').length, 3)
  assert.equal(record.events.filter(event => event.type === 'attempt.passed').length, 3)

  // Root lifecycle: created once and kept live so the Captain session stays
  // inspectable; engine.dispose releases it (covered by the dispose test).
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.deepEqual(setup.agent.createRootCalls[0], { sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/ws-1' })
  assert.deepEqual(setup.agent.releaseCalls, [])
  assert.equal(setup.store.createCalls, 1)

  // Every activation was started with the stage contract, prompt inputs, and disposed exactly once.
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), ['brief', 'requirement', 'design'])
  assert.equal(setup.agent.activations.length, 3)
  assert.equal(setup.agent.activations.every(activation => activation.disposed === 1), true)

  for (const start of setup.agent.starts) {
    assert.equal(start.cwd, '/workspace/ws-1')
    assert.equal(start.rolePreset, 'software-factory-planner')
    assert.equal(start.rootSessionId, 'root-1')
    assert.equal(start.outputSchema.properties.runId.const, record.id)
    assert.equal(start.prompt.includes('You are the Software Factory planner.'), true)
    assert.equal(start.prompt.includes('Plan the work.'), true)
  }

  assert.equal(setup.agent.starts[0].prompt.includes('# Accepted input artifacts\n\nNo accepted input artifacts.'), true)
  assert.equal(setup.agent.starts[1].prompt.includes(planBrief()), true)
  assert.equal(setup.agent.starts[1].prompt.includes(planRequirements()), false)
  assert.equal(setup.agent.starts[2].prompt.includes(planBrief()), true)
  assert.equal(setup.agent.starts[2].prompt.includes(planRequirements()), true)

  assert.equal(record.attempts[0].inputRefs.length, 0)
  assert.deepEqual(record.attempts[1].inputRefs.map(ref => ref.name), ['brief.md'])
  assert.deepEqual(record.attempts[2].inputRefs.map(ref => ref.name), ['brief.md', 'requirements.md'])
  assert.equal(record.attempts[2].inputRefs[0].sha256, record.artifacts[0].sha256)
  assert.equal(setup.agent.starts[1].prompt.includes(record.artifacts[0].sha256), true)

  const firstBytes = await setup.engine.readArtifact(record.artifacts[0])
  assert.equal(new TextDecoder().decode(firstBytes), planBrief())

  const accepted = record.attempts[2].result
  assert.equal(accepted.producerStatus, 'completed')
  assert.equal(accepted.summary, 'Completed design.')
  assert.deepEqual(accepted.outputs.map(ref => ref.name), ['design.md'])

  // Three prompt-input reads (requirement, design x2), the explicit readArtifact
  // call, and the completion artifact read for the Captain's final notice.
  assert.equal(setup.artifacts.getCalls.length, 5)
})

test('the run root is prompted as Captain and receives accepted stage results', async () => {
  const setup = createSetup()
  setup.agent.handler = planAgentHandler()

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const messages = setup.agent.captainMessages

  assert.equal(messages.length, 4)
  assert.equal(messages.every(message => message.rootSessionId === 'root-1'), true)
  assert.match(messages[0].message, /Captain \(Lead\)/)
  assert.match(messages[0].message, /Plan the work\./)
  assert.match(messages[0].message, /Brief \(brief\).*Requirement \(requirement\).*Design \(design\)/)
  assert.match(messages[1].message, /stage "Brief" passed on attempt 1/)
  assert.equal(messages[1].message.includes(planBrief()), true)
  assert.match(messages[2].message, /stage "Requirement" passed on attempt 1/)
  assert.equal(messages[2].message.includes(planRequirements()), true)
  assert.match(messages[3].message, /Run run-1 is completed\./)
  assert.match(messages[3].message, /design\.md/)
  assert.equal(messages[3].message.includes(planDesign()), true)
})

test('a Captain notification failure never blocks or fails the run', async () => {
  const setup = createSetup()
  setup.agent.handler = planAgentHandler()
  setup.agent.wakeCaptain = () => {
    throw new Error('captain session unavailable')
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')

  assert.equal(record.state, 'completed')
  assert.equal(
    setup.diagnostics.some(diagnostic => diagnostic.message === 'Captain notification failed.'),
    true,
  )
})

test('a cancelled run sends the Captain a final notice and keeps its session live', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())

  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const running = await setup.engine.get(run.id)

  await setup.engine.cancel({ runId: run.id, expectedRevision: running.revision })
  await setup.engine.whenIdle()

  assert.match(setup.agent.captainMessages.at(-1).message, /Run run-1 is cancelled\./)
  assert.deepEqual(setup.agent.releaseCalls, [], 'the Captain session stays live for inspection')
})

test('artifact blobs are stored before the transition that accepts their refs', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = completedBriefHandler()

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'completed')
  assert.equal(record.artifacts.length, 1)

  const putIndex = setup.log.indexOf('artifact.put:brief.md')
  const acceptingUpdate = setup.log.findIndex(entry => entry.startsWith('record.update:') && entry.endsWith(':1'))
  const completionUpdate = setup.log.findIndex(entry => entry.startsWith('record.update:') && entry.includes(':completed:'))

  assert.notEqual(putIndex, -1)
  assert.notEqual(acceptingUpdate, -1)
  assert.notEqual(completionUpdate, -1)
  assert.equal(putIndex < acceptingUpdate, true)
  assert.equal(acceptingUpdate <= completionUpdate, true)

  for (const [index, entry] of setup.log.entries()) {
    if (!entry.startsWith('record.update:')) continue

    if (index >= acceptingUpdate) continue
    assert.equal(entry.endsWith(':0'), true, `no artifact refs before the blobs exist: ${entry}`)
  }
})

// ---------------------------------------------------------------------------
// Gates and producer outcomes
// ---------------------------------------------------------------------------

test('a completed producer with content that fails its artifact gate opens a repair and blocks at the attempt cap', async () => {
  const template = singleStageTemplate({
    minChars: 50,
    requiredSections: [{ heading: 'Problem', minChars: 100 }],
    retry: { maxAttempts: 2, backoffMs: [0] },
  })

  const setup = createSetup({ templates: [template] })
  const invalid = ['# Brief', '', '## Problem', 'x'.repeat(10)].join('\n')
  setup.agent.handler = completedBriefHandler(invalid)

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'attempt-limit')
  assert.equal(record.attempts.length, 2)
  assert.deepEqual(record.attempts.map(attempt => attempt.state), ['failed', 'failed'])
  assert.deepEqual(record.attempts.map(attempt => attempt.failure.code), ['gate-failed', 'gate-failed'])
  assert.equal(record.attempts[0].result, null)

  const feedback = record.attempts[1].feedback
  assert.equal(feedback !== null, true)
  assert.equal(feedback.includes('Gate "brief.output" failed'), true)
  assert.equal(feedback.includes('requires at least 100'), true)
  assert.equal(feedback.includes('non-whitespace characters'), true)

  assert.equal(record.artifacts.length, 0)
  assert.equal(setup.artifacts.putCalls.length, 0)
  assert.equal(setup.log.some(entry => entry.startsWith('artifact.put:')), false)
  assert.equal(record.events.some(event => event.type === 'artifact.accepted'), false)
  assert.equal(record.events.some(event => event.type === 'run.completed'), false)
  assert.equal(record.events.at(-1).type, 'run.blocked')
  assert.equal(record.events.at(-1).code, 'attempt-limit')

  assert.equal(setup.agent.starts.length, 2)
  assert.equal(setup.agent.activations.every(activation => activation.disposed === 1), true)
  assert.deepEqual(setup.agent.releaseCalls, [])
})

test('the engine reruns a command gate and fails the attempt even when the producer reports completed', async () => {
  const argv = ['node', '-e', 'process.exit(1)']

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
        { id: 'brief.command', type: 'command', required: true, argv, timeoutMs: 1000, maxOutputBytes: 4096 },
      ],
      retry: { maxAttempts: 2, backoffMs: [0] },
    }),
  ])

  const setup = createSetup({ templates: [template] })
  let commandCalls = 0
  setup.agent.handler = input => ({
    result: completedFor(input, [{ name: 'brief.md', content: validContent() }], {
      summary: 'The producer says every gate passed.',
    }),
  })
  setup.commands.handler = () => {
    commandCalls += 1

    if (commandCalls === 1) {
      return {
        exitCode: 1,
        signal: null,
        timedOut: false,
        stdout: '',
        stderr: 'boom: missing verification',
        truncated: false,
      }
    }

    return { exitCode: 0, signal: null, timedOut: false, stdout: 'ok', stderr: '', truncated: false }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts.length, 2)
  assert.equal(record.attempts[0].state, 'failed')
  assert.equal(record.attempts[0].failure.code, 'gate-failed')
  assert.equal(record.attempts[0].result, null)
  assert.equal(record.attempts[1].state, 'passed')

  const feedback = record.attempts[1].feedback
  assert.equal(feedback !== null, true)
  assert.equal(feedback.includes('exited with code 1'), true)
  assert.equal(feedback.includes('boom: missing verification'), true)

  assert.equal(setup.commands.calls.length, 2)

  for (const call of setup.commands.calls) {
    assert.deepEqual(call.argv, argv)
    assert.equal(call.cwd, '/workspace/ws-1')
    assert.equal(call.timeoutMs, 1000)
    assert.equal(call.maxOutputBytes, 4096)
    assert.equal(call.signal instanceof AbortSignal, true)
  }

  const gateResults = record.attempts[1].gateResults
  assert.deepEqual(
    gateResults.map(result => [result.gateId, result.type, result.status]),
    [
      ['brief.output', 'artifact', 'pass'],
      ['brief.command', 'command', 'pass'],
    ],
  )
  const commandResult = gateResults[1]
  assert.equal(commandResult.evidence.length, 1)
  assert.equal(commandResult.evidence[0].kind, 'command')
  assert.equal(commandResult.evidence[0].detail.includes('exitCode 0'), true)
  assert.equal(commandResult.evidence[0].detail.includes('bash'), false)
  assert.equal(commandResult.evidence[0].detail.includes(JSON.stringify(argv)), true)
  assert.equal(commandResult.evidence[0].detail.includes('cwd /workspace/ws-1'), true)
  assert.equal(utf8Bytes(commandResult.evidence[0].detail) <= 4096, true)

  const artifactResult = gateResults[0]
  assert.equal(artifactResult.evidence[0].detail.includes(record.artifacts[0].sha256), true)
  assert.equal(artifactResult.evidence[0].detail.includes(`bytes ${record.artifacts[0].bytes}`), true)
  assert.equal(artifactResult.evidence[0].detail.includes('nonEmpty=pass maxBytes=pass minChars=pass sections=pass'), true)

  assert.equal(record.artifacts.length, 1)
  assert.equal(setup.artifacts.putCalls.length, 1)
  assert.equal(record.artifacts[0].attemptId, record.attempts[1].id)
  assert.equal(record.attempts[1].result.summary, 'The producer says every gate passed.')
  assert.equal(setup.agent.activations.every(activation => activation.disposed === 1), true)
})

test('command gate spawn failures, timeouts, and signals all fail and every gate is evaluated', async () => {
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
        { id: 'cmd.spawn', type: 'command', required: true, argv: ['spawn'], timeoutMs: 1000, maxOutputBytes: 1024 },
        { id: 'cmd.timeout', type: 'command', required: true, argv: ['timeout'], timeoutMs: 1500, maxOutputBytes: 1024 },
        { id: 'cmd.signal', type: 'command', required: true, argv: ['signal'], timeoutMs: 1000, maxOutputBytes: 1024 },
      ],
      retry: { maxAttempts: 1, backoffMs: [] },
    }),
  ])

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()
  setup.commands.handler = input => {
    if (input.argv[0] === 'spawn') {
      return {
        exitCode: null,
        signal: null,
        timedOut: false,
        stdout: '',
        stderr: '',
        truncated: false,
        spawnError: 'ENOENT',
      }
    }

    if (input.argv[0] === 'timeout') {
      return { exitCode: null, signal: null, timedOut: true, stdout: 'partial', stderr: '', truncated: false }
    }

    return { exitCode: null, signal: 'SIGKILL', timedOut: false, stdout: '', stderr: '', truncated: false }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'attempt-limit')
  assert.equal(record.attempts.length, 1)
  assert.equal(record.attempts[0].failure.code, 'gate-failed')

  const message = record.attempts[0].failure.message
  assert.equal(message.includes('cmd.spawn'), true)
  assert.equal(message.includes('could not start: ENOENT'), true)
  assert.equal(message.includes('cmd.timeout'), true)
  assert.equal(message.includes('timed out after 1500 ms'), true)
  assert.equal(message.includes('cmd.signal'), true)
  assert.equal(message.includes('was terminated by signal SIGKILL'), true)
  assert.equal(setup.commands.calls.length, 3)
  assert.equal(setup.artifacts.putCalls.length, 0)
})

test('command evidence is truncated to the gate output limit', async () => {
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
        { id: 'brief.command', type: 'command', required: true, argv: ['x'], timeoutMs: 1000, maxOutputBytes: 200 },
      ],
      retry: { maxAttempts: 1, backoffMs: [] },
    }),
  ])

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()
  setup.commands.handler = () => ({
    exitCode: 0,
    signal: null,
    timedOut: false,
    stdout: 'y'.repeat(5000),
    stderr: '',
    truncated: true,
  })

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'completed')
  const gateResult = record.attempts[0].gateResults[1]
  assert.equal(gateResult.status, 'pass')
  assert.equal(gateResult.evidence[0].detail.includes('truncated true'), true)
  assert.equal(utf8Bytes(gateResult.evidence[0].detail) <= 200, true)
  assert.equal(gateResult.evidence[0].detail.includes('y'.repeat(50)), true)
})

test('missing and malformed structured results open repairs without accepting artifacts', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 3, backoffMs: [0, 0] } })
  const setup = createSetup({ templates: [template] })
  let call = 0
  setup.agent.handler = input => {
    call += 1

    if (call === 1) return { result: { stopReason: 'completed' } }

    if (call === 2) {
      const properties = input.outputSchema.properties

      return {
        result: {
          stopReason: 'completed',
          structured: {
            runId: properties.runId.const,
            stageId: properties.stageId.const,
            attemptId: 'attempt-wrong',
            producerStatus: 'completed',
            summary: 'Looks complete.',
            outputs: [],
          },
        },
      }
    }

    return { result: completedFor(input, [{ name: 'brief.md', content: validContent() }]) }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'completed')
  assert.deepEqual(record.attempts.map(attempt => attempt.state), ['failed', 'failed', 'passed'])
  assert.deepEqual(record.attempts.slice(0, 2).map(attempt => attempt.failure.code), [
    'invalid-result',
    'invalid-result',
  ])
  assert.equal(record.attempts[0].failure.message.includes('Missing structured result.'), true)
  assert.equal(record.attempts[1].failure.message.includes('does not match the expected attempt'), true)
  assert.equal(record.attempts[1].failure.message.includes('missing required output "brief.md"'), true)

  assert.equal(record.attempts[1].feedback.includes('Missing structured result.'), true)
  assert.equal(record.attempts[2].feedback.includes('does not match the expected attempt'), true)
  assert.equal(setup.agent.starts[2].prompt.includes('# Attempt context'), true)
  assert.equal(setup.agent.starts[2].prompt.includes('# Repair feedback'), false)
  assert.equal(setup.agent.starts[2].prompt.includes('does not match the expected attempt'), true)
  assert.equal(
    setup.agent.starts[2].prompt.includes('No run worktree state is recorded for this attempt.'),
    true,
  )

  assert.equal(record.artifacts.length, 1)
  assert.equal(record.artifacts[0].attemptId, record.attempts[2].id)
  assert.equal(setup.artifacts.putCalls.length, 1)
  assert.equal(setup.agent.starts.length, 3)
  assert.equal(setup.agent.activations.every(activation => activation.disposed === 1), true)
})

test('malformed results exhaust the attempt cap and block instead of looping', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [0] } })
  const setup = createSetup({ templates: [template] })
  let call = 0
  setup.agent.handler = input => {
    call += 1

    if (call === 1) return { result: { stopReason: 'completed' } }

    const structured = completedFor(input, [{ name: 'brief.md', content: validContent() }]).structured

    return { result: { stopReason: 'completed', structured: { ...structured, attemptId: 'attempt-wrong' } } }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')

  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'attempt-limit')
  assert.equal(record.attempts.length, 2)
  assert.deepEqual(record.attempts.map(attempt => attempt.state), ['failed', 'failed'])
  assert.deepEqual(record.attempts.map(attempt => attempt.failure.code), [
    'invalid-result',
    'invalid-result',
  ])
  assert.equal(record.attempts[0].failure.message.includes('Missing structured result.'), true)
  assert.equal(record.attempts[1].failure.message.includes('does not match the expected attempt'), true)
  assert.equal(record.attempts[1].feedback.includes('Missing structured result.'), true)
  assert.equal(record.artifacts.length, 0)
  assert.equal(setup.artifacts.putCalls.length, 0)
  assert.equal(record.events.some(event => event.type === 'run.completed'), false)
  assert.equal(record.events.at(-1).type, 'run.blocked')
  assert.equal(record.events.at(-1).code, 'attempt-limit')
  assert.equal(record.activeStageId, 'brief')
  assert.equal(record.activeAttemptId, null)
  assert.equal(record.lease, null)
  assert.equal(setup.agent.starts.length, 2)
  assert.equal(setup.agent.activations.every(activation => activation.disposed === 1), true)
  assert.deepEqual(setup.agent.releaseCalls, [])
})

test('a non-completed activation stop reason is a transient execution failure', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  let call = 0
  setup.agent.handler = input => {
    call += 1

    if (call === 1) return { result: { stopReason: 'error', diagnostic: 'provider disconnected' } }

    return { result: completedFor(input, [{ name: 'brief.md', content: validContent() }]) }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts[0].state, 'failed')
  assert.equal(record.attempts[0].failure.code, 'execution-failed')
  assert.equal(record.attempts[0].failure.message.includes('stopped with reason "error"'), true)
  assert.equal(record.attempts[0].failure.message.includes('provider disconnected'), true)
  assert.equal(record.attempts[1].state, 'passed')
  assert.equal(record.attempts[1].feedback.includes('provider disconnected'), true)
  assert.equal(record.artifacts.length, 1)
  assert.equal(record.artifacts[0].attemptId, record.attempts[1].id)
})

test('activation start rejection and rejected activation results are transient failures', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 3, backoffMs: [0, 0] } })
  const setup = createSetup({ templates: [template] })
  let call = 0
  setup.agent.handler = input => {
    call += 1

    if (call === 1) return { throwError: new Error('spawn failed') }

    if (call === 2) return { reject: new Error('child crashed') }

    return { result: completedFor(input, [{ name: 'brief.md', content: validContent() }]) }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'completed')
  assert.deepEqual(record.attempts.map(attempt => attempt.state), ['failed', 'failed', 'passed'])
  assert.deepEqual(record.attempts.slice(0, 2).map(attempt => attempt.failure.code), [
    'execution-failed',
    'execution-failed',
  ])
  assert.equal(record.attempts[0].failure.message.includes('could not start: spawn failed'), true)
  assert.equal(record.attempts[1].failure.message.includes('Stage activation failed: child crashed'), true)
  assert.equal(record.attempts[2].feedback.includes('child crashed'), true)
  assert.equal(setup.agent.activations.length, 2)
  assert.equal(setup.agent.activations.every(activation => activation.disposed === 1), true)
})

test('producer needs_input blocks immediately with the producer reason and no retry', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 3, backoffMs: [0, 0] } })
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = input => ({
    result: producerFor(input, 'needs_input', 'Need the product name before planning.'),
  })

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'producer-needs-input')
  assert.equal(record.blocked.message, 'Need the product name before planning.')
  assert.equal(record.attempts.length, 1)
  assert.equal(record.attempts[0].state, 'blocked')
  assert.equal(record.attempts[0].failure.code, 'producer-needs-input')
  assert.equal(record.attempts[0].failure.message, 'Need the product name before planning.')
  assert.equal(setup.agent.starts.length, 1)
  assert.equal(setup.artifacts.putCalls.length, 0)
  assert.equal(record.events.some(event => event.type === 'gate.evaluated'), false)
  assert.equal(record.events.at(-1).type, 'run.blocked')
  assert.equal(record.events.at(-1).code, 'producer-needs-input')
  assert.deepEqual(setup.agent.releaseCalls, [])
})

test('producer blocked blocks the run and producer failed opens a repair', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [0] } })
  const blockedSetup = createSetup({ templates: [template] })
  blockedSetup.agent.handler = input => ({
    result: producerFor(input, 'blocked', 'The repository cannot be read.'),
  })

  await blockedSetup.engine.start(startRequest())
  await blockedSetup.engine.whenIdle()

  const blocked = await blockedSetup.engine.get('run-1')
  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.blocked.code, 'producer-blocked')
  assert.equal(blocked.blocked.message, 'The repository cannot be read.')
  assert.equal(blocked.attempts[0].state, 'blocked')
  assert.equal(blockedSetup.agent.starts.length, 1)

  const repairSetup = createSetup({ templates: [template] })
  let calls = 0
  repairSetup.agent.handler = input => {
    calls += 1

    if (calls === 1) return { result: producerFor(input, 'failed', 'The model refused the request.') }

    return { result: completedFor(input, [{ name: 'brief.md', content: validContent() }]) }
  }

  await repairSetup.engine.start(startRequest())
  await repairSetup.engine.whenIdle()

  const repaired = await repairSetup.engine.get('run-1')
  assert.equal(repaired.state, 'completed')
  assert.equal(repaired.attempts[0].state, 'failed')
  assert.equal(repaired.attempts[0].failure.code, 'producer-failed')
  assert.equal(repaired.attempts[1].state, 'passed')
  assert.equal(repaired.attempts[1].feedback, 'The model refused the request.')
})

// ---------------------------------------------------------------------------
// Artifact store and input verification
// ---------------------------------------------------------------------------

test('an artifact store hash or byte mismatch fails the attempt and a retry can succeed', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = completedBriefHandler()
  setup.artifacts.corruptPut = 1

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'completed')
  assert.deepEqual(record.attempts.map(attempt => attempt.state), ['failed', 'passed'])
  assert.equal(record.attempts[0].failure.code, 'execution-failed')
  assert.equal(record.attempts[0].failure.message.includes('store verification failed'), true)
  assert.equal(record.attempts[0].failure.message.includes('expected'), true)
  assert.equal(record.attempts[1].feedback.includes('store verification failed'), true)
  assert.equal(record.artifacts.length, 1)
  assert.equal(record.artifacts[0].attemptId, record.attempts[1].id)
  assert.equal(setup.artifacts.putCalls.length, 2)
})

test('accepted input artifacts are read back, hash-verified, and a mismatch fails the attempt', async () => {
  const template = makeTemplate([
    makeStage('brief', { onPass: 'requirement' }),
    makeStage('requirement', { inputs: ['brief.md'] }),
  ])

  const setup = createSetup({ templates: [template] })
  setup.artifacts.tamperNextGet = true
  setup.agent.handler = input => {
    const name = input.outputSchema.properties.outputs.items.properties.name.enum[0]

    return { result: completedFor(input, [{ name, content: validContent() }]) }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts.length, 3)
  assert.deepEqual(record.attempts.map(attempt => [attempt.stageId, attempt.state]), [
    ['brief', 'passed'],
    ['requirement', 'failed'],
    ['requirement', 'passed'],
  ])
  assert.equal(record.attempts[1].failure.code, 'execution-failed')
  assert.equal(record.attempts[1].failure.message.includes('does not match its accepted SHA-256 digest'), true)
  assert.equal(record.attempts[2].feedback.includes('does not match its accepted SHA-256 digest'), true)
  assert.equal(record.artifacts.length, 2)
  assert.deepEqual(setup.artifacts.putCalls, ['brief.md', 'requirement.md'])
  // Two prompt-input reads plus the completion artifact read for the Captain.
  assert.equal(setup.artifacts.getCalls.length, 3)
})

// ---------------------------------------------------------------------------
// Duplicate and stale results
// ---------------------------------------------------------------------------

test('acceptExecutionResult accepts an active result once and drives the run to completion', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})
  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const running = await setup.engine.get(run.id)

  const envelope = completedFor(setup.agent.starts[0], [
    { name: 'brief.md', content: validContent() },
  ])

  const outcome = await setup.engine.acceptExecutionResult(running.activeAttemptId, envelope)
  assert.equal(outcome, 'accepted')
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'completed')
  assert.equal(record.artifacts.length, 1)
  assert.equal(record.attempts[0].state, 'passed')
  assert.equal(setup.agent.activations[0].disposed, 1)
  assert.equal(setup.agent.activations[0].signal.aborted, true)
  assert.deepEqual(setup.agent.releaseCalls, [])
  assert.equal(setup.clock.pendingTimers(), 0)

  const updates = setup.store.updateCalls
  const second = await setup.engine.acceptExecutionResult(running.activeAttemptId, envelope)
  assert.equal(second, 'duplicate')
  assert.equal(setup.store.updateCalls, updates)
})

test('a duplicate result arriving while the first acceptance is in flight is refused without a second write', async () => {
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
    }),
  ])

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()

  let releaseCommand
  setup.commands.handler = () =>
    new Promise(resolve => {
      releaseCommand = () =>
        resolve({
          exitCode: 0,
          signal: null,
          timedOut: false,
          stdout: 'ok',
          stderr: '',
          truncated: false,
        })
    })

  const run = await setup.engine.start(startRequest())

  await waitFor(() => setup.commands.calls.length === 1, 'command gate in flight')

  const current = await setup.engine.get(run.id)
  const attemptId = current.activeAttemptId

  const envelope = completedFor(setup.agent.starts[0], [
    { name: 'brief.md', content: validContent() },
  ])

  const updatesWhileAccepting = setup.store.updateCalls
  const duplicate = await setup.engine.acceptExecutionResult(attemptId, envelope)

  assert.equal(duplicate, 'duplicate')
  assert.equal(setup.store.updateCalls, updatesWhileAccepting)
  assert.equal(setup.artifacts.putCalls.length, 0)

  releaseCommand()
  await setup.engine.whenIdle()

  const completed = await setup.engine.get(run.id)
  assert.equal(completed.state, 'completed')
  assert.equal(completed.attempts.length, 1)
  assert.equal(completed.attempts[0].id, attemptId)
  assert.equal(completed.attempts[0].state, 'passed')
  assert.equal(completed.artifacts.length, 1)
  assert.equal(setup.commands.calls.length, 1)
  assert.equal(setup.artifacts.putCalls.length, 1)
  assert.equal(setup.store.updateCalls, updatesWhileAccepting + 1)
  assert.equal(setup.agent.activations[0].disposed, 1)
})

test('acceptExecutionResult classifies duplicates and stale attempt ids without writing', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  const envelope = { stopReason: 'completed' }
  let builtEnvelope = null
  setup.agent.handler = input => {
    const result = completedFor(input, [{ name: 'brief.md', content: validContent() }])
    builtEnvelope = result

    return { result }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const before = await setup.engine.get('run-1')
  const updates = setup.store.updateCalls
  assert.equal(before.state, 'completed')
  const attemptId = before.attempts[0].id

  const duplicate = await setup.engine.acceptExecutionResult(attemptId, builtEnvelope)
  assert.equal(duplicate, 'duplicate')
  assert.equal(setup.store.updateCalls, updates)
  assert.equal(await setup.engine.get('run-1'), before)

  const stale = await setup.engine.acceptExecutionResult('attempt-unknown', envelope)
  assert.equal(stale, 'stale')
  assert.equal(setup.store.updateCalls, updates)
  assert.equal(await setup.engine.get('run-1'), before)

  const receipt = await setup.engine.acceptExecutionResult(attemptId, {
    stopReason: 'completed',
    structured: builtEnvelope.structured,
  })

  assert.equal(receipt, 'duplicate')
  assert.equal(setup.store.updateCalls, updates)
})

test('a result for an old attempt after recovery or cancellation is stale and never writes', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})
  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const running = await setup.engine.get(run.id)
  const attemptId = running.activeAttemptId
  const envelope = completedFor(setup.agent.starts[0], [{ name: 'brief.md', content: validContent() }])

  const cancelled = await setup.engine.cancel({
    runId: run.id,
    expectedRevision: running.revision,
  })

  await setup.engine.whenIdle()

  const updates = setup.store.updateCalls
  const stale = await setup.engine.acceptExecutionResult(attemptId, envelope)
  assert.equal(stale, 'stale')
  assert.equal(setup.store.updateCalls, updates)
  assert.equal((await setup.engine.get(run.id)).revision, cancelled.revision)
  assert.equal(cancelled.attempts[0].state, 'cancelled')
})

test('a late result for a superseded attempt cannot change the active retry', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [0] } })
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'first activation')

  const first = await setup.engine.get(run.id)
  const firstAttemptId = first.activeAttemptId
  const firstInput = setup.agent.starts[0]

  // The first attempt settles with a malformed result; the run queues a repair.
  const rejected = await setup.engine.acceptExecutionResult(firstAttemptId, { stopReason: 'completed' })
  assert.equal(rejected, 'accepted')
  await waitFor(() => setup.agent.starts.length === 2, 'repair activation')

  const retry = await setup.engine.get(run.id)
  assert.equal(retry.attempts.length, 2)
  assert.equal(retry.attempts[0].id, firstAttemptId)
  assert.equal(retry.attempts[0].state, 'failed')
  assert.equal(retry.attempts[0].failure.code, 'invalid-result')
  assert.notEqual(retry.activeAttemptId, firstAttemptId)
  const retryAttemptId = retry.activeAttemptId

  // A complete, valid-looking result for the superseded attempt arrives late.
  const updates = setup.store.updateCalls

  const late = await setup.engine.acceptExecutionResult(
    firstAttemptId,
    completedFor(firstInput, [{ name: 'brief.md', content: validContent() }]),
  )

  assert.equal(late, 'duplicate')
  assert.equal(setup.store.updateCalls, updates)
  const unchanged = await setup.engine.get(run.id)
  assert.equal(unchanged.activeAttemptId, retryAttemptId)
  assert.equal(unchanged.attempts[0].state, 'failed')
  assert.equal(unchanged.attempts[0].result, null)
  assert.equal(unchanged.artifacts.length, 0)

  // The retry still completes with its own accepted artifact.
  setup.agent.activations[1].resolve(
    completedFor(setup.agent.starts[1], [{ name: 'brief.md', content: validContent() }]),
  )
  await setup.engine.whenIdle()

  const completed = await setup.engine.get(run.id)
  assert.equal(completed.state, 'completed')
  assert.deepEqual(completed.attempts.map(attempt => attempt.state), ['failed', 'passed'])
  assert.equal(completed.attempts[1].id, retryAttemptId)
  assert.equal(completed.artifacts.length, 1)
  assert.equal(completed.artifacts[0].attemptId, retryAttemptId)
})

// ---------------------------------------------------------------------------
// Cancellation
// ---------------------------------------------------------------------------

test('cancel requires the current revision, aborts the activation, and is idempotent for terminal runs', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})
  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'running')
  assert.equal(record.activeAttemptId, record.attempts[0].id)
  assert.equal(record.attempts[0].state, 'running')
  const activation = setup.agent.activations[0]
  assert.equal(activation.signal.aborted, false)

  const updatesBefore = setup.store.updateCalls
  await assert.rejects(
    setup.engine.cancel({ runId: run.id, expectedRevision: record.revision - 1 }),
    isEngineError('stale-revision'),
  )
  await assert.rejects(
    setup.engine.cancel({ runId: 'run-missing', expectedRevision: 1 }),
    isEngineError('run-not-found'),
  )
  await assert.rejects(
    setup.engine.cancel({ runId: run.id, workspaceId: 'ws-2', expectedRevision: record.revision }),
    isEngineError('run-not-found'),
  )
  assert.equal(setup.store.updateCalls, updatesBefore)

  const cancelled = await setup.engine.cancel({
    runId: run.id,
    expectedRevision: record.revision,
  })

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(cancelled.revision, record.revision + 1)
  assert.equal(cancelled.activeStageId, null)
  assert.equal(cancelled.activeAttemptId, null)
  assert.equal(cancelled.attempts[0].state, 'cancelled')
  assert.equal(cancelled.events.at(-1).type, 'run.cancelled')
  assert.equal(cancelled.lease, null)

  await setup.engine.whenIdle()

  assert.equal(activation.signal.aborted, true)
  assert.equal(activation.disposed, 1)
  assert.deepEqual(setup.agent.releaseCalls, [])
  assert.equal(setup.agent.activityWatcherCount(), 0)
  assert.equal(setup.agent.watchActivityUnsubscribes, 1)
  assert.equal(setup.clock.pendingTimers(), 0)

  const updatesAfter = setup.store.updateCalls

  const again = await setup.engine.cancel({
    runId: run.id,
    expectedRevision: cancelled.revision,
  })

  assert.equal(again, cancelled)
  assert.equal(setup.store.updateCalls, updatesAfter)

  const stale = await setup.engine.acceptExecutionResult(record.activeAttemptId, {
    stopReason: 'completed',
  })

  assert.equal(stale, 'stale')
  assert.equal(setup.store.updateCalls, updatesAfter)
})

// ---------------------------------------------------------------------------
// Start validation, active-run conflict, and numbering
// ---------------------------------------------------------------------------

test('start support, workspace, and input validation reject with typed errors before creating a record', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = completedBriefHandler()

  await assert.rejects(
    setup.engine.start(startRequest({ templateId: 'full' })),
    isEngineError('unsupported-template'),
  )
  await assert.rejects(
    setup.engine.start(startRequest({ templateId: 'missing' })),
    isEngineError('unsupported-template'),
  )
  await assert.rejects(
    setup.engine.start(startRequest({ approvalMode: 'manual' })),
    isEngineError('unsupported-approval'),
  )
  await assert.rejects(
    setup.engine.start(startRequest({ sessionMode: 'existing' })),
    isEngineError('unsupported-session'),
  )
  await assert.rejects(
    setup.engine.start(startRequest({ workspaceId: 'ws-missing' })),
    isEngineError('workspace-not-found'),
  )
  await assert.rejects(
    setup.engine.start(startRequest({ prompt: '   ' })),
    isEngineError('invalid-input'),
  )
  await assert.rejects(
    setup.engine.start(startRequest({ workspaceId: '' })),
    isEngineError('invalid-input'),
  )

  assert.equal(setup.store.createCalls, 0)
  assert.equal(setup.agent.createRootCalls.length, 0)
  assert.deepEqual(await setup.engine.list(), [])
})

test('run numbers are allocated per workspace and work item from the highest existing number', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = completedBriefHandler()

  const first = await setup.engine.start(startRequest())
  assert.equal(first.number, 1)
  await setup.engine.whenIdle()

  const second = await setup.engine.start(startRequest())
  assert.equal(second.number, 2)
  await setup.engine.whenIdle()

  const otherWorkItem = await setup.engine.start(startRequest({ workItemId: 'wi-2' }))
  assert.equal(otherWorkItem.number, 1)
  await setup.engine.whenIdle()

  const otherWorkspace = await setup.engine.start(startRequest({ workspaceId: 'ws-2' }))
  assert.equal(otherWorkspace.number, 1)
  await setup.engine.whenIdle()

  const third = await setup.engine.start(startRequest())
  assert.equal(third.number, 3)
  await setup.engine.whenIdle()

  const numbers = (await setup.engine.list()).map(record => [
    record.workspaceId,
    record.workItemId,
    record.number,
  ])

  assert.deepEqual(numbers, [
    ['ws-1', 'wi-1', 1],
    ['ws-1', 'wi-1', 2],
    ['ws-1', 'wi-2', 1],
    ['ws-2', 'wi-1', 1],
    ['ws-1', 'wi-1', 3],
  ])
  assert.equal(setup.store.createCalls, 5)
  assert.equal(setup.agent.releaseCalls.length, 0, 'completed Captain sessions stay live until dispose')
})

test('an active queued or running run for the same work item rejects a second start', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})
  const first = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const creates = setup.store.createCalls
  await assert.rejects(setup.engine.start(startRequest()), isEngineError('active-run-conflict'))
  assert.equal(setup.store.createCalls, creates)
  assert.equal((await setup.engine.list()).length, 1)
  assert.equal(first.state, 'queued')

  const otherWorkItem = await setup.engine.start(startRequest({ workItemId: 'wi-2' }))
  assert.equal(otherWorkItem.number, 1)
  await waitFor(() => setup.agent.starts.length === 2, 'second activation start')

  const otherWorkspace = await setup.engine.start(startRequest({ workspaceId: 'ws-2' }))
  assert.equal(otherWorkspace.number, 1)
  await waitFor(() => setup.agent.starts.length === 3, 'third activation start')

  for (const runId of [first.id, otherWorkItem.id, otherWorkspace.id]) {
    const current = await setup.engine.get(runId)
    await setup.engine.cancel({ runId, expectedRevision: current.revision })
  }

  await setup.engine.whenIdle()
  assert.equal(setup.agent.releaseCalls.length, 0, 'cancelled Captain sessions stay live until dispose')
})

test('concurrent starts serialize through the global start gate', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})

  const outcomes = await Promise.allSettled([
    setup.engine.start(startRequest()),
    setup.engine.start(startRequest()),
  ])

  const fulfilled = outcomes.filter(outcome => outcome.status === 'fulfilled')
  const rejected = outcomes.filter(outcome => outcome.status === 'rejected')

  assert.equal(fulfilled.length, 1)
  assert.equal(rejected.length, 1)
  assert.equal(rejected[0].reason instanceof EngineError, true)
  assert.equal(rejected[0].reason.code, 'active-run-conflict')
  assert.equal(setup.store.createCalls, 1)

  const run = fulfilled[0].value
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')
  const current = await setup.engine.get(run.id)
  await setup.engine.cancel({ runId: run.id, expectedRevision: current.revision })
  await setup.engine.whenIdle()
})

// ---------------------------------------------------------------------------
// Capability and root blocks
// ---------------------------------------------------------------------------

test('a capability gap discovered after creation blocks the run with capability-unavailable', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.capabilities = { ok: false, message: 'Spawn provider is missing.' }
  setup.agent.handler = completedBriefHandler()

  const started = await setup.engine.start(startRequest())
  assert.equal(started.state, 'queued')
  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'capability-unavailable')
  assert.equal(record.blocked.message, 'Spawn provider is missing.')
  assert.equal(record.lease, null)
  assert.equal(record.attempts.length, 0)
  assert.equal(record.activeStageId, null)
  assert.equal(record.events.at(-1).type, 'run.blocked')
  assert.equal(setup.agent.createRootCalls.length, 0)
  assert.equal(setup.agent.starts.length, 0)
  assert.equal(setup.store.createCalls, 1)
})

test('a workspace that disappears before the drive blocks the run without creating a root', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = completedBriefHandler()
  let calls = 0
  setup.workspaces.resolve = async workspaceId => {
    calls += 1

    if (calls === 1) return { path: '/workspace/ws-1' }

    return workspaceId === 'ws-1' ? null : { path: `/workspace/${workspaceId}` }
  }

  await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-1')
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'capability-unavailable')
  assert.equal(record.blocked.message.includes('is no longer available'), true)
  assert.equal(setup.agent.createRootCalls.length, 0)
  assert.equal(setup.agent.starts.length, 0)
})

test('a rejected root creation blocks with root-unavailable and never creates a replacement', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = completedBriefHandler()
  setup.agent.createRootError = new Error('root store offline')

  const started = await setup.engine.start(startRequest())
  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'root-unavailable')
  assert.equal(record.blocked.message.includes('root store offline'), true)
  assert.equal(record.session.mainSessionId, null)
  assert.equal(record.attempts.length, 0)
  assert.equal(record.lease, null)
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.equal(setup.agent.starts.length, 0)
  assert.equal(setup.agent.releaseCalls.length, 0)
  assert.equal(record.events.at(-1).type, 'run.blocked')
  assert.equal(record.events.at(-1).code, 'root-unavailable')
})

// ---------------------------------------------------------------------------
// Timeouts, backoff timers, and whenIdle
// ---------------------------------------------------------------------------

test('the engine deadline produces execution-timeout, aborts the child, and blocks at the attempt cap', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 1, backoffMs: [] },
    limits: { maxAttemptMs: 1000, maxStageMs: 5000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const activation = setup.agent.activations[0]
  const attemptId = activation.attemptId
  assert.equal(activation.signal.aborted, false)

  setup.clock.advance(1000)
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'attempt-limit')
  assert.equal(record.attempts.length, 1)
  assert.equal(record.attempts[0].state, 'failed')
  assert.equal(record.attempts[0].failure.code, 'execution-timeout')
  assert.equal(record.attempts[0].failure.message.includes('deadline'), true)
  assert.equal(activation.signal.aborted, true)
  assert.equal(activation.disposed, 1)
  assert.deepEqual(setup.agent.releaseCalls, [])
  assert.equal(setup.artifacts.putCalls.length, 0)
  assert.equal(setup.clock.pendingTimers(), 0)
  assert.equal(setup.agent.activityWatcherCount(), 0)
  assert.equal(setup.agent.watchActivityUnsubscribes, 1)

  const updates = setup.store.updateCalls

  const late = await setup.engine.acceptExecutionResult(attemptId, {
    stopReason: 'completed',
    structured: completedFor(activation.input, [{ name: 'brief.md', content: validContent() }]).structured,
  })

  assert.equal(late, 'duplicate')
  assert.equal(setup.store.updateCalls, updates)
})

test('periodic child activity extends the attempt and stage idle windows past the wall clock', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 2, backoffMs: [0] },
    limits: { maxAttemptMs: 1000, maxStageMs: 3000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const activation = setup.agent.activations[0]
  assert.equal(setup.agent.watchActivityCalls.includes(activation.childSessionId), true)
  assert.equal(setup.agent.activityWatcherCount(), 1)

  // Emit activity every 500 ms for 4 s: past both maxAttemptMs and maxStageMs.
  for (let step = 0; step < 8; step++) {
    setup.clock.advance(500)
    setup.agent.emitActivity(activation.childSessionId)
    await flushMicrotasks()
  }

  const running = await setup.engine.get(run.id)
  assert.equal(running.state, 'running')
  assert.equal(running.activeAttemptId, activation.attemptId)
  assert.equal(running.attempts.length, 1)
  assert.equal(running.attempts[0].state, 'running')
  assert.equal(running.attempts[0].stageActivityAt, setup.clock.now())

  activation.resolve(completedFor(activation.input, [{ name: 'brief.md', content: validContent() }]))
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts[0].state, 'passed')
  assert.equal(record.attempts[0].failure, null)
  assert.equal(setup.agent.activityWatcherCount(), 0)
  assert.equal(setup.agent.watchActivityUnsubscribes, 1)
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('a result accepted after the original wall-clock deadline with recent activity is not a timeout', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 1, backoffMs: [] },
    limits: { maxAttemptMs: 1000, maxStageMs: 5000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const startedAt = setup.clock.now()
  const activation = setup.agent.activations[0]
  const before = await setup.engine.get(run.id)
  assert.equal(before.attempts[0].deadlineAt, startedAt + 1000)

  // Activity at +900 moves the effective deadline to +1900.
  setup.clock.advance(900)
  setup.agent.emitActivity(activation.childSessionId)
  await flushMicrotasks()

  // +1500 is past the original promotion deadline, but not the idle deadline.
  setup.clock.advance(600)
  activation.resolve(completedFor(activation.input, [{ name: 'brief.md', content: validContent() }]))
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts[0].state, 'passed')
  assert.equal(record.attempts[0].failure, null)
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('activity inside the persistence throttle still extends the classification deadline in memory', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 1, backoffMs: [] },
    limits: { maxAttemptMs: 1000, maxStageMs: 5000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const startedAt = setup.clock.now()
  const activation = setup.agent.activations[0]

  // +100 is inside the 250 ms persistence throttle: nothing is written, but
  // the in-memory idle deadline moves to +1100.
  setup.clock.advance(100)
  setup.agent.emitActivity(activation.childSessionId)
  await flushMicrotasks()

  const unpersisted = await setup.engine.get(run.id)

  assert.equal(unpersisted.attempts[0].stageActivityAt, undefined)
  assert.equal(unpersisted.attempts[0].deadlineAt, startedAt + 1000)

  // +1050 is past the persisted deadline (+1000) and inside the in-memory one.
  setup.clock.advance(950)
  activation.resolve(completedFor(activation.input, [{ name: 'brief.md', content: validContent() }]))
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)

  assert.equal(record.state, 'completed')
  assert.equal(record.attempts[0].state, 'passed')
  assert.equal(record.attempts[0].failure, null)
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('a failure transition sees activity that is still inside the persistence throttle', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 3, backoffMs: [2989, 0] },
    limits: { maxAttemptMs: 1000, maxStageMs: 3000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'first activation')

  const t0 = setup.clock.now()
  const first = setup.agent.activations[0]

  // First activity is inside the throttle; the failure transition still has to
  // persist it as the retry's stage anchor.
  setup.clock.advance(100)
  setup.agent.emitActivity(first.childSessionId)
  await flushMicrotasks()

  setup.clock.advance(1)
  first.resolve({ stopReason: 'error', diagnostic: 'flaky provider' })
  await waitFor(async () => (await setup.engine.get(run.id)).attempts.length === 2, 'retry queued')

  const retrying = await setup.engine.get(run.id)

  assert.equal(retrying.attempts[0].failure.code, 'execution-failed')
  assert.equal(retrying.attempts[0].stageActivityAt, t0 + 100)
  assert.equal(retrying.attempts[1].stageActivityAt, t0 + 100)
  assert.equal(retrying.attempts[1].notBefore, t0 + 3090)

  setup.clock.advance(2989)
  await waitFor(() => setup.agent.starts.length === 2, 'second activation')

  const promotedRetry = await setup.engine.get(run.id)

  assert.equal(promotedRetry.attempts[1].state, 'running')
  assert.equal(promotedRetry.attempts[1].stageActivityAt, t0 + 100)

  const second = setup.agent.activations[1]

  // Activity inside the second attempt's throttle only lives in memory.
  setup.clock.advance(5)
  setup.agent.emitActivity(second.childSessionId)
  await flushMicrotasks()

  const throttled = await setup.engine.get(run.id)

  assert.equal(throttled.attempts[1].stageActivityAt, t0 + 100)

  // The failure happens after the old stage deadline (t0 + 3100). Without the
  // in-memory observation the transition would block with stage-time-limit.
  setup.clock.advance(6)
  second.resolve({ stopReason: 'error', diagnostic: 'still flaky' })
  await waitFor(() => setup.agent.starts.length === 3, 'third activation')

  const record = await setup.engine.get(run.id)

  assert.equal(record.state, 'running')
  assert.equal(record.blocked, null)
  assert.equal(record.attempts.length, 3)
  assert.equal(record.attempts[1].state, 'failed')
  assert.equal(record.attempts[1].failure.code, 'execution-failed')
  assert.equal(record.attempts[1].stageActivityAt, t0 + 3095)
  assert.equal(record.attempts[2].stageActivityAt, t0 + 3095)

  await setup.engine.dispose()
})

test('activity persistence is throttled while the in-memory deadline keeps extending', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 1, backoffMs: [] },
    limits: { maxAttemptMs: 1000, maxStageMs: 5000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const startedAt = setup.clock.now()
  const activation = setup.agent.activations[0]
  const updatesBefore = setup.store.updateCalls

  // Throttle is maxAttemptMs / 4 = 250 ms. Activity at 100..500 ms persists at
  // 300 ms only; the other observations remain in memory.
  for (let step = 1; step <= 5; step++) {
    setup.clock.advance(100)
    setup.agent.emitActivity(activation.childSessionId)
    await flushMicrotasks()
  }

  const running = await setup.engine.get(run.id)

  assert.equal(setup.store.updateCalls - updatesBefore, 1)
  assert.equal(running.attempts[0].stageActivityAt, startedAt + 300)
  assert.equal(setup.clock.pendingTimers(), 1)

  activation.resolve(completedFor(activation.input, [{ name: 'brief.md', content: validContent() }]))
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)

  assert.equal(record.state, 'completed')
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('after activity stops, maxAttemptMs of inactivity times out and retry policy is unchanged', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 2, backoffMs: [0] },
    limits: { maxAttemptMs: 1000, maxStageMs: 5000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const startedAt = setup.clock.now()
  const activation = setup.agent.activations[0]

  setup.clock.advance(500)
  setup.agent.emitActivity(activation.childSessionId)
  await flushMicrotasks()

  // No further activity: the idle deadline is +1500.
  setup.clock.advance(1000)
  await waitFor(() => setup.agent.starts.length === 2, 'retry activation start')

  const retrying = await setup.engine.get(run.id)
  assert.equal(retrying.state, 'running')
  assert.equal(retrying.attempts[0].state, 'failed')
  assert.equal(retrying.attempts[0].failure.code, 'execution-timeout')
  assert.equal(activation.signal.aborted, true)
  assert.equal(retrying.attempts[0].stageActivityAt, startedAt + 500)
  assert.equal(retrying.attempts[1].state, 'running')
  assert.equal(retrying.attempts[1].stageActivityAt, startedAt + 500)
  assert.equal(retrying.attempts[1].deadlineAt, setup.clock.now() + 1000)
  assert.equal(setup.agent.activityWatcherCount(), 1)
  assert.equal(setup.agent.watchActivityUnsubscribes, 1)

  const retry = setup.agent.activations[1]
  retry.resolve(completedFor(retry.input, [{ name: 'brief.md', content: validContent() }]))
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts.length, 2)
  assert.equal(record.attempts[1].state, 'passed')
  assert.equal(setup.agent.activityWatcherCount(), 0)
  assert.equal(setup.agent.watchActivityUnsubscribes, 2)
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('a retry after activity is not blocked by the old stage wall clock', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 2, backoffMs: [0] },
    limits: { maxAttemptMs: 1000, maxStageMs: 3000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const startedAt = setup.clock.now()
  const activation = setup.agent.activations[0]

  // Keep the attempt alive past the original stage wall clock with activity.
  for (let step = 0; step < 5; step++) {
    setup.clock.advance(500)
    setup.agent.emitActivity(activation.childSessionId)
    await flushMicrotasks()
  }

  // +3000 is the old stage deadline; the activity anchor at +2500 moves it to +5500.
  setup.clock.advance(500)
  activation.resolve({ stopReason: 'error', diagnostic: 'flaky provider' })
  await waitFor(() => setup.agent.starts.length === 2, 'retry activation start')

  const retrying = await setup.engine.get(run.id)
  assert.equal(retrying.state, 'running')
  assert.equal(retrying.blocked, null)
  assert.equal(retrying.attempts.length, 2)
  assert.equal(retrying.attempts[0].state, 'failed')
  assert.equal(retrying.attempts[0].failure.code, 'execution-failed')
  assert.equal(retrying.attempts[0].stageActivityAt, startedAt + 2500)
  assert.equal(retrying.attempts[1].state, 'running')
  assert.equal(retrying.attempts[1].stageActivityAt, startedAt + 2500)
  assert.equal(retrying.attempts[1].deadlineAt, startedAt + 4000)

  const retry = setup.agent.activations[1]
  retry.resolve(completedFor(retry.input, [{ name: 'brief.md', content: validContent() }]))
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts[1].state, 'passed')
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('prolonged inactivity after activity still blocks the stage with stage-time-limit', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 5, backoffMs: [0, 0, 0, 0] },
    limits: { maxAttemptMs: 1000, maxStageMs: 3000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const activation = setup.agent.activations[0]
  setup.clock.advance(500)
  setup.agent.emitActivity(activation.childSessionId)
  await flushMicrotasks()

  // Activity anchors the stage at +500 (stage deadline +3500). With no further
  // activity the attempts time out at +1500, +2500, and +3500.
  setup.clock.advance(1000)
  await waitFor(() => setup.agent.starts.length === 2, 'second activation start')
  setup.clock.advance(1000)
  await waitFor(() => setup.agent.starts.length === 3, 'third activation start')
  setup.clock.advance(1000)
  await waitFor(() => {
    const record = setup.store.records.get(run.id)

    return record !== undefined && record.state === 'blocked'
  }, 'stage-time-limit block')
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'stage-time-limit')
  assert.equal(record.attempts.length, 3)
  assert.equal(
    record.attempts.every(attempt => attempt.failure.code === 'execution-timeout'),
    true,
  )
  assert.equal(setup.agent.activityWatcherCount(), 0)
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('engine-owned checks stages keep wall-clock limits', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE] })
  setup.agent.handler = withPlanningStages(input => ({
    result: completedFor(input, [{ name: 'implementation.md', content: '# Implementation\n\nImplemented.' }], {
      summary: 'Implemented the change.',
    }),
  }))
  setup.commands.handler = input =>
    new Promise(resolve => {
      input.signal.addEventListener(
        'abort',
        () =>
          resolve({
            exitCode: null,
            signal: 'SIGTERM',
            timedOut: false,
            stdout: '',
            stderr: '',
            truncated: false,
          }),
        { once: true },
      )
    })

  const run = await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))
  await waitFor(
    () => setup.agent.starts.length === 2 && setup.commands.calls.length === 1,
    'checks stage command start',
  )

  const startedAt = setup.clock.now()
  const before = await setup.engine.get(run.id)
  const testAttempt = before.attempts.find(attempt => attempt.stageId === 'test')
  assert.equal(testAttempt.state, 'running')
  assert.equal(testAttempt.deadlineAt, startedAt + 1_200_000)

  // The checks stage has no child session and never subscribes to activity.
  assert.deepEqual(setup.agent.watchActivityCalls, ['child-1', 'child-2'])
  assert.equal(setup.agent.activityWatcherCount(), 0)
  setup.agent.emitActivity('child-2')

  setup.clock.advance(1_199_999)
  await flushMicrotasks()
  const stillRunning = await setup.engine.get(run.id)
  assert.equal(
    stillRunning.attempts.find(attempt => attempt.stageId === 'test').state,
    'running',
  )

  setup.clock.advance(1)
  await waitFor(() => {
    const record = setup.store.records.get(run.id)
    const attempt = record?.attempts.find(candidate => candidate.stageId === 'test')

    return attempt !== undefined && attempt.state === 'failed'
  }, 'checks stage timeout')

  const timedOut = await setup.engine.get(run.id)
  const failed = timedOut.attempts.find(attempt => attempt.stageId === 'test')
  assert.equal(failed.failure.code, 'execution-timeout')
  assert.equal(setup.commands.calls[0].signal.aborted, true)
  assert.equal(setup.agent.watchActivityCalls.length, 2)

  await setup.engine.dispose()
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('a port without watchActivity keeps the old wall-clock deadline', async () => {
  const template = singleStageTemplate({
    retry: { maxAttempts: 1, backoffMs: [] },
    limits: { maxAttemptMs: 1000, maxStageMs: 5000 },
  })

  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})
  setup.agent.watchActivity = undefined

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const activation = setup.agent.activations[0]
  assert.equal(setup.agent.watchActivityCalls.length, 0)
  assert.equal(setup.agent.activityWatcherCount(), 0)

  setup.clock.advance(500)
  setup.agent.emitActivity(activation.childSessionId)
  await flushMicrotasks()
  setup.clock.advance(500)
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'attempt-limit')
  assert.equal(record.attempts[0].failure.code, 'execution-timeout')
  assert.equal(activation.signal.aborted, true)
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('activity watcher and timer are released when the attempt settles', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const activation = setup.agent.activations[0]
  setup.clock.advance(500)
  setup.agent.emitActivity(activation.childSessionId)
  await flushMicrotasks()

  assert.equal(setup.agent.activityWatcherCount(), 1)
  assert.equal(setup.clock.pendingTimers(), 1)

  activation.resolve(completedFor(activation.input, [{ name: 'brief.md', content: validContent() }]))
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'completed')
  assert.equal(setup.agent.activityWatcherCount(), 0)
  assert.equal(setup.agent.watchActivityUnsubscribes, 1)
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('dispose releases the activity watcher and timer', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})

  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const activation = setup.agent.activations[0]
  setup.clock.advance(500)
  setup.agent.emitActivity(activation.childSessionId)
  await flushMicrotasks()

  assert.equal(setup.agent.activityWatcherCount(), 1)
  assert.equal(setup.clock.pendingTimers(), 1)

  await setup.engine.dispose()

  assert.equal(activation.signal.aborted, true)
  assert.equal(setup.agent.activityWatcherCount(), 0)
  assert.equal(setup.agent.watchActivityUnsubscribes, 1)
  assert.equal(setup.clock.pendingTimers(), 0)
  await setup.engine.whenIdle()
  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'running')
})

test('a transient failure waits for its backoff timer and whenIdle stays pending until it fires', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [2000] } })
  const setup = createSetup({ templates: [template] })
  let call = 0
  setup.agent.handler = input => {
    call += 1

    if (call === 1) return { result: { stopReason: 'error', diagnostic: 'flaky provider' } }

    return { result: completedFor(input, [{ name: 'brief.md', content: validContent() }]) }
  }

  const run = await setup.engine.start(startRequest())
  await waitFor(() => {
    const record = setup.store.records.get(run.id)

    return record !== undefined && record.attempts.length === 2
  }, 'retry attempt queued')

  const waiting = setup.store.records.get(run.id)
  assert.equal(waiting.state, 'running')
  assert.equal(waiting.attempts[0].state, 'failed')
  assert.equal(waiting.attempts[0].failure.code, 'execution-failed')
  assert.equal(waiting.attempts[1].state, 'queued')
  assert.equal(waiting.attempts[1].notBefore, waiting.attempts[0].finishedAt + 2000)
  assert.equal(waiting.attempts[1].feedback.includes('flaky provider'), true)
  assert.equal(setup.agent.starts.length, 1)

  let idle = false

  const idlePromise = setup.engine.whenIdle().then(() => {
    idle = true
  })

  await flushMicrotasks()
  assert.equal(idle, false)
  assert.equal(setup.clock.pendingTimers() >= 1, true)

  setup.clock.advance(1999)
  await flushMicrotasks()
  assert.equal(idle, false)
  assert.equal(setup.agent.starts.length, 1)

  setup.clock.advance(1)
  await idlePromise

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts[1].state, 'passed')
  assert.equal(setup.agent.starts.length, 2)
  assert.equal(setup.clock.pendingTimers(), 0)
})

// ---------------------------------------------------------------------------
// Dispose
// ---------------------------------------------------------------------------

test('dispose aborts activations, releases roots, and writes no terminal state', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})
  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const running = await setup.engine.get(run.id)
  const updates = setup.store.updateCalls
  const activation = setup.agent.activations[0]

  await setup.engine.dispose()

  assert.equal(activation.signal.aborted, true)
  assert.equal(activation.disposed, 1)
  assert.equal(setup.store.updateCalls, updates)
  const persisted = setup.store.records.get(run.id)
  assert.equal(persisted, running)
  assert.equal(persisted.state, 'running')
  assert.equal(persisted.attempts[0].state, 'running')
  assert.equal(persisted.finishedAt, null)
  assert.deepEqual(setup.agent.releaseCalls, ['root-1'])
  assert.equal(setup.clock.pendingTimers(), 0)
  await setup.engine.whenIdle()
  await setup.engine.dispose()

  await assert.rejects(setup.engine.start(startRequest()), isEngineError('engine-disposed'))

  const stale = await setup.engine.acceptExecutionResult(running.activeAttemptId, {
    stopReason: 'completed',
  })

  assert.equal(stale, 'stale')
  assert.equal(setup.store.updateCalls, updates)
})

// ---------------------------------------------------------------------------
// Recovery
// ---------------------------------------------------------------------------

test('recovery resumes the root, interrupts a running attempt, retries it, and rejects the old result', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [0] } })
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})
  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const before = await setup.engine.get(run.id)
  const oldAttemptId = before.activeAttemptId

  const oldEnvelope = completedFor(setup.agent.starts[0], [
    { name: 'brief.md', content: validContent() },
  ])

  await setup.engine.dispose()

  setup.agent.handler = input => ({
    result: completedFor(input, [{ name: 'brief.md', content: validContent() }]),
  })

  const { engine: recoveredEngine, diagnostics } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await recoveredEngine.whenIdle()

  const record = await recoveredEngine.get(run.id)
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts.length, 2)
  assert.equal(record.attempts[0].id, oldAttemptId)
  assert.equal(record.attempts[0].state, 'failed')
  assert.equal(record.attempts[0].failure.code, 'interrupted')
  assert.equal(record.attempts[1].state, 'passed')
  assert.notEqual(record.attempts[1].id, oldAttemptId)

  const recoveredEvents = record.events.filter(event => event.type === 'run.recovered')
  assert.equal(recoveredEvents.length, 1)
  assert.equal(recoveredEvents[0].attemptId, oldAttemptId)
  assert.equal(recoveredEvents[0].stageId, 'brief')

  assert.deepEqual(setup.agent.resumeCalls, ['root-1'])
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.equal(setup.agent.releaseCalls.includes('root-1'), true)
  assert.equal(diagnostics.length, 0)

  const updates = setup.store.updateCalls
  const stale = await recoveredEngine.acceptExecutionResult(oldAttemptId, oldEnvelope)
  assert.equal(stale, 'stale')
  assert.equal(setup.store.updateCalls, updates)
  assert.equal((await recoveredEngine.get(run.id)).revision, record.revision)
})

test('recovery starts a queued run that never began, taking a new lease and appending run.recovered', async () => {
  const template = singleStageTemplate()
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = completedBriefHandler()

  const seeded = newRunRecord(
    {
      workspaceId: 'ws-1',
      workspacePath: '/workspace/ws-1',
      number: 1,
      workItemId: 'wi-1',
      prompt: 'Plan the work.',
    },
    template,
    { runId: 'run-seed', owner: 'owner-old' },
    500,
  )

  await setup.store.create(seeded)

  await setup.engine.recover()
  await setup.engine.whenIdle()

  const record = await setup.engine.get('run-seed')
  assert.equal(record.state, 'completed')
  assert.equal(record.attempts.length, 1)
  assert.equal(record.attempts[0].state, 'passed')
  assert.equal(record.artifacts.length, 1)

  const recoveredEvents = record.events.filter(event => event.type === 'run.recovered')
  assert.equal(recoveredEvents.length, 1)
  assert.equal(recoveredEvents[0].stageId, null)
  assert.equal(recoveredEvents[0].attemptId, null)
  assert.equal(recoveredEvents[0].seq, 2)
  record.events.forEach((event, index) => assert.equal(event.seq, index + 1))

  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.deepEqual(setup.agent.createRootCalls[0], { sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/ws-1' })
  assert.equal(setup.agent.resumeCalls.length, 0)
  assert.deepEqual(setup.agent.releaseCalls, [])
  assert.equal(record.lease, null)
})

test('recovery blocks with root-unavailable when the persisted root cannot resume, without a replacement', async () => {
  const template = singleStageTemplate({ retry: { maxAttempts: 2, backoffMs: [0] } })
  const setup = createSetup({ templates: [template] })
  setup.agent.handler = () => ({})
  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const before = await setup.engine.get(run.id)
  await setup.engine.dispose()
  setup.agent.resumeOverride = () => 'unavailable'
  setup.agent.handler = completedBriefHandler()

  const { engine: recoveredEngine } = createRecoveryEngine(setup, { templates: [template] })
  await recoveredEngine.recover()
  await recoveredEngine.whenIdle()

  const record = await recoveredEngine.get(run.id)
  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'root-unavailable')
  assert.equal(record.blocked.message.includes('could not be resumed'), true)
  assert.equal(record.lease, null)
  assert.equal(record.attempts.length, 1)
  assert.equal(record.attempts[0].state, 'failed')
  assert.equal(record.attempts[0].failure.code, 'interrupted')
  assert.equal(record.events.at(-1).type, 'run.blocked')
  assert.equal(record.events.at(-1).code, 'root-unavailable')
  assert.equal(record.events.some(event => event.type === 'run.completed'), false)

  assert.deepEqual(setup.agent.resumeCalls, ['root-1'])
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.equal(setup.agent.starts.length, 1)
  assert.equal(before.activeAttemptId, record.attempts[0].id)
})

test('a CAS conflict re-reads the record, re-evaluates the result, and discards it when the run was cancelled', async () => {
  const setup = createSetup({ templates: [singleStageTemplate()] })
  setup.agent.handler = () => ({})
  const run = await setup.engine.start(startRequest())
  await waitFor(() => setup.agent.starts.length === 1, 'activation start')

  const running = await setup.engine.get(run.id)
  const attemptId = running.activeAttemptId

  const envelope = completedFor(setup.agent.starts[0], [
    { name: 'brief.md', content: validContent() },
  ])

  let injected = false
  setup.store.beforeUpdate = (current, next, store) => {
    if (injected || next.state !== 'completed') return null
    injected = true
    const external = cancelRun(current, { now: setup.clock.now() })
    store.records.set(external.id, external)

    return 'conflict'
  }

  const updatesBeforeAccept = setup.store.updateCalls
  const outcome = await setup.engine.acceptExecutionResult(attemptId, envelope)
  assert.equal(outcome, 'stale')
  assert.equal(injected, true)

  // The activation is still pending; resolve it to let the drive and deadline timer finish.
  setup.agent.activations[0].resolve({ stopReason: 'completed' })
  await setup.engine.whenIdle()

  const record = await setup.engine.get(run.id)
  assert.equal(record.state, 'cancelled')
  assert.equal(record.attempts[0].state, 'cancelled')
  assert.equal(record.artifacts.length, 0)
  assert.equal(record.events.some(event => event.type === 'run.completed'), false)
  assert.equal(setup.store.updateCalls, updatesBeforeAccept)
  assert.equal(record.revision, running.revision + 1)
})
