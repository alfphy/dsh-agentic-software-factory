import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HostRunClientError,
  createHostRunClient,
  isHostRunClientError,
} from '../src/ui/run/hostRunClient.ts'
import {
  HOST_RUNS_POLL_INTERVAL_MS,
  createHostRunsController,
} from '../src/ui/run/useHostRuns.ts'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function summaryOf(id, overrides = {}) {
  return {
    id,
    number: 1,
    workItemId: 'wi-1',
    templateId: 'plan',
    templateVersion: 2,
    state: 'queued',
    activeStageId: null,
    createdAt: 1_000,
    finishedAt: null,
    revision: 1,
    blocked: null,
    stageCount: 3,
    passedStageCount: 0,
    unreviewed: false,
    ...overrides,
  }
}

function detailOf(run, overrides = {}) {
  return {
    ...run,
    prompt: 'Do the thing',
    approvalMode: 'auto',
    session: { mode: 'new', mainSessionId: null },
    stages: [
      {
        id: 'brief',
        name: 'Brief',
        description: 'Write the brief',
        output: 'brief',
        state: 'queued',
        attemptCount: 0,
      },
    ],
    attempts: [],
    artifacts: [],
    ...overrides,
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Record every fetch call; `respond` supplies the next response. */
function recorder(respond) {
  const calls = []

  return {
    calls,
    fetch: async (url, init) => {
      calls.push({ url, init })

      return respond(url, init, calls.length)
    },
  }
}

function deferred() {
  let resolve
  let reject

  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

/** Build a fake HostRunClient from per-method handlers and record every call. */
function makeClient(handlers = {}) {
  const calls = []

  return {
    calls,
    client: {
      listRuns(workspaceId, options) {
        calls.push({ method: 'listRuns', workspaceId, signal: options?.signal })

        return handlers.listRuns
          ? handlers.listRuns(workspaceId, options)
          : Promise.resolve([])
      },
      getRun(workspaceId, runId, options) {
        calls.push({ method: 'getRun', workspaceId, runId, signal: options?.signal })

        return handlers.getRun
          ? handlers.getRun(runId, options)
          : Promise.resolve(null)
      },
      startRun(workspaceId, input, options) {
        calls.push({ method: 'startRun', workspaceId, input, signal: options?.signal })

        return handlers.startRun
          ? handlers.startRun(input, options)
          : Promise.resolve(null)
      },
      cancelRun(workspaceId, runId, input, options) {
        calls.push({ method: 'cancelRun', workspaceId, runId, input, signal: options?.signal })

        return handlers.cancelRun
          ? handlers.cancelRun(runId, input, options)
          : Promise.resolve(null)
      },
      readArtifact() {
        throw new Error('the runs controller must not read artifacts')
      },
    },
  }
}

function methodCalls(calls, method) {
  return calls.filter(call => call.method === method)
}

function methodsOf(calls) {
  return calls.map(call => call.method)
}

/** Let every pending microtask (and fake fetch resolution) settle. */
async function settle() {
  await new Promise(resolve => setImmediate(resolve))
}

async function rejectsWith(promise, label) {
  let caught = null

  try {
    await promise
  } catch (error) {
    caught = error
  }

  assert.ok(caught !== null, `${label}: promise should have rejected`)

  return caught
}

// ---------------------------------------------------------------------------
// HostRunClient: routes, method, body, credentials, cache
// ---------------------------------------------------------------------------

test('client list and detail requests use same-origin GETs with no-store and encoded path ids', async () => {
  const run = summaryOf('run-1')
  const detail = detailOf(run)

  const { calls, fetch } = recorder((url) =>
    url.endsWith('/runs') ? jsonResponse({ runs: [run] }) : jsonResponse({ run: detail }),
  )

  const client = createHostRunClient({ fetch })

  const runs = await client.listRuns('ws 1')

  assert.deepEqual(runs, [run])
  assert.equal(calls[0].url, '/software-factory/workspaces/ws%201/runs')
  assert.equal(calls[0].init.method, 'GET')
  assert.equal(calls[0].init.credentials, 'same-origin')
  assert.equal(calls[0].init.cache, 'no-store')
  assert.deepEqual(calls[0].init.headers, { Accept: 'application/json' })
  assert.equal('body' in calls[0].init, false)

  const loaded = await client.getRun('ws 1', 'run/1')

  assert.deepEqual(loaded, detail)
  assert.equal(calls[1].url, '/software-factory/workspaces/ws%201/runs/run%2F1')
  assert.equal(calls[1].init.method, 'GET')
  assert.equal(calls[1].init.credentials, 'same-origin')
  assert.equal(calls[1].init.cache, 'no-store')
})

test('client start and cancel POST JSON bodies with the documented shape', async () => {
  const created = summaryOf('run-9', { state: 'queued', revision: 1 })
  const cancelled = summaryOf('run-9', { state: 'cancelled', revision: 2 })

  const { calls, fetch } = recorder((url) =>
    url.endsWith('/cancel') ? jsonResponse({ run: cancelled }) : jsonResponse({ run: created }, 201),
  )

  const client = createHostRunClient({ fetch })

  const input = {
    workItemId: 'wi-1',
    prompt: 'Build it',
    templateId: 'plan',
    approvalMode: 'auto',
    session: { mode: 'new' },
  }

  const started = await client.startRun('ws-1', input)

  assert.deepEqual(started, created)
  assert.equal(calls[0].url, '/software-factory/workspaces/ws-1/runs')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.credentials, 'same-origin')
  assert.equal(calls[0].init.cache, 'no-store')
  assert.deepEqual(calls[0].init.headers, {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  })
  assert.equal(calls[0].init.body, JSON.stringify(input))
  assert.deepEqual(JSON.parse(calls[0].init.body), input)

  const result = await client.cancelRun('ws-1', 'run-9', { expectedRevision: 1 })

  assert.deepEqual(result, cancelled)
  assert.equal(calls[1].url, '/software-factory/workspaces/ws-1/runs/run-9/cancel')
  assert.equal(calls[1].init.method, 'POST')
  assert.equal(calls[1].init.body, JSON.stringify({ expectedRevision: 1 }))
  assert.equal(calls[1].init.credentials, 'same-origin')
  assert.equal(calls[1].init.cache, 'no-store')
})

test('client reads artifact Markdown bytes from the referenced route', async () => {
  const markdown = '# Brief\n\nA byte-exact body.\n'

  const { calls, fetch } = recorder(() =>
    new Response(markdown, {
      status: 200,
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    }),
  )

  const client = createHostRunClient({ fetch })

  const text = await client.readArtifact('ws-1', 'run-1', 'art/1')

  assert.equal(text, markdown)
  assert.equal(calls[0].url, '/software-factory/workspaces/ws-1/runs/run-1/artifacts/art%2F1')
  assert.equal(calls[0].init.method, 'GET')
  assert.equal(calls[0].init.credentials, 'same-origin')
  assert.equal(calls[0].init.cache, 'no-store')
  assert.deepEqual(calls[0].init.headers, { Accept: 'text/markdown' })
})

test('client supports a custom route prefix and forwards an AbortSignal', async () => {
  const { calls, fetch } = recorder(() => jsonResponse({ runs: [] }))
  const client = createHostRunClient({ fetch, basePath: '/custom/prefix/' })
  const abort = new AbortController()

  await client.listRuns('ws-1', { signal: abort.signal })

  assert.equal(calls[0].url, '/custom/prefix/workspaces/ws-1/runs')
  assert.equal(calls[0].init.signal, abort.signal)
})

test('client maps every typed error envelope code to HostRunClientError', async () => {
  const cases = [
    ['invalid-input', 400, 'prompt'],
    ['invalid-json', 400, null],
    ['unsupported-template', 422, 'templateId'],
    ['unsupported-session', 422, 'session'],
    ['unsupported-approval', 422, 'approvalMode'],
    ['active-run-conflict', 409, null],
    ['stale-revision', 409, 'expectedRevision'],
    ['workspace-not-found', 404, null],
    ['run-not-found', 404, null],
    ['artifact-not-found', 404, null],
    ['forbidden', 403, null],
    ['not-found', 404, null],
    ['internal', 500, null],
  ]

  for (const [code, status, field] of cases) {
    const { fetch } = recorder(() =>
      jsonResponse({ error: { code, message: `message:${code}`, field } }, status),
    )

    const client = createHostRunClient({ fetch })
    const error = await rejectsWith(client.listRuns('ws-1'), code)

    assert.ok(error instanceof HostRunClientError, `${code} must map to HostRunClientError`)
    assert.equal(isHostRunClientError(error), true)
    assert.equal(error.name, 'HostRunClientError')
    assert.equal(error.code, code)
    assert.equal(error.status, status)
    assert.equal(error.field, field)
    assert.equal(error.message, `message:${code}`)
  }
})

test('client maps fetch and body-read failures to network errors and aborts to aborted', async () => {
  const offline = createHostRunClient({
    fetch: async () => {
      throw new TypeError('fetch failed')
    },
  })

  const network = await rejectsWith(offline.listRuns('ws-1'), 'network')

  assert.equal(network.code, 'network')
  assert.equal(network.status, null)
  assert.equal(network.field, null)
  assert.ok(network.cause instanceof TypeError)

  const brokenBody = createHostRunClient({
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => {
        throw new Error('body read failed')
      },
    }),
  })

  const broken = await rejectsWith(brokenBody.listRuns('ws-1'), 'body')

  assert.equal(broken.code, 'network')

  const abort = new AbortController()

  const hanging = createHostRunClient({
    fetch: (url, init) =>
      new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      }),
  })

  const pending = hanging.listRuns('ws-1', { signal: abort.signal })

  abort.abort()

  const aborted = await rejectsWith(pending, 'abort')

  assert.equal(aborted.code, 'aborted')
  assert.equal(aborted.status, null)
})

