import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFactoryService } from '../src/factory/app/index.ts'
import { ExecutionEngine } from '../src/factory/execution/index.ts'
import { parseProjectRecordJson } from '../src/factory/project-record/index.ts'
import { createNodeProjectFiles, createProjectExporter } from '../src/host/project-export.ts'
import { createExportingRecordsAdapter } from '../src/host/records.ts'
import { HOST_ROUTE_PREFIX, handleRequest } from '../src/host/routes.ts'
import {
  FULL_TEMPLATE,
  LIGHT_TEMPLATE,
} from '../src/factory/workflow/index.ts'
import {
  TEST_TEMPLATE,
  completedFor,
  completedReviewFor,
  createRecoveryEngine,
  createSetup,
  planAgentHandler,
  planBrief,
  planDesign,
  planRequirements,
  waitFor,
  withPlanningStages,
} from './support/factory-test-kit.mjs'

const WORKSPACE_ID = 'ws-1'

const START_BODY = JSON.stringify({
  workItemId: 'wi-1',
  prompt: 'Plan the work.',
  templateId: 'light',
  approvalMode: 'auto',
  session: { mode: 'new' },
})

function runsPath(workspaceId = WORKSPACE_ID) {
  return `${HOST_ROUTE_PREFIX}/workspaces/${workspaceId}/runs`
}

function runPath(runId, workspaceId = WORKSPACE_ID) {
  return `${runsPath(workspaceId)}/${runId}`
}

function artifactPath(runId, artifactId, workspaceId = WORKSPACE_ID) {
  return `${runPath(runId, workspaceId)}/artifacts/${artifactId}`
}

/** One owner request through the real route seam. */
function route(service, overrides = {}) {
  return handleRequest(service, {
    principalKind: 'owner',
    method: 'GET',
    path: runsPath(),
    body: null,
    ...overrides,
  })
}

/**
 * Brief and Design complete immediately; the first Requirement activation is
 * left pending so the host can be "restarted" while a stage is running.
 */
function restartablePlanHandler() {
  const plan = planAgentHandler()
  let requirementStarts = 0

  return input => {
    if (input.stageId === 'requirement') {
      requirementStarts += 1

      if (requirementStarts === 1) return {}
    }

    return plan(input)
  }
}

test('a full Plan run started and read through the host routes completes with three accepted artifacts', async () => {
  const setup = createSetup()
  setup.agent.handler = planAgentHandler()
  const service = createFactoryService(setup.engine)

  const started = await route(service, { method: 'POST', path: runsPath(), body: START_BODY })

  assert.equal(started.status, 201)
  assert.equal(started.json.run.state, 'queued')

  const runId = started.json.run.id

  assert.equal(runId, 'run-1')
  assert.equal(started.headers['cache-control'], 'no-store')

  await setup.engine.whenIdle()

  const detail = await route(service, { path: runPath(runId) })

  assert.equal(detail.status, 200)
  assert.equal(detail.json.run.state, 'completed')
  assert.equal(detail.json.run.reviewRequired, false)
  assert.equal(detail.json.run.reviewOutcome, null)
  assert.equal(detail.json.run.blocked, null)
  assert.equal(detail.json.run.activeStageId, null)
  assert.deepEqual(
    detail.json.run.stages.map(stage => [stage.id, stage.state]),
    [
      ['brief', 'passed'],
      ['requirement', 'passed'],
      ['design', 'passed'],
    ],
  )
  assert.deepEqual(
    detail.json.run.artifacts.map(artifact => artifact.name),
    ['brief.md', 'requirements.md', 'design.md'],
  )
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), ['brief', 'requirement', 'design'])
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.equal(setup.agent.releaseCalls.length, 0, 'the Captain session stays live until dispose')

  const list = await route(service)

  assert.equal(list.status, 200)
  assert.equal(list.json.runs.length, 1)
  assert.equal(list.json.runs[0].id, runId)
  assert.equal(list.json.runs[0].state, 'completed')
  assert.equal(list.json.runs[0].reviewRequired, false)
  assert.equal(list.json.runs[0].reviewOutcome, null)
  assert.equal(list.json.runs[0].passedStageCount, 3)

  const contents = [planBrief(), planRequirements(), planDesign()]

  for (const [index, artifact] of detail.json.run.artifacts.entries()) {
    const read = await route(service, { path: artifactPath(runId, artifact.id) })

    assert.equal(read.status, 200)
    assert.equal(read.json, null)
    assert.equal(read.headers['content-type'], 'text/markdown; charset=utf-8')
    assert.equal(read.headers['cache-control'], 'no-store')
    assert.equal(read.text, contents[index])
    assert.equal(read.text.length > 0, true)
  }

  // The artifact route only serves artifacts owned by the run in the path.
  const unknownArtifact = await route(service, { path: artifactPath(runId, 'art-missing') })

  assert.equal(unknownArtifact.status, 404)
  assert.equal(unknownArtifact.json.error.code, 'artifact-not-found')

  const wrongWorkspace = await route(service, {
    path: artifactPath(runId, detail.json.run.artifacts[0].id, 'ws-2'),
  })

  assert.equal(wrongWorkspace.status, 404)
  assert.equal(wrongWorkspace.json.error.code, 'run-not-found')
})

