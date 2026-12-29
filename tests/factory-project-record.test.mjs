import test from 'node:test'
import assert from 'node:assert/strict'
import { newRunRecord } from '../src/factory/execution/index.ts'
import { FULL_TEMPLATE, PLAN_TEMPLATE } from '../src/factory/workflow/index.ts'
import {
  FACTORY_PLUGIN,
  PROJECT_RECORD_SCHEMA_VERSION,
  ProjectRecordError,
  RUN_MANIFEST_SCHEMA_VERSION,
  buildProjectRecord,
  buildRunManifest,
  factoryProjectIdFromUuid,
  isFactoryProjectId,
  isStoppedRunState,
  parseProjectRecordJson,
  projectRecordSchema,
  runManifestSchema,
  serializeFactoryJson,
  shouldBackfillRun,
  shouldExportRunUpdate,
  validateExportPaths,
} from '../src/factory/project-record/index.ts'

const PROJECT_ID = 'prj_0f4c0c1e-8b2a-4c44-9f4e-2c1d3b4a5e6f'
const PLUGIN_VERSION = '0.1.2'
const NOW = new Date('2026-12-28T08:00:00.000Z')

function sha(character) {
  return character.repeat(64)
}

function artifact(overrides = {}) {
  return {
    id: 'art-1',
    name: 'brief.md',
    format: 'markdown',
    sha256: sha('a'),
    bytes: 430,
    attachmentId: `sha256:${sha('a')}`,
    stageId: 'brief',
    attemptId: 'att-1',
    acceptedAt: 1_001_000,
    ...overrides,
  }
}

function gate(overrides = {}) {
  return {
    gateId: 'brief.output',
    type: 'artifact',
    status: 'pass',
    reasons: ['SECRET GATE REASON'],
    evidence: [{ kind: 'artifact', detail: 'SECRET GATE EVIDENCE' }],
    evaluatedAt: 1_001_000,
    ...overrides,
  }
}

function attempt(overrides = {}) {
  return {
    id: 'att-1',
    stageId: 'brief',
    number: 1,
    fencingToken: 1,
    state: 'passed',
    inputRefs: [],
    feedback: null,
    notBefore: 1_000_000,
    createdAt: 1_000_000,
    startedAt: 1_000_000,
    deadlineAt: null,
    finishedAt: 1_001_000,
    result: null,
    gateResults: [],
    failure: null,
    ...overrides,
  }
}

function baseRecord(overrides = {}) {
  return {
    ...newRunRecord(
      {
        workspaceId: 'ws-1',
        workspacePath: '/workspace/ws-1',
        number: 1,
        workItemId: 'work-item-1',
        prompt: 'SECRET PROMPT BODY',
      },
      PLAN_TEMPLATE,
      { runId: 'run-1', owner: 'owner-1' },
      1_000_000,
    ),
    ...overrides,
  }
}

function completedRecord() {
  const artifacts = [
    artifact({ id: 'art-brief', name: 'brief.md', stageId: 'brief', attemptId: 'att-1', acceptedAt: 1_001_000 }),
    artifact({
      id: 'art-req',
      name: 'requirements.md',
      sha256: sha('b'),
      bytes: 512,
      attachmentId: `sha256:${sha('b')}`,
      stageId: 'requirement',
      attemptId: 'att-2',
      acceptedAt: 1_002_000,
    }),
    artifact({
      id: 'art-design',
      name: 'design.md',
      sha256: sha('c'),
      bytes: 640,
      attachmentId: `sha256:${sha('c')}`,
      stageId: 'design',
      attemptId: 'att-3',
      acceptedAt: 1_003_000,
    }),
  ]

  return baseRecord({
    state: 'completed',
    revision: 42,
    finishedAt: 1_004_000,
    activeStageId: null,
    activeAttemptId: null,
    artifacts,
    attempts: [
      attempt({
        id: 'att-1',
        stageId: 'brief',
        gateResults: [gate({ gateId: 'brief.output' })],
        result: {
          attemptId: 'att-1',
          producerStatus: 'completed',
          summary: 'SECRET RESULT SUMMARY',
          outputs: [artifacts[0]],
          acceptedAt: 1_001_000,
        },
      }),
      attempt({
        id: 'att-2',
        stageId: 'requirement',
        number: 1,
        gateResults: [gate({ gateId: 'requirement.output' })],
      }),
      attempt({
        id: 'att-3',
        stageId: 'design',
        number: 1,
        gateResults: [gate({ gateId: 'design.output' })],
      }),
    ],
  })
}

