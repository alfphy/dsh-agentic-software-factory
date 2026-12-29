import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AppError } from '../src/factory/app/errors.ts'
import { createFactoryService } from '../src/factory/app/index.ts'
import { EngineError, newRunRecord } from '../src/factory/execution/index.ts'
import { PLAN_TEMPLATE } from '../src/factory/workflow/index.ts'
import {
  HOST_ROUTE_PREFIX,
  MAX_ROUTE_BODY_BYTES,
  handleRequest,
  registerHostRoutes,
} from '../src/host/routes.ts'

const WORKSPACE_ID = 'ws-1'
const RUN_ID = 'run-1'
const JSON_TYPE = 'application/json; charset=utf-8'
const MARKDOWN_TYPE = 'text/markdown; charset=utf-8'

const encoder = new TextEncoder()

const START_INPUT = {
  workItemId: 'wi-1',
  prompt: 'Ship the factory',
  templateId: 'light',
  approvalMode: 'auto',
  session: { mode: 'new' },
}

function startBody(overrides = {}) {
  return JSON.stringify({ ...START_INPUT, ...overrides })
}

function makeRecord(overrides = {}) {
  return {
    ...newRunRecord(
      {
        workspaceId: WORKSPACE_ID,
        workspacePath: '/workspaces/ws-1',
        number: 1,
        workItemId: 'wi-1',
        prompt: 'Ship the factory',
      },
      PLAN_TEMPLATE,
      { runId: RUN_ID, owner: 'owner-1' },
      1_700_000_000_000,
    ),
    ...overrides,
  }
}

function makeArtifact(overrides = {}) {
  return {
    id: 'art-brief',
    name: 'brief.md',
    format: 'markdown',
    sha256: 'a'.repeat(64),
    bytes: 8,
    attachmentId: `sha256:${'a'.repeat(64)}`,
    stageId: 'brief',
    attemptId: 'attempt-1',
    acceptedAt: 1_700_000_000_100,
    ...overrides,
  }
}

/** Fake FactoryRunEngine; records every port call the real service makes. */
function makeEngine(options = {}) {
  const calls = {
    start: [],
    cancel: [],
    get: [],
    list: [],
    readArtifact: [],
    resolveWorkspace: [],
    decidePlan: [],
    setPlanRoleModels: [],
    planSupport: 0,
    githubAvailability: [],
    retryDelivery: [],
  }

  const records = new Map(options.records ?? [[RUN_ID, makeRecord()]])
  const workspaces = new Map(options.workspaces ?? [[WORKSPACE_ID, '/workspaces/ws-1']])
  const artifacts = new Map(options.artifacts ?? [])

  const engine = {
    async start(input) {
      calls.start.push(input)

      if (options.startError !== undefined) throw options.startError

      return makeRecord()
    },
    async cancel(input) {
      calls.cancel.push(input)

      const record = records.get(input.runId)

      if (record === undefined || record.workspaceId !== input.workspaceId) {
        throw new EngineError('run-not-found', `Run "${input.runId}" was not found.`)
      }

      if (record.revision !== input.expectedRevision) {
        throw new EngineError('stale-revision', `Run "${input.runId}" changed; reload and retry.`)
      }

      return record
    },
    async get(runId) {
      calls.get.push(runId)

      return records.get(runId) ?? null
    },
    async list(workspaceId) {
      calls.list.push(workspaceId)

      return [...records.values()].filter(record => record.workspaceId === workspaceId)
    },
    async readArtifact(ref) {
      calls.readArtifact.push(ref)

      if (options.readArtifactError !== undefined) throw options.readArtifactError

      const bytes = artifacts.get(ref.id)

      if (bytes === undefined) {
        throw Object.assign(new Error('artifact blob is missing'), { code: 'artifact-not-found' })
      }

      return bytes
    },
    async resolveWorkspace(workspaceId) {
      calls.resolveWorkspace.push(workspaceId)

      const path = workspaces.get(workspaceId)

      return path === undefined ? null : { path }
    },
    async decidePlan(input) {
      calls.decidePlan.push(input)

      if (options.decidePlanError !== undefined) throw options.decidePlanError

      return records.get(input.runId) ?? makeRecord()
    },
    async setPlanRoleModels(input) {
      calls.setPlanRoleModels.push(input)

      if (options.setPlanRoleModelsError !== undefined) throw options.setPlanRoleModelsError

      return records.get(input.runId) ?? makeRecord()
    },
    async planSupport() {
      calls.planSupport += 1

      return {
        presets: [{ preset: 'software-factory-implementer', capability: 'workspace' }],
        models: [{ provider: 'test', model: 'model-a', name: 'Model A' }],
        defaultModel: 'test/model-a',
      }
    },
    async githubAvailability(workspaceId) {
      calls.githubAvailability.push(workspaceId)

      if (options.githubAvailabilityError !== undefined) {
        throw options.githubAvailabilityError
      }

      return (
        options.githubAvailability ?? {
          gh: {
            installed: true,
            authenticated: true,
            version: 'gh version 2.60.0',
            account: 'alice',
            host: 'github.com',
            message: null,
          },
          repository: {
            remote: 'origin',
            owner: 'acme',
            repo: 'demo',
            url: 'https://github.com/acme/demo.git',
          },
          branch: 'main',
          branches: ['main'],
          message: null,
        }
      )
    },
    async retryDelivery(runId) {
      calls.retryDelivery.push(runId)

      if (options.retryDeliveryError !== undefined) throw options.retryDeliveryError

      const record = records.get(runId)

      return record === undefined ? makeRecord({ state: 'completed' }) : record
    },
  }

  return { engine, calls, records, workspaces, artifacts }
}

