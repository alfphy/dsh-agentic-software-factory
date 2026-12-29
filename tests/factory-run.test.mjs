import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ActiveRunConflictError,
  RUN_TEMPLATES,
  RunValidationError,
  SessionBusyConflictError,
  activeRunForWorkItem,
  activeRunForSession,
  cancelRun,
  createQueuedRun,
  createRunStore,
  isActiveRun,
  workItemHasRuns,
  nextRunNumber,
  normalizeStoredRun,
  runTemplateById,
} from '../src/factory/run/index.ts'
import { createWorkItemStore } from '../src/factory/work-item/index.ts'
import {
  createBrowserRunRepository,
  runStorageKey,
} from '../src/ui/run/browserRunRepository.ts'
import { createBrowserWorkItemRepository } from '../src/ui/work-item/browserWorkItemRepository.ts'
import { legacyWorkItemId, legacyWorkItemReference } from '../src/ui/shared/legacyRecords.ts'

function makeRunRepository(initial = []) {
  const state = { runs: initial, saves: [], loadCalls: 0 }

  return {
    state,
    repository: {
      load() {
        state.loadCalls += 1

        return state.runs
      },
      save(runs) {
        state.runs = runs
        state.saves.push(runs)
      },
    },
  }
}

function runConfig(overrides = {}) {
  return {
    workItemId: 'work-item-1',
    prompt: 'Do the work',
    templateId: 'full',
    approvalMode: 'auto',
    session: { mode: 'new' },
    ...overrides,
  }
}

function completedRun(overrides = {}) {
  const queued = createQueuedRun(1, 10, runConfig())

  return {
    ...queued,
    state: 'completed',
    activeStageId: 'deliver',
    stages: queued.stages.map(stage => ({ ...stage, state: 'completed' })),
    ...overrides,
  }
}

function installWindow() {
  const originalWindow = globalThis.window
  const values = new Map()

  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }

  globalThis.window = { localStorage }

  return {
    values,
    restore() {
      if (originalWindow === undefined) {
        delete globalThis.window
      } else {
        globalThis.window = originalWindow
      }
    },
  }
}

test('built-in templates are Full, Light, and Plan with their stage paths', () => {
  assert.deepEqual(
    RUN_TEMPLATES.map(template => [template.id, template.name]),
    [
      ['full', 'Full'],
      ['light', 'Light'],
      ['plan', 'Plan'],
    ],
  )
  assert.deepEqual(
    RUN_TEMPLATES.map(template => template.stages.map(stage => stage.id)),
    [
      ['brief', 'requirement', 'design', 'implement', 'review', 'test', 'deliver'],
      ['brief', 'implement', 'test', 'deliver'],
      ['brief', 'requirement', 'design'],
    ],
  )
  assert.equal(runTemplateById('light')?.name, 'Light')
  assert.equal(runTemplateById('missing'), null)

  for (const template of RUN_TEMPLATES) {
    for (const stage of template.stages) {
      assert.ok(stage.name.length > 0)
      assert.ok(stage.description.length > 0)
      assert.ok(stage.output.length > 0)
    }
  }
})

test('a new run snapshots queued stages and never shares template objects', () => {
  const template = runTemplateById('full')
  const run = createQueuedRun(1, 100, runConfig({ prompt: '  Do it  ', approvalMode: 'human' }))

  assert.equal(run.id, 'run-work-item-1-1')
  assert.equal(run.number, 1)
  assert.equal(run.workItemId, 'work-item-1')
  assert.equal(run.prompt, 'Do it')
  assert.equal(run.templateId, 'full')
  assert.equal(run.approvalMode, 'human')
  assert.equal(run.state, 'queued')
  assert.equal(run.activeStageId, null)
  assert.equal(run.createdAt, 100)
  assert.equal(run.stages.length, 7)
  assert.ok(run.stages.every(stage => stage.state === 'queued'))
  assert.notEqual(run.stages, template.stages)
  assert.notEqual(run.stages[0], template.stages[0])
  assert.equal(Object.hasOwn(template.stages[0], 'state'), false)
  assert.equal(Object.isFrozen(template), true)
  assert.equal(Object.isFrozen(template.stages), true)
  assert.equal(Object.isFrozen(template.stages[0]), true)

  const light = createQueuedRun(2, 200, runConfig({ templateId: 'light' }))

  assert.equal(light.stages.length, 4)
  assert.deepEqual(run.stages.map(stage => stage.id), [
    'brief',
    'requirement',
    'design',
    'implement',
    'review',
    'test',
    'deliver',
  ])
  assert.ok(run.stages.every(stage => stage.state === 'queued'))
})