test('client maps malformed success bodies and non-envelope failures to invalid-response', async () => {
  const listCases = [
    ['not json', new Response('<html>nope</html>', { status: 200 })],
    ['missing runs', jsonResponse({ nope: true })],
    ['runs not an array', jsonResponse({ runs: 'nope' })],
    ['json null', new Response('null', { status: 200 })],
  ]

  for (const [label, response] of listCases) {
    const client = createHostRunClient({ fetch: async () => response })
    const error = await rejectsWith(client.listRuns('ws-1'), label)

    assert.equal(error.code, 'invalid-response', label)
    assert.equal(error.status, 200, label)
  }

  const detail = createHostRunClient({ fetch: async () => jsonResponse({ run: null }) })
  const detailError = await rejectsWith(detail.getRun('ws-1', 'run-1'), 'detail')

  assert.equal(detailError.code, 'invalid-response')

  const proxy = createHostRunClient({
    fetch: async () => new Response('<html>bad gateway</html>', { status: 502 }),
  })

  const proxyError = await rejectsWith(proxy.listRuns('ws-1'), 'proxy')

  assert.equal(proxyError.code, 'invalid-response')
  assert.equal(proxyError.status, 502)

  const unknownCode = createHostRunClient({
    fetch: async () =>
      jsonResponse({ error: { code: 'brand-new-code', message: 'nope' } }, 400),
  })

  const unknownError = await rejectsWith(unknownCode.startRun('ws-1', {}), 'unknown code')

  assert.equal(unknownError.code, 'invalid-response')
  assert.equal(unknownError.status, 400)

  const badMessage = createHostRunClient({
    fetch: async () => jsonResponse({ error: { code: 'invalid-input', message: 42 } }, 400),
  })

  const badMessageError = await rejectsWith(badMessage.cancelRun('ws-1', 'run-1', {}), 'bad message')

  assert.equal(badMessageError.code, 'invalid-response')
})