function runsPath(workspaceId = WORKSPACE_ID) {
  return `${HOST_ROUTE_PREFIX}/workspaces/${encodeURIComponent(workspaceId)}/runs`
}

function runPath(runId = RUN_ID, workspaceId = WORKSPACE_ID) {
  return `${runsPath(workspaceId)}/${encodeURIComponent(runId)}`
}

function cancelPath(runId = RUN_ID, workspaceId = WORKSPACE_ID) {
  return `${runPath(runId, workspaceId)}/cancel`
}

function artifactPath(artifactId, runId = RUN_ID, workspaceId = WORKSPACE_ID) {
  return `${runPath(runId, workspaceId)}/artifacts/${encodeURIComponent(artifactId)}`
}

function makeRequest(overrides = {}) {
  return {
    principalKind: 'owner',
    method: 'GET',
    path: runsPath(),
    body: null,
    ...overrides,
  }
}

function assertNoStore(response) {
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.equal(response.headers['content-type'], response.text === null ? JSON_TYPE : MARKDOWN_TYPE)
}

function fakeServiceWithError(error) {
  const calls = []

  const fail = async (method) => {
    calls.push(method)
    throw error
  }

  return {
    calls,
    service: {
      startRun: () => fail('startRun'),
      listRuns: () => fail('listRuns'),
      getRun: () => fail('getRun'),
      cancelRun: () => fail('cancelRun'),
      readArtifact: () => fail('readArtifact'),
    },
  }
}

test('registerHostRoutes registers one required-auth prefix route and returns its disposer', () => {
  const { engine } = makeEngine()
  const service = createFactoryService(engine)
  const registrations = []
  const disposer = () => {}

  const ctx = {
    webServer: {
      register(route) {
        registrations.push(route)

        return disposer
      },
    },
  }

  const returned = registerHostRoutes(ctx, service)

  assert.equal(returned, disposer)
  assert.equal(registrations.length, 1)

  const route = registrations[0]

  assert.deepEqual(Object.keys(route).sort(), ['auth', 'handler', 'kind', 'path'])
  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, HOST_ROUTE_PREFIX)
  assert.equal(route.path, '/software-factory')
  assert.equal(route.auth, 'required')
  assert.equal(route.handler.constructor.name, 'AsyncFunction')
})

test('non-owner and missing principals get 403 forbidden before any route or service work', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  for (const principalKind of [null, 'viewer', 'share-viewer']) {
    const response = await handleRequest(
      service,
      makeRequest({ principalKind, method: 'POST', path: runsPath(), body: 'not json' }),
    )

    assert.equal(response.status, 403)
    assert.deepEqual(response.json, { error: { code: 'forbidden', message: 'Owner access is required.' } })
    assert.equal(response.text, null)
    assertNoStore(response)
  }

  // The owner check precedes path dispatch: an unknown path is still 403 here.
  const unknownPath = await handleRequest(service, makeRequest({ principalKind: 'viewer', path: '/elsewhere' }))

  assert.equal(unknownPath.status, 403)
  assert.equal(unknownPath.json.error.code, 'forbidden')

  assert.deepEqual(calls.list, [])
  assert.deepEqual(calls.start, [])
  assert.deepEqual(calls.resolveWorkspace, [])
})

test('GET list and detail return the projected host views', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const list = await handleRequest(service, makeRequest())

  assert.equal(list.status, 200)
  assert.equal(list.text, null)
  assert.equal(list.json.runs.length, 1)
  assert.equal(list.json.runs[0].id, RUN_ID)
  assert.equal(list.json.runs[0].state, 'queued')
  assert.equal('prompt' in list.json.runs[0], false)
  assertNoStore(list)
  assert.deepEqual(calls.list, [WORKSPACE_ID])

  const detail = await handleRequest(service, makeRequest({ path: runPath() }))

  assert.equal(detail.status, 200)
  assert.equal(detail.json.run.id, RUN_ID)
  assert.equal(detail.json.run.prompt, 'Ship the factory')
  assert.equal(detail.json.run.state, 'queued')
  assert.equal(Array.isArray(detail.json.run.stages), true)
  assertNoStore(detail)
  assert.deepEqual(calls.get, [RUN_ID])

  // A query string is not part of the route path.
  const withQuery = await handleRequest(service, makeRequest({ path: `${runsPath()}?limit=5` }))

  assert.equal(withQuery.status, 200)
  assert.equal(calls.list.length, 2)
})

test('POST start returns 201 with the new summary and maps session mode for the engine', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const response = await handleRequest(
    service,
    makeRequest({ method: 'POST', path: runsPath(), body: startBody() }),
  )

  assert.equal(response.status, 201)
  assert.equal(response.json.run.id, RUN_ID)
  assert.equal(response.text, null)
  assertNoStore(response)
  assert.deepEqual(calls.start, [
    {
      workspaceId: WORKSPACE_ID,
      workItemId: 'wi-1',
      prompt: 'Ship the factory',
      templateId: 'light',
      approvalMode: 'auto',
      sessionMode: 'new',
    },
  ])
})

test('POST cancel returns the summary for the expected revision and 409 when stale', async () => {
  const { engine, calls, records } = makeEngine()
  const service = createFactoryService(engine)
  const current = records.get(RUN_ID)

  const stale = await handleRequest(
    service,
    makeRequest({
      method: 'POST',
      path: cancelPath(),
      body: JSON.stringify({ expectedRevision: current.revision + 1 }),
    }),
  )

  assert.equal(stale.status, 409)
  assert.equal(stale.json.error.code, 'stale-revision')
  assertNoStore(stale)
  assert.deepEqual(calls.cancel, [
    { runId: RUN_ID, expectedRevision: current.revision + 1, workspaceId: WORKSPACE_ID },
  ])

  const fresh = await handleRequest(
    service,
    makeRequest({
      method: 'POST',
      path: cancelPath(),
      body: JSON.stringify({ expectedRevision: current.revision }),
    }),
  )

  assert.equal(fresh.status, 200)
  assert.equal(fresh.json.run.id, RUN_ID)
  assert.equal(fresh.json.run.revision, current.revision)
  assertNoStore(fresh)
  assert.equal(calls.cancel.length, 2)
  assert.deepEqual(calls.cancel[1], {
    runId: RUN_ID,
    expectedRevision: current.revision,
    workspaceId: WORKSPACE_ID,
  })
})

