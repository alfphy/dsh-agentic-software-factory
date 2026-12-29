import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  AppError,
  FactoryService,
  appErrorEnvelope,
  appErrorResponse,
  appErrorStatus,
  createFactoryService,
  engineErrorToAppError,
  internalAppError,
} from '../src/factory/app/index.ts'
import {
  EngineError,
  newRunRecord,
  projectRunDetail,
  projectRunSummary,
} from '../src/factory/execution/index.ts'
import { PLAN_TEMPLATE } from '../src/factory/workflow/index.ts'
import {
  completedBriefHandler,
  createSetup,
  singleStageTemplate,
  validContent,
  waitFor,
} from './support/factory-test-kit.mjs'

function appStartRequest(overrides = {}) {
  return {
    workItemId: 'wi-1',
    prompt: 'Plan the work.',
    templateId: 'light',
    approvalMode: 'auto',
    session: { mode: 'new' },
    ...overrides,
  }
}

function makeStubEngine(options = {}) {
  const calls = { cancel: [], get: [], list: [], readArtifact: [], resolveWorkspace: [], start: [] }

  const engine = {
    async start(input) {
      calls.start.push(input)

      if (options.start !== undefined) return options.start(input)

      return null
    },
    async cancel(input) {
      calls.cancel.push(input)

      if (options.cancel !== undefined) return options.cancel(input)

      return null
    },
    async get(runId) {
      calls.get.push(runId)

      if (options.get !== undefined) return options.get(runId)

      return null
    },
    async list(workspaceId) {
      calls.list.push(workspaceId)

      if (options.list !== undefined) return options.list(workspaceId)

      return []
    },
    async readArtifact(ref) {
      calls.readArtifact.push(ref)

      if (options.readArtifact !== undefined) return options.readArtifact(ref)

      return new Uint8Array()
    },
    async resolveWorkspace(workspaceId) {
      calls.resolveWorkspace.push(workspaceId)

      if (options.resolveWorkspace !== undefined) return options.resolveWorkspace(workspaceId)

      return workspaceId === 'ws-1' ? { path: '/workspace/ws-1' } : null
    },
  }

  return { engine, calls }
}

function makeService(options = {}) {
  const setup = createSetup(options)

  return { ...setup, service: createFactoryService(setup.engine) }
}

function isAppError(code, status, field = null) {
  return error => {
    assert.ok(error instanceof AppError)
    assert.equal(error.code, code)
    assert.equal(error.status, status)
    assert.equal(error.field, field)
    assert.ok(error.message.length > 0)

    return true
  }
}

test('startRun validates support and maps the route session to engine sessionMode', async () => {
  const record = newRunRecord(
    {
      workspaceId: 'ws-1',
      workspacePath: '/workspace/ws-1',
      number: 1,
      workItemId: 'wi-1',
      prompt: 'Plan the work.',
    },
    PLAN_TEMPLATE,
    { runId: 'run-stub', owner: 'owner-stub' },
    1000,
  )

  const { engine, calls } = makeStubEngine({ start: () => record })
  const service = createFactoryService(engine)
  const summary = await service.startRun('ws-1', appStartRequest())

  assert.ok(service instanceof FactoryService)
  assert.deepEqual(calls.resolveWorkspace, ['ws-1'])
  assert.deepEqual(calls.start, [{
    workspaceId: 'ws-1',
    workItemId: 'wi-1',
    prompt: 'Plan the work.',
    templateId: 'light',
    approvalMode: 'auto',
    sessionMode: 'new',
  }])
  assert.deepEqual(summary, projectRunSummary(record))
})

