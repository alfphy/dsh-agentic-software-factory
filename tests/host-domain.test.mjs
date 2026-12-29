import test from 'node:test'
import assert from 'node:assert/strict'
import { z } from 'zod'
import { LIGHT_TEMPLATE, PLAN_TEMPLATE } from '../src/factory/workflow/templates.ts'
import { newRunRecord } from '../src/factory/execution/transitions.ts'
import {
  InvalidRunKeyError,
  RUN_RECORD_SCHEMA_ALIGNED,
  RUNS_KEY_PATTERN,
  SOFTWARE_FACTORY_DOMAIN_NAME,
  SOFTWARE_FACTORY_DOMAIN_SPEC,
  SOFTWARE_FACTORY_DOMAIN_VERSION,
  SOFTWARE_FACTORY_RUNS_TABLE,
  githubConnectionSchema,
  isSafeRunsKey,
  openSoftwareFactoryDomain,
  runRecordSchema,
  runsKey,
} from '../src/host/domain.ts'
import {
  RunRecordExistsError,
  RunRecordIdentityError,
  StaleRunRecordError,
  createRecordsAdapter,
} from '../src/host/records.ts'

const WORKSPACE_ID = 'ws-1'
const RUN_ID = 'run-11111111-1111-4111-8111-111111111111'
const RUN_KEY = `${WORKSPACE_ID}_${RUN_ID}`
const NOW = 1_800_000_000_000
const HASH = 'a'.repeat(64)
const ATTACHMENT_ID = `sha256:${HASH}`

function makeArtifact(overrides = {}) {
  return {
    id: 'art-0123456789abcdef0123456789abcdef',
    name: 'brief.md',
    format: 'markdown',
    sha256: HASH,
    bytes: 512,
    attachmentId: ATTACHMENT_ID,
    stageId: 'brief',
    attemptId: 'attempt-1',
    acceptedAt: NOW + 5,
    ...overrides,
  }
}

function makeStages() {
  const stages = structuredClone(PLAN_TEMPLATE.stages)

  stages[0].gates = [
    ...stages[0].gates,
    {
      id: 'command-check',
      type: 'command',
      required: true,
      argv: ['node', '--version'],
      timeoutMs: 1000,
      maxOutputBytes: 1024,
    },
  ]

  return stages
}

function makeGateResults() {
  return [
    {
      gateId: 'brief-artifact',
      type: 'artifact',
      status: 'pass',
      reasons: [],
      evidence: [{ kind: 'artifact', detail: 'nonEmpty pass; 512 bytes' }],
      evaluatedAt: NOW + 5,
    },
    {
      gateId: 'command-check',
      type: 'command',
      status: 'fail',
      reasons: ['exit code 1'],
      evidence: [{ kind: 'command', detail: 'argv=["node","--version"] exitCode=1' }],
      evaluatedAt: NOW + 5,
    },
  ]
}

function makeFailedAttempt(overrides = {}) {
  return {
    id: 'attempt-1',
    stageId: 'brief',
    number: 1,
    fencingToken: 1,
    state: 'failed',
    inputRefs: [],
    feedback: null,
    notBefore: NOW + 1,
    createdAt: NOW + 1,
    startedAt: NOW + 2,
    deadlineAt: NOW + 600_002,
    finishedAt: NOW + 5,
    result: null,
    gateResults: makeGateResults(),
    failure: { code: 'gate-failed', message: 'Command gate failed.' },
    ...overrides,
  }
}

function makePassedAttempt(overrides = {}) {
  return {
    id: 'attempt-2',
    stageId: 'brief',
    number: 2,
    fencingToken: 2,
    state: 'passed',
    inputRefs: [],
    feedback: 'Retry with the missing section.',
    notBefore: NOW + 2,
    createdAt: NOW + 1,
    startedAt: NOW + 2,
    deadlineAt: NOW + 600_002,
    finishedAt: NOW + 5,
    result: {
      attemptId: 'attempt-2',
      producerStatus: 'completed',
      summary: 'Brief produced.',
      outputs: [makeArtifact()],
      acceptedAt: NOW + 5,
    },
    gateResults: makeGateResults(),
    failure: null,
    ...overrides,
  }
}