test('the artifact route serves only the run-owned Markdown with the markdown content type', async () => {
  const markdown = '# Brief\n\nShip the factory.\n'
  const ref = makeArtifact({ bytes: encoder.encode(markdown).byteLength })

  const { engine, calls } = makeEngine({
    records: [[RUN_ID, makeRecord({ artifacts: [ref] })]],
    artifacts: [[ref.id, encoder.encode(markdown)]],
  })

  const service = createFactoryService(engine)

  const response = await handleRequest(service, makeRequest({ path: artifactPath(ref.id) }))

  assert.equal(response.status, 200)
  assert.equal(response.json, null)
  assert.equal(response.text, markdown)
  assert.equal(response.headers['content-type'], MARKDOWN_TYPE)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.equal(calls.readArtifact.length, 1)
  assert.equal(calls.readArtifact[0], ref)

  // An artifact id that is not referenced by this run is not readable.
  const unowned = await handleRequest(service, makeRequest({ path: artifactPath('art-other') }))

  assert.equal(unowned.status, 404)
  assert.equal(unowned.json.error.code, 'artifact-not-found')
  assert.equal(calls.readArtifact.length, 1)

  // A run in another workspace or an unknown run is not found at all.
  const wrongWorkspace = await handleRequest(
    service,
    makeRequest({ path: artifactPath(ref.id, RUN_ID, 'ws-2') }),
  )

  assert.equal(wrongWorkspace.status, 404)
  assert.equal(wrongWorkspace.json.error.code, 'run-not-found')

  const unknownRun = await handleRequest(service, makeRequest({ path: artifactPath(ref.id, 'run-unknown') }))

  assert.equal(unknownRun.status, 404)
  assert.equal(unknownRun.json.error.code, 'run-not-found')
  assert.equal(calls.readArtifact.length, 1)
})

test('artifact reads map missing blobs and read faults to typed errors', async () => {
  const missingRef = makeArtifact({ id: 'art-missing' })

  const { engine } = makeEngine({
    records: [[RUN_ID, makeRecord({ artifacts: [missingRef] })]],
    artifacts: [],
  })

  const service = createFactoryService(engine)

  const missing = await handleRequest(service, makeRequest({ path: artifactPath('art-missing') }))

  assert.equal(missing.status, 404)
  assert.equal(missing.json.error.code, 'artifact-not-found')
  assertNoStore(missing)

  const corrupt = makeEngine({
    records: [[RUN_ID, makeRecord({ artifacts: [missingRef] })]],
    readArtifactError: Object.assign(new Error('digest mismatch'), { code: 'artifact-corrupt' }),
  })

  const corruptResponse = await handleRequest(
    createFactoryService(corrupt.engine),
    makeRequest({ path: artifactPath('art-missing') }),
  )

  assert.equal(corruptResponse.status, 500)
  assert.equal(corruptResponse.json.error.code, 'internal')
  assert.equal(JSON.stringify(corruptResponse.json).includes('digest mismatch'), false)
})

test('unknown workspaces and runs are 404s through the real app service', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const list = await handleRequest(service, makeRequest({ path: runsPath('ws-missing') }))

  assert.equal(list.status, 404)
  assert.equal(list.json.error.code, 'workspace-not-found')

  const start = await handleRequest(
    service,
    makeRequest({ method: 'POST', path: runsPath('ws-missing'), body: startBody() }),
  )

  assert.equal(start.status, 404)
  assert.equal(start.json.error.code, 'workspace-not-found')
  assert.equal(calls.start.length, 0)

  const missingRun = await handleRequest(service, makeRequest({ path: runPath('run-missing') }))

  assert.equal(missingRun.status, 404)
  assert.equal(missingRun.json.error.code, 'run-not-found')

  const wrongWorkspace = await handleRequest(service, makeRequest({ path: runPath(RUN_ID, 'ws-2') }))

  assert.equal(wrongWorkspace.status, 404)
  assert.equal(wrongWorkspace.json.error.code, 'run-not-found')
})

test('unsupported template, approval mode, and session mode are 422s', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const cases = [
    [{ templateId: 'plan' }, 'unsupported-template'],
    [{ templateId: 'unknown' }, 'unsupported-template'],
    [{ approvalMode: 'sometimes' }, 'unsupported-approval'],
    [{ session: { mode: 'existing' } }, 'unsupported-session'],
  ]

  for (const [overrides, code] of cases) {
    const response = await handleRequest(
      service,
      makeRequest({ method: 'POST', path: runsPath(), body: startBody(overrides) }),
    )

    assert.equal(response.status, 422, `${code} must map to 422`)
    assert.equal(response.json.error.code, code)
    assertNoStore(response)
  }

  assert.equal(calls.start.length, 0)

  // The real service's empty-prompt refusal keeps its field through the route.
  const emptyPrompt = await handleRequest(
    service,
    makeRequest({ method: 'POST', path: runsPath(), body: startBody({ prompt: '   ' }) }),
  )

  assert.equal(emptyPrompt.status, 400)
  assert.equal(emptyPrompt.json.error.code, 'invalid-input')
  assert.equal(emptyPrompt.json.error.field, 'prompt')
  assert.equal(calls.start.length, 0)
})