test('project record rounds trips through zod and rejects malformed or foreign documents', () => {
  const record = buildProjectRecord({
    factoryProjectId: PROJECT_ID,
    pluginVersion: PLUGIN_VERSION,
    now: NOW,
  })

  assert.deepEqual(record, {
    schemaVersion: PROJECT_RECORD_SCHEMA_VERSION,
    factoryProjectId: PROJECT_ID,
    plugin: FACTORY_PLUGIN,
    pluginVersion: PLUGIN_VERSION,
    createdAt: '2026-12-28T08:00:00.000Z',
  })
  assert.deepEqual(projectRecordSchema.parse(JSON.parse(JSON.stringify(record))), record)
  assert.deepEqual(parseProjectRecordJson(JSON.stringify(record)), record)

  assert.equal(isFactoryProjectId(PROJECT_ID), true)
  assert.equal(isFactoryProjectId('prj_not-a-uuid'), false)
  assert.equal(factoryProjectIdFromUuid('0F4C0C1E-8B2A-4C44-9F4E-2C1D3B4A5E6F'), PROJECT_ID)
  assert.throws(
    () => factoryProjectIdFromUuid('not-a-uuid'),
    error => error instanceof ProjectRecordError && error.code === 'invalid-project-record',
  )

  const invalid = [
    'not json',
    JSON.stringify({ ...record, plugin: 'some-other-plugin' }),
    JSON.stringify({ ...record, schemaVersion: 2 }),
    JSON.stringify({ ...record, factoryProjectId: 'project-1' }),
    JSON.stringify({ ...record, pluginVersion: '' }),
    JSON.stringify({ ...record, createdAt: 'yesterday' }),
    JSON.stringify({ ...record, extra: true }),
    JSON.stringify({ schemaVersion: PROJECT_RECORD_SCHEMA_VERSION }),
  ]

  for (const text of invalid) {
    assert.throws(
      () => parseProjectRecordJson(text),
      error => error instanceof ProjectRecordError && error.code === 'invalid-project-record',
      text,
    )
  }
})

test('manifest exports accepted artifacts, stage order, and gate outcomes only', () => {
  const record = completedRecord()
  const manifest = buildRunManifest(record, { factoryProjectId: PROJECT_ID, pluginVersion: PLUGIN_VERSION })
  const text = serializeFactoryJson(manifest)

  assert.deepEqual(runManifestSchema.parse(JSON.parse(text)), manifest)
  assert.equal(manifest.schemaVersion, RUN_MANIFEST_SCHEMA_VERSION)
  assert.equal(manifest.factoryProjectId, PROJECT_ID)
  assert.equal(manifest.plugin, FACTORY_PLUGIN)
  assert.equal(manifest.pluginVersion, PLUGIN_VERSION)

  assert.deepEqual(manifest.run, {
    id: 'run-1',
    workspaceId: 'ws-1',
    workItemId: 'work-item-1',
    templateId: 'plan',
    templateVersion: 2,
    approvalMode: 'auto',
    state: 'completed',
    revision: 42,
    createdAt: '1970-01-01T00:16:40.000Z',
    finishedAt: '1970-01-01T00:16:44.000Z',
  })

  assert.deepEqual(manifest.stages, [
    { id: 'brief', name: 'Brief', state: 'passed' },
    { id: 'requirement', name: 'Requirement', state: 'passed' },
    { id: 'design', name: 'Design', state: 'passed' },
  ])

  assert.deepEqual(manifest.gates, [
    { stageId: 'brief', attemptId: 'att-1', gateId: 'brief.output', type: 'artifact', status: 'pass' },
    { stageId: 'requirement', attemptId: 'att-2', gateId: 'requirement.output', type: 'artifact', status: 'pass' },
    { stageId: 'design', attemptId: 'att-3', gateId: 'design.output', type: 'artifact', status: 'pass' },
  ])

  assert.deepEqual(
    manifest.artifacts.map(entry => [entry.id, entry.name, entry.path, entry.bytes, entry.sha256]),
    [
      ['art-brief', 'brief.md', 'artifacts/brief.md', 430, sha('a')],
      ['art-req', 'requirements.md', 'artifacts/requirements.md', 512, sha('b')],
      ['art-design', 'design.md', 'artifacts/design.md', 640, sha('c')],
    ],
  )
  assert.equal(manifest.artifacts[0].acceptedAt, '1970-01-01T00:16:41.000Z')

  // No prompt, transcript, result summary, gate reasons/evidence, session,
  // workspace path, attachment id, journal, or raw attempt data leaks.
  for (const forbidden of [
    'SECRET PROMPT BODY',
    'SECRET RESULT SUMMARY',
    'SECRET GATE REASON',
    'SECRET GATE EVIDENCE',
    '/workspace/ws-1',
    'attachmentId',
    'sha256:',
    'events',
    'attempts',
    'prompt',
    'session',
    'reasons',
    'evidence',
    'feedback',
  ]) {
    assert.ok(!text.includes(forbidden), `manifest must not contain ${forbidden}`)
  }
})

