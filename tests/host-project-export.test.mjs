import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { newRunRecord } from '../src/factory/execution/index.ts'
import { FULL_TEMPLATE, PLAN_TEMPLATE } from '../src/factory/workflow/index.ts'
import {
  buildProjectRecord,
  buildRunManifest,
  parseProjectRecordJson,
  projectRecordSchema,
  serializeFactoryJson,
} from '../src/factory/project-record/index.ts'
import { createNodeProjectFiles, createProjectExporter } from '../src/host/project-export.ts'
import { createExportingRecordsAdapter } from '../src/host/records.ts'

const encoder = new TextEncoder()
const PLUGIN_VERSION = '0.2.0'
const FIXED_UUID = '0f4c0c1e-8b2a-4c44-9f4e-2c1d3b4a5e6f'
const FIXED_PROJECT_ID = `prj_${FIXED_UUID}`
const FIXED_NOW = new Date('2026-12-28T08:00:00.000Z')

const STAGE_OF = {
  'brief.md': 'brief',
  'requirements.md': 'requirement',
  'design.md': 'design',
}

const CONTENTS = {
  'brief.md': `# Brief\n\n${'B'.repeat(500)}\n`,
  'requirements.md': `# Requirements\n\n${'R'.repeat(500)}\n`,
  'design.md': `# Design\n\n${'D'.repeat(500)}\n`,
}

function sha256(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex')
}

function attemptFor(stage, index, artifact) {
  return {
    id: `att-${index + 1}`,
    stageId: stage.id,
    number: 1,
    fencingToken: index + 1,
    state: artifact === undefined ? 'queued' : 'passed',
    inputRefs: [],
    feedback: null,
    notBefore: 1_000_000,
    createdAt: 1_000_000,
    startedAt: artifact === undefined ? null : 1_000_000,
    deadlineAt: null,
    finishedAt: artifact === undefined ? null : 1_002_000,
    result:
      artifact === undefined
        ? null
        : {
            attemptId: `att-${index + 1}`,
            producerStatus: 'completed',
            summary: 'SECRET RESULT SUMMARY',
            outputs: [artifact],
            acceptedAt: artifact.acceptedAt,
          },
    gateResults:
      artifact === undefined
        ? []
        : [
            {
              gateId: `${stage.id}.output`,
              type: 'artifact',
              status: 'pass',
              reasons: ['SECRET GATE REASON'],
              evidence: [{ kind: 'artifact', detail: 'SECRET GATE EVIDENCE' }],
              evaluatedAt: 1_002_000,
            },
          ],
    failure: null,
  }
}

/** Synthetic run record whose accepted artifacts use `names` from `contents`. */
function makeRecord(options = {}) {
  const runId = options.runId ?? 'run-1'
  const workspaceId = options.workspaceId ?? 'ws-1'
  const names = options.names ?? Object.keys(CONTENTS)
  const contents = options.contents ?? CONTENTS
  const state = options.state ?? 'completed'
  const revision = options.revision ?? 10

  const artifacts = names.map((name, index) => {
    const text = contents[name] ?? `# ${name}\n\n${'X'.repeat(200)}\n`

    return {
      id: `art-${index + 1}`,
      name,
      format: 'markdown',
      sha256: sha256(text),
      bytes: encoder.encode(text).byteLength,
      attachmentId: `sha256:${sha256(text)}`,
      stageId: STAGE_OF[name] ?? 'brief',
      attemptId: `att-${index + 1}`,
      acceptedAt: 1_001_000 + index,
    }
  })

  const base = newRunRecord(
    {
      workspaceId,
      workspacePath: '/records/workspace/path/must/not/be/used',
      number: 1,
      workItemId: 'work-item-1',
      prompt: 'SECRET PROMPT BODY',
    },
    PLAN_TEMPLATE,
    { runId, owner: 'owner-1' },
    1_000_000,
  )

  const artifactByStage = new Map(artifacts.map(artifact => [artifact.stageId, artifact]))

  return {
    ...base,
    state,
    revision,
    finishedAt: state === 'running' || state === 'queued' ? null : 1_003_000,
    artifacts,
    attempts: PLAN_TEMPLATE.stages.map((stage, index) => attemptFor(stage, index, artifactByStage.get(stage.id))),
  }
}