test('every documented app error code maps to its status and envelope', async () => {
  const table = [
    ['invalid-input', 400, 'prompt'],
    ['invalid-json', 400, null],
    ['unsupported-template', 422, null],
    ['unsupported-session', 422, null],
    ['unsupported-approval', 422, null],
    ['active-run-conflict', 409, null],
    ['stale-revision', 409, null],
    ['workspace-not-found', 404, null],
    ['run-not-found', 404, null],
    ['artifact-not-found', 404, null],
    ['forbidden', 403, null],
    ['not-found', 404, null],
    ['internal', 500, null],
  ]

  for (const [code, status, field] of table) {
    const error = new AppError(code, `refused: ${code}`, field)
    const { service, calls } = fakeServiceWithError(error)
    const response = await handleRequest(service, makeRequest())

    assert.equal(response.status, status, `${code} must map to HTTP ${status}`)
    assert.equal(response.text, null)
    assert.equal(response.json.error.code, code)
    assert.equal(response.json.error.message, `refused: ${code}`)

    if (field === null) {
      assert.equal('field' in response.json.error, false)
    } else {
      assert.equal(response.json.error.field, field)
    }

    assertNoStore(response)
    assert.deepEqual(calls, ['listRuns'])
  }
})

test('unexpected service failures become a safe 500 internal envelope', async () => {
  const secret = new Error('secret path /home/private/run-record.json')
  const { service } = fakeServiceWithError(secret)
  const response = await handleRequest(service, makeRequest())

  assert.equal(response.status, 500)
  assert.equal(response.json.error.code, 'internal')
  assert.equal(response.json.error.message, 'The run service could not complete the request.')
  assert.equal(JSON.stringify(response.json).includes('secret'), false)
  assert.equal(JSON.stringify(response.json).includes('/home/private'), false)
  assertNoStore(response)

  const { service: nonErrorService } = fakeServiceWithError('a thrown string')
  const nonError = await handleRequest(nonErrorService, makeRequest())

  assert.equal(nonError.status, 500)
  assert.equal(nonError.json.error.code, 'internal')
  assert.equal(JSON.stringify(nonError.json).includes('a thrown string'), false)
})

test('POST bodies must be JSON objects with exactly the documented fields', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const post = body =>
    handleRequest(service, makeRequest({ method: 'POST', path: runsPath(), body }))

  for (const body of [null, '', '{', 'not json']) {
    const response = await post(body)

    assert.equal(response.status, 400, `body ${String(body)}`)
    assert.equal(response.json.error.code, 'invalid-json')
    assertNoStore(response)
  }

  for (const body of ['null', '[]', '"text"', '5']) {
    const response = await post(body)

    assert.equal(response.status, 400, `body ${body}`)
    assert.equal(response.json.error.code, 'invalid-input')
    assert.equal(response.json.error.message, 'The request body must be a JSON object.')
  }

  const withoutPrompt = {
    workItemId: START_INPUT.workItemId,
    templateId: START_INPUT.templateId,
    approvalMode: START_INPUT.approvalMode,
    session: START_INPUT.session,
  }

  const cases = [
    [{ ...START_INPUT, prompt: 7 }, 'prompt'],
    [withoutPrompt, 'prompt'],
    [{ ...START_INPUT, extra: true }, 'extra'],
    [{ ...START_INPUT, session: { ...START_INPUT.session, extra: true } }, 'session.extra'],
    [{ ...START_INPUT, session: { ...START_INPUT.session, mode: 5 } }, 'session.mode'],
    [{ ...START_INPUT, session: null }, 'session'],
  ]

  for (const [value, field] of cases) {
    const response = await post(JSON.stringify(value))

    assert.equal(response.status, 400, `field ${field}`)
    assert.equal(response.json.error.code, 'invalid-input')
    assert.equal(response.json.error.field, field)
  }

  assert.equal(calls.start.length, 0)
})

test('cancel bodies require an integer expectedRevision and reject unknown fields', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const post = body =>
    handleRequest(service, makeRequest({ method: 'POST', path: cancelPath(), body }))

  for (const body of [null, '', '{']) {
    const response = await post(body)

    assert.equal(response.status, 400)
    assert.equal(response.json.error.code, 'invalid-json')
  }

  const cases = [
    [{}, 'expectedRevision'],
    [{ expectedRevision: '1' }, 'expectedRevision'],
    [{ expectedRevision: 1.5 }, 'expectedRevision'],
    [{ expectedRevision: true }, 'expectedRevision'],
    [{ expectedRevision: 1, extra: true }, 'extra'],
  ]

  for (const [value, field] of cases) {
    const response = await post(JSON.stringify(value))

    assert.equal(response.status, 400, `field ${field}`)
    assert.equal(response.json.error.code, 'invalid-input')
    assert.equal(response.json.error.field, field)
  }

  assert.equal(calls.cancel.length, 0)
})

test('POST bodies are capped at 32 KiB of UTF-8 bytes', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const post = body =>
    handleRequest(service, makeRequest({ method: 'POST', path: runsPath(), body }))

  const overAscii = await post(startBody({ prompt: 'a'.repeat(MAX_ROUTE_BODY_BYTES) }))

  assert.equal(overAscii.status, 400)
  assert.equal(overAscii.json.error.code, 'invalid-input')
  assert.equal(overAscii.json.error.message, `Request body exceeds ${MAX_ROUTE_BODY_BYTES} bytes.`)

  // 20,000 two-byte code points is over the cap although the string is shorter.
  const overMultibyte = await post(startBody({ prompt: 'é'.repeat(20_000) }))

  assert.equal(overMultibyte.status, 400)
  assert.equal(overMultibyte.json.error.code, 'invalid-input')
  assert.equal(calls.start.length, 0)

  const base = startBody({ prompt: '' })
  const padding = MAX_ROUTE_BODY_BYTES - Buffer.byteLength(base, 'utf8')
  const exact = startBody({ prompt: 'a'.repeat(padding) })

  assert.equal(Buffer.byteLength(exact, 'utf8'), MAX_ROUTE_BODY_BYTES)

  const accepted = await post(exact)

  assert.equal(accepted.status, 201)
  assert.equal(calls.start.length, 1)

  // A GET body is never read or size-checked against the POST body contract.
  const getWithBody = await handleRequest(
    service,
    makeRequest({ path: runsPath(), body: 'x'.repeat(MAX_ROUTE_BODY_BYTES + 1) }),
  )

  assert.equal(getWithBody.status, 200)
})