test('manifest exports only record.artifacts, never unaccepted attempt outputs', () => {
  const accepted = artifact({ id: 'art-brief', name: 'brief.md' })

  const rejected = artifact({
    id: 'art-rejected',
    name: 'rejected.md',
    stageId: 'requirement',
    attemptId: 'att-2',
    sha256: sha('d'),
    bytes: 99,
  })

  const record = baseRecord({
    state: 'running',
    activeStageId: 'requirement',
    activeAttemptId: 'att-2',
    artifacts: [accepted],
    attempts: [
      attempt({ id: 'att-1', stageId: 'brief', gateResults: [gate()] }),
      attempt({
        id: 'att-2',
        stageId: 'requirement',
        state: 'running',
        finishedAt: null,
        gateResults: [gate({ gateId: 'requirement.output', status: 'fail', reasons: ['too short'] })],
        result: {
          attemptId: 'att-2',
          producerStatus: 'completed',
          summary: 'not accepted yet',
          outputs: [rejected],
          acceptedAt: 1_002_000,
        },
      }),
    ],
  })

  const manifest = buildRunManifest(record, { factoryProjectId: PROJECT_ID, pluginVersion: PLUGIN_VERSION })

  assert.deepEqual(manifest.artifacts.map(entry => entry.name), ['brief.md'])
  assert.deepEqual(
    manifest.artifacts.map(entry => entry.path),
    ['artifacts/brief.md'],
  )
  assert.deepEqual(
    manifest.stages.map(stage => [stage.id, stage.state]),
    [
      ['brief', 'passed'],
      ['requirement', 'running'],
      ['design', 'queued'],
    ],
  )
  assert.deepEqual(manifest.gates.map(entry => [entry.gateId, entry.status]), [
    ['brief.output', 'pass'],
    ['requirement.output', 'fail'],
  ])
})

test('blocked, failed, and cancelled snapshots keep their state and invent no artifacts', () => {
  for (const state of ['blocked', 'failed', 'cancelled']) {
    const record = baseRecord({
      state,
      revision: 7,
      finishedAt: state === 'blocked' ? null : 1_005_000,
      activeStageId: null,
      activeAttemptId: null,
      blocked: state === 'blocked' ? { code: 'attempt-limit', message: 'SECRET BLOCK MESSAGE' } : null,
      attempts: [
        attempt({
          id: 'att-1',
          stageId: 'brief',
          state: state === 'failed' ? 'failed' : 'blocked',
          failure: { code: 'attempt-limit', message: 'SECRET FAILURE MESSAGE' },
        }),
      ],
    })

    const manifest = buildRunManifest(record, { factoryProjectId: PROJECT_ID, pluginVersion: PLUGIN_VERSION })

    assert.equal(manifest.run.state, state)
    assert.deepEqual(manifest.artifacts, [])
    assert.equal(manifest.run.finishedAt, state === 'blocked' ? null : '1970-01-01T00:16:45.000Z')
    assert.deepEqual(
      manifest.stages.map(stage => [stage.id, stage.state]),
      state === 'cancelled'
        ? [
            ['brief', 'cancelled'],
            ['requirement', 'cancelled'],
            ['design', 'cancelled'],
          ]
        : [
            ['brief', state],
            ['requirement', state === 'blocked' ? 'blocked' : 'queued'],
            ['design', state === 'blocked' ? 'blocked' : 'queued'],
          ],
    )

    const text = serializeFactoryJson(manifest)

    assert.ok(!text.includes('SECRET BLOCK MESSAGE'))
    assert.ok(!text.includes('SECRET FAILURE MESSAGE'))
  }
})