// ---------------------------------------------------------------------------
// Controller: initial load, selection, detail
// ---------------------------------------------------------------------------

test('start loads the list, selects the first run, and loads its detail', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const newest = summaryOf('run-2', { state: 'running', number: 2, revision: 4 })
  const older = summaryOf('run-1', { state: 'completed', number: 1 })

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve([newest, older]),
    getRun: runId => Promise.resolve(detailOf(runId === 'run-2' ? newest : older)),
  })

  const controller = createHostRunsController(client, 'ws-1')
  const before = controller.getSnapshot()

  assert.equal(before.workspaceId, 'ws-1')
  assert.equal(before.loaded, false)
  assert.equal(before.loading, true)
  assert.deepEqual(before.runs, [])
  assert.equal(before.selectedRunId, null)
  assert.equal(before.detail, null)
  assert.equal(before.unavailable, false)

  const seen = []
  const unsubscribe = controller.subscribe(() => seen.push(controller.getSnapshot()))

  controller.start()
  await settle()

  const snapshot = controller.getSnapshot()

  assert.equal(snapshot.loaded, true)
  assert.equal(snapshot.loading, false)
  assert.equal(snapshot.unavailable, false)
  assert.equal(snapshot.error, null)
  assert.equal(snapshot.detailLoading, false)
  assert.equal(snapshot.selectedRunId, 'run-2')
  assert.deepEqual(snapshot.runs, [newest, older])
  assert.equal(snapshot.detail.id, 'run-2')
  assert.equal(calls.length, 2)
  assert.deepEqual(methodsOf(calls), ['listRuns', 'getRun'])
  assert.equal(calls[0].workspaceId, 'ws-1')
  assert.equal(calls[1].runId, 'run-2')
  assert.ok(calls[1].signal instanceof AbortSignal)
  assert.ok(seen.length >= 2, 'the controller publishes load progress')

  unsubscribe()
  controller.dispose()
})