test('a new run rejects blank prompts, unknown templates, and bad approval modes', () => {
  assert.throws(
    () => createQueuedRun(1, 100, runConfig({ prompt: '  ' })),
    error => error instanceof RunValidationError && error.field === 'prompt',
  )
  assert.throws(
    () => createQueuedRun(1, 100, runConfig({ workItemId: ' ' })),
    error => error instanceof RunValidationError && error.field === 'workItemId',
  )
  assert.throws(
    () => createQueuedRun(1, 100, runConfig({ templateId: 'turbo' })),
    error => error instanceof RunValidationError && error.field === 'templateId',
  )
  assert.throws(
    () => createQueuedRun(1, 100, runConfig({ approvalMode: 'sometimes' })),
    error => error instanceof RunValidationError && error.field === 'approvalMode',
  )
  assert.throws(() => createQueuedRun(0, 100, runConfig()), RangeError)
  assert.throws(() => createQueuedRun(1, Number.NaN, runConfig()), RangeError)
})

test('a new run starts with a new session that is not yet materialized', () => {
  const defaulted = createQueuedRun(1, 100, runConfig())

  assert.equal(defaulted.session.mode, 'new')
  assert.equal(defaulted.session.mainSessionId, null)
  assert.deepEqual(defaulted.session, { mode: 'new', mainSessionId: null })
  assert.deepEqual(createQueuedRun(2, 100, runConfig({ session: { mode: 'new' } })).session, {
    mode: 'new',
    mainSessionId: null,
  })
})

test('an existing session choice stores its trimmed session id', () => {
  const run = createQueuedRun(
    1,
    100,
    runConfig({ session: { mode: 'existing', sessionId: '  session-7  ' } }),
  )

  assert.equal(run.session.mode, 'existing')
  assert.equal(run.session.mainSessionId, 'session-7')
})

test('an existing session choice needs a non-blank session id', () => {
  assert.throws(
    () => createQueuedRun(1, 100, runConfig({ session: { mode: 'existing' } })),
    error => error instanceof RunValidationError && error.field === 'session',
  )
  assert.throws(
    () => createQueuedRun(1, 100, runConfig({ session: { mode: 'existing', sessionId: '   ' } })),
    error => error instanceof RunValidationError && error.field === 'session',
  )
  assert.throws(
    () => createQueuedRun(1, 100, runConfig({ session: { mode: 'borrowed', sessionId: 'session-1' } })),
    error => error instanceof RunValidationError && error.field === 'session',
  )
  assert.throws(
    () => createQueuedRun(1, 100, runConfig({ session: { mode: 'existing', sessionId: 42 } })),
    error => error instanceof RunValidationError && error.field === 'session',
  )

  const { session, ...withoutSession } = runConfig()

  assert.equal(session.mode, 'new')
  assert.throws(
    () => createQueuedRun(1, 100, withoutSession),
    error => error instanceof RunValidationError && error.field === 'session',
  )
})

