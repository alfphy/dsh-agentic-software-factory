import test from 'node:test'
import assert from 'node:assert/strict'
import { cancelRun, createQueuedRun } from '../src/factory/run/index.ts'
import {
  checkSessionSelection,
  dialogSessionOptions,
  resolveRunSession,
} from '../src/ui/run/sessionCatalog.ts'

/** One live session-list row, idle and top-level unless a test says otherwise. */
function summary(id, overrides = {}) {
  return {
    id,
    displayTitle: `Session ${id}`,
    running: false,
    blank: false,
    updatedAt: 100,
    ...overrides,
  }
}

function sessionsOf(rows) {
  return {
    ids: rows.map(row => row.id),
    byId: Object.fromEntries(rows.map(row => [row.id, row])),
  }
}

function workspaceOf(sessionIds) {
  return { workspaceId: 'ws-1', title: 'Workspace', path: '/workspace', sessionIds }
}

/** Dialog input whose workspace membership defaults to every row. */
function dialogInput(rows, overrides = {}) {
  return {
    workspace: workspaceOf(rows.map(row => row.id)),
    archivedSessionIds: [],
    sessions: sessionsOf(rows),
    runs: [],
    ...overrides,
  }
}

function runOf(number, session, overrides = {}) {
  const run = createQueuedRun(number, 1_000 + number, {
    workItemId: `work-item-${number}`,
    prompt: 'Do the work',
    templateId: 'full',
    approvalMode: 'auto',
    session,
  })

  return { ...run, ...overrides }
}

function idsOf(options) {
  return options.map(option => option.sessionId)
}

test('dialog options keep only live, unarchived, top-level, non-blank sessions in workspace membership', () => {
  const rows = [
    summary('s-ok', { updatedAt: 400 }),
    summary('s-archived', { updatedAt: 500 }),
    summary('s-blank', { blank: true, updatedAt: 500 }),
    summary('s-child', { parentId: 's-parent', updatedAt: 500 }),
    summary('s-foreign', { updatedAt: 500 }),
    summary('s-fallback', { updatedAt: 500 }),
  ]

  const sessions = sessionsOf(rows)

  // A retained subagent fallback in byId is not part of the host list.
  sessions.ids = sessions.ids.filter(id => id !== 's-fallback')

  const input = {
    workspace: workspaceOf(['s-ok', 's-archived', 's-blank', 's-child', 's-missing', 's-fallback']),
    archivedSessionIds: ['s-archived'],
    sessions,
    runs: [],
  }

  assert.deepEqual(idsOf(dialogSessionOptions(input)), ['s-ok'])
})

test('dialog options omit every session when there is no linked workspace', () => {
  const rows = [summary('s-ok')]

  assert.deepEqual(dialogSessionOptions(dialogInput(rows, { workspace: null })), [])
})

test('running sessions stay visible newest-first but are marked running and not selectable', () => {
  const rows = [
    summary('s-idle', { updatedAt: 100 }),
    summary('s-running', { running: true, updatedAt: 200 }),
  ]

  const options = dialogSessionOptions(dialogInput(rows))

  assert.deepEqual(idsOf(options), ['s-running', 's-idle'])
  assert.deepEqual(options[0], {
    sessionId: 's-running',
    title: 'Session s-running',
    updatedAt: 200,
    running: true,
    selectable: false,
  })
  assert.equal(options[1].running, false)
  assert.equal(options[1].selectable, true)

  const running = checkSessionSelection(dialogInput(rows), 's-running')

  assert.equal(running.reason, 'running')
  assert.equal(running.selectable, false)
  assert.equal(checkSessionSelection(dialogInput(rows), 's-idle').reason, 'available')
})

test('active runs claim sessions, terminal runs do not, and materialized new sessions count as claimed', () => {
  const rows = [summary('s-active'), summary('s-terminal'), summary('s-materialized')]
  const active = runOf(1, { mode: 'existing', sessionId: 's-active' })
  const terminal = cancelRun(runOf(2, { mode: 'existing', sessionId: 's-terminal' }))

  const materialized = runOf(3, { mode: 'new' }, {
    session: { mode: 'new', mainSessionId: 's-materialized' },
  })

  const input = dialogInput(rows, { runs: [active, terminal, materialized] })

  assert.deepEqual(idsOf(dialogSessionOptions(input)), ['s-terminal'])

  const claimed = checkSessionSelection(input, 's-active')

  assert.equal(claimed.reason, 'claimed')
  assert.equal(claimed.selectable, false)
  assert.equal(claimed.claimedByRunId, active.id)
  assert.equal(checkSessionSelection(input, 's-materialized').claimedByRunId, materialized.id)
  assert.equal(checkSessionSelection(input, 's-terminal').reason, 'available')
})