test('a workspace without a host client stays idle and makes no requests', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const { calls, client } = makeClient({ listRuns: () => Promise.resolve([]) })
  const withoutClient = createHostRunsController(null, 'ws-1')
  const withoutWorkspace = createHostRunsController(client, '   ')

  withoutClient.start()
  withoutWorkspace.start()
  await settle()

  assert.equal(withoutClient.getSnapshot().loading, false)
  assert.equal(withoutClient.getSnapshot().loaded, false)
  assert.deepEqual(withoutClient.getSnapshot().runs, [])
  assert.equal(withoutWorkspace.getSnapshot().workspaceId, null)
  assert.deepEqual(calls, [])
  assert.equal(withoutWorkspace.getSnapshot().loading, false)

  withoutClient.dispose()
  withoutWorkspace.dispose()
})

test('each workspace controller keeps its own state and request scope', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const { calls, client } = makeClient({
    listRuns: workspaceId =>
      Promise.resolve([
        summaryOf(workspaceId === 'ws-1' ? 'run-a' : 'run-b', { state: 'completed' }),
      ]),
    getRun: runId => Promise.resolve(detailOf(summaryOf(runId, { state: 'completed' }))),
  })

  const first = createHostRunsController(client, 'ws-1')

  first.start()
  await settle()

  const second = createHostRunsController(client, 'ws-2')

  second.start()
  await settle()

  assert.deepEqual(
    calls.map(call => call.workspaceId),
    ['ws-1', 'ws-1', 'ws-2', 'ws-2'],
  )
  assert.equal(first.getSnapshot().workspaceId, 'ws-1')
  assert.equal(first.getSnapshot().runs[0].id, 'run-a')
  assert.equal(second.getSnapshot().workspaceId, 'ws-2')
  assert.equal(second.getSnapshot().runs[0].id, 'run-b')
  assert.equal(second.getSnapshot().detail.id, 'run-b')

  first.dispose()

  assert.equal(first.getSnapshot().workspaceId, 'ws-1')
  assert.equal(second.getSnapshot().loaded, true)
  assert.equal(second.getSnapshot().detail.id, 'run-b')

  second.dispose()
})

test('selecting a run loads its detail without refetching the list', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const first = summaryOf('run-1', { state: 'completed' })
  const second = summaryOf('run-2', { state: 'completed' })

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve([first, second]),
    getRun: runId => Promise.resolve(detailOf(runId === 'run-1' ? first : second)),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  assert.equal(controller.getSnapshot().detail.id, 'run-1')

  controller.selectRun('run-2')
  await settle()

  const snapshot = controller.getSnapshot()

  assert.equal(snapshot.selectedRunId, 'run-2')
  assert.equal(snapshot.detail.id, 'run-2')
  assert.equal(methodCalls(calls, 'listRuns').length, 1)
  assert.deepEqual(
    methodCalls(calls, 'getRun').map(call => call.runId),
    ['run-1', 'run-2'],
  )

  controller.selectRun(null)

  assert.equal(controller.getSnapshot().selectedRunId, null)
  assert.equal(controller.getSnapshot().detail, null)
  assert.equal(controller.getSnapshot().detailLoading, false)

  controller.dispose()
})

test('selecting a new run aborts the previous in-flight detail request', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const first = summaryOf('run-1', { state: 'completed' })
  const second = summaryOf('run-2', { state: 'completed' })
  const details = []

  const { client } = makeClient({
    listRuns: () => Promise.resolve([first, second]),
    getRun: (runId, options) => {
      const wait = deferred()

      details.push({ runId, options, wait })

      return wait.promise
    },
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  assert.equal(details.length, 1)
  assert.equal(details[0].runId, 'run-1')
  assert.equal(details[0].options.signal.aborted, false)

  controller.selectRun('run-2')
  await settle()

  assert.equal(details.length, 2)
  assert.equal(details[0].options.signal.aborted, true, 'the old detail request must abort')
  assert.equal(details[1].runId, 'run-2')
  assert.equal(details[1].options.signal.aborted, false)
  assert.equal(controller.getSnapshot().detail, null)
  assert.equal(controller.getSnapshot().detailLoading, true)

  details[0].wait.reject(new HostRunClientError('aborted', 'aborted'))
  details[1].wait.resolve(detailOf(second))
  await settle()

  assert.equal(controller.getSnapshot().detail.id, 'run-2')
  assert.equal(controller.getSnapshot().detailLoading, false)
  assert.equal(controller.getSnapshot().unavailable, false)

  controller.dispose()
})

// ---------------------------------------------------------------------------
// Controller: polling only while active
// ---------------------------------------------------------------------------

test('polls about every 1.5s only while a listed run is queued or running', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const active = summaryOf('run-1', { state: 'running', revision: 2 })
  const done = summaryOf('run-1', { state: 'completed', revision: 3 })
  const listResponses = [[active], [active], [done]]
  const detailResponses = [detailOf(active), detailOf(active), detailOf(done)]

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve(listResponses.shift()),
    getRun: () => Promise.resolve(detailResponses.shift()),
  })

  const controller = createHostRunsController(client, 'ws-1')

  assert.equal(HOST_RUNS_POLL_INTERVAL_MS, 1500)

  controller.start()
  await settle()

  assert.equal(methodCalls(calls, 'listRuns').length, 1)
  assert.equal(methodCalls(calls, 'getRun').length, 1)
  assert.equal(controller.getSnapshot().runs[0].state, 'running')

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS - 1)
  await settle()
  assert.equal(methodCalls(calls, 'listRuns').length, 1, 'no poll before the interval')

  t.mock.timers.tick(1)
  await settle()
  assert.equal(methodCalls(calls, 'listRuns').length, 2)
  assert.equal(methodCalls(calls, 'getRun').length, 2, 'polls refresh the selected detail too')

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS)
  await settle()

  assert.equal(methodCalls(calls, 'listRuns').length, 3)
  assert.equal(controller.getSnapshot().runs[0].state, 'completed')
  assert.equal(controller.getSnapshot().detail.state, 'completed')

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS * 4)
  await settle()

  assert.equal(methodCalls(calls, 'listRuns').length, 3, 'terminal runs stop the poll')
  assert.equal(methodCalls(calls, 'getRun').length, 3)
  assert.equal(controller.getSnapshot().unavailable, false)

  controller.dispose()
})