/** Fake artifact port backed by the exact bytes of `contents`. */
function artifactsPort(contents = CONTENTS, options = {}) {
  const blobs = new Map()
  const calls = []

  for (const text of Object.values(contents)) {
    const bytes = encoder.encode(text)

    blobs.set(`sha256:${sha256(text)}`, bytes)
  }

  return {
    calls,
    blobs,
    async put() {
      throw new Error('the exporter must never store artifacts')
    },
    async get(ref) {
      calls.push(ref.name)

      if (options.getError !== undefined) throw options.getError

      const bytes = blobs.get(ref.attachmentId)

      if (bytes === undefined) {
        const error = new Error(`missing blob ${ref.name}`)

        error.code = 'ATTACHMENT_NOT_FOUND'

        throw error
      }

      const copy = bytes.slice()

      if (options.mutateBytes !== undefined) {
        const mutated = options.mutateBytes(copy, ref)

        if (mutated !== undefined) return mutated
      }

      return copy
    },
  }
}

function workspacesPort(paths) {
  return {
    async resolve(workspaceId) {
      const path = paths.get(workspaceId)

      return path === undefined ? null : { path }
    },
  }
}

/** Record filesystem writes while delegating to the real Node adapter. */
function recordingFiles(base = createNodeProjectFiles()) {
  const writes = []
  const exclusive = []

  return {
    writes,
    exclusive,
    read: path => base.read(path),
    realpath: path => base.realpath(path),
    async writeAtomic(path, bytes) {
      writes.push(path)
      await base.writeAtomic(path, bytes)
    },
    async writeExclusive(path, bytes) {
      exclusive.push(path)
      writes.push(path)

      return base.writeExclusive(path, bytes)
    },
  }
}

async function makeWorkspace(t) {
  const directory = await mkdtemp(join(tmpdir(), 'factory-export-'))

  t.after(() => rm(directory, { recursive: true, force: true }))

  return directory
}

function makeExporter(options) {
  const diagnostics = []

  const exporter = createProjectExporter({
    workspaces: options.workspaces ?? workspacesPort(new Map([['ws-1', options.workspace]])),
    artifacts: options.artifacts ?? artifactsPort(),
    files: options.files ?? createNodeProjectFiles(),
    pluginVersion: options.pluginVersion ?? PLUGIN_VERSION,
    newUuid: options.newUuid ?? (() => FIXED_UUID),
    now: options.now ?? (() => FIXED_NOW),
    onDiagnostic: diagnostic => diagnostics.push(diagnostic),
  })

  return { exporter, diagnostics }
}

const artifactPathFor = (workspace, runId, name) =>
  join(workspace, '.factory', 'runs', runId, 'artifacts', name)

test('first export writes the identity, accepted artifacts, and manifest with exact bytes', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()
  const artifacts = artifactsPort()
  const record = makeRecord()
  const { exporter, diagnostics } = makeExporter({ workspace, files, artifacts })

  await exporter.exportRun(record)

  assert.deepEqual(diagnostics, [])

  const projectPath = join(workspace, '.factory', 'project.json')
  const projectText = await readFile(projectPath, 'utf8')

  const expectedProject = buildProjectRecord({
    factoryProjectId: FIXED_PROJECT_ID,
    pluginVersion: PLUGIN_VERSION,
    now: FIXED_NOW,
  })

  assert.equal(projectText, serializeFactoryJson(expectedProject))
  assert.deepEqual(parseProjectRecordJson(projectText), expectedProject)
  assert.deepEqual(projectRecordSchema.parse(JSON.parse(projectText)), expectedProject)

  const manifestPath = join(workspace, '.factory', 'runs', 'run-1', 'manifest.json')
  const manifestText = await readFile(manifestPath, 'utf8')

  const expectedManifest = buildRunManifest(record, {
    factoryProjectId: FIXED_PROJECT_ID,
    pluginVersion: PLUGIN_VERSION,
  })

  assert.equal(manifestText, serializeFactoryJson(expectedManifest))
  assert.deepEqual(JSON.parse(manifestText), expectedManifest)
  assert.equal(expectedManifest.run.revision, record.revision)
  assert.equal(expectedManifest.run.state, record.state)
  assert.deepEqual(expectedManifest.artifacts.map(entry => entry.name), [
    'brief.md',
    'requirements.md',
    'design.md',
  ])

  for (const ref of record.artifacts) {
    const text = await readFile(artifactPathFor(workspace, 'run-1', ref.name), 'utf8')

    assert.equal(text, CONTENTS[ref.name])
    assert.equal(encoder.encode(text).byteLength, ref.bytes)
    assert.equal(sha256(text), ref.sha256)
  }

  // Write order: identity first, then accepted bodies, manifest last.
  assert.equal(files.writes[0], projectPath)
  assert.equal(files.writes[files.writes.length - 1], manifestPath)
  assert.equal(
    files.writes.filter(path => path === manifestPath).length,
    1,
  )
  assert.equal(
    files.writes.filter(path => path.includes(`${sep}artifacts${sep}`)).length,
    record.artifacts.length,
  )
  assert.deepEqual((await readdir(join(workspace, '.factory', 'runs', 'run-1'))).sort(), [
    'artifacts',
    'manifest.json',
  ])

  // No credentials, prompt, evidence, attachment id, or host path leak.
  for (const forbidden of [
    'SECRET PROMPT BODY',
    'SECRET RESULT SUMMARY',
    'SECRET GATE REASON',
    'SECRET GATE EVIDENCE',
    '/records/workspace/path',
    workspace,
    'attachmentId',
    'sha256:',
  ]) {
    assert.ok(!manifestText.includes(forbidden), `manifest must not contain ${forbidden}`)
  }
})