test('manifest and project serialization is deterministic', () => {
  const record = completedRecord()
  const first = buildRunManifest(record, { factoryProjectId: PROJECT_ID, pluginVersion: PLUGIN_VERSION })
  const second = buildRunManifest(record, { factoryProjectId: PROJECT_ID, pluginVersion: PLUGIN_VERSION })

  assert.deepEqual(first, second)
  assert.equal(serializeFactoryJson(first), serializeFactoryJson(second))
  assert.ok(serializeFactoryJson(first).endsWith('\n'))
  assert.equal(serializeFactoryJson(first), `${JSON.stringify(first, null, 2)}\n`)

  const keys = Object.keys(first)

  assert.deepEqual(keys, ['schemaVersion', 'factoryProjectId', 'plugin', 'pluginVersion', 'run', 'stages', 'gates', 'artifacts'])
  assert.deepEqual(Object.keys(first.run), [
    'id',
    'workspaceId',
    'workItemId',
    'templateId',
    'templateVersion',
    'approvalMode',
    'state',
    'revision',
    'createdAt',
    'finishedAt',
  ])
  assert.deepEqual(Object.keys(first.artifacts[0]), [
    'id',
    'name',
    'format',
    'stageId',
    'attemptId',
    'sha256',
    'bytes',
    'path',
    'acceptedAt',
  ])
})

test('validateExportPaths returns safe relative paths and rejects unsafe input', () => {
  const paths = validateExportPaths('run-a49128a9-0000-4000-8000-000000000001', ['brief.md', 'requirements.md', 'design.md'])

  assert.equal(paths.projectDirectory, '.factory')
  assert.equal(paths.projectFile, '.factory/project.json')
  assert.equal(paths.runDirectory, '.factory/runs/run-a49128a9-0000-4000-8000-000000000001')
  assert.equal(paths.manifestPath, `${paths.runDirectory}/manifest.json`)
  assert.deepEqual(paths.artifacts, [
    {
      name: 'brief.md',
      path: 'artifacts/brief.md',
      filePath: `.factory/runs/run-a49128a9-0000-4000-8000-000000000001/artifacts/brief.md`,
    },
    {
      name: 'requirements.md',
      path: 'artifacts/requirements.md',
      filePath: `.factory/runs/run-a49128a9-0000-4000-8000-000000000001/artifacts/requirements.md`,
    },
    {
      name: 'design.md',
      path: 'artifacts/design.md',
      filePath: `.factory/runs/run-a49128a9-0000-4000-8000-000000000001/artifacts/design.md`,
    },
  ])

  const unsafeRuns = ['', '.', '..', 'run/1', 'run\\1', '/run-1', '../run-1', 'run 1', '.hidden', 'a'.repeat(129), 'run-1\0']
  const unsafeNames = ['', '.', '..', '../brief.md', 'dir/brief.md', 'dir\\brief.md', '/brief.md', 'brief 1.md', '.brief.md', 'a'.repeat(129)]

  for (const runId of unsafeRuns) {
    assert.throws(
      () => validateExportPaths(runId, ['brief.md']),
      error => error instanceof ProjectRecordError && error.code === 'unsafe-export-path',
      `runId ${JSON.stringify(runId)}`,
    )
  }

  for (const name of unsafeNames) {
    assert.throws(
      () => validateExportPaths('run-1', [name]),
      error => error instanceof ProjectRecordError && error.code === 'unsafe-export-path',
      `artifact ${JSON.stringify(name)}`,
    )
  }

  assert.throws(
    () => validateExportPaths('run-1', ['brief.md', 'brief.md']),
    error => error instanceof ProjectRecordError && error.code === 'unsafe-export-path',
  )
})