function makeEvents() {
  const base = { runId: RUN_ID, at: NOW }
  const artifactId = 'art-0123456789abcdef0123456789abcdef'

  return [
    { ...base, seq: 1, type: 'run.created' },
    {
      ...base,
      seq: 2,
      type: 'run.started',
      rootSessionId: 'root-session-1',
      stageId: 'brief',
      attemptId: 'attempt-1',
    },
    { ...base, seq: 3, type: 'run.recovered', stageId: 'brief', attemptId: 'attempt-1' },
    { ...base, seq: 4, type: 'run.blocked', code: 'root-unavailable', message: 'Root unavailable.' },
    { ...base, seq: 5, type: 'run.completed', artifactId },
    { ...base, seq: 6, type: 'run.cancelled' },
    { ...base, seq: 7, type: 'attempt.queued', stageId: 'brief', attemptId: 'attempt-1' },
    { ...base, seq: 8, type: 'attempt.started', stageId: 'brief', attemptId: 'attempt-1' },
    { ...base, seq: 9, type: 'attempt.passed', stageId: 'brief', attemptId: 'attempt-1' },
    {
      ...base,
      seq: 10,
      type: 'attempt.failed',
      stageId: 'brief',
      attemptId: 'attempt-1',
      code: 'gate-failed',
      message: 'bad',
    },
    {
      ...base,
      seq: 11,
      type: 'attempt.blocked',
      stageId: 'brief',
      attemptId: 'attempt-1',
      code: 'producer-blocked',
      message: 'stuck',
    },
    { ...base, seq: 12, type: 'attempt.cancelled', stageId: 'brief', attemptId: 'attempt-1' },
    {
      ...base,
      seq: 13,
      type: 'gate.evaluated',
      stageId: 'brief',
      attemptId: 'attempt-1',
      gateId: 'brief-artifact',
      status: 'pass',
    },
    {
      ...base,
      seq: 14,
      type: 'artifact.accepted',
      stageId: 'brief',
      attemptId: 'attempt-1',
      artifactId,
      name: 'brief.md',
      sha256: HASH,
      bytes: 512,
    },
  ]
}

// Shape-coverage fixture: every schema branch appears at once. State-machine
// invariants (matching event sequences, attempt states) are enforced by the
// engine transitions and are deliberately not part of the boundary schema.
function makeRichRecord(overrides = {}) {
  return {
    workspaceId: WORKSPACE_ID,
    workspacePath: '/workspace/demo',
    id: RUN_ID,
    number: 1,
    workItemId: 'work-item-1',
    prompt: 'Write a brief.',
    templateId: 'plan',
    templateVersion: 2,
    approvalMode: 'auto',
    session: { mode: 'new', mainSessionId: 'root-session-1' },
    stages: makeStages(),
    roles: PLAN_TEMPLATE.roles,
    completion: PLAN_TEMPLATE.completion,
    createdAt: NOW,
    state: 'running',
    revision: 3,
    startedAt: NOW + 1,
    finishedAt: null,
    activeStageId: 'brief',
    activeAttemptId: 'attempt-2',
    attempts: [makeFailedAttempt(), makePassedAttempt()],
    artifacts: [makeArtifact()],
    events: makeEvents(),
    blocked: null,
    lease: { owner: 'owner-1', epoch: 1 },
    nextFencingToken: 3,
    ...overrides,
  }
}