test('run store starts per-work-item numbered queued runs and persists', () => {
  const { repository, state } = makeRunRepository()
  let now = 100
  const store = createRunStore(repository, { now: () => now })
  let notifications = 0

  store.subscribe(() => {
    notifications += 1
  })

  const first = store.start(runConfig({ prompt: 'First' }))

  assert.equal(first.number, 1)
  assert.equal(first.id, 'run-work-item-1-1')
  assert.equal(first.state, 'queued')
  assert.deepEqual(first.session, { mode: 'new', mainSessionId: null })
  assert.equal(state.saves.length, 1)
  assert.equal(notifications, 1)

  now = 200
  const otherWorkItem = store.start(runConfig({ workItemId: 'work-item-2' }))

  assert.equal(otherWorkItem.number, 1, 'run numbers are per work item')
  assert.equal(otherWorkItem.id, 'run-work-item-2-1')
  assert.deepEqual(store.getSnapshot().runs.map(run => run.id), ['run-work-item-2-1', 'run-work-item-1-1'])
  assert.deepEqual(activeRunForWorkItem(store.getSnapshot().runs, 'work-item-1')?.id, 'run-work-item-1-1')
  assert.equal(activeRunForWorkItem(store.getSnapshot().runs, 'work-item-3'), null)
  assert.equal(workItemHasRuns(store.getSnapshot().runs, 'work-item-1'), true)
  assert.equal(workItemHasRuns(store.getSnapshot().runs, 'work-item-3'), false)
  assert.equal(nextRunNumber(store.getSnapshot().runs, 'work-item-1'), 2)

  assert.throws(
    () => store.start(runConfig({ prompt: 'Conflicting' })),
    error =>
      error instanceof ActiveRunConflictError &&
      error.workItemId === 'work-item-1' &&
      error.activeRunId === 'run-work-item-1-1',
  )
  assert.equal(store.getSnapshot().runs.length, 2, 'a conflicting start does not create a run')
  assert.equal(state.saves.length, 2)
  assert.equal(store.getSnapshot(), store.getSnapshot(), 'snapshot stays referentially stable')
})

test('an existing session held by an active run blocks another run', () => {
  const { repository, state } = makeRunRepository()
  let now = 100
  const store = createRunStore(repository, { now: () => now })
  const first = store.start(runConfig({ session: { mode: 'existing', sessionId: '  session-1  ' } }))

  assert.equal(first.session.mode, 'existing')
  assert.equal(first.session.mainSessionId, 'session-1')
  assert.equal(state.saves[0][0].session.mainSessionId, 'session-1', 'the binding is persisted')

  now = 200
  assert.throws(
    () =>
      store.start(
        runConfig({ workItemId: 'work-item-2', session: { mode: 'existing', sessionId: 'session-1' } }),
      ),
    error =>
      error instanceof SessionBusyConflictError &&
      error.sessionId === 'session-1' &&
      error.blockingRunId === first.id,
  )
  assert.equal(store.getSnapshot().runs.length, 1, 'a session conflict does not create a run')
  assert.equal(state.saves.length, 1)
  assert.equal(activeRunForSession(store.getSnapshot().runs, 'session-1')?.id, first.id)
})

test('the per-work-item conflict wins over a busy session', () => {
  const { repository } = makeRunRepository()
  const store = createRunStore(repository, { now: () => 100 })

  const first = store.start(
    runConfig({ workItemId: 'work-item-1', session: { mode: 'existing', sessionId: 'session-1' } }),
  )

  const other = store.start(
    runConfig({ workItemId: 'work-item-2', session: { mode: 'existing', sessionId: 'session-2' } }),
  )

  assert.equal(other.session.mainSessionId, 'session-2')
  assert.throws(
    () =>
      store.start(
        runConfig({ workItemId: 'work-item-1', session: { mode: 'existing', sessionId: 'session-2' } }),
      ),
    error => error instanceof ActiveRunConflictError && error.activeRunId === first.id,
  )
})

test('a new run whose session id materialized holds that session', () => {
  const queued = createQueuedRun(1, 50, runConfig({ workItemId: 'work-item-1' }))
  const materialized = { ...queued, session: { mode: 'new', mainSessionId: '  session-new  ' } }
  const { repository, state } = makeRunRepository([materialized])
  const store = createRunStore(repository, { now: () => 100 })

  assert.deepEqual(
    store.getSnapshot().runs[0].session,
    { mode: 'new', mainSessionId: 'session-new' },
    'stored ids are trimmed and the mode stays new',
  )
  assert.throws(
    () =>
      store.start(
        runConfig({ workItemId: 'work-item-2', session: { mode: 'existing', sessionId: 'session-new' } }),
      ),
    error =>
      error instanceof SessionBusyConflictError &&
      error.sessionId === 'session-new' &&
      error.blockingRunId === queued.id,
  )
  assert.equal(state.saves.length, 0)
})