test('a host restart mid-stage recovers without rerunning passed stages and finishes through the routes', async () => {
  const setup = createSetup()
  setup.agent.handler = restartablePlanHandler()
  const firstService = createFactoryService(setup.engine)

  const started = await route(firstService, { method: 'POST', path: runsPath(), body: START_BODY })

  assert.equal(started.status, 201)

  const runId = started.json.run.id

  await waitFor(() => {
    const current = setup.store.records.get(runId)

    return (
      setup.agent.starts.length === 2 &&
      current !== undefined &&
      current.attempts.length === 2 &&
      current.attempts[1].state === 'running' &&
      current.artifacts.length === 1
    )
  }, 'Requirement stage running')

  const beforeRestart = setup.store.records.get(runId)
  const briefAttemptId = beforeRestart.attempts[0].id
  const interruptedAttemptId = beforeRestart.attempts[1].id

  assert.equal(beforeRestart.attempts[0].state, 'passed')
  assert.equal(beforeRestart.artifacts[0].name, 'brief.md')
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), ['brief', 'requirement'])

  // The accepted Brief is already readable through the route while the run is live.
  const detailBefore = await route(firstService, { path: runPath(runId) })

  assert.equal(detailBefore.status, 200)
  assert.equal(detailBefore.json.run.state, 'running')
  assert.equal(detailBefore.json.run.activeStageId, 'requirement')
  assert.deepEqual(detailBefore.json.run.artifacts.map(artifact => artifact.name), ['brief.md'])

  const briefArtifactId = detailBefore.json.run.artifacts[0].id
  const briefBefore = await route(firstService, { path: artifactPath(runId, briefArtifactId) })

  assert.equal(briefBefore.status, 200)
  assert.equal(briefBefore.text, planBrief())

  // Simulate the host unloading the plugin while the stage activation is live.
  // Dispose aborts the activation and releases the root without writing terminal state.
  await setup.engine.dispose()

  assert.equal(setup.agent.activations[1].disposed, 1)

  const persisted = setup.store.records.get(runId)

  assert.equal(persisted.state, 'running')
  assert.equal(persisted.attempts.length, 2)
  assert.equal(persisted.attempts[1].state, 'running')
  assert.equal(persisted.artifacts.length, 1)

  // A new engine over the same durable ports recovers the persisted run.
  const { engine: recoveredEngine } = createRecoveryEngine(setup)
  const recoveredService = createFactoryService(recoveredEngine)

  await recoveredEngine.recover()

  await waitFor(() => {
    const current = setup.store.records.get(runId)

    return current !== undefined && current.attempts.length === 3 && current.attempts[2].state === 'queued'
  }, 'interrupted attempt requeued')

  const recovered = setup.store.records.get(runId)

  assert.equal(recovered.state, 'running')
  assert.equal(recovered.attempts[0].id, briefAttemptId)
  assert.equal(recovered.attempts[0].state, 'passed')
  assert.equal(recovered.attempts[1].id, interruptedAttemptId)
  assert.equal(recovered.attempts[1].state, 'failed')
  assert.equal(recovered.attempts[1].failure.code, 'interrupted')
  assert.deepEqual(recovered.lease, { owner: 'owner-1', epoch: 2 })

  const recoveredEvents = recovered.events.filter(event => event.type === 'run.recovered')

  assert.equal(recoveredEvents.length, 1)
  assert.equal(recoveredEvents[0].attemptId, interruptedAttemptId)
  assert.equal(recoveredEvents[0].stageId, 'requirement')

  // The persisted root is resumed, never replaced; no passed stage is restarted.
  assert.deepEqual(setup.agent.resumeCalls, ['root-1'])
  assert.equal(setup.agent.createRootCalls.length, 1)
  assert.equal(setup.agent.starts.length, 2)

  // The interrupted attempt waits its backoff, then only Requirement and Design run.
  const queued = recovered.attempts[2]
  const waitMs = queued.notBefore - setup.clock.now()

  assert.equal(waitMs > 0, true)

  setup.clock.advance(waitMs)

  await waitFor(() => setup.store.records.get(runId).state === 'completed', 'run completion after recovery')
  await recoveredEngine.whenIdle()

  const completed = setup.store.records.get(runId)

  assert.deepEqual(
    completed.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ['brief', 1, 'passed'],
      ['requirement', 1, 'failed'],
      ['requirement', 2, 'passed'],
      ['design', 1, 'passed'],
    ],
  )
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), [
    'brief',
    'requirement',
    'requirement',
    'design',
  ])
  assert.equal(setup.agent.starts.filter(start => start.stageId === 'brief').length, 1)
  assert.equal(completed.artifacts.length, 3)
  assert.equal(completed.artifacts[0].attemptId, briefAttemptId)

  // The completed run and every accepted artifact are readable through the routes after the restart.
  const detail = await route(recoveredService, { path: runPath(runId) })

  assert.equal(detail.status, 200)
  assert.equal(detail.json.run.state, 'completed')
  assert.equal(detail.json.run.reviewRequired, false)
  assert.equal(detail.json.run.reviewOutcome, null)
  assert.deepEqual(
    detail.json.run.stages.map(stage => [stage.id, stage.state]),
    [
      ['brief', 'passed'],
      ['requirement', 'passed'],
      ['design', 'passed'],
    ],
  )
  assert.deepEqual(
    detail.json.run.artifacts.map(artifact => artifact.name),
    ['brief.md', 'requirements.md', 'design.md'],
  )

  const contents = [planBrief(), planRequirements(), planDesign()]

  for (const [index, artifact] of detail.json.run.artifacts.entries()) {
    const read = await route(recoveredService, { path: artifactPath(runId, artifact.id) })

    assert.equal(read.status, 200)
    assert.equal(read.headers['content-type'], 'text/markdown; charset=utf-8')
    assert.equal(read.headers['cache-control'], 'no-store')
    assert.equal(read.text, contents[index])
  }

  const list = await route(recoveredService)

  assert.equal(list.status, 200)
  assert.equal(list.json.runs.length, 1)
  assert.equal(list.json.runs[0].id, runId)
  assert.equal(list.json.runs[0].state, 'completed')
})