function makeFakeTable(initialEntries = [], options = {}) {
  const records = new Map(initialEntries)
  const rawFiles = new Map()
  const calls = []
  let puts = 0
  let updates = 0

  for (const [key, record] of records) {
    rawFiles.set(key, JSON.stringify({ version: 1, record }))
  }

  for (const [key, raw] of Object.entries(options.rawFiles ?? {})) {
    rawFiles.set(key, raw)
  }

  const table = {
    get(key) {
      calls.push(['get', key])

      return records.get(key)
    },
    entries() {
      calls.push(['entries'])

      return records.entries()
    },
    async put(key, value) {
      calls.push(['put', key, value])
      puts += 1
      records.set(key, value)
      rawFiles.set(key, JSON.stringify({ version: 1, record: value }))
    },
    async update(key, fn) {
      calls.push(['update', key])
      updates += 1
      const current = records.get(key)

      if (current === undefined) {
        const error = new Error(`missing key "${key}"`)
        error.name = 'DomainError'
        error.code = 'missing-key'
        throw error
      }

      const next = fn(current)
      records.set(key, next)
      rawFiles.set(key, JSON.stringify({ version: 1, record: next }))

      return next
    },
  }

  return {
    table,
    records,
    rawFiles,
    calls,
    putCount: () => puts,
    updateCount: () => updates,
  }
}

test('software_factory domain is v2 per-record with runs and connection tables', () => {
  assert.equal(SOFTWARE_FACTORY_DOMAIN_NAME, 'software_factory')
  assert.equal(SOFTWARE_FACTORY_DOMAIN_VERSION, 2)
  assert.equal(SOFTWARE_FACTORY_RUNS_TABLE, 'runs')
  assert.equal(SOFTWARE_FACTORY_DOMAIN_SPEC.name, 'software_factory')
  assert.equal(SOFTWARE_FACTORY_DOMAIN_SPEC.version, 2)
  assert.deepEqual(SOFTWARE_FACTORY_DOMAIN_SPEC.compatibleVersions, [1])
  assert.equal(SOFTWARE_FACTORY_DOMAIN_SPEC.layout, 'per-record')
  assert.deepEqual(Object.keys(SOFTWARE_FACTORY_DOMAIN_SPEC.tables), ['runs', 'github_connections'])
  assert.equal(SOFTWARE_FACTORY_DOMAIN_SPEC.tables.runs.valueSchema, runRecordSchema)
  assert.equal(Object.hasOwn(SOFTWARE_FACTORY_DOMAIN_SPEC, 'invalidRecords'), false)
  assert.equal(Object.hasOwn(SOFTWARE_FACTORY_DOMAIN_SPEC, 'global'), false)
  assert.equal(RUN_RECORD_SCHEMA_ALIGNED, true)
})

test('connection records round-trip and legacy issue snapshots stay readable', () => {
  const link = {
    workspaceId: WORKSPACE_ID,
    repository: {
      id: 42,
      owner: 'acme',
      repo: 'demo',
      fullName: 'acme/demo',
      htmlUrl: 'https://github.com/acme/demo',
      defaultBranch: 'main',
      private: true,
    },
    remote: { name: 'origin', url: 'https://github.com/acme/demo.git' },
    createdAt: NOW,
    updatedAt: NOW + 1,
  }

  assert.deepEqual(githubConnectionSchema.parse(link), link)
  assert.equal(JSON.stringify(link).includes('token'), false)

  const legacy = makeRichRecord({
    github: {
      issue: {
        reference: 'acme/demo#7',
        repository: 'acme/demo',
        number: 7,
        title: 'Old issue',
        body: 'Old body',
        url: 'https://github.com/acme/demo/issues/7',
        state: 'OPEN',
        fetchedAt: NOW,
      },
    },
  })

  const parsed = runRecordSchema.parse(legacy)

  assert.equal(parsed.github.issue.number, 7)
})