test('a stopped run with no accepted artifacts gets an empty manifest and no artifacts directory', async t => {
  const workspace = await makeWorkspace(t)
  const record = makeRecord({ names: [], state: 'blocked' })
  const { exporter, diagnostics } = makeExporter({ workspace, artifacts: artifactsPort() })

  await exporter.exportRun(record)

  assert.deepEqual(diagnostics, [])
  const manifest = JSON.parse(await readFile(join(workspace, '.factory', 'runs', 'run-1', 'manifest.json'), 'utf8'))

  assert.equal(manifest.run.state, 'blocked')
  assert.deepEqual(manifest.artifacts, [])
  assert.equal(existsSync(join(workspace, '.factory', 'runs', 'run-1', 'artifacts')), false)
})

test('a second export is a byte-identical no-op and an advanced revision rewrites only the manifest', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()
  const record = makeRecord()
  const { exporter, diagnostics } = makeExporter({ workspace, files })
  const manifestPath = join(workspace, '.factory', 'runs', 'run-1', 'manifest.json')

  await exporter.exportRun(record)
  assert.equal(existsSync(manifestPath), true)

  const firstManifest = await readFile(manifestPath, 'utf8')

  files.writes.length = 0
  files.exclusive.length = 0

  await exporter.exportRun(record)

  assert.deepEqual(files.writes, [], 'an identical re-export writes nothing')
  assert.equal(existsSync(manifestPath), true)
  assert.equal(await readFile(manifestPath, 'utf8'), firstManifest)
  assert.equal(files.exclusive.length, 0, 'the identity is never written twice')

  const advanced = { ...record, revision: record.revision + 1, finishedAt: 1_004_000 }

  await exporter.exportRun(advanced)

  assert.deepEqual(files.writes, [manifestPath], 'the advanced revision rewrites only the manifest')
  const advancedManifest = JSON.parse(await readFile(manifestPath, 'utf8'))

  assert.equal(advancedManifest.run.revision, record.revision + 1)
  assert.equal(advancedManifest.run.finishedAt, '1970-01-01T00:16:44.000Z')
  assert.deepEqual(advancedManifest.artifacts, JSON.parse(firstManifest).artifacts)
  assert.deepEqual(diagnostics, [])
})

test('a stale snapshot scheduled after a newer revision never overwrites the manifest', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()
  const record = makeRecord({ revision: 10 })
  const { exporter, diagnostics } = makeExporter({ workspace, files })
  const manifestPath = join(workspace, '.factory', 'runs', 'run-1', 'manifest.json')

  const newer = exporter.exportRun({ ...record, revision: 11 })
  const stale = exporter.exportRun({ ...record, revision: 9 })

  await Promise.all([newer, stale])

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))

  assert.equal(manifest.run.revision, 11)
  assert.deepEqual(diagnostics, [])
})

test('deleted or corrupted artifact copies are restored from DSH without rewriting the manifest', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()
  const record = makeRecord()
  const { exporter, diagnostics } = makeExporter({ workspace, files })
  const manifestPath = join(workspace, '.factory', 'runs', 'run-1', 'manifest.json')

  await exporter.exportRun(record)
  const manifestText = await readFile(manifestPath, 'utf8')

  // Delete one exported artifact.
  const briefPath = artifactPathFor(workspace, 'run-1', 'brief.md')

  await rm(briefPath)
  files.writes.length = 0

  await exporter.exportRun(record)

  assert.deepEqual(files.writes, [briefPath])
  assert.equal(await readFile(briefPath, 'utf8'), CONTENTS['brief.md'])
  assert.equal(await readFile(manifestPath, 'utf8'), manifestText)

  // Corrupt another one.
  const designPath = artifactPathFor(workspace, 'run-1', 'design.md')

  await writeFile(designPath, 'corrupted bytes')
  files.writes.length = 0

  await exporter.exportRun(record)

  assert.deepEqual(files.writes, [designPath])
  assert.equal(await readFile(designPath, 'utf8'), CONTENTS['design.md'])
  assert.equal(await readFile(manifestPath, 'utf8'), manifestText)

  // Delete the whole run directory.
  await rm(join(workspace, '.factory', 'runs', 'run-1'), { recursive: true, force: true })
  files.writes.length = 0

  await exporter.exportRun(record)

  assert.equal(files.writes[files.writes.length - 1], manifestPath)
  assert.equal(await readFile(manifestPath, 'utf8'), manifestText)
  assert.equal(await readFile(artifactPathFor(workspace, 'run-1', 'requirements.md'), 'utf8'), CONTENTS['requirements.md'])
  assert.deepEqual(diagnostics, [])
})