test('a completed Plan run exports accepted artifacts to .factory and duplicate exports rewrite nothing', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'factory-composition-export-'))

  t.after(() => rm(workspace, { recursive: true, force: true }))

  const setup = createSetup()

  setup.workspaces.workspaces.set('ws-1', workspace)
  setup.agent.handler = planAgentHandler()

  const baseFiles = createNodeProjectFiles()
  const writes = []

  const files = {
    read: path => baseFiles.read(path),
    realpath: path => baseFiles.realpath(path),
    async writeAtomic(path, bytes) {
      writes.push(path)
      await baseFiles.writeAtomic(path, bytes)
    },
    async writeExclusive(path, bytes) {
      writes.push(path)

      return baseFiles.writeExclusive(path, bytes)
    },
  }

  const exportDiagnostics = []

  const exporter = createProjectExporter({
    workspaces: setup.workspaces,
    artifacts: setup.artifacts,
    files,
    pluginVersion: '0.2.0',
    newUuid: () => '11111111-1111-4111-8111-111111111111',
    now: () => new Date('2026-12-28T08:00:00.000Z'),
    onDiagnostic: diagnostic => exportDiagnostics.push(diagnostic),
  })

  const scheduled = []

  const records = createExportingRecordsAdapter(setup.store, {
    exportRun(record) {
      scheduled.push({ revision: record.revision, state: record.state, artifacts: record.artifacts.length })

      return exporter.exportRun(record)
    },
  })

  const engine = new ExecutionEngine({ ports: { ...setup.ports, records }, templates: [TEST_TEMPLATE] })

  const started = await engine.start({
    workspaceId: 'ws-1',
    workItemId: 'wi-1',
    prompt: 'Plan the work.',
    templateId: 'light',
    approvalMode: 'auto',
    sessionMode: 'new',
  })

  await engine.whenIdle()
  await exporter.whenIdle()

  const finished = setup.store.records.get(started.id)

  assert.equal(finished.state, 'completed')
  assert.equal(finished.artifacts.length, 3)
  assert.deepEqual(exportDiagnostics, [])

  // One trigger per manifest-relevant change; revision bumps alone never
  // schedule a duplicate export.
  assert.ok(scheduled.length > 0)
  assert.equal(new Set(scheduled.map(entry => entry.revision)).size, scheduled.length)
  assert.deepEqual(scheduled.at(-1), {
    revision: finished.revision,
    state: 'completed',
    artifacts: 3,
  })

  const project = parseProjectRecordJson(await readFile(join(workspace, '.factory', 'project.json'), 'utf8'))

  const manifestText = await readFile(
    join(workspace, '.factory', 'runs', started.id, 'manifest.json'),
    'utf8',
  )

  const manifest = JSON.parse(manifestText)

  assert.equal(manifest.factoryProjectId, project.factoryProjectId)
  assert.equal(manifest.run.id, started.id)
  assert.equal(manifest.run.state, 'completed')
  assert.equal(manifest.run.revision, finished.revision)
  assert.deepEqual(manifest.artifacts.map(artifact => artifact.name), [
    'brief.md',
    'requirements.md',
    'design.md',
  ])
  assert.ok(!manifestText.includes('Plan the work.'), 'the prompt body is not exported')
  assert.ok(!manifestText.includes(workspace), 'the host workspace path is not exported')

  const contents = [planBrief(), planRequirements(), planDesign()]

  for (const [index, artifact] of manifest.artifacts.entries()) {
    const ref = finished.artifacts[index]
    const text = await readFile(join(workspace, '.factory', 'runs', started.id, artifact.path), 'utf8')

    assert.equal(text, contents[index])
    assert.equal(artifact.path, `artifacts/${ref.name}`)
    assert.equal(artifact.sha256, ref.sha256)
    assert.equal(artifact.bytes, ref.bytes)
  }

  // A duplicate trigger for the already-exported revision writes nothing.
  writes.length = 0
  await exporter.exportRun(finished)

  assert.deepEqual(writes, [])
  assert.deepEqual(exportDiagnostics, [])
})