test('unknown methods and paths return the typed not-found envelope without touching the service', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const requests = [
    makeRequest({ method: 'DELETE', path: runsPath() }),
    makeRequest({ method: 'POST', path: runPath() }),
    makeRequest({ method: 'GET', path: cancelPath() }),
    makeRequest({ method: 'POST', path: artifactPath('art-brief') }),
    makeRequest({ path: `${HOST_ROUTE_PREFIX}` }),
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/unknown` }),
    makeRequest({ path: `${runPath()}/extra` }),
    makeRequest({ path: '/elsewhere/workspaces/ws-1/runs' }),
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/workspaces/ws-1` }),
  ]

  for (const request of requests) {
    const response = await handleRequest(service, request)

    assert.equal(response.status, 404, `${request.method} ${request.path}`)
    assert.equal(response.json.error.code, 'not-found')
    assertNoStore(response)
  }

  assert.deepEqual(calls.list, [])
  assert.deepEqual(calls.get, [])
  assert.deepEqual(calls.start, [])
  assert.deepEqual(calls.cancel, [])
  assert.deepEqual(calls.readArtifact, [])
  assert.deepEqual(calls.resolveWorkspace, [])
})

test('encoded workspace, run, and artifact ids are URL-decoded for the service', async () => {
  const workspaceId = 'ws one'
  const runId = 'run one'
  const ref = makeArtifact({ id: 'art one' })
  const record = makeRecord({ workspaceId, id: runId, artifacts: [ref] })

  const { engine, calls } = makeEngine({
    records: [[runId, record]],
    workspaces: [[workspaceId, '/workspaces/ws one']],
    artifacts: [[ref.id, encoder.encode('# Brief\n')]],
  })

  const service = createFactoryService(engine)

  const list = await handleRequest(service, makeRequest({ path: runsPath(workspaceId) }))

  assert.equal(list.status, 200)
  assert.deepEqual(calls.list, [workspaceId])

  const detail = await handleRequest(service, makeRequest({ path: runPath(runId, workspaceId) }))

  assert.equal(detail.status, 200)
  assert.equal(detail.json.run.id, runId)

  const artifact = await handleRequest(
    service,
    makeRequest({ path: artifactPath(ref.id, runId, workspaceId) }),
  )

  assert.equal(artifact.status, 200)
  assert.equal(artifact.text, '# Brief\n')
})

function makeNodeResponse() {
  const res = {
    statusCode: 0,
    headers: {},
    body: '',
    destroyed: false,
    ended: false,
    setHeader(name, value) {
      res.headers[name.toLowerCase()] = String(value)
    },
    end(body = '') {
      res.body = body
      res.ended = true
    },
  }

  return res
}

function nodeRequest({ method, url, chunks = [] }) {
  return {
    method,
    url,
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk
    },
  }
}

test('the Node adapter enforces owner, reads bounded bodies, and writes typed responses', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)
  const registrations = []

  registerHostRoutes(
    {
      webServer: {
        register(route) {
          registrations.push(route)

          return () => {}
        },
      },
    },
    service,
  )

  const handler = registrations[0].handler

  // Owner GET: query stripped, JSON written with no-store and content-length.
  const listRes = makeNodeResponse()

  await handler(nodeRequest({ method: 'GET', url: `${runsPath()}?x=1` }), listRes, {
    principal: { kind: 'owner' },
  })

  assert.equal(listRes.statusCode, 200)
  assert.equal(listRes.headers['content-type'], JSON_TYPE)
  assert.equal(listRes.headers['cache-control'], 'no-store')
  assert.equal(listRes.headers['content-length'], String(Buffer.byteLength(listRes.body, 'utf8')))
  assert.equal(JSON.parse(listRes.body).runs[0].id, RUN_ID)
  assert.equal(calls.list.length, 1)

  // Missing or non-owner peer: 403 and no service call.
  const noPeer = makeNodeResponse()

  await handler(nodeRequest({ method: 'GET', url: runsPath() }), noPeer)

  assert.equal(noPeer.statusCode, 403)
  assert.equal(JSON.parse(noPeer.body).error.code, 'forbidden')

  const viewer = makeNodeResponse()

  await handler(nodeRequest({ method: 'GET', url: runsPath() }), viewer, {
    principal: { kind: 'viewer' },
  })

  assert.equal(viewer.statusCode, 403)
  assert.equal(calls.list.length, 1)

  // Owner POST with a chunked body.
  const body = startBody()
  const startRes = makeNodeResponse()

  await handler(
    nodeRequest({
      method: 'POST',
      url: runsPath(),
      chunks: [Buffer.from(body.slice(0, 12)), Buffer.from(body.slice(12))],
    }),
    startRes,
    { principal: { kind: 'owner' } },
  )

  assert.equal(startRes.statusCode, 201)
  assert.equal(JSON.parse(startRes.body).run.id, RUN_ID)
  assert.equal(calls.start.length, 1)

  // An oversized body is rejected by the adapter before the service is called.
  const bigRes = makeNodeResponse()

  await handler(
    nodeRequest({
      method: 'POST',
      url: runsPath(),
      chunks: [Buffer.alloc(MAX_ROUTE_BODY_BYTES + 1, 0x61)],
    }),
    bigRes,
    { principal: { kind: 'owner' } },
  )

  assert.equal(bigRes.statusCode, 400)
  assert.equal(JSON.parse(bigRes.body).error.code, 'invalid-input')
  assert.equal(JSON.parse(bigRes.body).error.message, `Request body exceeds ${MAX_ROUTE_BODY_BYTES} bytes.`)
  assert.equal(calls.start.length, 1)
})