test('run keys compose workspace and run ids and reject unsafe components', () => {
  assert.equal(runsKey('ws-1', 'run-abc'), 'ws-1_run-abc')
  assert.equal(isSafeRunsKey('ws-1_run-abc'), true)
  assert.equal(isSafeRunsKey('bad/key'), false)
  assert.equal(RUNS_KEY_PATTERN.test('ws-1_run-abc'), true)

  const bad = [
    ['ws/1', 'run-1'],
    ['ws 1', 'run-1'],
    ['ws.1', 'run-1'],
    ['', 'run-1'],
    ['ws-1', ''],
    ['ws-1', 'run/1'],
    ['ws-1', 'run:1'],
  ]

  for (const [workspaceId, runId] of bad) {
    assert.throws(
      () => runsKey(workspaceId, runId),
      error => {
        assert.ok(error instanceof InvalidRunKeyError)
        assert.equal(error.code, 'invalid-run-key')
        assert.equal(error.key, `${workspaceId}_${runId}`)

        return true
      },
    )
  }
})

test('openSoftwareFactoryDomain opens the declared spec and returns its handle', async () => {
  const opened = []
  const handle = { name: 'software_factory' }

  const ctx = {
    storageDomain: {
      async open(spec) {
        opened.push(spec)

        return handle
      },
    },
  }

  const domain = await openSoftwareFactoryDomain(ctx)

  assert.equal(domain, handle)
  assert.equal(opened.length, 1)
  assert.equal(opened[0], SOFTWARE_FACTORY_DOMAIN_SPEC)
})

test('runRecordSchema round-trips newRunRecord and a shape-coverage fixture unchanged', () => {
  const created = newRunRecord(
    {
      workspaceId: WORKSPACE_ID,
      workspacePath: '/workspace/demo',
      number: 1,
      workItemId: 'work-item-1',
      prompt: 'Write a brief.',
    },
    PLAN_TEMPLATE,
    { runId: RUN_ID, owner: 'owner-1' },
    NOW,
  )

  const parsedCreated = runRecordSchema.parse(created)

  assert.deepEqual(parsedCreated, created)
  assert.deepEqual(runRecordSchema.parse(JSON.parse(JSON.stringify(created))), created)

  const rich = makeRichRecord()
  const parsedRich = runRecordSchema.parse(rich)

  assert.deepEqual(parsedRich, rich)
  assert.deepEqual(runRecordSchema.parse(JSON.parse(JSON.stringify(rich))), rich)
  assert.equal(rich.events.length, 14)
  assert.equal(new Set(rich.events.map(event => event.type)).size, 14)
})

test('runRecordSchema accepts the complete v3 worktree binding including targetBranch', () => {
  const created = newRunRecord(
    {
      workspaceId: WORKSPACE_ID,
      workspacePath: '/workspace/demo',
      number: 1,
      workItemId: 'work-item-1',
      prompt: 'Implement the calculator.',
    },
    LIGHT_TEMPLATE,
    { runId: RUN_ID, owner: 'owner-1' },
    NOW,
    {
      worktree: {
        path: '/workspace/demo/.agents/worktrees/run-1',
        workspaceRoot: '/workspace/demo',
        branch: 'factory/run-1',
        baseCommit: 'b'.repeat(40),
        repositoryRoot: '/workspace/demo',
        targetBranch: 'main',
      },
      verification: [],
    },
  )

  assert.deepEqual(runRecordSchema.parse(created), created)
  assert.equal(
    runRecordSchema.parse(JSON.parse(JSON.stringify(created))).worktree.targetBranch,
    'main',
  )

  const detached = structuredClone(created)
  detached.worktree.targetBranch = null
  assert.equal(runRecordSchema.parse(detached).worktree.targetBranch, null)

  const extra = structuredClone(created)
  extra.worktree.extra = true
  assert.equal(runRecordSchema.safeParse(extra).success, false, 'the binding stays strict')

  const badType = structuredClone(created)
  badType.worktree.targetBranch = 7
  assert.equal(runRecordSchema.safeParse(badType).success, false)
})