test('an invalid existing project.json is left untouched and export aborts with a diagnostic', async t => {
  const valid = buildProjectRecord({
    factoryProjectId: FIXED_PROJECT_ID,
    pluginVersion: PLUGIN_VERSION,
    now: FIXED_NOW,
  })

  const invalidDocuments = [
    '{ not json',
    JSON.stringify({ ...valid, plugin: 'some-foreign-plugin' }),
    JSON.stringify({ ...valid, schemaVersion: 99 }),
    JSON.stringify({ ...valid, factoryProjectId: 'not-a-generated-id' }),
  ]

  for (const document of invalidDocuments) {
    const workspace = await makeWorkspace(t)
    const files = recordingFiles()

    await mkdir(join(workspace, '.factory'), { recursive: true })
    await writeFile(join(workspace, '.factory', 'project.json'), document)

    const record = makeRecord()
    const { exporter, diagnostics } = makeExporter({ workspace, files })

    await exporter.exportRun(record)

    assert.equal(diagnostics.length, 1, document)
    assert.ok(diagnostics[0].message.includes('project.json'))
    assert.ok(diagnostics[0].message.includes('left untouched'))
    assert.equal(diagnostics[0].runId, 'run-1')

    assert.equal(await readFile(join(workspace, '.factory', 'project.json'), 'utf8'), document)
    assert.equal(existsSync(join(workspace, '.factory', 'runs')), false, 'no run files are written')
    assert.deepEqual(files.writes, [])
  }
})

test('concurrent first exports claim exactly one project id', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()
  const contents = { 'brief.md': CONTENTS['brief.md'], 'requirements.md': CONTENTS['requirements.md'] }
  const artifacts = artifactsPort(contents)
  const first = makeRecord({ runId: 'run-a', names: ['brief.md'], contents })
  const second = makeRecord({ runId: 'run-b', names: ['requirements.md'], contents })
  let uuidCalls = 0

  const uuids = [
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
  ]

  const { exporter, diagnostics } = makeExporter({
    workspace,
    files,
    artifacts,
    newUuid: () => {
      const uuid = uuids[Math.min(uuidCalls, uuids.length - 1)]

      uuidCalls += 1

      return uuid
    },
  })

  await Promise.all([exporter.exportRun(first), exporter.exportRun(second)])

  assert.deepEqual(diagnostics, [])
  assert.equal(uuidCalls, 1, 'only one writer mints the identity')
  assert.equal(files.exclusive.length, 1, 'project.json is claimed exactly once')

  const project = parseProjectRecordJson(await readFile(join(workspace, '.factory', 'project.json'), 'utf8'))

  const firstManifest = JSON.parse(
    await readFile(join(workspace, '.factory', 'runs', 'run-a', 'manifest.json'), 'utf8'),
  )

  const secondManifest = JSON.parse(
    await readFile(join(workspace, '.factory', 'runs', 'run-b', 'manifest.json'), 'utf8'),
  )

  assert.equal(project.factoryProjectId, `prj_${uuids[0]}`)
  assert.equal(firstManifest.factoryProjectId, project.factoryProjectId)
  assert.equal(secondManifest.factoryProjectId, project.factoryProjectId)
  assert.equal(await readFile(artifactPathFor(workspace, 'run-a', 'brief.md'), 'utf8'), contents['brief.md'])
  assert.equal(
    await readFile(artifactPathFor(workspace, 'run-b', 'requirements.md'), 'utf8'),
    contents['requirements.md'],
  )
})