test('the route layer only calls the app service and never imports run storage', () => {
  const source = readFileSync(new URL('../src/host/routes.ts', import.meta.url), 'utf8')
  const specifiers = [...source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map(match => match[1])

  for (const specifier of specifiers) {
    assert.equal(specifier.startsWith('node:fs'), false, 'routes.ts must not touch the filesystem')
    assert.equal(specifier.includes('storage'), false, `routes.ts must not import ${specifier}`)
    assert.equal(specifier.includes('domain'), false, `routes.ts must not import ${specifier}`)
    assert.equal(specifier.includes('records'), false, `routes.ts must not import ${specifier}`)
  }

  assert.equal(source.includes('storageDomain'), false)
  assert.equal(source.includes('createRecordsAdapter'), false)
  assert.equal(source.includes('table('), false)
})

const PLAN_DECISION_BODY = {
  expectedRevision: 3,
  requestId: 'plan-request-run-1-1',
  planRevision: 1,
  planHash: 'a'.repeat(64),
  outcome: 'approve',
}

test('plan-decision and plan-models routes validate the body and call the service', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const decision = await handleRequest(service, {
    ...makeRequest({ method: 'POST', path: `${runPath()}/plan-decision` }),
    body: JSON.stringify(PLAN_DECISION_BODY),
  })

  assert.equal(decision.status, 200)
  assert.equal(calls.decidePlan.length, 1)
  assert.deepEqual(calls.decidePlan[0], {
    runId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    expectedRevision: 3,
    requestId: PLAN_DECISION_BODY.requestId,
    planRevision: 1,
    planHash: PLAN_DECISION_BODY.planHash,
    outcome: 'approve',
    message: null,
  })
  assertNoStore(decision)

  const changes = await handleRequest(service, {
    ...makeRequest({ method: 'POST', path: `${runPath()}/plan-decision` }),
    body: JSON.stringify({
      ...PLAN_DECISION_BODY,
      outcome: 'request_changes',
      message: 'Split the task.',
    }),
  })

  assert.equal(changes.status, 200)
  assert.equal(calls.decidePlan[1].message, 'Split the task.')

  const models = await handleRequest(service, {
    ...makeRequest({ method: 'POST', path: `${runPath()}/plan-models` }),
    body: JSON.stringify({
      expectedRevision: 3,
      requestId: 'plan-request-run-1-1',
      planRevision: 1,
      planHash: 'a'.repeat(64),
      roleModels: { core: 'test/model-a' },
    }),
  })

  assert.equal(models.status, 200)
  assert.deepEqual(calls.setPlanRoleModels[0].roleModels, { core: 'test/model-a' })
})

test('plan routes reject unknown fields, bad outcomes, and non-POST methods', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const unknown = await handleRequest(service, {
    ...makeRequest({ method: 'POST', path: `${runPath()}/plan-decision` }),
    body: JSON.stringify({ ...PLAN_DECISION_BODY, extra: true }),
  })

  assert.equal(unknown.status, 400)
  assert.equal(unknown.json.error.code, 'invalid-input')
  assert.equal(unknown.json.error.field, 'extra')

  const badOutcome = await handleRequest(service, {
    ...makeRequest({ method: 'POST', path: `${runPath()}/plan-decision` }),
    body: JSON.stringify({ ...PLAN_DECISION_BODY, outcome: 'maybe' }),
  })

  assert.equal(badOutcome.status, 400)

  const getDecision = await handleRequest(service, {
    ...makeRequest({ method: 'GET', path: `${runPath()}/plan-decision` }),
  })

  assert.equal(getDecision.status, 404)

  assert.equal(calls.decidePlan.length, 0)
})

test('a stale plan decision maps to 409 and Light v4 run detail carries plan support', async () => {
  const { engine } = makeEngine({
    decidePlanError: new EngineError('stale-plan', 'The plan revision is stale.'),
    records: [
      [
        RUN_ID,
        makeRecord({
          templateVersion: 4,
          templateId: 'light',
          approvalMode: 'human',
          plan: {
            revision: 1,
            graph: { tasks: [], roles: [] },
            roleModels: {},
            planHash: 'a'.repeat(64),
            requestId: 'plan-request-run-1-1',
            requestedAt: 1,
            approvedAt: null,
            approvalSource: null,
            decisions: [],
            spec: [],
          },
          tasks: [],
          taskAttempts: [],
        }),
      ],
    ],
  })

  const service = createFactoryService(engine)

  const stale = await handleRequest(service, {
    ...makeRequest({ method: 'POST', path: `${runPath()}/plan-decision` }),
    body: JSON.stringify(PLAN_DECISION_BODY),
  })

  assert.equal(stale.status, 409)
  assert.equal(stale.json.error.code, 'stale-plan')

  const detail = await handleRequest(service, {
    ...makeRequest({ method: 'GET', path: runPath() }),
  })

  assert.equal(detail.status, 200)
  assert.equal(detail.json.run.plan.requestId, 'plan-request-run-1-1')
  assert.equal(detail.json.run.planSupport.models[0].model, 'model-a')
})