test('a list with no active runs schedules no poll at all', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const done = summaryOf('run-1', { state: 'completed' })

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve([done]),
    getRun: () => Promise.resolve(detailOf(done)),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  assert.equal(methodCalls(calls, 'listRuns').length, 1)
  assert.equal(methodCalls(calls, 'getRun').length, 1)

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS * 10)
  await settle()

  assert.equal(methodCalls(calls, 'listRuns').length, 1)
  assert.equal(methodCalls(calls, 'getRun').length, 1)
  assert.equal(controller.getSnapshot().runs[0].state, 'completed')

  controller.dispose()
})

// ---------------------------------------------------------------------------
// Controller: failures keep the last good view and never synthesize state
// ---------------------------------------------------------------------------

test('a failed poll keeps the last good view, reports unavailable, and recovers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const running = summaryOf('run-1', { state: 'running', revision: 2 })
  const done = summaryOf('run-1', { state: 'completed', revision: 5 })
  const runningDetail = detailOf(running)
  const doneDetail = detailOf(done)
  let listCall = 0
  let detailCall = 0

  const { calls, client } = makeClient({
    listRuns: () => {
      listCall += 1

      if (listCall === 2) {
        return Promise.reject(new HostRunClientError('network', 'host down'))
      }

      return Promise.resolve(listCall === 1 ? [running] : [done])
    },
    getRun: () => {
      detailCall += 1

      if (detailCall === 2) {
        return Promise.reject(new HostRunClientError('internal', 'host error', { status: 500 }))
      }

      return Promise.resolve(detailCall === 1 ? runningDetail : doneDetail)
    },
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const before = controller.getSnapshot()

  assert.equal(before.runs[0].state, 'running')

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS)
  await settle()

  const failed = controller.getSnapshot()

  assert.equal(failed.runs, before.runs, 'a failed poll must not replace the list')
  assert.equal(failed.detail, before.detail, 'a failed poll must not replace the detail')
  assert.equal(failed.selectedRunId, before.selectedRunId)
  assert.equal(failed.runs[0].state, 'running', 'no response must not mark the run failed or complete')
  assert.equal(failed.unavailable, true)
  assert.equal(failed.retrying, true, 'an active last known list keeps polling')
  assert.equal(failed.error.code, 'network')
  assert.equal(failed.error.status, null)
  assert.equal(failed.loaded, true)
  assert.equal(failed.loading, false)
  assert.equal(methodCalls(calls, 'listRuns').length, 2)

  // The last known list still has an active run, so the poll retries.
  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS)
  await settle()

  const recovered = controller.getSnapshot()

  assert.equal(recovered.unavailable, false)
  assert.equal(recovered.retrying, false)
  assert.equal(recovered.error, null)
  assert.equal(recovered.runs[0].state, 'completed')
  assert.equal(recovered.detail.state, 'completed')
  assert.equal(methodCalls(calls, 'listRuns').length, 3)
  assert.equal(methodCalls(calls, 'getRun').length, 3)

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS * 4)
  await settle()
  assert.equal(methodCalls(calls, 'listRuns').length, 3)

  controller.dispose()
})