test('a Light v3 run through the host routes exposes its diff, verification, branch, and Light review language', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE] })

  setup.agent.handler = withPlanningStages(input => ({
    result: completedFor(input, [{ name: 'implementation.md', content: '# Implementation\n\nDone.' }], {
      summary: 'Implemented the change.',
    }),
  }))

  const service = createFactoryService(setup.engine)
  const started = await route(service, { method: 'POST', path: runsPath(), body: START_BODY })

  assert.equal(started.status, 201)
  assert.equal(started.json.run.templateId, 'light')
  assert.equal(started.json.run.branch, `factory/${started.json.run.id}`)

  await setup.engine.whenIdle()

  const detail = await route(service, { path: runPath(started.json.run.id) })

  assert.equal(detail.status, 200)
  assert.equal(detail.json.run.state, 'completed')
  assert.equal(detail.json.run.templateVersion, 3)
  assert.equal(detail.json.run.templateId, 'light')
  assert.equal(detail.json.run.branch, `factory/${started.json.run.id}`)
  assert.equal(detail.json.run.baseCommit, 'base-commit-0')
  assert.equal(detail.json.run.headCommit, 'commit-1')
  assert.equal(detail.json.run.repairRounds, 0)
  assert.equal(detail.json.run.reviewRequired, false)
  assert.equal(detail.json.run.reviewOutcome, null)
  assert.deepEqual(detail.json.run.verification, [
    { id: 'tests', argv: ['npm', 'test'], timeoutMs: 60_000, maxOutputBytes: 1024 },
  ])
  assert.deepEqual(
    detail.json.run.stages.map(stage => [stage.id, stage.kind, stage.state]),
    [
      ['brief', 'agent', 'passed'],
      ['implement', 'agent', 'passed'],
      ['test', 'checks', 'passed'],
      ['deliver', 'report', 'passed'],
    ],
  )
  assert.deepEqual(
    detail.json.run.artifacts.map(artifact => [artifact.name, artifact.format]),
    [
      ['brief.md', 'markdown'],
      ['implementation.md', 'markdown'],
      ['implement.diff', 'text'],
      ['test-report.md', 'markdown'],
      ['delivery.md', 'markdown'],
    ],
  )

  const diffRef = detail.json.run.artifacts.find(artifact => artifact.name === 'implement.diff')
  const diff = await route(service, { path: artifactPath(started.json.run.id, diffRef.id) })

  assert.equal(diff.status, 200)
  assert.equal(diff.headers['content-type'], 'text/plain; charset=utf-8')
  assert.equal(diff.text, setup.worktree.diffContent)

  const testAttempt = detail.json.run.attempts.find(attempt => attempt.stageId === 'test')

  assert.deepEqual(
    testAttempt.gateResults.map(result => [result.gateId, result.status]),
    [
      ['test.output', 'pass'],
      ['verify.tests', 'pass'],
    ],
  )
})