test('runRecordSchema rejects missing, mistyped, unknown, and bad literal values', () => {
  const cases = [
    ['missing workspaceId', record => { delete record.workspaceId }],
    ['missing prompt', record => { delete record.prompt }],
    ['unknown top-level field', record => { record.extra = true }],
    ['unknown session field', record => { record.session.extra = true }],
    ['bad state', record => { record.state = 'paused' }],
    ['bad templateId', record => { record.templateId = 'mega' }],
    ['bad templateVersion', record => { record.templateVersion = 1 }],
    ['bad approvalMode', record => { record.approvalMode = 'manual' }],
    ['bad session mode', record => { record.session.mode = 'existing' }],
    ['bad attempt state', record => { record.attempts[0].state = 'done' }],
    ['bad failure code', record => { record.attempts[0].failure.code = 'mystery' }],
    ['missing accepted result outputs', record => { delete record.attempts[1].result.outputs }],
    ['bad producerStatus', record => { record.attempts[1].result.producerStatus = 'blocked' }],
    ['bad gate evidence kind', record => { record.attempts[0].gateResults[0].evidence[0].kind = 'shell' }],
    ['bad artifact format', record => { record.artifacts[0].format = 'html' }],
    ['bad stage kind', record => { record.stages[0].kind = 'review' }],
    ['missing artifact gate checks', record => { delete record.stages[0].gates[0].checks }],
    ['bad blocked code', record => { record.blocked = { code: 'mystery', message: 'x' } }],
    ['bad lease epoch', record => { record.lease.epoch = 'one' }],
    ['bad event type', record => { record.events[0].type = 'run.unknown' }],
    ['missing event field', record => { delete record.events[4].artifactId }],
    ['unknown event field', record => { record.events[1].extra = true }],
    ['bad event status', record => { record.events[12].status = 'maybe' }],
    ['extra attempt field', record => { record.attempts[0].extra = true }],
    ['bad stageActivityAt', record => { record.attempts[0].stageActivityAt = 'later' }],
    ['extra stage field', record => { record.stages[0].extra = true }],
  ]

  for (const [label, mutate] of cases) {
    const record = makeRichRecord()

    mutate(record)

    const result = runRecordSchema.safeParse(record)

    assert.equal(result.success, false, label)
  }
})

test('runRecordSchema accepts StageAttempt stageActivityAt and legacy records without it', () => {
  const legacy = makeRichRecord()

  assert.equal(Object.hasOwn(legacy.attempts[0], 'stageActivityAt'), false)
  assert.equal(runRecordSchema.safeParse(legacy).success, true, 'legacy records omit stageActivityAt')

  const active = makeRichRecord()

  active.attempts[0].stageActivityAt = NOW + 42

  const parsedActive = runRecordSchema.parse(active)

  assert.equal(parsedActive.attempts[0].stageActivityAt, NOW + 42)

  const cleared = makeRichRecord()

  cleared.attempts[0].stageActivityAt = null
  assert.equal(runRecordSchema.safeParse(cleared).success, true, 'null means no observed activity')
})

test('loadAll returns every present record parsed and in table order', async () => {
  const first = makeRichRecord()

  const second = makeRichRecord({
    id: 'run-22222222-2222-4222-8222-222222222222',
    workspaceId: 'ws-2',
    number: 2,
    prompt: 'Second run.',
  })

  const harness = makeFakeTable([
    [runsKey(first.workspaceId, first.id), first],
    [runsKey(second.workspaceId, second.id), second],
  ])

  const adapter = createRecordsAdapter(harness.table)
  const all = await adapter.loadAll()

  assert.deepEqual(all, [first, second])
  assert.deepEqual(harness.calls, [['entries']])
  assert.equal(harness.putCount(), 0)
  assert.equal(harness.updateCount(), 0)
})

test('loadAll rejects an invalid stored record instead of silently dropping it', async () => {
  const invalid = makeRichRecord()

  delete invalid.revision

  const harness = makeFakeTable([[RUN_KEY, invalid]])
  const adapter = createRecordsAdapter(harness.table)

  await assert.rejects(
    () => adapter.loadAll(),
    error => {
      assert.ok(error instanceof z.ZodError)
      assert.ok(error.issues.length > 0)

      return true
    },
  )
})