test('startRun rejects invalid input, unsupported combinations, and unknown workspaces with typed errors', async () => {
  const { engine, calls } = makeStubEngine()
  const service = new FactoryService(engine)

  await assert.rejects(() => service.startRun('', appStartRequest()), isAppError('invalid-input', 400, 'workspaceId'))
  await assert.rejects(
    () => service.startRun('ws-1', appStartRequest({ workItemId: '' })),
    isAppError('invalid-input', 400, 'workItemId'),
  )
  await assert.rejects(
    () => service.startRun('ws-1', appStartRequest({ prompt: '  ' })),
    isAppError('invalid-input', 400, 'prompt'),
  )
  await assert.rejects(
    () => service.startRun('ws-1', appStartRequest({ templateId: 'plan' })),
    isAppError('unsupported-template', 422),
  )
  await assert.rejects(
    () => service.startRun('ws-1', appStartRequest({ templateId: 'missing' })),
    isAppError('unsupported-template', 422),
  )
  await assert.rejects(
    () => service.startRun('ws-1', appStartRequest({ approvalMode: 'manual' })),
    isAppError('unsupported-approval', 422),
  )
  await assert.rejects(
    () => service.startRun('ws-1', appStartRequest({ session: { mode: 'existing' } })),
    isAppError('unsupported-session', 422),
  )
  assert.deepEqual(calls.resolveWorkspace, [])
  assert.deepEqual(calls.start, [])

  await assert.rejects(() => service.startRun('ws-missing', appStartRequest()), isAppError('workspace-not-found', 404))
  assert.deepEqual(calls.resolveWorkspace, ['ws-missing'])
  assert.deepEqual(calls.start, [])
})

test('startRun rejects an active run for the same work item', async (t) => {
  const setup = makeService({ templates: [singleStageTemplate()] })

  t.after(async () => {
    await setup.engine.dispose()
  })

  const first = await setup.service.startRun('ws-1', appStartRequest())

  assert.equal(first.stageCount, 1)
  assert.equal(first.state === 'queued' || first.state === 'running', true)
  await assert.rejects(
    () => setup.service.startRun('ws-1', appStartRequest()),
    isAppError('active-run-conflict', 409),
  )
  assert.equal(setup.store.createCalls, 1)

  const other = await setup.service.startRun('ws-1', appStartRequest({ workItemId: 'wi-2' }))

  assert.equal(other.workItemId, 'wi-2')
  assert.equal(setup.store.createCalls, 2)
})

test('listRuns validates the workspace and returns runs newest first', async (t) => {
  const setup = makeService({ templates: [singleStageTemplate()] })

  t.after(async () => {
    await setup.engine.dispose()
  })

  const first = await setup.service.startRun('ws-1', appStartRequest({ workItemId: 'wi-1' }))

  setup.clock.time += 1000

  const second = await setup.service.startRun('ws-1', appStartRequest({ workItemId: 'wi-2' }))

  setup.clock.time += 1000

  const other = await setup.service.startRun('ws-2', appStartRequest({ workItemId: 'wi-3' }))
  const listed = await setup.service.listRuns('ws-1')

  assert.deepEqual(listed.map(run => run.id), [second.id, first.id])
  assert.equal(Object.hasOwn(listed[0], 'prompt'), false)
  assert.equal(Object.hasOwn(listed[0], 'attempts'), false)
  assert.equal(Object.hasOwn(listed[0], 'artifacts'), false)
  assert.equal(Object.hasOwn(listed[0], 'stages'), false)

  const otherListed = await setup.service.listRuns('ws-2')

  assert.deepEqual(otherListed.map(run => run.id), [other.id])
  await assert.rejects(() => setup.service.listRuns('ws-missing'), isAppError('workspace-not-found', 404))
  await assert.rejects(() => setup.service.listRuns(''), isAppError('invalid-input', 400, 'workspaceId'))
})

test('getRun returns detail and hides unknown or wrong-workspace runs', async () => {
  const setup = makeService({ templates: [singleStageTemplate()] })

  setup.agent.handler = completedBriefHandler()
  const started = await setup.service.startRun('ws-1', appStartRequest())

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.ok(record !== null)

  const detail = await setup.service.getRun('ws-1', started.id)

  assert.deepEqual(detail, projectRunDetail(record))
  assert.equal(detail.state, 'completed')
  assert.equal(detail.reviewRequired, false)
  assert.equal(detail.reviewOutcome, null)
  assert.equal(detail.stages.length, 1)
  assert.equal(detail.stages[0].state, 'passed')
  assert.equal(detail.artifacts.length, 1)
  assert.equal(detail.prompt, 'Plan the work.')
  assert.equal(detail.approvalMode, 'auto')
  assert.equal(detail.session.mode, 'new')
  await assert.rejects(() => setup.service.getRun('ws-2', started.id), isAppError('run-not-found', 404))
  await assert.rejects(() => setup.service.getRun('ws-1', 'run-missing'), isAppError('run-not-found', 404))
})