test('existing valid identity is adopted by a second run in the same workspace', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()
  let uuidCalls = 0

  const { exporter, diagnostics } = makeExporter({
    workspace,
    files,
    artifacts: artifactsPort({
      'brief.md': CONTENTS['brief.md'],
      'requirements.md': CONTENTS['requirements.md'],
    }),
    newUuid: () => {
      uuidCalls += 1

      return FIXED_UUID
    },
  })

  await exporter.exportRun(makeRecord({ runId: 'run-a', names: ['brief.md'] }))
  await exporter.exportRun(
    makeRecord({
      runId: 'run-b',
      names: ['requirements.md'],
      contents: { 'requirements.md': CONTENTS['requirements.md'] },
    }),
  )

  assert.equal(uuidCalls, 1, 'a second run reuses the existing project id')
  assert.equal((await readdir(join(workspace, '.factory', 'runs'))).length, 2)

  const firstManifest = JSON.parse(
    await readFile(join(workspace, '.factory', 'runs', 'run-a', 'manifest.json'), 'utf8'),
  )

  const secondManifest = JSON.parse(
    await readFile(join(workspace, '.factory', 'runs', 'run-b', 'manifest.json'), 'utf8'),
  )

  assert.equal(firstManifest.factoryProjectId, secondManifest.factoryProjectId)
  assert.deepEqual(diagnostics, [])
})

test('a missing workspace or an artifact-read failure yields a diagnostic and no writes', async t => {
  const workspace = await makeWorkspace(t)

  // Missing workspace: the record's stale workspacePath is never trusted.
  {
    const files = recordingFiles()
    const artifacts = artifactsPort()

    const { exporter, diagnostics } = makeExporter({
      workspace,
      files,
      artifacts,
      workspaces: workspacesPort(new Map()),
    })

    await exporter.exportRun(makeRecord())

    assert.equal(diagnostics.length, 1)
    assert.ok(diagnostics[0].message.includes('Workspace "ws-1" is not available'))
    assert.deepEqual(files.writes, [])
    assert.deepEqual(artifacts.calls, [])
    assert.equal(existsSync(join(workspace, '.factory')), false)
  }

  // Artifact read failure: abort before writing identity or files.
  {
    const files = recordingFiles()
    const artifacts = artifactsPort(CONTENTS, { getError: new Error('blob store offline') })
    const { exporter, diagnostics } = makeExporter({ workspace, files, artifacts })

    await exporter.exportRun(makeRecord())

    assert.equal(diagnostics.length, 1)
    assert.ok(diagnostics[0].message.includes('Artifact "brief.md" could not be read'))
    assert.ok(diagnostics[0].message.includes('blob store offline'))
    assert.deepEqual(files.writes, [])
    assert.equal(existsSync(join(workspace, '.factory')), false)
  }

  // A byte-count mismatch and a digest mismatch are both refused before writing.
  for (const mutate of [
    (bytes, ref) => {
      bytes[0] ^= 0x01
      assert.equal(bytes.byteLength, ref.bytes)
    },
    (bytes, ref) => bytes.subarray(0, Math.max(1, ref.bytes - 1)),
  ]) {
    const files = recordingFiles()
    const artifacts = artifactsPort(CONTENTS, { mutateBytes: mutate })
    const { exporter, diagnostics } = makeExporter({ workspace, files, artifacts })

    await exporter.exportRun(makeRecord())

    assert.equal(diagnostics.length, 1)
    assert.match(diagnostics[0].message, /bytes|digest/)
    assert.deepEqual(files.writes, [])
    assert.equal(existsSync(join(workspace, '.factory')), false)
  }
})

test('artifact paths stay inside the workspace and unsafe names never touch the filesystem', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()
  const { exporter, diagnostics } = makeExporter({ workspace, files })

  await exporter.exportRun(makeRecord())

  for (const path of files.writes) {
    const rel = relative(workspace, path)

    assert.ok(
      rel === join('.factory', 'project.json') || rel.startsWith(join('.factory', 'runs') + sep),
      `write escaped .factory: ${path}`,
    )
  }

  // Traversal in an artifact name or run id aborts before any filesystem write.
  for (const record of [
    makeRecord({ names: ['../escape.md'], contents: { '../escape.md': '# escape\n' } }),
    { ...makeRecord(), id: 'run/../escape' },
    { ...makeRecord(), id: '..' },
  ]) {
    const unsafeFiles = recordingFiles()

    const unsafeArtifacts = artifactsPort({
      '../escape.md': '# escape\n',
      ...CONTENTS,
    })

    const { exporter: unsafeExporter, diagnostics: unsafeDiagnostics } = makeExporter({
      workspace,
      files: unsafeFiles,
      artifacts: unsafeArtifacts,
    })

    await unsafeExporter.exportRun(record)

    assert.equal(unsafeDiagnostics.length, 1)
    assert.ok(unsafeDiagnostics[0].message.includes('failed'))
    assert.deepEqual(unsafeFiles.writes, [])
    assert.deepEqual(unsafeArtifacts.calls, [])
    assert.equal(existsSync(join(workspace, 'escape.md')), false)
  }

  assert.deepEqual(diagnostics, [])
})