test('create parses the record before any table call and never writes an invalid record', async () => {
  const harness = makeFakeTable()
  const adapter = createRecordsAdapter(harness.table)
  const invalid = makeRichRecord({ state: 'paused' })

  await assert.rejects(
    () => adapter.create(invalid),
    error => {
      assert.ok(error instanceof z.ZodError)

      return true
    },
  )
  assert.deepEqual(harness.calls, [])
  assert.equal(harness.putCount(), 0)
  assert.equal(harness.records.size, 0)
})

test('create writes one record under the composite key and rejects an existing key', async () => {
  const harness = makeFakeTable()
  const adapter = createRecordsAdapter(harness.table)
  const record = makeRichRecord()

  await adapter.create(record)

  assert.deepEqual(harness.calls, [['get', RUN_KEY], ['put', RUN_KEY, record]])
  assert.equal(harness.putCount(), 1)
  assert.deepEqual(harness.records.get(RUN_KEY), record)

  await assert.rejects(
    () => adapter.create(record),
    error => {
      assert.ok(error instanceof RunRecordExistsError)
      assert.equal(error.code, 'run-already-exists')
      assert.equal(error.key, RUN_KEY)

      return true
    },
  )
  assert.equal(harness.putCount(), 1)
  assert.deepEqual(harness.calls, [
    ['get', RUN_KEY],
    ['put', RUN_KEY, record],
    ['get', RUN_KEY],
  ])
  assert.deepEqual(harness.records.get(RUN_KEY), record)
})

test('create rejects an unsafe key before touching the table', async () => {
  const harness = makeFakeTable()
  const adapter = createRecordsAdapter(harness.table)
  const record = makeRichRecord({ workspaceId: 'ws/1' })

  await assert.rejects(
    () => adapter.create(record),
    error => {
      assert.ok(error instanceof InvalidRunKeyError)
      assert.equal(error.code, 'invalid-run-key')

      return true
    },
  )
  assert.deepEqual(harness.calls, [])
  assert.equal(harness.records.size, 0)
})

test('update performs one CAS table.update and never calls put', async () => {
  const current = makeRichRecord()
  const next = makeRichRecord({ revision: 4, state: 'completed', finishedAt: NOW + 20 })
  const harness = makeFakeTable([[RUN_KEY, current]])
  const adapter = createRecordsAdapter(harness.table)

  await adapter.update(current, next)

  assert.deepEqual(harness.calls, [['update', RUN_KEY]])
  assert.equal(harness.putCount(), 0)
  assert.equal(harness.updateCount(), 1)
  assert.deepEqual(harness.records.get(RUN_KEY), next)
})

test('update rejects a stale revision and leaves the stored record unchanged', async () => {
  const stored = makeRichRecord({ revision: 4 })
  const current = makeRichRecord({ revision: 3 })
  const next = makeRichRecord({ revision: 4 })
  const harness = makeFakeTable([[RUN_KEY, stored]])
  const adapter = createRecordsAdapter(harness.table)

  await assert.rejects(
    () => adapter.update(current, next),
    error => {
      assert.ok(error instanceof StaleRunRecordError)
      assert.equal(error.code, 'stale-revision')
      assert.equal(error.key, RUN_KEY)
      assert.equal(error.expectedRevision, 3)
      assert.equal(error.storedRevision, 4)

      return true
    },
  )
  assert.deepEqual(harness.records.get(RUN_KEY), stored)
  assert.deepEqual(harness.calls, [['update', RUN_KEY]])
  assert.equal(harness.putCount(), 0)
  assert.equal(harness.updateCount(), 1)
})