test('an initial load failure shows unavailable, does not poll, and a manual refresh recovers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const done = summaryOf('run-1', { state: 'completed' })
  let listCall = 0

  const { calls, client } = makeClient({
    listRuns: () => {
      listCall += 1

      if (listCall === 1) {
        return Promise.reject(new HostRunClientError('network', 'host down'))
      }

      return Promise.resolve([done])
    },
    getRun: () => Promise.resolve(detailOf(done)),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const failed = controller.getSnapshot()

  assert.equal(failed.loaded, false)
  assert.equal(failed.loading, false)
  assert.equal(failed.unavailable, true)
  assert.equal(failed.retrying, false, 'nothing is listed, so there is no retry poll')
  assert.equal(failed.error.code, 'network')
  assert.deepEqual(failed.runs, [])
  assert.equal(failed.selectedRunId, null)

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS * 4)
  await settle()
  assert.equal(methodCalls(calls, 'listRuns').length, 1, 'nothing is listed, so there is nothing to poll')

  await controller.refresh()
  await settle()

  const recovered = controller.getSnapshot()

  assert.equal(recovered.loaded, true)
  assert.equal(recovered.loading, false)
  assert.equal(recovered.unavailable, false)
  assert.equal(recovered.retrying, false)
  assert.equal(recovered.error, null)
  assert.deepEqual(recovered.runs, [done])
  assert.equal(recovered.selectedRunId, 'run-1')
  assert.equal(recovered.detail.id, 'run-1')
  assert.equal(methodCalls(calls, 'listRuns').length, 2)

  controller.dispose()
})

test('a poll that never answers leaves the view untouched and marks nothing failed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const running = summaryOf('run-1', { state: 'running' })
  const pending = deferred()
  let listCall = 0

  const { calls, client } = makeClient({
    listRuns: () => {
      listCall += 1

      return listCall === 1 ? Promise.resolve([running]) : pending.promise
    },
    getRun: () => Promise.resolve(detailOf(running)),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const before = controller.getSnapshot()

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS)
  await settle()

  const during = controller.getSnapshot()

  assert.equal(methodCalls(calls, 'listRuns').length, 2)
  assert.equal(during.runs, before.runs)
  assert.equal(during.runs[0].state, 'running')
  assert.equal(during.unavailable, false, 'no response is not a failure')
  assert.equal(during.error, null)
  assert.equal(during.loaded, true)

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS * 10)
  await settle()

  assert.equal(methodCalls(calls, 'listRuns').length, 2, 'an unanswered poll does not stack timers')
  assert.equal(controller.getSnapshot().runs, before.runs)

  controller.dispose()
  pending.reject(new Error('disposed'))
  await settle()
})

// ---------------------------------------------------------------------------
// Controller: abort on dispose
// ---------------------------------------------------------------------------

test('dispose aborts in-flight list and detail requests and stops polling', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const pendingList = deferred()
  let listSignal = null
  let detailSignal = null

  const { calls, client } = makeClient({
    listRuns: (workspaceId, options) => {
      listSignal = options.signal

      return pendingList.promise
    },
    getRun: (runId, options) => {
      detailSignal = options.signal

      return new Promise(() => {})
    },
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  assert.equal(listSignal.aborted, false)

  controller.dispose()

  assert.equal(listSignal.aborted, true)

  pendingList.resolve([summaryOf('run-1', { state: 'running' })])
  await settle()

  assert.equal(detailSignal, null, 'a disposed controller must not start new work')
  assert.equal(controller.getSnapshot().runs.length, 0)
  assert.equal(controller.getSnapshot().selectedRunId, null)

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS * 4)
  await settle()
  assert.equal(methodCalls(calls, 'listRuns').length, 1)
  assert.equal(methodCalls(calls, 'getRun').length, 0)

  controller.dispose()
})

test('dispose aborts an in-flight start command', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const done = summaryOf('run-1', { state: 'completed' })
  const pendingStart = deferred()
  let startSignal = null

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve([done]),
    getRun: () => Promise.resolve(detailOf(done)),
    startRun: (input, options) => {
      startSignal = options.signal

      return pendingStart.promise
    },
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const before = controller.getSnapshot()

  const starting = controller.startRun({
    workItemId: 'wi-1',
    prompt: 'Build it',
    templateId: 'plan',
    approvalMode: 'auto',
    session: { mode: 'new' },
  })

  await settle()

  assert.equal(startSignal.aborted, false)
  assert.equal(methodCalls(calls, 'startRun').length, 1)

  controller.dispose()

  assert.equal(startSignal.aborted, true)

  pendingStart.reject(new HostRunClientError('aborted', 'aborted'))

  const error = await rejectsWith(starting, 'start after dispose')

  assert.equal(error.code, 'aborted')

  const after = controller.getSnapshot()

  assert.equal(after.runs, before.runs)
  assert.equal(after.selectedRunId, before.selectedRunId)
  assert.equal(after.error, null)
  assert.equal(after.unavailable, false)
  assert.equal(methodCalls(calls, 'listRuns').length, 1, 'a disposed controller does not refresh')
})