test('cancelling a run releases its session for another work item', () => {
  const { repository, state } = makeRunRepository()
  let now = 100
  const store = createRunStore(repository, { now: () => now })

  const first = store.start(
    runConfig({ workItemId: 'work-item-1', session: { mode: 'existing', sessionId: 'session-1' } }),
  )

  assert.equal(store.cancel(first.id), true)
  assert.equal(activeRunForSession(store.getSnapshot().runs, 'session-1'), null)

  now = 200

  const second = store.start(
    runConfig({ workItemId: 'work-item-2', session: { mode: 'existing', sessionId: 'session-1' } }),
  )

  assert.equal(second.session.mainSessionId, 'session-1')
  assert.equal(activeRunForSession(store.getSnapshot().runs, 'session-1')?.id, second.id)
  assert.equal(state.saves.length, 3)
})

test('loaded terminal runs do not hold their session', () => {
  const completed = completedRun({
    session: { mode: 'existing', mainSessionId: 'session-1' },
  })

  const failed = {
    ...completedRun(),
    id: 'run-work-item-2-1',
    workItemId: 'work-item-2',
    number: 1,
    session: { mode: 'existing', mainSessionId: 'session-2' },
    state: 'failed',
  }

  const { repository } = makeRunRepository([completed, failed])
  const store = createRunStore(repository, { now: () => 100 })

  const first = store.start(
    runConfig({ workItemId: 'work-item-3', session: { mode: 'existing', sessionId: 'session-1' } }),
  )

  const second = store.start(
    runConfig({ workItemId: 'work-item-4', session: { mode: 'existing', sessionId: 'session-2' } }),
  )

  assert.equal(first.session.mainSessionId, 'session-1')
  assert.equal(second.session.mainSessionId, 'session-2')
  assert.equal(activeRunForSession(store.getSnapshot().runs, 'session-1')?.id, first.id)
  assert.equal(activeRunForSession(store.getSnapshot().runs, 'session-2')?.id, second.id)
})

test('cancelling an active run frees the work item for the next numbered run', () => {
  const { repository, state } = makeRunRepository()
  let now = 100
  const store = createRunStore(repository, { now: () => now })

  const first = store.start(runConfig())

  assert.equal(isActiveRun(first), true)
  assert.equal(store.cancel(first.id), true)

  const cancelled = store.getSnapshot().runs[0]

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(cancelled.activeStageId, null)
  assert.ok(cancelled.stages.every(stage => stage.state === 'cancelled'))
  assert.equal(isActiveRun(cancelled), false)
  assert.equal(activeRunForWorkItem(store.getSnapshot().runs, 'work-item-1'), null)
  assert.equal(store.cancel(first.id), false, 'a cancelled run cannot be cancelled again')
  assert.equal(cancelRun(cancelled), cancelled, 'cancelRun returns terminal runs unchanged')
  assert.equal(state.saves.length, 2)

  now = 200
  const second = store.start(runConfig({ prompt: 'Try again' }))

  assert.equal(second.number, 2)
  assert.equal(second.id, 'run-work-item-1-2')
  assert.deepEqual(store.getSnapshot().runs.map(run => run.id), ['run-work-item-1-2', 'run-work-item-1-1'])
  assert.equal(store.getSnapshot().runs[1].state, 'cancelled', 'the previous run stays cancelled')

  store.cancel(second.id)
  now = 300

  assert.equal(store.start(runConfig()).number, 3)
  assert.equal(store.cancel('run-missing'), false)
})