test('cancelRun checks the expected revision and workspace', async (t) => {
  const setup = makeService({ templates: [singleStageTemplate()] })

  t.after(async () => {
    await setup.engine.dispose()
  })

  const started = await setup.service.startRun('ws-1', appStartRequest())

  await waitFor(async () => {
    const record = await setup.engine.get(started.id)

    return record !== null && record.attempts.some(attempt => attempt.state === 'running')
  }, 'running attempt')
  const current = await setup.engine.get(started.id)

  assert.ok(current !== null)

  const cancelled = await setup.service.cancelRun('ws-1', started.id, current.revision)

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(cancelled.revision, current.revision + 1)
  await assert.rejects(
    () => setup.service.cancelRun('ws-1', started.id, current.revision),
    isAppError('stale-revision', 409),
  )
  await assert.rejects(
    () => setup.service.cancelRun('ws-2', started.id, cancelled.revision),
    isAppError('run-not-found', 404),
  )
  await assert.rejects(() => setup.service.cancelRun('ws-1', 'run-missing', 1), isAppError('run-not-found', 404))
  await assert.rejects(
    () => setup.service.cancelRun('ws-1', started.id, '1'),
    isAppError('invalid-input', 400, 'expectedRevision'),
  )

  const again = await setup.service.cancelRun('ws-1', started.id, cancelled.revision)

  assert.deepEqual(again, cancelled)
})

test('readArtifact enforces run ownership and maps missing or failed blobs', async () => {
  const setup = makeService({ templates: [singleStageTemplate()] })
  const firstContent = validContent()
  const secondContent = ['# Brief', '', 'y'.repeat(120)].join('\n')

  setup.agent.handler = completedBriefHandler(firstContent)
  const first = await setup.service.startRun('ws-1', appStartRequest({ workItemId: 'wi-1' }))

  await setup.engine.whenIdle()
  setup.agent.handler = completedBriefHandler(secondContent)
  const second = await setup.service.startRun('ws-1', appStartRequest({ workItemId: 'wi-2' }))

  await setup.engine.whenIdle()

  const firstDetail = await setup.service.getRun('ws-1', first.id)
  const secondDetail = await setup.service.getRun('ws-1', second.id)
  const firstArtifact = firstDetail.artifacts[0]
  const secondArtifact = secondDetail.artifacts[0]

  assert.ok(firstArtifact !== undefined)
  assert.ok(secondArtifact !== undefined)
  assert.notEqual(firstArtifact.id, secondArtifact.id)

  const read = await setup.service.readArtifact('ws-1', first.id, firstArtifact.id)

  assert.deepEqual(read.ref, firstArtifact)
  assert.equal(new TextDecoder().decode(read.data), firstContent)
  await assert.rejects(
    () => setup.service.readArtifact('ws-1', first.id, secondArtifact.id),
    isAppError('artifact-not-found', 404),
  )
  await assert.rejects(
    () => setup.service.readArtifact('ws-2', first.id, firstArtifact.id),
    isAppError('run-not-found', 404),
  )
  await assert.rejects(
    () => setup.service.readArtifact('ws-1', 'run-missing', firstArtifact.id),
    isAppError('run-not-found', 404),
  )
  await assert.rejects(
    () => setup.service.readArtifact('ws-1', first.id, 'art-missing'),
    isAppError('artifact-not-found', 404),
  )

  setup.artifacts.get = async () => {
    const error = new Error('blob gone')

    error.code = 'artifact-not-found'
    throw error
  }

  await assert.rejects(
    () => setup.service.readArtifact('ws-1', first.id, firstArtifact.id),
    isAppError('artifact-not-found', 404),
  )

  setup.artifacts.get = async () => {
    const error = new Error('corrupt blob')

    error.code = 'artifact-corrupt'
    throw error
  }

  await assert.rejects(
    () => setup.service.readArtifact('ws-1', first.id, firstArtifact.id),
    isAppError('internal', 500),
  )

  setup.artifacts.get = async () => {
    throw new Error('disks are on fire')
  }

  await assert.rejects(
    () => setup.service.readArtifact('ws-1', first.id, firstArtifact.id),
    error => {
      assert.ok(error instanceof AppError)
      assert.equal(error.code, 'internal')
      assert.equal(error.status, 500)
      assert.equal(error.message.includes('disks are on fire'), false)
      assert.equal(error.cause instanceof Error, true)

      return true
    },
  )
})