// ---------------------------------------------------------------------------
// Controller: commands refresh immediately
// ---------------------------------------------------------------------------

test('startRun sends the input, selects the host summary, and refreshes list and detail', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const done = summaryOf('run-1', { state: 'completed', number: 1 })
  const created = summaryOf('run-2', { state: 'queued', number: 2, revision: 1 })
  let listCall = 0

  const { calls, client } = makeClient({
    listRuns: () => {
      listCall += 1

      return Promise.resolve(listCall === 1 ? [done] : [created, done])
    },
    getRun: runId => Promise.resolve(detailOf(runId === 'run-2' ? created : done)),
    startRun: () => Promise.resolve(created),
  })

  const controller = createHostRunsController(client, 'ws-1')

  const input = {
    workItemId: 'wi-1',
    prompt: 'Build it',
    templateId: 'plan',
    approvalMode: 'auto',
    session: { mode: 'new' },
  }

  controller.start()
  await settle()

  const started = await controller.startRun(input)

  assert.deepEqual(started, created)
  assert.deepEqual(methodsOf(calls), ['listRuns', 'getRun', 'startRun', 'listRuns', 'getRun'])

  const startCall = methodCalls(calls, 'startRun')[0]

  assert.equal(startCall.workspaceId, 'ws-1')
  assert.deepEqual(startCall.input, input)
  assert.ok(startCall.signal instanceof AbortSignal)

  const listCalls = methodCalls(calls, 'listRuns')
  const getCalls = methodCalls(calls, 'getRun')
  const snapshot = controller.getSnapshot()

  assert.equal(listCalls.length, 2, 'start must refresh the list immediately')
  assert.equal(getCalls.length, 2)
  assert.equal(getCalls[1].runId, 'run-2', 'the new run is selected and its detail is loaded')
  assert.equal(snapshot.selectedRunId, 'run-2')
  assert.equal(snapshot.runs[0].id, 'run-2')
  assert.equal(snapshot.detail.id, 'run-2')
  assert.equal(snapshot.unavailable, false)
  assert.equal(snapshot.loaded, true)

  // The new run is queued, so polling continues from the refreshed list.
  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS)
  await settle()
  assert.equal(methodCalls(calls, 'listRuns').length, 3)

  controller.dispose()
})

test('a failed start rejects with the typed error and leaves state untouched', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const done = summaryOf('run-1', { state: 'completed' })

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve([done]),
    getRun: () => Promise.resolve(detailOf(done)),
    startRun: () => Promise.reject(new HostRunClientError('active-run-conflict', 'run already active')),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const before = controller.getSnapshot()

  const error = await rejectsWith(
    controller.startRun({
      workItemId: 'wi-1',
      prompt: 'Build it',
      templateId: 'plan',
      approvalMode: 'auto',
      session: { mode: 'new' },
    }),
    'start conflict',
  )

  assert.equal(error.code, 'active-run-conflict')
  assert.equal(error.status, null)

  const after = controller.getSnapshot()

  assert.equal(after.runs, before.runs)
  assert.equal(after.detail, before.detail)
  assert.equal(after.selectedRunId, before.selectedRunId)
  assert.equal(after.error, null)
  assert.equal(after.unavailable, false)
  assert.equal(after.loaded, true)
  assert.equal(methodCalls(calls, 'listRuns').length, 1, 'a failed start must not refresh')
  assert.equal(methodCalls(calls, 'getRun').length, 1)
  assert.deepEqual(methodsOf(calls).slice(2), ['startRun'])

  controller.dispose()
})