test('reconcile backfills eligible runs and skips queued/running runs without accepted artifacts', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()

  const contents = {
    'brief.md': CONTENTS['brief.md'],
    'requirements.md': CONTENTS['requirements.md'],
    'design.md': CONTENTS['design.md'],
  }

  const { exporter, diagnostics } = makeExporter({ workspace, files, artifacts: artifactsPort(contents) })

  const records = [
    makeRecord({ runId: 'run-queued', names: [], state: 'queued' }),
    makeRecord({ runId: 'run-running-empty', names: [], state: 'running' }),
    makeRecord({ runId: 'run-running-one', names: ['brief.md'], state: 'running' }),
    makeRecord({ runId: 'run-completed', names: Object.keys(contents), state: 'completed' }),
    makeRecord({ runId: 'run-blocked', names: [], state: 'blocked' }),
  ]

  await exporter.reconcile(records)
  await exporter.whenIdle()

  const runs = (await readdir(join(workspace, '.factory', 'runs'))).sort()

  assert.deepEqual(runs, ['run-blocked', 'run-completed', 'run-running-one'])
  assert.deepEqual(diagnostics, [])

  const runningManifest = JSON.parse(
    await readFile(join(workspace, '.factory', 'runs', 'run-running-one', 'manifest.json'), 'utf8'),
  )

  assert.equal(runningManifest.run.state, 'running')
  assert.deepEqual(runningManifest.artifacts.map(entry => entry.name), ['brief.md'])
})

test('whenIdle waits for scheduled exports and dispose stops new schedules', async t => {
  const workspace = await makeWorkspace(t)
  const { exporter, diagnostics } = makeExporter({ workspace })
  const record = makeRecord()

  void exporter.exportRun(record)
  await exporter.whenIdle()

  assert.equal(existsSync(join(workspace, '.factory', 'project.json')), true)
  assert.deepEqual(diagnostics, [])

  exporter.dispose()
  await exporter.exportRun(makeRecord({ runId: 'run-after-dispose' }))
  await exporter.reconcile([makeRecord({ runId: 'run-after-dispose' })])
  await exporter.whenIdle()

  assert.deepEqual(diagnostics, [])
  assert.equal(existsSync(join(workspace, '.factory', 'runs', 'run-after-dispose')), false)
  assert.equal(existsSync(join(workspace, '.factory', 'runs', 'run-1')), true)
})

test('export failures never propagate through the records adapter', async () => {
  function baseRecords() {
    const calls = []
    const stored = new Map()

    return {
      calls,
      stored,
      async loadAll() {
        return [...stored.values()]
      },
      async create(record) {
        stored.set(record.id, record)
      },
      async update(current, next) {
        calls.push('update')

        if (stored.get(current.id)?.revision !== current.revision) throw new Error('stale-revision')
        stored.set(next.id, next)
      },
    }
  }

  const base = baseRecords()
  const scheduled = []
  let failMode = 'reject'

  const scheduler = {
    exportRun(record) {
      scheduled.push({ id: record.id, revision: record.revision })

      if (failMode === 'throw') throw new Error('scheduler exploded')

      if (failMode === 'reject') return Promise.reject(new Error('exporter rejected'))

      return Promise.resolve()
    },
  }

  const records = createExportingRecordsAdapter(base, scheduler)
  const acceptedArtifact = makeRecord().artifacts[0]
  let current = makeRecord({ names: [], state: 'running', revision: 3 })

  await records.create(current)

  for (const mode of ['throw', 'ok', 'reject']) {
    failMode = mode
    const artifacts = current.artifacts.length === 0 ? [acceptedArtifact] : current.artifacts
    const state = mode === 'reject' ? 'completed' : 'running'
    const next = { ...current, revision: current.revision + 1, artifacts, state }

    await records.update(current, next)
    current = next

    if (mode === 'ok') {
      assert.equal(scheduled.length, 1, 'no export without artifact growth or a stopped state')
    } else {
      assert.deepEqual(scheduled.at(-1), { id: 'run-1', revision: next.revision })
    }
  }

  assert.deepEqual(base.calls, ['update', 'update', 'update'])
  assert.equal(scheduled.length, 2)

  // loadAll/create delegate unchanged.
  await records.create({ ...current, id: 'run-2', revision: 1, state: 'queued' })
  assert.equal((await records.loadAll()).length, 2)
  assert.deepEqual(base.calls, ['update', 'update', 'update'])

  // Scheduling happened only after a successful base update: a stale base
  // update rejects and schedules nothing.
  const beforeStale = scheduled.length

  await assert.rejects(records.update({ ...current, revision: 0 }, { ...current, revision: 7 }), /stale-revision/)
  assert.equal(scheduled.length, beforeStale)
})