test('a loaded terminal run allows a rerun while its snapshot stays untouched', () => {
  const old = completedRun()
  const { repository } = makeRunRepository([old])
  const store = createRunStore(repository, { now: () => 500 })

  assert.equal(store.getSnapshot().runs.length, 1)
  assert.equal(activeRunForWorkItem(store.getSnapshot().runs, 'work-item-1'), null)

  const rerun = store.start(runConfig({ prompt: 'New attempt', templateId: 'plan' }))

  assert.equal(rerun.number, 2)
  assert.equal(rerun.templateId, 'plan')
  assert.equal(rerun.stages.length, 3)
  assert.equal(store.getSnapshot().runs.length, 2)

  const preserved = store.getSnapshot().runs[1]

  assert.equal(preserved.state, 'completed')
  assert.equal(preserved.activeStageId, 'deliver')
  assert.ok(preserved.stages.every(stage => stage.state === 'completed'))
  assert.equal(preserved.stages.length, 7)
})

test('unusable stored runs are dropped instead of poisoning the store', () => {
  const valid = createQueuedRun(1, 10, runConfig())

  const broken = {
    ...valid,
    id: 'run-broken',
    state: 'flying',
  }

  const duplicateStages = {
    ...valid,
    id: 'run-duplicate',
    number: 2,
    stages: [valid.stages[0], valid.stages[0]],
  }

  const { repository } = makeRunRepository([valid, broken, duplicateStages])
  const store = createRunStore(repository)

  assert.deepEqual(store.getSnapshot().runs.map(run => run.id), [valid.id])
})

test('legacy stored runs without a session load as a new session', () => {
  const legacy = createQueuedRun(1, 10, runConfig({ workItemId: 'work-item-1' }))

  delete legacy.session

  const { repository } = makeRunRepository([legacy])
  const store = createRunStore(repository)
  const loaded = store.getSnapshot().runs[0]

  assert.equal(store.getSnapshot().runs.length, 1)
  assert.deepEqual(loaded.session, { mode: 'new', mainSessionId: null })
  assert.deepEqual(normalizeStoredRun(legacy).session, { mode: 'new', mainSessionId: null })
})

test('stored runs with a malformed session are skipped', () => {
  const base = createQueuedRun(1, 10, runConfig({ workItemId: 'work-item-1' }))

  const malformed = [
    { ...base, id: 'run-null', workItemId: 'work-item-2', session: null },
    { ...base, id: 'run-mode', workItemId: 'work-item-3', session: { mode: 'borrowed', mainSessionId: null } },
    { ...base, id: 'run-existing-null', workItemId: 'work-item-4', session: { mode: 'existing', mainSessionId: null } },
    { ...base, id: 'run-existing-blank', workItemId: 'work-item-5', session: { mode: 'existing', mainSessionId: '  ' } },
    { ...base, id: 'run-existing-missing', workItemId: 'work-item-6', session: { mode: 'existing' } },
    { ...base, id: 'run-new-blank', workItemId: 'work-item-7', session: { mode: 'new', mainSessionId: '  ' } },
    { ...base, id: 'run-new-missing', workItemId: 'work-item-8', session: { mode: 'new' } },
    { ...base, id: 'run-string', workItemId: 'work-item-9', session: 'session-1' },
  ]

  const { repository } = makeRunRepository([base, ...malformed])
  const store = createRunStore(repository)

  assert.deepEqual(store.getSnapshot().runs.map(run => run.id), [base.id])

  for (const run of malformed) {
    assert.equal(normalizeStoredRun(run), null, `${run.id} is unusable`)
  }
})