test('cancelling the claiming run releases its session', () => {
  const rows = [summary('s-active')]
  const active = runOf(1, { mode: 'existing', sessionId: 's-active' })
  const before = dialogInput(rows, { runs: [active] })
  const after = dialogInput(rows, { runs: [cancelRun(active)] })

  assert.deepEqual(idsOf(dialogSessionOptions(before)), [])
  assert.deepEqual(idsOf(dialogSessionOptions(after)), ['s-active'])
})

test('dialog options sort by most recent update, keeping workspace order for ties', () => {
  const rows = [
    summary('s-a', { updatedAt: 10 }),
    summary('s-b', { updatedAt: 30 }),
    summary('s-c', { updatedAt: 20 }),
    summary('s-d', { updatedAt: 20 }),
  ]

  assert.deepEqual(idsOf(dialogSessionOptions(dialogInput(rows))), ['s-b', 's-c', 's-d', 's-a'])
})

test('selection check reports each stale or busy reason with live data', () => {
  const rows = [
    summary('s-ok'),
    summary('s-running', { running: true }),
    summary('s-claimed'),
    summary('s-claimed-running', { running: true }),
    summary('s-archived'),
    summary('s-blank', { blank: true }),
    summary('s-child', { parentId: 's-parent' }),
    summary('s-foreign'),
  ]

  const active = runOf(1, { mode: 'existing', sessionId: 's-claimed' })
  const activeRunning = runOf(2, { mode: 'existing', sessionId: 's-claimed-running' })

  const input = dialogInput(rows, {
    workspace: workspaceOf([
      's-ok',
      's-running',
      's-claimed',
      's-claimed-running',
      's-archived',
      's-blank',
      's-child',
      's-missing',
    ]),
    archivedSessionIds: ['s-archived'],
    runs: [active, activeRunning],
  })

  const checks = Object.fromEntries(
    [
      's-ok',
      's-running',
      's-claimed',
      's-claimed-running',
      's-archived',
      's-blank',
      's-child',
      's-missing',
      's-foreign',
      's-unknown',
    ].map(id => [id, checkSessionSelection(input, id)]),
  )

  assert.equal(checks['s-ok'].reason, 'available')
  assert.equal(checks['s-ok'].selectable, true)
  assert.equal(checks['s-ok'].summary?.id, 's-ok')
  assert.equal(checks['s-ok'].claimedByRunId, null)

  assert.equal(checks['s-running'].reason, 'running')
  assert.equal(checks['s-running'].selectable, false)

  assert.equal(checks['s-claimed'].reason, 'claimed')
  assert.equal(checks['s-claimed'].claimedByRunId, active.id)

  // The factory reservation explains a claim even while DSH also reports running.
  assert.equal(checks['s-claimed-running'].reason, 'claimed')
  assert.equal(checks['s-claimed-running'].selectable, false)

  assert.equal(checks['s-archived'].reason, 'archived')
  assert.equal(checks['s-blank'].reason, 'blank')
  assert.equal(checks['s-child'].reason, 'child')
  assert.equal(checks['s-missing'].reason, 'missing')
  assert.equal(checks['s-missing'].summary, null)
  assert.equal(checks['s-foreign'].reason, 'other-workspace')
  assert.equal(checks['s-foreign'].summary?.id, 's-foreign')
  assert.equal(checks['s-unknown'].reason, 'other-workspace')

  for (const id of ['s-running', 's-claimed', 's-claimed-running', 's-archived', 's-blank', 's-child', 's-missing', 's-foreign']) {
    assert.equal(checks[id].selectable, false, `${id} must not be selectable`)
  }
})

test('an archived session with no live row is reported archived, and no workspace means other-workspace', () => {
  const rows = [summary('s-ok')]
  const input = dialogInput(rows, { archivedSessionIds: ['s-gone'], workspace: workspaceOf(['s-ok', 's-gone']) })
  const noWorkspace = dialogInput(rows, { workspace: null })

  assert.equal(checkSessionSelection(input, 's-gone').reason, 'archived')
  assert.equal(checkSessionSelection(noWorkspace, 's-ok').reason, 'other-workspace')
})