test('start accepts delivery, issue, and title while GitHub routes expose status and issue previews', async () => {
  const { engine, calls } = makeEngine()
  const service = createFactoryService(engine)

  const started = await handleRequest(
    service,
    makeRequest({
      method: 'POST',
      path: runsPath(),
      body: startBody({
        delivery: { mode: 'github-pr', draft: true, baseBranch: 'main' },
        title: 'Add the feature',
        roleModels: { planner: 'test/model-a' },
      }),
    }),
  )

  assert.equal(started.status, 201)
  assert.deepEqual(calls.start[0].delivery, { mode: 'github-pr', draft: true, baseBranch: 'main' })
  assert.equal(calls.start[0].title, 'Add the feature')
  assert.deepEqual(calls.start[0].roleModels, { planner: 'test/model-a' })

  const support = await handleRequest(
    service,
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/workspaces/${WORKSPACE_ID}/agent-support` }),
  )

  assert.equal(support.status, 200)
  assert.equal(support.json.agentSupport.defaultModel, 'test/model-a')

  const availability = await handleRequest(
    service,
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/workspaces/${WORKSPACE_ID}/github` }),
  )

  assert.equal(availability.status, 200)
  assert.equal(availability.json.github.repository.owner, 'acme')
  assert.equal(availability.json.github.gh.authenticated, true)
  assert.deepEqual(calls.githubAvailability, [WORKSPACE_ID])

  const delivery = await handleRequest(
    service,
    makeRequest({ method: 'POST', path: `${runPath()}/delivery`, body: null }),
  )

  assert.equal(delivery.status, 200)
  assert.deepEqual(calls.retryDelivery, [RUN_ID])
})

function makeGitHubFake(overrides = {}) {
  const calls = { pat: [], list: [], create: [], connect: [], unlink: [], clone: [], cloneJob: [] }

  const repository = {
    id: 42,
    owner: 'acme',
    name: 'demo',
    fullName: 'acme/demo',
    htmlUrl: 'https://github.com/acme/demo',
    defaultBranch: 'main',
    private: true,
    archived: false,
    canPush: true,
  }

  const connection = {
    workspaceId: WORKSPACE_ID,
    link: null,
    git: {
      workspacePath: '/workspaces/ws-1',
      isRepository: true,
      repositoryRoot: '/workspaces/ws-1',
      nested: false,
      originUrl: null,
      remotes: [],
      baseBranch: 'main',
    },
    requiresInit: false,
    requiresReplaceRemote: false,
  }

  const auth = {
    signedIn: true,
    account: { id: 1, login: 'alice', name: null, avatarUrl: null },
    source: 'pat',
    scopes: ['repo'],
    deviceFlowAvailable: true,
    defaultCloneParent: '/home/alice/GitHub',
  }

  const flow = {
    flowId: 'flow-1',
    state: 'pending',
    userCode: 'ABCD-1234',
    verificationUri: 'https://github.com/login/device',
    expiresAt: 1_900_000,
    intervalSeconds: 5,
    message: null,
  }

  const job = {
    jobId: 'job-1',
    state: 'running',
    repository: { owner: 'acme', repo: 'demo', fullName: 'acme/demo' },
    directory: '/home/alice/GitHub/demo',
    workspaceId: null,
    workspaceTitle: 'demo',
    error: null,
    startedAt: 1,
    finishedAt: null,
  }

  const service = {
    authStatus: async () => auth,
    startDeviceFlow: async () => flow,
    deviceFlowStatus: async () => flow,
    cancelDeviceFlow: async () => ({ ...flow, state: 'cancelled' }),
    signInWithPat: async token => {
      calls.pat.push(token)

      return auth
    },
    disconnect: async () => ({ ...auth, signedIn: false, account: null, source: null, scopes: null }),
    listRepositories: async page => {
      calls.list.push(page)

      return { repositories: [repository], page, hasMore: true }
    },
    createRepository: async input => {
      calls.create.push(input)

      return repository
    },
    connection: async () => connection,
    connect: async (workspaceId, input) => {
      calls.connect.push({ workspaceId, input })

      if (overrides.conflict === true) {
        throw new AppError('github-remote-conflict', 'origin conflicts')
      }

      return connection
    },
    unlink: async workspaceId => {
      calls.unlink.push(workspaceId)

      return connection
    },
    startClone: async input => {
      calls.clone.push(input)

      return job
    },
    cloneJob: async jobId => {
      calls.cloneJob.push(jobId)

      return { ...job, state: 'succeeded', workspaceId: 'ws-cloned' }
    },
  }

  return { service, calls, auth, flow, job }
}

test('GitHub account routes reject non-owners before any service call', async () => {
  const github = makeGitHubFake()
  const service = createFactoryService(makeEngine().engine, github.service)

  const response = await handleRequest(
    service,
    makeRequest({ principalKind: 'viewer', path: `${HOST_ROUTE_PREFIX}/github/auth` }),
  )

  assert.equal(response.status, 403)
  assert.equal(response.json.error.code, 'forbidden')
})

test('the removed GitHub issue route is no longer reachable', async () => {
  const github = makeGitHubFake()
  const service = createFactoryService(makeEngine().engine, github.service)

  const response = await handleRequest(
    service,
    makeRequest({
      method: 'POST',
      path: `${HOST_ROUTE_PREFIX}/workspaces/${WORKSPACE_ID}/github/issue`,
      body: JSON.stringify({ reference: 'acme/demo#7' }),
    }),
  )

  assert.equal(response.status, 404)
  assert.equal(response.json.error.code, 'not-found')
})