test('export eligibility follows artifact growth and stopped transitions', () => {
  const before = baseRecord({ state: 'running', revision: 3 })
  const artifactA = artifact()
  const grew = { ...before, revision: 4, artifacts: [artifactA] }

  assert.equal(shouldExportRunUpdate(before, grew), true)
  assert.equal(shouldExportRunUpdate(grew, { ...grew, revision: 5 }), false, 'no new artifact and not stopped')
  assert.equal(shouldExportRunUpdate(grew, { ...grew, revision: 6, state: 'completed' }), true)
  assert.equal(
    shouldExportRunUpdate({ ...grew, state: 'blocked' }, { ...grew, state: 'cancelled', revision: 7 }),
    true,
    'stopped to a different stopped state still exports',
  )
  assert.equal(shouldExportRunUpdate({ ...grew, state: 'completed' }, { ...grew, state: 'failed' }), true)

  const current = { ...grew, state: 'running', artifacts: [{ ...artifactA, commitId: 'c1' }] }

  const superseded = {
    ...current,
    revision: 6,
    artifacts: [{ ...artifactA, commitId: 'c1', superseded: true }],
  }

  const rebound = { ...current, revision: 7, artifacts: [{ ...artifactA, commitId: 'c2' }] }

  assert.equal(shouldExportRunUpdate(current, superseded), true, 'supersession changes current evidence')
  assert.equal(shouldExportRunUpdate(current, rebound), true, 'a new commit binding for the same id exports')
  assert.equal(
    shouldExportRunUpdate(superseded, { ...superseded, revision: 8, artifacts: [...superseded.artifacts] }),
    false,
    'an unchanged active set (even when all superseded) is not re-exported',
  )

  assert.equal(shouldBackfillRun(baseRecord({ state: 'queued' })), false)
  assert.equal(shouldBackfillRun(baseRecord({ state: 'running' })), false)
  assert.equal(shouldBackfillRun(grew), true, 'a live run with accepted artifacts is backfilled')
  assert.equal(shouldBackfillRun(baseRecord({ state: 'blocked' })), true)
  assert.equal(shouldBackfillRun(baseRecord({ state: 'cancelled' })), true)

  for (const state of ['blocked', 'completed', 'failed', 'cancelled']) {
    assert.equal(isStoppedRunState(state), true)
  }

  for (const state of ['queued', 'running', 'awaiting_approval', 'awaiting_decision']) {
    assert.equal(isStoppedRunState(state), false)
  }
})

test('a v3 manifest records branch/commits/review/verification and exports only current artifacts', () => {
  const worktree = {
    path: '/workspace/ws-1/.agents/worktrees/run-v3',
    branch: 'factory/run-v3',
    baseCommit: 'base-commit',
    repositoryRoot: '/workspace/ws-1',
  }

  const verification = [{ id: 'tests', argv: ['npm', 'test'], timeoutMs: 60_000, maxOutputBytes: 1024 }]

  const record = {
    ...newRunRecord(
      {
        workspaceId: 'ws-1',
        workspacePath: '/workspace/ws-1',
        number: 1,
        workItemId: 'work-item-1',
        prompt: 'SECRET PROMPT BODY',
      },
      FULL_TEMPLATE,
      { runId: 'run-v3', owner: 'owner-1' },
      1_000_000,
      { worktree, verification },
    ),
    state: 'completed',
    revision: 12,
    finishedAt: 1_010_000,
    headCommit: 'commit-2',
    repairRounds: 1,
    attempts: [
      attempt({ id: 'att-review', stageId: 'review', state: 'passed', number: 2 }),
    ],
    artifacts: [
      artifact({
        id: 'art-old-impl',
        name: 'implementation.md',
        stageId: 'implement',
        attemptId: 'att-impl-1',
        commitId: 'commit-1',
        superseded: true,
      }),
      artifact({
        id: 'art-impl',
        name: 'implementation.md',
        stageId: 'implement',
        attemptId: 'att-impl-2',
        commitId: 'commit-2',
        acceptedAt: 1_006_000,
      }),
      artifact({
        id: 'art-diff',
        name: 'implement.diff',
        format: 'text',
        stageId: 'implement',
        attemptId: 'att-impl-2',
        commitId: 'commit-2',
        acceptedAt: 1_006_000,
      }),
      artifact({
        id: 'art-test',
        name: 'test-report.md',
        stageId: 'test',
        attemptId: 'att-test',
        commitId: 'commit-2',
        acceptedAt: 1_007_000,
      }),
      artifact({
        id: 'art-review',
        name: 'review.md',
        stageId: 'review',
        attemptId: 'att-review',
        commitId: 'commit-2',
        acceptedAt: 1_008_000,
      }),
      artifact({
        id: 'art-deliver',
        name: 'delivery.md',
        stageId: 'deliver',
        attemptId: 'att-deliver',
        commitId: 'commit-2',
        acceptedAt: 1_009_000,
      }),
    ],
  }

  const manifest = buildRunManifest(record, {
    factoryProjectId: PROJECT_ID,
    pluginVersion: PLUGIN_VERSION,
  })

  assert.equal(manifest.run.templateId, 'full')
  assert.equal(manifest.run.templateVersion, 3)
  assert.equal(manifest.run.branch, 'factory/run-v3')
  assert.equal(manifest.run.baseCommit, 'base-commit')
  assert.equal(manifest.run.headCommit, 'commit-2')
  assert.equal(manifest.run.repairRounds, 1)
  assert.equal(manifest.run.reviewRequired, true)
  assert.equal(manifest.run.reviewOutcome, 'pass')
  assert.deepEqual(manifest.run.verification, verification)
  assert.deepEqual(
    manifest.artifacts.map(artifact => artifact.name),
    ['implementation.md', 'implement.diff', 'test-report.md', 'review.md', 'delivery.md'],
  )

  const diff = manifest.artifacts.find(artifact => artifact.name === 'implement.diff')

  assert.equal(diff.format, 'text')
  assert.equal(diff.commitId, 'commit-2')
  assert.equal(diff.path, 'artifacts/implement.diff')
  assert.ok(!manifestText(manifest).includes('SECRET PROMPT BODY'))
  assert.ok(!manifestText(manifest).includes('/workspace/ws-1'))
  assert.equal(runManifestSchema.safeParse(manifest).success, true)
})