test('a running update without new accepted artifacts leaves the exported manifest untouched', async t => {
  const workspace = await makeWorkspace(t)
  const files = recordingFiles()
  const { exporter, diagnostics } = makeExporter({ workspace, files })
  const stored = new Map()

  const base = {
    async loadAll() {
      return [...stored.values()]
    },
    async create(record) {
      stored.set(record.id, record)
    },
    async update(current, next) {
      if (stored.get(current.id)?.revision !== current.revision) throw new Error('stale-revision')

      stored.set(next.id, next)
    },
  }

  const records = createExportingRecordsAdapter(base, exporter)
  const manifestPath = join(workspace, '.factory', 'runs', 'run-1', 'manifest.json')
  const current = makeRecord({ state: 'running', names: ['brief.md'], revision: 3 })

  await records.create(current)
  await exporter.exportRun(current)
  assert.equal(JSON.parse(await readFile(manifestPath, 'utf8')).run.revision, 3)

  files.writes.length = 0
  const noGrowth = { ...current, revision: 4 }

  await records.update(current, noGrowth)
  await exporter.whenIdle()

  assert.deepEqual(files.writes, [], 'a running revision with the same accepted artifact set writes nothing')
  assert.equal(JSON.parse(await readFile(manifestPath, 'utf8')).run.revision, 3)

  const grown = {
    ...noGrowth,
    revision: 5,
    artifacts: [...noGrowth.artifacts, makeRecord().artifacts[1]],
  }

  await records.update(noGrowth, grown)
  await exporter.whenIdle()

  assert.equal(JSON.parse(await readFile(manifestPath, 'utf8')).run.revision, 5)
  assert.deepEqual(diagnostics, [])
})

function v3Record() {
  const worktree = {
    path: '/records/workspace/path/.agents/worktrees/run-v3',
    branch: 'factory/run-v3',
    baseCommit: 'base-commit',
    repositoryRoot: '/records/workspace/path',
  }

  const verification = [{ id: 'tests', argv: ['npm', 'test'], timeoutMs: 60_000, maxOutputBytes: 1024 }]

  const contents = {
    'implementation.md': `# Implementation\n\n${'I'.repeat(200)}\n`,
    'implement.diff': 'diff --git a/app.js b/app.js\n+export const answer = 42\n',
    'test-report.md': `# Test report\n\n${'T'.repeat(200)}\n`,
    'review.md': `# Review\n\n${'R'.repeat(200)}\n`,
    'delivery.md': `# Delivery\n\n${'D'.repeat(200)}\n`,
  }

  const commitOf = {
    'implementation.md': 'commit-2',
    'implement.diff': 'commit-2',
    'test-report.md': 'commit-2',
    'review.md': 'commit-2',
    'delivery.md': 'commit-2',
  }

  const stageOf = {
    'implementation.md': 'implement',
    'implement.diff': 'implement',
    'test-report.md': 'test',
    'review.md': 'review',
    'delivery.md': 'deliver',
  }

  const base = newRunRecord(
    {
      workspaceId: 'ws-1',
      workspacePath: '/records/workspace/path',
      number: 1,
      workItemId: 'work-item-1',
      prompt: 'SECRET PROMPT BODY',
    },
    FULL_TEMPLATE,
    { runId: 'run-v3', owner: 'owner-1' },
    1_000_000,
    { worktree, verification },
  )

  const artifacts = [
    {
      id: 'art-old-impl',
      name: 'implementation.md',
      format: 'markdown',
      sha256: sha256('# old implementation\n'),
      bytes: 21,
      attachmentId: `sha256:${sha256('# old implementation\n')}`,
      stageId: 'implement',
      attemptId: 'att-impl-1',
      acceptedAt: 1_001_000,
      commitId: 'commit-1',
      superseded: true,
    },
    ...Object.entries(contents).map(([name, text], index) => ({
      id: `art-${index + 2}`,
      name,
      format: name === 'implement.diff' ? 'text' : 'markdown',
      sha256: sha256(text),
      bytes: encoder.encode(text).byteLength,
      attachmentId: `sha256:${sha256(text)}`,
      stageId: stageOf[name],
      attemptId: `att-${name}`,
      acceptedAt: 1_005_000 + index,
      commitId: commitOf[name],
    })),
  ]

  return {
    contents,
    record: {
      ...base,
      state: 'completed',
      revision: 14,
      finishedAt: 1_010_000,
      headCommit: 'commit-2',
      repairRounds: 1,
      artifacts,
      attempts: [
        {
          id: 'att-review',
          stageId: 'review',
          number: 2,
          fencingToken: 9,
          state: 'passed',
          inputRefs: [],
          feedback: null,
          notBefore: 1_000_000,
          createdAt: 1_000_000,
          startedAt: 1_000_000,
          deadlineAt: null,
          finishedAt: 1_009_000,
          result: null,
          gateResults: [],
          failure: null,
          commitId: 'commit-2',
        },
      ],
    },
  }
}