test('activeRunForSession matches only active runs holding that session', () => {
  const existing = createQueuedRun(
    1,
    10,
    runConfig({ workItemId: 'work-item-1', session: { mode: 'existing', sessionId: 'session-1' } }),
  )

  const materialized = {
    ...createQueuedRun(1, 20, runConfig({ workItemId: 'work-item-2' })),
    session: { mode: 'new', mainSessionId: 'session-2' },
  }

  const awaiting = {
    ...createQueuedRun(
      1,
      30,
      runConfig({ workItemId: 'work-item-3', session: { mode: 'existing', sessionId: 'session-3' } }),
    ),
    state: 'awaiting_approval',
  }

  const completed = { ...existing, id: 'run-completed', workItemId: 'work-item-4', state: 'completed' }
  const cancelled = { ...existing, id: 'run-cancelled', workItemId: 'work-item-5', state: 'cancelled' }
  const unbound = createQueuedRun(1, 40, runConfig({ workItemId: 'work-item-6' }))
  const runs = [existing, materialized, awaiting, completed, cancelled, unbound]

  assert.equal(unbound.session.mainSessionId, null)
  assert.equal(activeRunForSession(runs, 'session-1')?.id, existing.id)
  assert.equal(activeRunForSession(runs, 'session-2')?.id, materialized.id)
  assert.equal(activeRunForSession(runs, 'session-3')?.id, awaiting.id)
  assert.equal(activeRunForSession(runs, 'session-4'), null)
  assert.equal(activeRunForSession(runs, 'session-unknown'), null)
  assert.equal(activeRunForSession([], 'session-1'), null)
})

test('browser run repository keeps runs per workspace and survives reload', () => {
  const windowMock = installWindow()

  try {
    const first = createBrowserRunRepository('ws-1')
    const second = createBrowserRunRepository('ws-2')

    assert.equal(runStorageKey('ws-2'), 'dsh-agentic-software-factory.runs.ws-2')
    assert.throws(() => createBrowserRunRepository('  '), RangeError)
    assert.deepEqual(first.load(), [])

    const store = createRunStore(first, { now: () => 100 })
    const run = store.start(runConfig())

    assert.equal(windowMock.values.has(runStorageKey('ws-1')), true)
    assert.equal(windowMock.values.has(runStorageKey('ws-2')), false)
    assert.equal(second.load().length, 0)
    assert.equal(first.load().length, 1)
    assert.equal(first.load()[0].state, 'queued')

    assert.equal(store.cancel(run.id), true)

    const reloaded = createRunStore(createBrowserRunRepository('ws-1'), { now: () => 200 })

    assert.equal(reloaded.getSnapshot().runs[0].state, 'cancelled')
    assert.equal(activeRunForWorkItem(reloaded.getSnapshot().runs, 'work-item-1'), null)

    const secondAttempt = reloaded.start(runConfig({ prompt: 'Retry' }))

    assert.equal(secondAttempt.number, 2)
    assert.equal(createRunStore(createBrowserRunRepository('ws-1')).getSnapshot().runs.length, 2)
    assert.equal(createRunStore(createBrowserRunRepository('ws-2')).getSnapshot().runs.length, 0)

    windowMock.values.set(runStorageKey('ws-1'), '{not json')
    assert.deepEqual(first.load(), [])
    windowMock.values.set(runStorageKey('ws-1'), JSON.stringify({ not: 'an array' }))
    assert.deepEqual(first.load(), [])

    first.save([])

    assert.equal(windowMock.values.has(runStorageKey('ws-1')), false)
  } finally {
    windowMock.restore()
  }
})

test('legacy run records translate issueId and run ids to the Work Item shape', () => {
  const windowMock = installWindow()

  try {
    const base = createQueuedRun(
      3,
      100,
      runConfig({
        workItemId: 'work-item-2',
        prompt: 'Old prompt',
        templateId: 'light',
        approvalMode: 'human',
        session: { mode: 'existing', sessionId: 'session-9' },
      }),
    )

    const legacy = { ...base, id: 'run-issue-2-3', issueId: 'issue-2' }

    delete legacy.workItemId
    windowMock.values.set(runStorageKey('ws-1'), JSON.stringify([legacy]))

    const repository = createBrowserRunRepository('ws-1')
    const [loaded] = repository.load()

    assert.equal(loaded.id, 'run-work-item-2-3')
    assert.equal(loaded.workItemId, 'work-item-2')
    assert.equal(Object.hasOwn(loaded, 'issueId'), false)
    assert.deepEqual(loaded, { ...base, id: 'run-work-item-2-3' })

    const store = createRunStore(repository, { now: () => 200 })

    assert.equal(store.getSnapshot().runs.length, 1)
    assert.equal(activeRunForWorkItem(store.getSnapshot().runs, 'work-item-2')?.id, 'run-work-item-2-3')

    assert.throws(
      () => store.start(runConfig({ workItemId: 'work-item-2' })),
      error => error instanceof ActiveRunConflictError && error.workItemId === 'work-item-2',
    )

    assert.equal(store.cancel('run-work-item-2-3'), true)
    assert.equal(store.cancel(loaded.id), false, 'a cancelled legacy run cannot be cancelled twice')

    const stored = JSON.parse(windowMock.values.get(runStorageKey('ws-1')))

    assert.equal(stored[0].id, 'run-work-item-2-3')
    assert.equal(stored[0].workItemId, 'work-item-2')
    assert.equal(Object.hasOwn(stored[0], 'issueId'), false)
  } finally {
    windowMock.restore()
  }
})