test('Runs-page lookup shows live titles for running, claimed, blank, and child sessions', () => {
  const rows = [
    summary('s-live', { title: 'Durable', displayTitle: 'Workspace - Live', updatedAt: 50 }),
    summary('s-running', { running: true, displayTitle: 'Running session' }),
    summary('s-claimed', { displayTitle: 'Claimed session' }),
    summary('s-blank', { blank: true, displayTitle: 'Blank session' }),
    summary('s-child', { parentId: 's-parent', displayTitle: 'Child session' }),
  ]

  const active = runOf(1, { mode: 'existing', sessionId: 's-running' })
  const claimed = runOf(2, { mode: 'existing', sessionId: 's-claimed' })

  const input = dialogInput(rows, { runs: [active, claimed] })

  // The dialog would exclude the running, claimed, blank, and child sessions.
  assert.deepEqual(idsOf(dialogSessionOptions(input)), ['s-live'])

  // The Runs page still resolves each of them live by title.
  assert.deepEqual(resolveRunSession(input, runOf(3, { mode: 'existing', sessionId: 's-live' })), {
    kind: 'live',
    sessionId: 's-live',
    title: 'Workspace - Live',
    running: false,
    updatedAt: 50,
  })
  assert.deepEqual(resolveRunSession(input, active), {
    kind: 'live',
    sessionId: 's-running',
    title: 'Running session',
    running: true,
    updatedAt: 100,
  })
  assert.equal(resolveRunSession(input, claimed).title, 'Claimed session')
  assert.equal(resolveRunSession(input, runOf(4, { mode: 'existing', sessionId: 's-blank' })).title, 'Blank session')
  assert.equal(resolveRunSession(input, runOf(5, { mode: 'existing', sessionId: 's-child' })).title, 'Child session')
})

test('Runs-page lookup marks missing, archived, and other-workspace sessions unavailable with the stored id', () => {
  const rows = [summary('s-archived'), summary('s-foreign')]

  const input = dialogInput(rows, {
    workspace: workspaceOf(['s-missing', 's-archived']),
    archivedSessionIds: ['s-archived'],
  })

  assert.deepEqual(resolveRunSession(input, runOf(1, { mode: 'existing', sessionId: 's-archived' })), {
    kind: 'unavailable',
    sessionId: 's-archived',
  })
  // s-missing is a workspace member with no live row.
  assert.deepEqual(resolveRunSession(input, runOf(2, { mode: 'existing', sessionId: 's-missing' })), {
    kind: 'unavailable',
    sessionId: 's-missing',
  })
  // s-foreign has a row but is outside the workspace's membership.
  assert.deepEqual(resolveRunSession(input, runOf(3, { mode: 'existing', sessionId: 's-foreign' })), {
    kind: 'unavailable',
    sessionId: 's-foreign',
  })
  assert.deepEqual(resolveRunSession({ ...input, workspace: null }, runOf(4, { mode: 'existing', sessionId: 's-archived' })), {
    kind: 'unavailable',
    sessionId: 's-archived',
  })
})

test('Runs-page lookup marks a row outside the host list as unavailable', () => {
  const rows = [summary('s-fallback')]
  const sessions = sessionsOf(rows)
  sessions.ids = []

  const input = {
    workspace: workspaceOf(['s-fallback']),
    archivedSessionIds: [],
    sessions,
  }

  assert.deepEqual(resolveRunSession(input, runOf(1, { mode: 'existing', sessionId: 's-fallback' })), {
    kind: 'unavailable',
    sessionId: 's-fallback',
  })
})

test('Runs-page lookup reports pending new, materialized new, legacy, and terminal bindings correctly', () => {
  const rows = [summary('s-materialized', { displayTitle: 'Materialized' })]
  const input = dialogInput(rows)

  assert.deepEqual(resolveRunSession(input, runOf(1, { mode: 'new' })), { kind: 'pending-new' })
  assert.deepEqual(
    resolveRunSession(input, runOf(2, { mode: 'new' }, {
      session: { mode: 'new', mainSessionId: 's-materialized' },
    })),
    {
      kind: 'live',
      sessionId: 's-materialized',
      title: 'Materialized',
      running: false,
      updatedAt: 100,
    },
  )
  // Historical links survive the run becoming terminal.
  assert.equal(resolveRunSession(input, cancelRun(runOf(3, { mode: 'existing', sessionId: 's-materialized' }))).kind, 'live')

  // Legacy records predate session binding; they show as pending new.
  assert.deepEqual(resolveRunSession(input, { session: undefined }), { kind: 'pending-new' })
  assert.deepEqual(resolveRunSession(input, {}), { kind: 'pending-new' })
  assert.deepEqual(resolveRunSession(input, null), { kind: 'pending-new' })

  // Corrupt stored data with mode existing but no id is not a pending new run.
  assert.deepEqual(
    resolveRunSession(input, { session: { mode: 'existing', mainSessionId: null } }),
    { kind: 'unavailable', sessionId: null },
  )
})