test('a v3 export writes the diff and review artifacts, the retained branch metadata, and preserves user files', async t => {
  const workspace = await makeWorkspace(t)
  const { contents, record } = v3Record()

  // User-owned files the exporter must never touch.
  await mkdir(join(workspace, '.factory', 'plan'), { recursive: true })
  await writeFile(
    join(workspace, '.factory', 'config.json'),
    `${JSON.stringify({ schemaVersion: 1, verify: [{ id: 'tests', argv: ['npm', 'test'] }] }, null, 2)}\n`,
  )
  await writeFile(join(workspace, '.factory', 'plan', 'plan.md'), '# User plan\n')

  const configBefore = await readFile(join(workspace, '.factory', 'config.json'), 'utf8')
  const planBefore = await readFile(join(workspace, '.factory', 'plan', 'plan.md'), 'utf8')

  const artifacts = artifactsPort(contents)
  const { exporter, diagnostics } = makeExporter({ workspace, artifacts })

  await exporter.exportRun(record)

  assert.deepEqual(diagnostics, [])

  // Current artifacts are exported (including the diff), never the superseded copy.
  const runDir = join(workspace, '.factory', 'runs', 'run-v3')

  assert.deepEqual((await readdir(join(runDir, 'artifacts'))).sort(), [
    'delivery.md',
    'implement.diff',
    'implementation.md',
    'review.md',
    'test-report.md',
  ])
  assert.equal(
    await readFile(join(runDir, 'artifacts', 'implement.diff'), 'utf8'),
    contents['implement.diff'],
  )
  assert.equal(await artifacts.calls.length > 0, true)

  const manifest = JSON.parse(await readFile(join(runDir, 'manifest.json'), 'utf8'))

  assert.equal(manifest.run.templateId, 'full')
  assert.equal(manifest.run.templateVersion, 3)
  assert.equal(manifest.run.branch, 'factory/run-v3')
  assert.equal(manifest.run.baseCommit, 'base-commit')
  assert.equal(manifest.run.headCommit, 'commit-2')
  assert.equal(manifest.run.repairRounds, 1)
  assert.equal(manifest.run.reviewOutcome, 'pass')
  assert.deepEqual(manifest.run.verification, record.verification)
  assert.deepEqual(
    manifest.artifacts.map(artifact => artifact.name),
    ['implementation.md', 'implement.diff', 'test-report.md', 'review.md', 'delivery.md'],
  )
  assert.equal(
    manifest.artifacts.every(artifact => artifact.commitId === 'commit-2'),
    true,
  )

  const manifestText = await readFile(join(runDir, 'manifest.json'), 'utf8')

  assert.ok(!manifestText.includes('.agents/worktrees'), 'no worktree path is exported')
  assert.ok(!manifestText.includes('SECRET PROMPT BODY'))

  // The exporter never modifies the user-owned config or plan.
  assert.equal(await readFile(join(workspace, '.factory', 'config.json'), 'utf8'), configBefore)
  assert.equal(await readFile(join(workspace, '.factory', 'plan', 'plan.md'), 'utf8'), planBefore)
})

test('a symlinked .factory or run directory cannot redirect an export outside the workspace', async t => {
  const workspace = await makeWorkspace(t)
  const outside = await mkdtemp(join(tmpdir(), 'factory-export-outside-'))

  t.after(() => rm(outside, { recursive: true, force: true }))

  await symlink(outside, join(workspace, '.factory'), 'dir')

  const { exporter, diagnostics } = makeExporter({ workspace })

  await exporter.exportRun(makeRecord())

  assert.equal(diagnostics.length, 1)
  assert.match(diagnostics[0].message, /outside the workspace/)
  assert.deepEqual(await readdir(outside), [])

  await rm(join(workspace, '.factory'), { force: true })
  await mkdir(join(workspace, '.factory'), { recursive: true })
  await mkdir(join(workspace, '.factory', 'runs'), { recursive: true })
  await symlink(outside, join(workspace, '.factory', 'runs', 'run-1'), 'dir')

  const second = makeExporter({ workspace })

  await second.exporter.exportRun(makeRecord())

  assert.equal(second.diagnostics.length, 1)
  assert.match(second.diagnostics[0].message, /outside the workspace/)
  assert.deepEqual(await readdir(outside), [])
})