test('GitHub account routes return status and never echo a PAT', async () => {
  const github = makeGitHubFake()
  const service = createFactoryService(makeEngine().engine, github.service)

  const status = await handleRequest(
    service,
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/github/auth` }),
  )

  assert.equal(status.status, 200)
  assert.equal(status.json.auth.account.login, 'alice')
  assert.equal('accessToken' in status.json.auth, false)

  const saved = await handleRequest(
    service,
    makeRequest({
      method: 'POST',
      path: `${HOST_ROUTE_PREFIX}/github/auth/pat`,
      body: JSON.stringify({ token: 'super-secret-pat' }),
    }),
  )

  assert.equal(saved.status, 200)
  assert.deepEqual(github.calls.pat, ['super-secret-pat'])
  assert.equal(JSON.stringify(saved.json).includes('super-secret-pat'), false)

  const flowStart = await handleRequest(
    service,
    makeRequest({ method: 'POST', path: `${HOST_ROUTE_PREFIX}/github/auth/device` }),
  )

  assert.equal(flowStart.status, 200)
  assert.equal(flowStart.json.flow.userCode, 'ABCD-1234')
  assert.equal('deviceCode' in flowStart.json.flow, false)

  const flowStatus = await handleRequest(
    service,
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/github/auth/device/flow-1` }),
  )

  assert.equal(flowStatus.status, 200)

  const flowCancel = await handleRequest(
    service,
    makeRequest({ method: 'POST', path: `${HOST_ROUTE_PREFIX}/github/auth/device/flow-1/cancel` }),
  )

  assert.equal(flowCancel.json.flow.state, 'cancelled')

  const disconnected = await handleRequest(
    service,
    makeRequest({ method: 'POST', path: `${HOST_ROUTE_PREFIX}/github/auth/disconnect` }),
  )

  assert.equal(disconnected.json.auth.signedIn, false)
})

test('GitHub repository routes page, create, and validate strict bodies', async () => {
  const github = makeGitHubFake()
  const service = createFactoryService(makeEngine().engine, github.service)

  const list = await handleRequest(
    service,
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/github/repos?page=2` }),
  )

  assert.equal(list.status, 200)
  assert.equal(list.json.page, 2)
  assert.equal(list.json.hasMore, true)
  assert.deepEqual(github.calls.list, [2])

  const badPage = await handleRequest(
    service,
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/github/repos?page=abc` }),
  )

  assert.equal(badPage.status, 400)
  assert.equal(badPage.json.error.code, 'invalid-input')

  const created = await handleRequest(
    service,
    makeRequest({
      method: 'POST',
      path: `${HOST_ROUTE_PREFIX}/github/repos`,
      body: JSON.stringify({ name: 'demo', description: 'd', private: false }),
    }),
  )

  assert.equal(created.status, 201)
  assert.equal(created.json.repository.fullName, 'acme/demo')
  assert.deepEqual(github.calls.create[0], { name: 'demo', description: 'd', private: false })

  const unknown = await handleRequest(
    service,
    makeRequest({
      method: 'POST',
      path: `${HOST_ROUTE_PREFIX}/github/repos`,
      body: JSON.stringify({ name: 'demo', token: 'secret' }),
    }),
  )

  assert.equal(unknown.status, 400)
  assert.equal(unknown.json.error.code, 'invalid-input')
})

test('GitHub connection and clone routes delegate and map typed errors', async () => {
  const github = makeGitHubFake()
  const service = createFactoryService(makeEngine().engine, github.service)
  const connectionPath = `${HOST_ROUTE_PREFIX}/workspaces/${WORKSPACE_ID}/github/connection`
  const read = await handleRequest(service, makeRequest({ path: connectionPath }))

  assert.equal(read.status, 200)
  assert.equal(read.json.connection.workspaceId, WORKSPACE_ID)

  const connected = await handleRequest(
    service,
    makeRequest({
      method: 'PUT',
      path: connectionPath,
      body: JSON.stringify({ owner: 'acme', repo: 'demo', replaceRemote: true, initGit: true }),
    }),
  )

  assert.equal(connected.status, 200)
  assert.deepEqual(github.calls.connect[0], {
    workspaceId: WORKSPACE_ID,
    input: { owner: 'acme', repo: 'demo', replaceRemote: true, initGit: true },
  })

  const unlinked = await handleRequest(service, makeRequest({ method: 'DELETE', path: connectionPath }))

  assert.equal(unlinked.status, 200)
  assert.deepEqual(github.calls.unlink, [WORKSPACE_ID])

  const cloneStart = await handleRequest(
    service,
    makeRequest({
      method: 'POST',
      path: `${HOST_ROUTE_PREFIX}/github/clones`,
      body: JSON.stringify({
        owner: 'acme',
        repo: 'demo',
        parentDirectory: '/home/alice/GitHub',
      }),
    }),
  )

  assert.equal(cloneStart.status, 202)
  assert.equal(cloneStart.json.job.jobId, 'job-1')
  assert.deepEqual(github.calls.clone[0], {
    owner: 'acme',
    repo: 'demo',
    parentDirectory: '/home/alice/GitHub',
    directoryName: undefined,
  })

  const cloneStatus = await handleRequest(
    service,
    makeRequest({ path: `${HOST_ROUTE_PREFIX}/github/clones/job-1` }),
  )

  assert.equal(cloneStatus.status, 200)
  assert.equal(cloneStatus.json.job.state, 'succeeded')

  const conflicting = createFactoryService(makeEngine().engine, makeGitHubFake({ conflict: true }).service)

  const conflict = await handleRequest(
    conflicting,
    makeRequest({
      method: 'PUT',
      path: connectionPath,
      body: JSON.stringify({ owner: 'acme', repo: 'other' }),
    }),
  )

  assert.equal(conflict.status, 409)
  assert.equal(conflict.json.error.code, 'github-remote-conflict')
})