test('a Full v3 run through the host routes reports the independent review outcome', async () => {
  const setup = createSetup({ templates: [FULL_TEMPLATE] })

  setup.agent.handler = withPlanningStages(input => {
    if (input.stageId === 'review') {
      return {
        result: completedReviewFor(input, '# Review\n\nLooks good.', 'pass'),
      }
    }

    return {
      result: completedFor(input, [{ name: 'implementation.md', content: '# Implementation\n\nDone.' }], {
        summary: 'Implemented the change.',
      }),
    }
  })

  const service = createFactoryService(setup.engine)

  const started = await route(service, {
    method: 'POST',
    path: runsPath(),
    body: JSON.stringify({
      workItemId: 'wi-1',
      prompt: 'Review the work.',
      templateId: 'full',
      approvalMode: 'auto',
      session: { mode: 'new' },
    }),
  })

  assert.equal(started.status, 201)
  await setup.engine.whenIdle()

  const detail = await route(service, { path: runPath(started.json.run.id) })

  assert.equal(detail.json.run.state, 'completed')
  assert.equal(detail.json.run.templateId, 'full')
  assert.equal(detail.json.run.reviewRequired, true)
  assert.equal(detail.json.run.reviewOutcome, 'pass')
  assert.deepEqual(
    detail.json.run.stages.map(stage => [stage.id, stage.kind, stage.state]),
    [
      ['brief', 'agent', 'passed'],
      ['requirement', 'agent', 'passed'],
      ['design', 'agent', 'passed'],
      ['implement', 'agent', 'passed'],
      ['test', 'checks', 'passed'],
      ['review', 'agent', 'passed'],
      ['deliver', 'report', 'passed'],
    ],
  )
  assert.deepEqual(
    detail.json.run.artifacts.map(artifact => artifact.name),
    [
      'brief.md',
      'requirements.md',
      'design.md',
      'implementation.md',
      'implement.diff',
      'test-report.md',
      'review.md',
      'delivery.md',
    ],
  )
  assert.equal(setup.agent.starts.some(start => start.rolePreset === 'software-factory-reviewer'), true)
})