test('a network failure during start maps to a network error and changes nothing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const done = summaryOf('run-1', { state: 'completed' })

  const { client, calls } = makeClient({
    listRuns: () => Promise.resolve([done]),
    getRun: () => Promise.resolve(detailOf(done)),
    startRun: () => Promise.reject(new TypeError('fetch failed')),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const before = controller.getSnapshot()

  const error = await rejectsWith(
    controller.startRun({
      workItemId: 'wi-1',
      prompt: 'Build it',
      templateId: 'plan',
      approvalMode: 'auto',
      session: { mode: 'new' },
    }),
    'start network',
  )

  assert.ok(error instanceof HostRunClientError)
  assert.equal(error.code, 'network')

  const after = controller.getSnapshot()

  assert.equal(after.runs, before.runs)
  assert.equal(after.detail, before.detail)
  assert.equal(after.selectedRunId, before.selectedRunId)
  assert.equal(after.error, null)
  assert.equal(after.unavailable, false)
  assert.equal(methodCalls(calls, 'listRuns').length, 1)

  controller.dispose()
})

test('cancelRun uses the newest known summary revision and refreshes immediately', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const running = summaryOf('run-1', { state: 'running', revision: 5 })
  const runningDetail = detailOf(running, { revision: 7 })
  const cancelled = summaryOf('run-1', { state: 'cancelled', revision: 8, finishedAt: 2_000 })
  const cancelledDetail = detailOf(cancelled, { revision: 8 })
  let listCall = 0
  let detailCall = 0

  const { calls, client } = makeClient({
    listRuns: () => {
      listCall += 1

      return Promise.resolve(listCall === 1 ? [running] : [cancelled])
    },
    getRun: () => {
      detailCall += 1

      return Promise.resolve(detailCall === 1 ? runningDetail : cancelledDetail)
    },
    cancelRun: () => Promise.resolve(cancelled),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const result = await controller.cancelRun('run-1')

  assert.deepEqual(result, cancelled)
  assert.deepEqual(methodsOf(calls), ['listRuns', 'getRun', 'cancelRun', 'listRuns', 'getRun'])

  const cancelCall = methodCalls(calls, 'cancelRun')[0]

  assert.equal(cancelCall.workspaceId, 'ws-1')
  assert.equal(cancelCall.runId, 'run-1')
  assert.deepEqual(cancelCall.input, { expectedRevision: 7 })
  assert.ok(cancelCall.signal instanceof AbortSignal)

  const snapshot = controller.getSnapshot()

  assert.equal(methodCalls(calls, 'listRuns').length, 2, 'cancel must refresh the list immediately')
  assert.equal(methodCalls(calls, 'getRun').length, 2)
  assert.equal(snapshot.runs[0].state, 'cancelled')
  assert.equal(snapshot.detail.state, 'cancelled')
  assert.equal(snapshot.selectedRunId, 'run-1')
  assert.equal(snapshot.unavailable, false)

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS * 4)
  await settle()
  assert.equal(methodCalls(calls, 'listRuns').length, 2, 'a cancelled run stops polling')

  controller.dispose()
})

test('a stale-revision cancel rejects with the typed error and does not refresh', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const running = summaryOf('run-1', { state: 'running', revision: 5 })

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve([running]),
    getRun: () => Promise.resolve(detailOf(running)),
    cancelRun: () => Promise.reject(new HostRunClientError('stale-revision', 'stale revision', { status: 409 })),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const before = controller.getSnapshot()
  const error = await rejectsWith(controller.cancelRun('run-1'), 'cancel stale')

  assert.equal(error.code, 'stale-revision')
  assert.equal(error.status, 409)

  const after = controller.getSnapshot()

  assert.equal(after.runs, before.runs)
  assert.equal(after.detail, before.detail)
  assert.equal(after.selectedRunId, before.selectedRunId)
  assert.equal(after.unavailable, false)
  assert.equal(after.error, null)
  assert.equal(methodCalls(calls, 'listRuns').length, 1, 'a failed cancel must not refresh')
  assert.equal(methodCalls(calls, 'getRun').length, 1)

  controller.dispose()
})

test('cancelRun refuses an unknown run without calling the host', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const done = summaryOf('run-1', { state: 'completed' })

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve([done]),
    getRun: () => Promise.resolve(detailOf(done)),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()

  const error = await rejectsWith(controller.cancelRun('run-404'), 'cancel unknown')

  assert.equal(error.code, 'run-not-found')
  assert.equal(methodCalls(calls, 'cancelRun').length, 0)

  controller.dispose()
})

test('a terminal list revision refetches an older concurrent detail before polling stops', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const running = summaryOf('run-1', { state: 'running', revision: 2 })
  const done = summaryOf('run-1', { state: 'completed', revision: 5 })
  const listResponses = [[running], [done]]
  const detailResponses = [detailOf(running), detailOf(running), detailOf(done)]

  const { calls, client } = makeClient({
    listRuns: () => Promise.resolve(listResponses.shift()),
    getRun: () => Promise.resolve(detailResponses.shift()),
  })

  const controller = createHostRunsController(client, 'ws-1')

  controller.start()
  await settle()
  assert.equal(controller.getSnapshot().detail.state, 'running')

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS)
  await settle()

  assert.equal(controller.getSnapshot().runs[0].state, 'completed')
  assert.equal(controller.getSnapshot().detail.state, 'completed')
  assert.equal(methodCalls(calls, 'listRuns').length, 2)
  assert.ok(methodCalls(calls, 'getRun').length >= 3, 'the stale detail is refetched')

  t.mock.timers.tick(HOST_RUNS_POLL_INTERVAL_MS * 4)
  await settle()
  assert.equal(methodCalls(calls, 'listRuns').length, 2, 'no further poll after the terminal list')

  controller.dispose()
})