test('a legacy reference that cannot be parsed is kept and the run survives', () => {
  const windowMock = installWindow()

  try {
    const base = createQueuedRun(1, 10, runConfig({ workItemId: 'work-item-1' }))
    const legacy = { ...base, id: 'run-issue-custom-1', issueId: 'external-123' }

    delete legacy.workItemId
    windowMock.values.set(runStorageKey('ws-1'), JSON.stringify([legacy]))

    const [loaded] = createBrowserRunRepository('ws-1').load()

    assert.equal(loaded.id, 'run-issue-custom-1', 'an unparseable run id is kept')
    assert.equal(loaded.workItemId, 'external-123', 'an unparseable work item reference is kept')
    assert.equal(Object.hasOwn(loaded, 'issueId'), false)
    assert.notEqual(normalizeStoredRun(loaded), null)

    const store = createRunStore(createBrowserRunRepository('ws-1'), { now: () => 20 })

    assert.equal(store.getSnapshot().runs.length, 1)
    assert.equal(activeRunForWorkItem(store.getSnapshot().runs, 'external-123')?.id, 'run-issue-custom-1')
  } finally {
    windowMock.restore()
  }
})

test('legacy runs resolve against work items migrated from the legacy key', () => {
  const windowMock = installWindow()

  try {
    windowMock.values.set(
      'dsh-agentic-software-factory.issues.ws-1',
      JSON.stringify([{ id: 'issue-1', number: 1, title: 'Legacy', description: 'Old work', createdAt: 10 }]),
    )

    const base = createQueuedRun(1, 100, runConfig({ workItemId: 'work-item-1', prompt: 'Continue' }))
    const legacy = { ...base, id: 'run-issue-1-1', issueId: 'issue-1' }

    delete legacy.workItemId
    windowMock.values.set(runStorageKey('ws-1'), JSON.stringify([legacy]))

    const workItems = createWorkItemStore(createBrowserWorkItemRepository('ws-1')).getSnapshot().workItems
    const runs = createRunStore(createBrowserRunRepository('ws-1')).getSnapshot().runs

    assert.equal(workItems[0].id, 'work-item-1')
    assert.equal(runs[0].workItemId, workItems[0].id)
    assert.equal(activeRunForWorkItem(runs, workItems[0].id)?.id, 'run-work-item-1-1')
  } finally {
    windowMock.restore()
  }
})

test('stored runs with a mismatched id/number are skipped and duplicate ids collapse', () => {
  const valid = createQueuedRun(1, 10, runConfig({ workItemId: 'work-item-1' }))
  const mismatch = { ...valid, id: 'run-work-item-1-5' }
  const duplicate = { ...valid }
  const { repository } = makeRunRepository([mismatch, valid, duplicate])
  const store = createRunStore(repository)

  assert.deepEqual(store.getSnapshot().runs.map(run => run.id), [valid.id])
})

test('legacy issue references use the same translation as migrated Work Item records', () => {
  assert.equal(legacyWorkItemId('issue-custom'), 'work-item-custom')
  assert.equal(legacyWorkItemReference('issue-custom'), 'work-item-custom')
  assert.equal(legacyWorkItemReference('issue-7'), 'work-item-7')
  assert.equal(legacyWorkItemReference('external-123'), 'external-123')
})