function manifestText(manifest) {
  return serializeFactoryJson(manifest)
}

test('export eligibility covers gate outcomes, stage state, repair rounds, commits, and re-accepted evidence', () => {
  const base = baseRecord({ state: 'running' })

  const withGate = {
    ...base,
    revision: 4,
    attempts: [attempt({ state: 'passed', gateResults: [gate({ status: 'pass' })] })],
  }

  const gateFailed = {
    ...withGate,
    revision: 5,
    attempts: [attempt({ state: 'passed', gateResults: [gate({ status: 'fail' })] })],
  }

  const stageFailed = {
    ...withGate,
    revision: 6,
    attempts: [attempt({ state: 'failed', gateResults: [gate({ status: 'pass' })] })],
  }

  const repaired = { ...base, revision: 7, repairRounds: 1 }
  const committed = { ...base, revision: 8, headCommit: 'commit-1' }
  const accepted = artifact()
  const reaccepted = artifact({ acceptedAt: accepted.acceptedAt + 1, attemptId: 'att-2' })
  const firstEvidence = { ...base, revision: 9, artifacts: [accepted] }

  const sameIdEvidence = { ...firstEvidence, revision: 10, artifacts: [reaccepted] }

  assert.equal(shouldExportRunUpdate(base, withGate), true, 'a gate result exports')
  assert.equal(shouldExportRunUpdate(withGate, gateFailed), true, 'a gate outcome change exports')
  assert.equal(shouldExportRunUpdate(withGate, stageFailed), true, 'a stage state change exports')
  assert.equal(shouldExportRunUpdate(base, repaired), true, 'a repair round exports')
  assert.equal(shouldExportRunUpdate(base, committed), true, 'a new commit binding exports')
  assert.equal(
    shouldExportRunUpdate(firstEvidence, sameIdEvidence),
    true,
    're-accepting the same content with a new attempt exports',
  )
})

test('validateExportPaths rejects Windows reserved names, trailing dots, and case-only collisions', () => {
  for (const name of ['CON', 'nul.md', 'NUL', 'com1', 'LPT9.txt', 'aux.log', 'name.']) {
    assert.throws(
      () => validateExportPaths('run-1', [name]),
      error => error instanceof ProjectRecordError && error.code === 'unsafe-export-path',
      name,
    )
  }

  assert.throws(
    () => validateExportPaths('run-1', ['Brief.md', 'brief.md']),
    error => error instanceof ProjectRecordError && error.code === 'unsafe-export-path',
  )
  assert.throws(
    () => validateExportPaths('nul', ['brief.md']),
    error => error instanceof ProjectRecordError && error.code === 'unsafe-export-path',
  )
  assert.equal(validateExportPaths('run-1', ['brief.md']).artifacts.length, 1)
})