test('engine errors map to typed app errors with route statuses', () => {
  const cases = [
    ['invalid-input', 'invalid-input', 400, 'prompt'],
    ['unsupported-template', 'unsupported-template', 422, null],
    ['unsupported-approval', 'unsupported-approval', 422, null],
    ['unsupported-session', 'unsupported-session', 422, null],
    ['active-run-conflict', 'active-run-conflict', 409, null],
    ['workspace-not-found', 'workspace-not-found', 404, null],
    ['run-not-found', 'run-not-found', 404, null],
    ['stale-revision', 'stale-revision', 409, null],
    ['engine-disposed', 'internal', 500, null],
    ['storage-failed', 'internal', 500, null],
  ]

  for (const [engineCode, appCode, status, field] of cases) {
    const engineError = new EngineError(engineCode, `engine failure ${engineCode}`, field)
    const error = engineErrorToAppError(engineError)

    assert.equal(error.code, appCode)
    assert.equal(error.status, status)
    assert.equal(error.field, field)
    assert.equal(error.cause, engineError)
    assert.ok(error.message.length > 0)

    if (appCode === 'internal') {
      assert.equal(error.message.includes('engine failure'), false)
    } else {
      assert.equal(error.message, engineError.message)
    }
  }
})

test('app errors expose route statuses and envelopes, including field-addressed input errors', () => {
  const statuses = {
    'invalid-input': 400,
    'invalid-json': 400,
    'unsupported-template': 422,
    'unsupported-session': 422,
    'unsupported-approval': 422,
    'active-run-conflict': 409,
    'stale-revision': 409,
    'workspace-not-found': 404,
    'run-not-found': 404,
    'artifact-not-found': 404,
    forbidden: 403,
    'not-found': 404,
    internal: 500,
  }

  for (const [code, status] of Object.entries(statuses)) {
    assert.equal(appErrorStatus(code), status)

    const error = new AppError(code, `message for ${code}`)

    assert.equal(error.status, status)
    assert.equal(appErrorResponse(error).status, status)
    assert.deepEqual(appErrorResponse(error).body, {
      error: { code, message: `message for ${code}` },
    })
  }

  const fieldError = new AppError('invalid-input', 'prompt is required.', 'prompt')

  assert.deepEqual(appErrorEnvelope(fieldError), {
    error: { code: 'invalid-input', message: 'prompt is required.', field: 'prompt' },
  })
})

test('internalAppError hides unexpected failure details and keeps the cause', () => {
  const cause = new Error('secret detail')
  const error = internalAppError(cause)

  assert.ok(error instanceof AppError)
  assert.equal(error.code, 'internal')
  assert.equal(error.status, 500)
  assert.equal(error.message.includes('secret detail'), false)
  assert.equal(error.cause, cause)
})

test('unexpected engine failures become generic internal app errors', async () => {
  const secret = new Error('secret stack detail')

  const { engine } = makeStubEngine({
    resolveWorkspace: () => ({ path: '/workspace/ws-1' }),
    start: () => {
      throw secret
    },
  })

  const service = createFactoryService(engine)

  await assert.rejects(
    () => service.startRun('ws-1', appStartRequest()),
    error => {
      assert.ok(error instanceof AppError)
      assert.equal(error.code, 'internal')
      assert.equal(error.status, 500)
      assert.equal(error.message.includes('secret stack detail'), false)
      assert.equal(error.cause, secret)

      return true
    },
  )
})

test('app modules are pure: relative imports only, no React/DOM/DSH/Node', () => {
  const directory = fileURLToPath(new URL('../src/factory/app', import.meta.url))
  const files = readdirSync(directory).filter(file => file.endsWith('.ts'))

  assert.ok(files.includes('factory-service.ts'))
  assert.ok(files.includes('errors.ts'))
  assert.ok(files.includes('index.ts'))

  for (const file of files) {
    const source = readFileSync(join(directory, file), 'utf8')

    assert.doesNotMatch(source, /@deepseek-ai\//, `${file} must not import DSH`)
    assert.doesNotMatch(source, /['"]node:/, `${file} must not import Node modules`)
    assert.doesNotMatch(source, /from\s+['"]react['"]/, `${file} must not import React`)

    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1])

    for (const specifier of imports) {
      assert.ok(specifier.startsWith('.'), `${file} must use relative imports, found ${specifier}`)
    }
  }
})