test('update validates records and identity before any table call', async () => {
  const current = makeRichRecord()
  const harness = makeFakeTable([[RUN_KEY, current]])
  const adapter = createRecordsAdapter(harness.table)
  const invalid = makeRichRecord({ revision: 4, state: 'paused' })

  await assert.rejects(
    () => adapter.update(current, invalid),
    error => {
      assert.ok(error instanceof z.ZodError)

      return true
    },
  )
  assert.deepEqual(harness.calls, [])

  const other = makeRichRecord({
    id: 'run-33333333-3333-4333-8333-333333333333',
    revision: 4,
  })

  await assert.rejects(
    () => adapter.update(current, other),
    error => {
      assert.ok(error instanceof RunRecordIdentityError)
      assert.equal(error.code, 'run-identity-mismatch')

      return true
    },
  )
  assert.deepEqual(harness.calls, [])
})

test('update rejects an unsafe key before touching the table', async () => {
  const current = makeRichRecord({ workspaceId: 'ws/1' })
  const next = makeRichRecord({ workspaceId: 'ws/1', revision: 4 })
  const harness = makeFakeTable()
  const adapter = createRecordsAdapter(harness.table)

  await assert.rejects(
    () => adapter.update(current, next),
    error => {
      assert.ok(error instanceof InvalidRunKeyError)

      return true
    },
  )
  assert.deepEqual(harness.calls, [])
})

test('update never creates a missing record (create-only table semantics)', async () => {
  const current = makeRichRecord()
  const next = makeRichRecord({ revision: 4 })
  const harness = makeFakeTable()
  const adapter = createRecordsAdapter(harness.table)

  await assert.rejects(
    () => adapter.update(current, next),
    error => {
      assert.equal(error.name, 'DomainError')
      assert.equal(error.code, 'missing-key')

      return true
    },
  )
  assert.deepEqual(harness.calls, [['update', RUN_KEY]])
  assert.equal(harness.putCount(), 0)
  assert.equal(harness.records.size, 0)
})

test('accepted M1 limit: malformed and foreign-version documents are absent while raw files remain', async () => {
  const valid = makeRichRecord()
  const foreignKey = `${WORKSPACE_ID}_run-foreign`
  const malformedKey = `${WORKSPACE_ID}_run-malformed`
  const rawForeign = JSON.stringify({ version: 2, record: makeRichRecord({ id: 'run-foreign' }) })
  const rawMalformed = '{ this is not valid json'

  const harness = makeFakeTable([[RUN_KEY, valid]], {
    rawFiles: {
      [foreignKey]: rawForeign,
      [malformedKey]: rawMalformed,
    },
  })

  const adapter = createRecordsAdapter(harness.table)

  // storage-json's per-record layout reads malformed JSON and unaccepted-version
  // documents as absent records: open succeeds and the files stay untouched
  // (S2). The adapter has no separate integrity layer in M1.
  const all = await adapter.loadAll()

  assert.deepEqual(all, [valid])
  assert.equal(harness.rawFiles.get(foreignKey), rawForeign)
  assert.equal(harness.rawFiles.get(malformedKey), rawMalformed)
  assert.deepEqual(harness.calls, [['entries']])

  // The absent record is therefore create-able; a later put replaces the file.
  const replacement = makeRichRecord({ id: 'run-foreign' })

  await adapter.create(replacement)
  assert.deepEqual(harness.records.get(foreignKey), replacement)
  assert.deepEqual(JSON.parse(harness.rawFiles.get(foreignKey)), { version: 1, record: replacement })
  assert.equal(harness.rawFiles.get(malformedKey), rawMalformed)
})

test('concurrent creates for one key write at most once', async () => {
  const harness = makeFakeTable()
  const originalPut = harness.table.put

  harness.table.put = async (key, value) => {
    await new Promise(resolve => setTimeout(resolve, 5))
    await originalPut(key, value)
  }

  const adapter = createRecordsAdapter(harness.table)
  const record = makeRichRecord()
  const results = await Promise.allSettled([adapter.create(record), adapter.create(record)])

  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(
    results.filter(result => result.status === 'rejected' && result.reason instanceof RunRecordExistsError).length,
    1,
  )
  assert.equal(harness.records.size, 1)
})
