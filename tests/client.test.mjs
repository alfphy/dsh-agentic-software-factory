import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import vm from 'node:vm'
import Schema from '@deepseek-ai/schemastery'
import { createFactoryService } from '../src/factory/app/index.ts'
import {
  EngineError,
  cancelRun as cancelRunTransition,
  newRunRecord,
} from '../src/factory/execution/index.ts'
import { LIGHT_TEMPLATE } from '../src/factory/workflow/index.ts'
import { handleRequest } from '../src/host/routes.ts'
import { FACTORY_PROJECT_STORAGE_KEY } from '../src/ui/project/browserProjectRepository.ts'
import { legacyIssueStorageKey, workItemStorageKey } from '../src/ui/work-item/browserWorkItemRepository.ts'
import { runStorageKey } from '../src/ui/run/browserRunRepository.ts'

const { name: PACKAGE_NAME } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const CLIENT_BUNDLE = new URL('../lib/client.js', import.meta.url)

if (!existsSync(CLIENT_BUNDLE)) {
  throw new Error('lib/client.js is missing; run "npm run build" before the tests')
}

const source = readFileSync(CLIENT_BUNDLE, 'utf8')
const FunctionSchema = Schema.function()
const RequiredFunctionSchema = Schema.function().required()

const ClientEntrySchema = Schema.object({
  id: Schema.string().required(),
  factory: FunctionSchema.required(),
})

const ClientPluginSchema = Schema.object({
  apply: FunctionSchema.required(),
})

function isComponentType(type) {
  try {
    FunctionSchema(type)

    return true
  } catch {
    return false
  }
}

/** Cross-realm function check: bundle callbacks come from the vm context. */
function isFunction(value) {
  try {
    RequiredFunctionSchema(value)

    return true
  } catch {
    return false
  }
}

/** Flatten React children into the explicit text/element node model. */
function appendChild(nodes, child) {
  if (child === null || child === undefined || child === false || child === true) return

  if (Array.isArray(child)) {
    for (const item of child) appendChild(nodes, item)

    return
  }

  if (child.kind === 'element' || child.kind === 'text') {
    nodes.push(child)

    return
  }

  nodes.push({ kind: 'text', value: String(child) })
}

/** Let every pending microtask (and the fake host fetch) settle. */
async function settle() {
  await new Promise(resolve => setImmediate(resolve))
}

/** The next queued sandbox timer, or null when none is pending. */
function pendingTimer(state) {
  return state.timers.find(entry => !entry.cleared && !entry.ran) ?? null
}

/** Fire the next queued sandbox timer (polling is driven explicitly in tests). */
function runNextTimer(state) {
  const timer = pendingTimer(state)

  if (timer === null) throw new Error('no pending timer to run')

  timer.ran = true
  timer.fn()

  return timer
}

/**
 * Collect the module factory the browser bundle hands to the module loader.
 *
 * The sandbox supplies the browser APIs the client touches: global fetch,
 * AbortController (the run controller aborts in-flight requests), and
 * setTimeout/clearTimeout (polling is not exercised here; timers never fire).
 */
function loadFactory(windowProps = {}, documentMock = createDocument()) {
  let captured = null
  const consoleEvents = []
  const timers = []
  let nextTimerId = 1

  const window = {
    ...windowProps,
    __ModuleLoader__: {
      load(entry) {
        captured = entry
      },
    },
  }

  const record = level => (...args) => consoleEvents.push({ level, args })

  vm.runInNewContext(
    source,
    {
      window,
      document: documentMock,
      console: {
        error: record('error'),
        warn: record('warn'),
        log: record('log'),
        info: record('info'),
        debug: record('debug'),
      },
      fetch:
        windowProps.fetch ??
        (async () => new Response(JSON.stringify({ runs: [] }), { status: 200 })),
      AbortController,
      // Timers are queued, never auto-fired; tests advance polling explicitly.
      setTimeout: (fn, ms) => {
        const id = nextTimerId

        nextTimerId += 1
        timers.push({ id, fn, ms, cleared: false, ran: false })

        return id
      },
      clearTimeout: id => {
        const timer = timers.find(entry => entry.id === id)

        if (timer !== undefined) timer.cleared = true
      },
    },
    { filename: 'lib/client.js' },
  )
  assert.ok(captured, 'client must call window.__ModuleLoader__.load')

  return { entry: ClientEntrySchema(captured), consoleEvents, timers }
}

function createDocument() {
  const listeners = new Map()

  return {
    addEventListener(type, listener) {
      let list = listeners.get(type)

      if (list === undefined) {
        list = []
        listeners.set(type, list)
      }

      list.push(listener)
    },
    removeEventListener(type, listener) {
      const list = listeners.get(type)

      if (list === undefined) return

      const index = list.indexOf(listener)

      if (index >= 0) list.splice(index, 1)
    },
    dispatchKey(key, modifiers = {}) {
      const event = { key, preventDefault() {}, metaKey: false, ctrlKey: false, ...modifiers }

      for (const listener of Array.from(listeners.get('keydown') ?? [])) listener(event)
    },
    keydownCount() {
      return listeners.get('keydown')?.length ?? 0
    },
  }
}

function sameDependencies(previous, next) {
  if (next === undefined || previous === null) return false

  if (previous.length !== next.length) return false

  for (let index = 0; index < previous.length; index += 1) {
    if (!Object.is(previous[index], next[index])) return false
  }

  return true
}

/**
 * Tiny persistent hook runtime for the mock React.
 *
 * Hook cells are keyed by a stable component path, so `useState` updates
 * re-render the page and unmounted components (for example a closed dialog)
 * lose their state like real React.
 */
function createReactRuntime() {
  const hooks = new Map()
  const used = new Set()
  let currentPath = ''
  let hookIndex = 0
  let rerender = () => {}
  let rendering = false
  const pendingEffects = []

  return {
    beginPass() {
      used.clear()
      rendering = true
    },
    endPass() {
      rendering = false

      for (const [path, cells] of hooks) {
        if (used.has(path)) continue

        for (const cell of cells) {
          if (isFunction(cell.cleanup)) cell.cleanup()

          if (isFunction(cell.unsubscribe)) cell.unsubscribe()
        }

        hooks.delete(path)
      }
    },
    beginComponent(path) {
      currentPath = path
      hookIndex = 0
    },
    endComponent() {
      currentPath = ''
      hookIndex = 0
    },
    cell(create) {
      used.add(currentPath)
      let cells = hooks.get(currentPath)

      if (cells === undefined) {
        cells = []
        hooks.set(currentPath, cells)
      }

      let cell = cells[hookIndex]

      if (cell === undefined) {
        cell = create()
        cells[hookIndex] = cell
      }

      hookIndex += 1

      return cell
    },
    requestRender() {
      if (rendering) return

      rerender()
    },
    queueEffect(effect) {
      pendingEffects.push(effect)
    },
    flushEffects() {
      const queued = pendingEffects.splice(0, pendingEffects.length)

      for (const effect of queued) effect()
    },
    setRerender(next) {
      rerender = next
    },
    hookCells() {
      const cells = []

      for (const list of hooks.values()) {
        for (const cell of list) cells.push(cell)
      }

      return cells
    },
  }
}

/** Minimal React stand-in: elements are tagged records, hooks are stateful. */
function mockReact(runtime) {
  return {
    createElement(type, props, ...children) {
      const nodes = []

      for (const child of children) appendChild(nodes, child)

      return {
        kind: 'element',
        type,
        typeKind: isComponentType(type) ? 'component' : 'host',
        props: props ?? {},
        children: nodes,
      }
    },
    useState(initial) {
      const cell = runtime.cell(() => {
        const state = { value: initial, set: null }

        state.set = next => {
          const value = isFunction(next) ? next(state.value) : next

          if (Object.is(value, state.value)) return

          state.value = value
          runtime.requestRender()
        }

        return state
      })

      return [cell.value, cell.set]
    },
    useRef(initial) {
      return runtime.cell(() => ({ current: initial }))
    },
    useMemo(create, deps) {
      const cell = runtime.cell(() => ({ deps: null, value: undefined, ready: false }))

      if (cell.ready && sameDependencies(cell.deps, deps)) return cell.value

      cell.value = create()
      cell.deps = deps
      cell.ready = true

      return cell.value
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const cell = runtime.cell(() => ({ subscribe: null, unsubscribe: null, getSnapshot: null }))

      cell.getSnapshot = getSnapshot

      if (cell.subscribe !== subscribe) {
        if (cell.unsubscribe !== null) cell.unsubscribe()

        cell.subscribe = subscribe
        const disposer = subscribe(() => runtime.requestRender())
        cell.unsubscribe = isFunction(disposer) ? disposer : null
      }

      return getSnapshot()
    },
    useEffect(effect, deps) {
      const cell = runtime.cell(() => ({ deps: null, cleanup: null }))

      if (sameDependencies(cell.deps, deps)) return

      cell.deps = deps === undefined ? undefined : deps
      runtime.queueEffect(() => {
        if (isFunction(cell.cleanup)) cell.cleanup()

        const cleanup = effect()

        cell.cleanup = isFunction(cleanup) ? cleanup : null
      })
    },
  }
}

function makeHost() {
  let activeLocale = 'en'

  const state = {
    registeredEffects: [],
    registeredLocales: [],
    injectedSlots: [],
    registered: [],
    components: [],
    sessionNavigations: [],
    forbiddenSessionCalls: [],
    setActiveLocale(next) {
      activeLocale = next
    },
    get activeLocale() {
      return activeLocale
    },
  }

  const forbiddenSessionMethods = [
    'createSession',
    'forkSession',
    'startSession',
    'connectWorkspace',
    'openWorkspace',
    'renameSession',
    'deleteSession',
    'archiveSession',
    'unarchiveSession',
    'archiveAllSessions',
    'pinSession',
    'unpinSession',
  ]

  const uiWorkspace = {
    openSession(sessionId) {
      state.sessionNavigations.push(sessionId)
    },
  }

  for (const name of forbiddenSessionMethods) {
    uiWorkspace[name] = (...args) => {
      state.forbiddenSessionCalls.push({ name, args })
      throw new Error(`forbidden DSH session operation: ${name}`)
    }
  }

  const ctx = {
    effect(fn, label) {
      state.registeredEffects.push(label)
      fn()
    },
    locale: {
      register(ns, dicts) {
        state.registeredLocales.push({ ns, dicts })

        return () => {}
      },
      bind(ns) {
        return (key, params) => {
          const entry = state.registeredLocales.find(item => item.ns === ns)
          const dict = entry?.dicts?.[activeLocale] ?? entry?.dicts?.en
          const template = dict?.[key] ?? key

          if (params === undefined) return template

          return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
        }
      },
    },
    slots: {
      inject(slotName, callback) {
        state.injectedSlots.push(slotName)
        callback()
      },
      register(options, component) {
        state.registered.push(options)
        state.components.push(component)

        return () => {}
      },
    },
    uiWorkspace,
  }

  return { ctx, state }
}

function setup(options = {}) {
  const documentMock = createDocument()
  const { entry, consoleEvents, timers } = loadFactory(options, documentMock)
  assert.equal(entry.id, PACKAGE_NAME, 'module id must equal the package name')
  const runtime = createReactRuntime()
  const React = mockReact(runtime)

  const plugin = ClientPluginSchema(
    entry.factory(specifier => {
      assert.equal(specifier, 'react', `unexpected module request: ${specifier}`)

      return React
    }),
  )

  const host = makeHost()
  const state = host.state

  state.runtime = runtime
  state.react = React
  state.snapshot = { items: [], phase: 'ready', archivedSessionIds: [] }
  state.sessions = { ids: [], byId: {} }
  state.pickerCalls = []
  state.currentPage = null
  state.document = documentMock
  state.consoleEvents = consoleEvents
  state.timers = timers
  runtime.setRerender(() => paintPage(state))
  plugin.apply(host.ctx)

  return { plugin, React, state, runtime }
}

function render(node, runtime, path = 'root') {
  if (node.kind === 'text') return node

  if (node.typeKind === 'component') {
    const componentPath = `${path}/${node.type.name || 'component'}`
    let output

    runtime.beginComponent(componentPath)

    try {
      const children =
        node.children.length === 0 ? undefined : node.children.length === 1 ? node.children[0] : node.children

      output = node.type({ ...node.props, children })
    } finally {
      runtime.endComponent()
    }

    return render(output, runtime, `${componentPath}#`)
  }

  return {
    kind: 'element',
    type: node.type,
    typeKind: 'host',
    props: node.props ?? {},
    children: node.children.map((child, index) => render(child, runtime, `${path}.${index}`)),
  }
}

function findAll(node, predicate, out = []) {
  if (node.kind === 'text') return out

  if (predicate(node)) out.push(node)

  for (const child of node.children) findAll(child, predicate, out)

  return out
}

function collectVisibleText(node, out = []) {
  if (node.kind === 'text') {
    out.push(node.value)

    return out
  }

  if (node.type === 'style') return out

  for (const child of node.children) collectVisibleText(child, out)

  return out
}

function collectAllText(node, out = []) {
  if (node.kind === 'text') {
    out.push(node.value)

    return out
  }

  for (const child of node.children) collectAllText(child, out)

  return out
}

function textOf(node) {
  return collectVisibleText(node).join(' ').replace(/\s+/g, ' ').trim()
}

function pageProps(state) {
  return {
    useWorkspaces: selector => selector(state.snapshot),
    useSessions: selector => selector(state.sessions),
    renderFactorySlot: (name, props) => {
      state.pickerCalls.push({ name, props })

      return null
    },
  }
}

function toPage(tree) {
  return {
    tree,
    text: collectVisibleText(tree).join('\n'),
    styles: findAll(tree, node => node.type === 'style')
      .map(node => collectAllText(node).join(''))
      .join(''),
  }
}

function paintPage(state) {
  const runtime = state.runtime

  runtime.beginPass()

  let tree

  try {
    tree = render(state.react.createElement(state.components[0], pageProps(state)), runtime)
  } finally {
    runtime.endPass()
  }

  state.currentPage = toPage(tree)
  runtime.flushEffects()

  return state.currentPage
}

function renderPage(state, snapshot, pickerCalls) {
  state.snapshot = snapshot
  state.pickerCalls = pickerCalls

  return paintPage(state)
}

function buttonsByClass(root, className) {
  return findAll(
    root,
    node =>
      node.type === 'button' &&
      node.props.className?.split(/\s+/).includes(className) === true,
  )
}

function findButtonWithText(root, text) {
  return findAll(root, node => node.type === 'button' && textOf(node) === text).filter(Boolean)
}

function byId(root, id) {
  return findAll(root, node => node.props?.id === id)[0]
}

function click(node) {
  assert.ok(isFunction(node?.props?.onClick), 'node must have an onClick handler')
  node.props.onClick({ preventDefault() {}, target: node, currentTarget: node })
}

function clickBackdrop(node) {
  assert.ok(isFunction(node?.props?.onClick), 'backdrop must have an onClick handler')
  node.props.onClick({ preventDefault() {}, target: node, currentTarget: node })
}

function changeValue(node, value) {
  assert.ok(isFunction(node?.props?.onChange), 'field must have an onChange handler')
  node.props.onChange({ target: { value } })
}

function submitForm(node) {
  assert.ok(isFunction(node?.props?.onSubmit), 'form must have an onSubmit handler')
  node.props.onSubmit({ preventDefault() {} })
}

function makeStorage(entries = {}) {
  const values = new Map(Object.entries(entries))
  const reads = []
  const writes = []

  const localStorage = {
    getItem: key => {
      reads.push(key)

      return values.get(key) ?? null
    },
    setItem: (key, value) => {
      writes.push(['setItem', key])
      values.set(key, value)
    },
    removeItem: key => {
      writes.push(['removeItem', key])
      values.delete(key)
    },
  }

  return { values, reads, writes, localStorage }
}

const WORKSPACE = { workspaceId: 'ws-1', title: 'Acme Storefront', path: '/tmp/acme', sessionIds: [] }
const OTHER_WORKSPACE = { workspaceId: 'ws-2', title: 'Second Workspace', path: '/tmp/second', sessionIds: [] }

function workItemRecord(number, title, description, createdAt = number * 1000) {
  return {
    id: `work-item-${number}`,
    number,
    title,
    description,
    createdAt,
  }
}

function sessionRecord(id, overrides = {}) {
  return {
    id,
    displayTitle: `Session ${id}`,
    running: false,
    blank: false,
    updatedAt: Date.now(),
    ...overrides,
  }
}

function sessionSnapshot(rows) {
  return {
    ids: rows.map(row => row.id),
    byId: Object.fromEntries(rows.map(row => [row.id, row])),
  }
}

function sessionOptionsOf(root) {
  return buttonsByClass(root, 'sf-session-option')
}

function openSessionDropdown(page, refresh) {
  click(byId(page.tree, 'sf-new-run-session-trigger'))

  return refresh()
}

function navButton(page, label) {
  return findAll(
    page.tree,
    node =>
      node.type === 'button' &&
      node.props.className?.split(/\s+/).includes('sf-nav-item') === true &&
      textOf(node) === label,
  )[0]
}

function workItemRunButton(page) {
  return findAll(
    page.tree,
    node =>
      node.type === 'button' &&
      (textOf(node) === 'Run' || textOf(node) === 'Run again') &&
      node.props.className?.split(/\s+/).includes('sf-btn-primary') === true,
  )[0]
}

function dialogOf(page) {
  return findAll(page.tree, node => node.props?.role === 'dialog')[0]
}

function startRunButton(page) {
  return findButtonWithText(page.tree, 'Start run')[0]
}

function supportReasonOf(page) {
  const reason = findAll(page.tree, node => node.props?.id === 'sf-new-run-support')[0]

  return reason === undefined ? null : textOf(reason)
}

function alertTextOf(page) {
  const alert = findAll(page.tree, node => node.props?.role === 'alert' && node.type === 'p')[0]

  return alert === undefined ? null : textOf(alert)
}

function templateButton(page, name) {
  return buttonsByClass(page.tree, 'sf-template-option').find(node => textOf(node).startsWith(name))
}

function approvalButton(page, name) {
  return buttonsByClass(page.tree, 'sf-seg').find(node => textOf(node) === name)
}

/** The workspace-store snapshot the page is subscribed to (no v1 run store). */
function workspaceSnapshotOf(state) {
  for (const cell of state.runtime.hookCells()) {
    if (!isFunction(cell.getSnapshot)) continue

    const snapshot = cell.getSnapshot()

    if (snapshot !== null && snapshot !== undefined && 'workItemStore' in snapshot) return snapshot
  }

  throw new Error('the workspace store snapshot was not found in the React hook runtime')
}

/** The host-run controller snapshot the page is subscribed to. */
function hostRunsSnapshotOf(state) {
  for (const cell of state.runtime.hookCells()) {
    if (!isFunction(cell.getSnapshot)) continue

    const snapshot = cell.getSnapshot()

    if (snapshot !== null && snapshot !== undefined && Array.isArray(snapshot.runs) && 'selectedRunId' in snapshot) {
      return snapshot
    }
  }

  throw new Error('the host run snapshot was not found in the React hook runtime')
}

// ---------------------------------------------------------------------------
// Host run fixtures and a fake owner-only host route
// ---------------------------------------------------------------------------

const STAGES_BY_TEMPLATE = {
  plan: [
    ['brief', 'Brief'],
    ['requirement', 'Requirement'],
    ['design', 'Design'],
  ],
  full: [
    ['brief', 'Brief'],
    ['requirement', 'Requirement'],
    ['design', 'Design'],
    ['plan', 'Plan'],
    ['implement', 'Implement'],
    ['test', 'Test'],
    ['review', 'Review'],
    ['deliver', 'Deliver'],
  ],
  light: [
    ['brief', 'Brief'],
    ['plan', 'Plan'],
    ['implement', 'Implement'],
    ['test', 'Test'],
    ['deliver', 'Deliver'],
  ],
}

const STAGE_KINDS = {
  implement: 'agent',
  plan: 'agent',
  test: 'checks',
  review: 'agent',
  deliver: 'report',
  brief: 'agent',
  requirement: 'agent',
  design: 'agent',
}

function hostSummary(id, overrides = {}) {
  const templateId = overrides.templateId ?? 'plan'
  const stages = STAGES_BY_TEMPLATE[templateId] ?? STAGES_BY_TEMPLATE.plan

  return {
    id,
    number: 1,
    workItemId: 'work-item-1',
    templateId,
    templateVersion: 2,
    state: 'queued',
    activeStageId: null,
    createdAt: 1_000,
    finishedAt: null,
    revision: 1,
    blocked: null,
    stageCount: stages.length,
    passedStageCount: 0,
    branch: null,
    baseCommit: null,
    headCommit: null,
    repairRounds: 0,
    reviewRequired: false,
    reviewOutcome: null,
    ...overrides,
  }
}

function hostDetailFrom(run, overrides = {}) {
  const stages = STAGES_BY_TEMPLATE[run.templateId] ?? STAGES_BY_TEMPLATE.plan

  return {
    ...run,
    prompt: `Prompt for ${run.id}`,
    approvalMode: 'auto',
    session: { mode: 'new', mainSessionId: null },
    stages: stages.map(([id, name]) => ({
      id,
      name,
      description: `${name} stage`,
      output: id,
      kind: STAGE_KINDS[id] ?? 'agent',
      state: 'queued',
      attemptCount: 0,
    })),
    verification: [],
    attempts: [],
    artifacts: [],
    ...overrides,
  }
}

/** Fake `/software-factory` owner-only routes plus a call log. */
function createHostServer(options = {}) {
  const runs = new Map()
  const details = new Map()
  const calls = []
  let offline = options.offline === true
  let startError = options.startError ?? null
  let nextId = options.nextId ?? 1

  const agentSupport = options.agentSupport ?? {
    presets: [
      { preset: 'software-factory-implementer', capability: 'workspace' },
      { preset: 'software-factory-reviewer', capability: 'readOnly' },
    ],
    models: [
      { provider: 'test', model: 'model-a', name: 'Model A' },
      { provider: 'test', model: 'model-b', name: 'Model B' },
    ],
    defaultModel: 'test/model-a',
  }

  const githubAvailability = options.githubAvailability ?? {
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

  for (const run of options.runs ?? []) {
    runs.set(run.id, run)
    details.set(run.id, options.details?.[run.id] ?? hostDetailFrom(run))
  }

  const json = (status, body) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })

  const error = (status, code, message) => json(status, { error: { code, message } })

  const listRuns = () =>
    [...runs.values()].sort(
      (left, right) =>
        right.createdAt - left.createdAt ||
        right.number - left.number ||
        (left.id === right.id ? 0 : left.id < right.id ? 1 : -1),
    )

  const nextNumberFor = workItemId => {
    let highest = 0

    for (const run of runs.values()) {
      if (run.workItemId === workItemId && run.number > highest) highest = run.number
    }

    return highest + 1
  }

  const fetch = async (url, init = {}) => {
    const method = init.method ?? 'GET'
    const body = init.body === undefined ? null : JSON.parse(init.body)

    calls.push({ url, method, body, init })

    if (offline) throw new TypeError('fetch failed')

    const parts = url
      .replace(/^\/software-factory/, '')
      .split('/')
      .filter(Boolean)
      .map(part => decodeURIComponent(part))

    if (parts[0] !== 'workspaces') return error(404, 'not-found', 'No such route')

    if (parts[2] === 'agent-support' && parts.length === 3 && method === 'GET') {
      return json(200, { agentSupport })
    }

    if (parts[2] === 'github') {
      if (parts.length === 3 && method === 'GET') {
        return json(200, { github: githubAvailability })
      }

      return error(404, 'not-found', 'No such route')
    }

    if (parts[2] !== 'runs') return error(404, 'not-found', 'No such route')

    if (parts.length === 3 && method === 'GET') return json(200, { runs: listRuns() })

    if (parts.length === 3 && method === 'POST') {
      if (startError !== null) return error(startError.status ?? 409, startError.code, 'start refused')

      const id = `run-${nextId}`

      nextId += 1
      const createdAt = 5_000 + Number(id.slice(4))

      const run = hostSummary(id, {
        number: nextNumberFor(body.workItemId),
        workItemId: body.workItemId,
        templateId: body.templateId,
        state: 'queued',
        createdAt,
        revision: 1,
      })

      runs.set(id, run)
      details.set(id, hostDetailFrom(run, { prompt: body.prompt }))

      return json(201, { run })
    }

    const runId = parts[3]
    const run = runId === undefined ? undefined : runs.get(runId)

    if (parts.length === 4 && method === 'GET') {
      if (run === undefined) return error(404, 'run-not-found', 'Run not found')

      return json(200, { run: details.get(run.id) })
    }

    if (parts.length === 5 && parts[4] === 'cancel' && method === 'POST') {
      if (run === undefined) return error(404, 'run-not-found', 'Run not found')

      if (body.expectedRevision !== run.revision) return error(409, 'stale-revision', 'Run revision changed')

      const cancelled = { ...run, state: 'cancelled', revision: run.revision + 1, finishedAt: 9_000, blocked: null }

      runs.set(cancelled.id, cancelled)
      details.set(cancelled.id, { ...details.get(cancelled.id), ...cancelled })

      return json(200, { run: cancelled })
    }

    if (parts.length === 5 && parts[4] === 'delivery' && method === 'POST') {
      if (run === undefined) return error(404, 'run-not-found', 'Run not found')

      const retried = { ...run, revision: run.revision + 1 }

      runs.set(retried.id, retried)
      details.set(retried.id, { ...details.get(retried.id), ...retried })

      return json(200, { run: retried })
    }

    if (parts.length === 5 && parts[4] === 'plan-decision' && method === 'POST') {
      if (run === undefined) return error(404, 'run-not-found', 'Run not found')

      if (body.expectedRevision !== run.revision) return error(409, 'stale-revision', 'Run revision changed')

      const plan = details.get(run.id).plan

      if (
        plan === undefined ||
        plan.requestId !== body.requestId ||
        plan.revision !== body.planRevision ||
        plan.planHash !== body.planHash
      ) {
        return error(409, 'stale-plan', 'Plan revision is stale')
      }

      if (body.outcome !== 'approve' && String(body.message ?? '').trim().length === 0) {
        return error(400, 'invalid-input', 'A reason is required')
      }

      let nextState = 'running'

      if (body.outcome === 'reject') nextState = 'cancelled'

      const decision = {
        requestId: body.requestId,
        runId: run.id,
        planRevision: body.planRevision,
        planHash: body.planHash,
        outcome: body.outcome,
        actor: 'human',
        decidedAt: 4_000,
      }

      if (body.message !== null && body.message !== undefined) decision.message = body.message

      const nextPlan = {
        ...plan,
        requestId: null,
        requestedAt: null,
        decisions: [...plan.decisions, decision],
      }

      if (body.outcome === 'approve') {
        nextPlan.approvedAt = 4_000
        nextPlan.approvalSource = 'human'
      }

      if (body.outcome === 'request_changes') {
        nextPlan.revision = plan.revision + 1
        nextPlan.requestId = `plan-request-${run.id}-${nextPlan.revision}`
      }

      const nextRun = {
        ...run,
        state: nextState,
        revision: run.revision + 1,
        finishedAt: nextState === 'cancelled' ? 9_000 : null,
        blocked: null,
      }

      runs.set(nextRun.id, nextRun)
      details.set(nextRun.id, { ...details.get(nextRun.id), ...nextRun, plan: nextPlan })

      return json(200, { run: nextRun })
    }

    if (parts.length === 5 && parts[4] === 'plan-models' && method === 'POST') {
      if (run === undefined) return error(404, 'run-not-found', 'Run not found')

      if (body.expectedRevision !== run.revision) return error(409, 'stale-revision', 'Run revision changed')

      const plan = details.get(run.id).plan

      if (
        plan === undefined ||
        plan.requestId !== body.requestId ||
        plan.revision !== body.planRevision ||
        plan.planHash !== body.planHash
      ) {
        return error(409, 'stale-plan', 'Plan revision is stale')
      }

      const nextPlan = { ...plan, roleModels: { ...body.roleModels }, planHash: 'b'.repeat(64) }
      const nextRun = { ...run, revision: run.revision + 1 }

      runs.set(nextRun.id, nextRun)
      details.set(nextRun.id, { ...details.get(nextRun.id), ...nextRun, plan: nextPlan })

      return json(200, { run: nextRun })
    }

    return error(404, 'not-found', 'No such route')
  }

  return {
    runs,
    details,
    calls,
    fetch,
    setOffline: value => {
      offline = value
    },
    setStartError: value => {
      startError = value
    },
  }
}

/**
 * A fetch that drives the real owner-only route layer, app service, read
 * projection, and cancel transition over an in-memory engine. This checks the
 * built client against the actual host contract without a DSH web server.
 */
function createBridgeHost() {
  const records = new Map()
  const workspacePath = WORKSPACE.path
  let nextNumber = 0

  const engine = {
    async start(input) {
      nextNumber += 1

      const record = newRunRecord(
        {
          workspaceId: input.workspaceId,
          workspacePath,
          number: nextNumber,
          workItemId: input.workItemId,
          prompt: input.prompt,
        },
        LIGHT_TEMPLATE,
        { runId: `run-${nextNumber}`, owner: 'bridge-owner' },
        1_700_000_000_000 + nextNumber,
      )

      records.set(record.id, record)

      return record
    },
    async cancel(input) {
      const record = records.get(input.runId)

      if (record === undefined || record.workspaceId !== input.workspaceId) {
        throw new EngineError('run-not-found', 'Run not found.')
      }

      if (record.revision !== input.expectedRevision) {
        throw new EngineError('stale-revision', 'Run changed.')
      }

      const cancelled = cancelRunTransition(record, { now: 1_700_000_001_000 })

      records.set(input.runId, cancelled)

      return cancelled
    },
    async get(runId) {
      return records.get(runId) ?? null
    },
    async list(workspaceId) {
      return [...records.values()].filter(record => record.workspaceId === workspaceId)
    },
    async readArtifact() {
      throw new EngineError('artifact-not-found', 'No artifact blob.')
    },
    async resolveWorkspace(workspaceId) {
      return workspaceId === WORKSPACE.workspaceId ? { path: workspacePath } : null
    },
  }

  const service = createFactoryService(engine)

  const fetch = async (url, init = {}) => {
    const response = await handleRequest(service, {
      principalKind: 'owner',
      method: init.method ?? 'GET',
      path: url,
      body: init.body === undefined ? null : String(init.body),
    })

    return new Response(response.text ?? JSON.stringify(response.json), {
      status: response.status,
      headers: response.headers,
    })
  }

  return { fetch, records }
}

async function setupWorkspace(options = {}) {
  const {
    workItems,
    legacyRuns,
    host = createHostServer(),
    workspaces = [WORKSPACE],
    sessions = { ids: [], byId: {} },
    archivedSessionIds = [],
  } = options

  const storage = makeStorage()

  storage.values.set(FACTORY_PROJECT_STORAGE_KEY, 'ws-1')

  if (workItems !== undefined) storage.values.set(workItemStorageKey('ws-1'), JSON.stringify(workItems))

  if (legacyRuns !== undefined) storage.values.set(runStorageKey('ws-1'), JSON.stringify(legacyRuns))

  const { state } = setup({ localStorage: storage.localStorage, fetch: host.fetch })

  state.sessions = sessions
  const snapshot = { items: workspaces, phase: 'ready', archivedSessionIds }
  const pickerCalls = []
  const refresh = () => renderPage(state, snapshot, pickerCalls)

  refresh()
  await settle()
  const page = refresh()

  return { state, storage, snapshot, pickerCalls, refresh, page, host }
}

// ---------------------------------------------------------------------------
// Page shell, slots, locale
// ---------------------------------------------------------------------------

test('module id matches the package name', () => {
  const { entry } = loadFactory()
  assert.equal(entry.id, PACKAGE_NAME)
})

test('locale dictionaries register once, with balanced en and zh keys', () => {
  const { state } = setup()
  assert.equal(state.registeredLocales.length, 1)
  const [entry] = state.registeredLocales
  assert.equal(entry.ns, PACKAGE_NAME)
  assert.equal(entry.dicts.en.title, 'Software Factory')
  assert.equal(entry.dicts.zh.title, 'Software Factory')
  assert.equal(entry.dicts.en['project.select'], 'Select a project')
  assert.equal(entry.dicts.zh['project.emptyTitle'], '连接项目')
  assert.equal(entry.dicts.en['action.retry'], 'Retry')
  assert.equal(entry.dicts.en['run.state.blocked'], 'Blocked')
  assert.equal(entry.dicts.zh['run.state.blocked'], '已阻塞')
  assert.ok(entry.dicts.en['run.legacyNotice'].includes('preserved'))
  assert.ok(entry.dicts.en['run.hostUnavailable'].includes('Host unavailable'))
  assert.deepEqual(Object.keys(entry.dicts.en).sort(), Object.keys(entry.dicts.zh).sort())
  assert.equal(state.registeredEffects.length, 1)
})

test('main and sidebar slots share one panel id', () => {
  const { state } = setup()
  assert.deepEqual(state.injectedSlots, ['main', 'sidebar.panellist'])
  assert.equal(state.registered.length, 2)

  const [main, sidebar] = state.registered
  assert.equal(main.name, 'main')
  assert.equal(main.key, sidebar.id)
  assert.equal(main.locale, PACKAGE_NAME)
  assert.equal(sidebar.name, 'sidebar.panellist')
  assert.equal(sidebar.locale, PACKAGE_NAME)
  assert.equal(sidebar.order, 30)
  assert.equal(state.components[0].name, 'Page')
  assert.equal(state.components[1].name, 'BrandIcon')
})

test('sidebar label is the exact title in every locale', () => {
  const { state } = setup()
  const [, sidebar] = state.registered

  for (const locale of ['en', 'zh']) {
    state.setActiveLocale(locale)
    assert.equal(sidebar.label(), 'Software Factory')
  }
})

test('factory page renders the project selector through the DSH workspace picker', () => {
  const { state } = setup()
  const pickerCalls = []
  const page = renderPage(state, { items: [], phase: 'ready', archivedSessionIds: [] }, pickerCalls)

  assert.ok(page.text.includes('Software Factory'))
  assert.ok(page.text.includes('Select a project'))
  assert.ok(page.text.includes('Connect a project'))
  assert.ok(page.text.includes('Choose a DSH workspace'))

  const triggers = findAll(
    page.tree,
    node => node.type === 'button' && node.props.className === 'sf-select',
  )

  assert.equal(triggers.length, 1)
  assert.equal(triggers[0].props['aria-haspopup'], 'menu')
  assert.equal(triggers[0].props['aria-expanded'], false)

  assert.equal(pickerCalls.length, 1)
  const [{ name, props }] = pickerCalls
  assert.equal(name, 'workspace.picker')
  assert.equal(props.open, false)
  assert.equal(props.selectedId, undefined)
  FunctionSchema(props.onPick)
  FunctionSchema(props.onClose)
  assert.equal(props.anchorRef.current, null)
})

test('factory page follows DSH appearance tokens instead of literal colours', () => {
  const { state } = setup()
  const page = renderPage(state, { items: [], phase: 'ready', archivedSessionIds: [] }, [])

  assert.match(page.styles, /--sf-bg:\s*var\(--dsw-alias-bg-base\)/)
  assert.match(page.styles, /--sf-panel:\s*var\(--dsw-alias-bg-layer-1\)/)
  assert.match(page.styles, /--sf-text:\s*var\(--dsw-alias-label-primary\)/)
  assert.match(page.styles, /--sf-topbar:\s*var\(--dsw-specific-sidebar-fill\)/)
  assert.match(page.styles, /--sf-accent:\s*var\(--dsw-alias-brand-primary\)/)
  assert.match(page.styles, /container-type:\s*inline-size/)
  assert.doesNotMatch(page.styles, /#[0-9a-f]{3,8}\b/i)
})

test('top navigation bar holds the brand, horizontal nav and workspace selector', () => {
  const { state } = setup()
  const page = renderPage(state, { items: [], phase: 'ready', archivedSessionIds: [] }, [])

  const topbars = findAll(
    page.tree,
    node => node.type === 'header' && node.props.className === 'sf-topbar',
  )

  assert.equal(topbars.length, 1)
  const topbar = topbars[0]
  const brandIndex = topbar.children.findIndex(child => child.props?.className === 'sf-topbar-brand')
  const navIndex = topbar.children.findIndex(child => child.props?.className === 'sf-nav')
  const actionsIndex = topbar.children.findIndex(child => child.props?.className === 'sf-topbar-actions')

  assert.ok(brandIndex >= 0, 'topbar must show the Software Factory brand')
  assert.ok(navIndex > brandIndex, 'Work Items/Runs nav must sit after the brand')
  assert.ok(actionsIndex > navIndex, 'workspace selector must sit at the end of the topbar')
  assert.equal(
    findAll(topbar.children[actionsIndex], node => node.props?.className === 'sf-select-wrap').length,
    1,
    'workspace selector must live in the topbar actions',
  )
  const shell = findAll(page.tree, node => node.props?.className === 'sf-shell')[0]

  assert.equal(
    findAll(shell, node => node.type === 'aside').length,
    0,
    'the factory chrome must not use a sidebar',
  )
  const nav = topbar.children[navIndex]

  assert.equal(nav.type, 'nav')
  assert.equal(nav.props['aria-label'], 'Software Factory views')
  assert.match(page.styles, /\.sf-shell\s*\{[^}]*flex-direction:\s*column/)
  assert.match(page.styles, /\.sf-topbar\s*\{[^}]*border-bottom:\s*1px solid/)
  assert.match(page.styles, /\.sf-nav\s*\{[^}]*flex-direction:\s*row/)
  assert.doesNotMatch(page.styles, /\.sf-nav\s*\{[^}]*\border\s*:/)
  assert.match(page.styles, /\[data-platform=darwin\] \.sf-topbar\s*\{[^}]*frame-top-clearance/)
  assert.doesNotMatch(page.styles, /\.sf-sidebar\b/)
})

test('Work Items is the default nav selection and shows the real empty Work Items view', () => {
  const { state } = setup()
  const pickerCalls = []
  const workspace = { workspaceId: 'ws-1', title: 'Acme Storefront', path: '/tmp/acme', sessionIds: [] }
  const snapshot = { items: [workspace], phase: 'ready', archivedSessionIds: [] }

  renderPage(state, snapshot, pickerCalls)
  pickerCalls[0].props.onPick('ws-1')
  const page = renderPage(state, snapshot, pickerCalls)

  const navItems = buttonsByClass(page.tree, 'sf-nav-item')

  assert.equal(navItems.length, 2)
  assert.deepEqual(navItems.map(item => textOf(item)), ['Work Items', 'Runs'])
  assert.equal(navItems[0].props['aria-current'], 'page')
  assert.equal(navItems[1].props['aria-current'], undefined)

  const heading = findAll(page.tree, node => node.type === 'h1')[0]

  assert.equal(textOf(heading), 'Work Items')
  assert.ok(page.text.includes('Select a work item to read it or start a run.'))
  assert.ok(page.text.includes('No work items yet'))
  assert.ok(page.text.includes('Create a work item to describe the work. Runs start from the work item detail.'))
  assert.ok(!page.text.includes('placeholder'))
  assert.equal(findButtonWithText(page.tree, 'New Work Item').length, 1, 'a New work item action is available')
})

test('the client bundle carries no browser-local v1 run store', () => {
  for (const marker of ['createRunStore', 'createQueuedRun', 'createBrowserRunRepository', 'run-work-item-']) {
    assert.equal(source.includes(marker), false, `client bundle must not carry the v1 run store marker "${marker}"`)
  }
})

test('the page is wired to host runs and no longer composes the v1 run store', async () => {
  const { state } = await setupWorkspace({ workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')] })
  const workspaceSnapshot = workspaceSnapshotOf(state)

  assert.equal('runStore' in workspaceSnapshot, false, 'the page must not compose a browser-local run store')
  assert.ok(workspaceSnapshot.workItemStore !== null, 'the Work Item store stays browser-local')
  assert.ok(workspaceSnapshot.hostRunClient !== null, 'the workspace snapshot supplies the host run client')

  const hostSnapshot = hostRunsSnapshotOf(state)

  assert.equal(hostSnapshot.loaded, true)
  assert.equal(hostSnapshot.unavailable, false)
  assert.equal(hostSnapshot.selectedRunId, null)
})

test('picking a workspace shows its Work Items view', async () => {
  const { state } = setup()
  const pickerCalls = []
  const workspace = { workspaceId: 'ws-1', title: 'Acme Storefront', path: '/tmp/acme', sessionIds: [] }
  const snapshot = { items: [workspace], phase: 'ready', archivedSessionIds: [] }

  const before = renderPage(state, snapshot, pickerCalls)

  assert.ok(before.text.includes('Select a project'))
  const firstPick = pickerCalls[0].props.onPick

  firstPick('ws-1')
  const after = renderPage(state, snapshot, pickerCalls)

  await settle()
  const settled = renderPage(state, snapshot, pickerCalls)

  assert.ok(after.text.includes('Acme Storefront'))
  assert.ok(settled.text.includes('No work items yet'))
  assert.ok(!settled.text.includes('Connect a project'))
  assert.equal(pickerCalls.at(-1).props.selectedId, 'ws-1')
})

test('a linked DSH workspace that disappears shows the unavailable state', () => {
  const { state } = setup()
  const pickerCalls = []
  const workspace = { workspaceId: 'ws-1', title: 'Acme Storefront', path: '/tmp/acme', sessionIds: [] }

  renderPage(state, { items: [workspace], phase: 'ready', archivedSessionIds: [] }, pickerCalls)
  pickerCalls[0].props.onPick('ws-1')

  const missing = renderPage(state, { items: [], phase: 'ready', archivedSessionIds: [] }, pickerCalls)

  assert.ok(missing.text.includes('Workspace unavailable'))
  assert.ok(missing.text.includes('The linked DSH workspace is no longer available.'))
  assert.equal(pickerCalls.at(-1).props.selectedId, 'ws-1')
})

test('a saved project waits for the workspace list before declaring it missing', () => {
  const { state } = setup()
  const pickerCalls = []
  const workspace = { workspaceId: 'ws-1', title: 'Acme Storefront', path: '/tmp/acme', sessionIds: [] }

  renderPage(state, { items: [workspace], phase: 'ready', archivedSessionIds: [] }, pickerCalls)
  pickerCalls[0].props.onPick('ws-1')

  const loading = renderPage(state, { items: [], phase: 'pending', archivedSessionIds: [] }, pickerCalls)

  assert.ok(loading.text.includes('Loading workspace…'))
  assert.ok(!loading.text.includes('Workspace unavailable'))
  assert.ok(!loading.text.includes('Connect a project'))
})

// ---------------------------------------------------------------------------
// Work Items and host run status
// ---------------------------------------------------------------------------

test('work items persist per workspace and the newest work item is selected with its detail and Run action', async () => {
  const { page, refresh, pickerCalls } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Older work item', 'Old body'), workItemRecord(2, 'Newest work item', 'New body')],
    workspaces: [WORKSPACE, OTHER_WORKSPACE],
  })

  assert.ok(page.text.includes('Newest work item'))
  assert.ok(page.text.includes('New body'))
  assert.ok(page.text.includes('Older work item'))
  assert.ok(page.text.includes('Work Item #2'))

  const cards = buttonsByClass(page.tree, 'sf-work-item-card')

  assert.equal(cards.length, 2)
  assert.equal(textOf(cards[0]).startsWith('#2'), true, 'newest work item is listed first')
  assert.equal(cards[0].props['aria-pressed'], true, 'newest work item is selected by default')
  assert.equal(cards[1].props['aria-pressed'], false)

  const runButton = workItemRunButton(page)

  assert.equal(textOf(runButton), 'Run')
  assert.notEqual(runButton.props.disabled, true)
  assert.equal(runButton.props['aria-haspopup'], 'dialog')

  click(cards[1])

  const older = refresh()

  assert.equal(buttonsByClass(older.tree, 'sf-work-item-card')[1].props['aria-pressed'], true)
  assert.ok(older.text.includes('Old body'))

  const pick = pickerCalls.at(-1).props.onPick

  pick('ws-2')

  await settle()
  const switched = refresh()

  assert.ok(switched.text.includes('Work Items'))
  assert.ok(!switched.text.includes('Newest work item'), 'work items are scoped to the linked workspace')
})

test('the Run action is disabled while a host run is active and the UI explains why', async () => {
  const host = createHostServer({
    runs: [hostSummary('run-1', { workItemId: 'work-item-1', state: 'queued', number: 1 })],
  })

  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
  })

  const runButton = workItemRunButton(page)

  assert.equal(textOf(runButton), 'Run again')
  assert.equal(runButton.props.disabled, true)
  assert.equal(runButton.props['aria-haspopup'], undefined)
  assert.ok(page.text.includes('Run #1 is Queued. Cancel it before running this work item again.'))

  click(runButton)

  const afterClick = refresh()

  assert.equal(findAll(afterClick.tree, node => node.props?.role === 'dialog').length, 0)
})

test('the New run dialog prefills from the work item, starts through the host, and opens Runs', async () => {
  const host = createHostServer()
  const workItem = workItemRecord(1, 'Add dark-mode toggle', 'Persist the choice across reloads.')
  const { page, refresh, storage, state } = await setupWorkspace({ workItems: [workItem], host })

  click(workItemRunButton(page))

  const opened = refresh()
  const dialog = dialogOf(opened)

  assert.ok(dialog)
  assert.equal(dialog.props['aria-modal'], true)
  assert.ok(dialog.props['aria-labelledby'])
  assert.equal(findAll(opened.tree, node => node.props?.className === 'sf-shell')[0].props.inert, true)

  const prompt = byId(opened.tree, 'sf-new-run-prompt')

  assert.equal(prompt.props.value, workItem.description)
  assert.equal(findAll(dialog, node => node.props?.className === 'sf-run-chip').length, 0, 'no promised run number')
  assert.ok(!textOf(dialog).includes('Run #'), 'the dialog promises no next run number')
  assert.equal(findButtonWithText(opened.tree, 'Start run')[0].props.disabled, false, 'Light/auto/new starts by default')

  const defaultTemplates = buttonsByClass(opened.tree, 'sf-template-option')

  assert.deepEqual(defaultTemplates.map(textOf), ['Light 5 stages', 'Full 8 stages'])
  assert.equal(defaultTemplates[0].props['aria-pressed'], true, 'Light is the default template')

  changeValue(prompt, '   ')

  const blank = refresh()

  assert.equal(findButtonWithText(blank.tree, 'Start run')[0].props.disabled, true, 'a blank prompt cannot start')

  changeValue(byId(blank.tree, 'sf-new-run-prompt'), '  Edited prompt for this run  ')

  const edited = refresh()

  assert.equal(findButtonWithText(edited.tree, 'Start run')[0].props.disabled, false)

  const beforeStart = host.calls.length

  click(findButtonWithText(edited.tree, 'Start run')[0])
  await settle()

  const runsPage = refresh()
  const startCalls = host.calls.slice(beforeStart)
  const post = startCalls.find(call => call.method === 'POST')

  assert.ok(post, 'starting must POST to the host runs route')
  assert.equal(post.url, '/software-factory/workspaces/ws-1/runs')
  assert.deepEqual(post.body, {
    workItemId: 'work-item-1',
    prompt: 'Edited prompt for this run',
    templateId: 'light',
    approvalMode: 'auto',
    session: { mode: 'new' },
  })
  assert.ok(startCalls.some(call => call.method === 'GET' && call.url === '/software-factory/workspaces/ws-1/runs'), 'start refreshes the list')
  assert.ok(startCalls.some(call => call.method === 'GET' && call.url.includes('/runs/run-1')), 'the new run detail loads')

  assert.equal(textOf(findAll(runsPage.tree, node => node.type === 'h1')[0]), 'Runs')
  assert.deepEqual(
    buttonsByClass(runsPage.tree, 'sf-run-card').map(textOf).map(text => text.includes('Run #1')),
    [true],
  )
  assert.ok(runsPage.text.includes('Work Item #1'))
  assert.ok(runsPage.text.includes('Add dark-mode toggle'))
  assert.ok(runsPage.text.includes('Light'))
  assert.ok(runsPage.text.includes('5 stages'))
  assert.ok(runsPage.text.includes('Queued'))
  assert.ok(runsPage.text.includes('Brief'))
  assert.ok(runsPage.text.includes('Implement'))
  assert.ok(runsPage.text.includes('Test'))
  assert.ok(runsPage.text.includes('Deliver'))
  assert.equal(dialogOf(runsPage), undefined)
  assert.equal(storage.values.get(runStorageKey('ws-1')), undefined, 'the browser must not write v1 run storage')
  assert.equal(host.runs.get('run-1').state, 'queued')
  assert.equal(storage.values.get(workItemStorageKey('ws-1')), JSON.stringify([workItem]), 'the work item is unchanged')
  assert.deepEqual(state.sessionNavigations, [])
  assert.deepEqual(state.forbiddenSessionCalls, [])
})

test('Human approval is offered, while an existing session shows its reason and disables Start', async () => {
  const workspace = { ...WORKSPACE, sessionIds: ['s-one'] }
  const sessions = sessionSnapshot([sessionRecord('s-one', { displayTitle: 'Live conversation' })])

  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    workspaces: [workspace],
    sessions,
  })

  click(workItemRunButton(page))
  let opened = refresh()

  assert.equal(startRunButton(opened).props.disabled, false)
  assert.equal(supportReasonOf(opened), null)

  // Light and Full are both startable with automatic approval and a new session.
  assert.equal(buttonsByClass(opened.tree, 'sf-template-option').length, 2)

  click(templateButton(opened, 'Full'))
  opened = refresh()

  assert.equal(templateButton(opened, 'Full').props['aria-pressed'], true)
  assert.equal(templateButton(opened, 'Light').props['aria-pressed'], false)
  assert.equal(startRunButton(opened).props.disabled, false)
  assert.equal(supportReasonOf(opened), null)
  assert.equal(templateButton(opened, 'Plan'), undefined, 'Plan is not offered for new runs')

  click(templateButton(opened, 'Light'))
  opened = refresh()

  assert.equal(templateButton(opened, 'Light').props['aria-pressed'], true)

  click(approvalButton(opened, 'Human'))
  opened = refresh()

  assert.equal(approvalButton(opened, 'Human').props['aria-pressed'], true)
  assert.equal(startRunButton(opened).props.disabled, false)
  assert.equal(supportReasonOf(opened), null)

  click(approvalButton(opened, 'Auto (agent)'))
  opened = refresh()

  assert.equal(startRunButton(opened).props.disabled, false)

  const menu = openSessionDropdown(opened, refresh)

  click(byId(menu.tree, 'sf-session-option-s-one'))
  opened = refresh()

  assert.ok(
    textOf(byId(opened.tree, 'sf-new-run-session-trigger')).includes('Live conversation'),
    'the existing session stays selectable and visible',
  )
  assert.equal(startRunButton(opened).props.disabled, true)
  assert.equal(supportReasonOf(opened), 'Runs must use a new session in this version.')

  const reopened = openSessionDropdown(opened, refresh)

  click(byId(reopened.tree, 'sf-session-option-new'))
  const newSession = refresh()

  assert.equal(startRunButton(newSession).props.disabled, false)
  assert.equal(supportReasonOf(newSession), null)
})

test('Ctrl/Cmd+Enter starts a supported non-empty run, while plain Enter and a blank prompt start nothing', async () => {
  const host = createHostServer()

  const { page, refresh, state } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
  })

  click(workItemRunButton(page))
  refresh()

  state.document.dispatchKey('Enter')
  await settle()

  assert.ok(dialogOf(refresh()), 'plain Enter does not submit')
  assert.equal(host.calls.filter(call => call.method === 'POST').length, 0)

  let opened = refresh()

  changeValue(byId(opened.tree, 'sf-new-run-prompt'), '   ')
  opened = refresh()
  state.document.dispatchKey('Enter', { ctrlKey: true })
  await settle()

  assert.ok(dialogOf(refresh()), 'a blank prompt does not start from the keyboard')
  assert.equal(host.calls.filter(call => call.method === 'POST').length, 0)
  assert.equal(startRunButton(opened).props.disabled, true)

  changeValue(byId(refresh().tree, 'sf-new-run-prompt'), 'Run it')
  const ready = refresh()

  assert.equal(startRunButton(ready).props.disabled, false)

  state.document.dispatchKey('Enter', { ctrlKey: true })
  await settle()

  const runsPage = refresh()
  const post = host.calls.find(call => call.method === 'POST')

  assert.equal(textOf(findAll(runsPage.tree, node => node.type === 'h1')[0]), 'Runs')
  assert.equal(host.calls.filter(call => call.method === 'POST').length, 1)
  assert.equal(post.body.prompt, 'Run it')
  assert.equal(post.body.templateId, 'light')
  assert.equal(host.runs.get('run-1').state, 'queued')
  assert.equal(dialogOf(runsPage), undefined)
})

test('a failed start shows the typed reason, keeps the dialog open, and creates no run', async () => {
  const host = createHostServer()
  const workItem = workItemRecord(1, 'Add toggle', 'Persist the choice.')
  const { page, refresh } = await setupWorkspace({ workItems: [workItem], host })

  click(workItemRunButton(page))
  let opened = refresh()

  const attempt = async () => {
    click(startRunButton(opened))
    await settle()
    opened = refresh()
  }

  host.setStartError({ code: 'active-run-conflict', status: 409 })
  await attempt()

  assert.ok(dialogOf(opened), 'the dialog stays open after a conflict')
  assert.equal(
    alertTextOf(opened),
    'This work item already has an active run. Wait for it or cancel it, then try again.',
  )
  assert.equal(startRunButton(opened).props.disabled, false, 'Start is available again after the failure')
  assert.equal(host.runs.size, 0)

  host.setStartError({ code: 'stale-revision', status: 409 })
  await attempt()
  assert.equal(alertTextOf(opened), 'The host refused the start because the runs changed. Refresh and try again.')

  host.setStartError(null)
  host.setOffline(true)
  await attempt()
  assert.equal(alertTextOf(opened), 'The host could not start this run right now. Refresh and try again.')
  host.setOffline(false)

  host.setStartError({ code: 'invalid-input', status: 400 })
  await attempt()
  assert.equal(alertTextOf(opened), 'The run could not be started. Check the work item and try again.')

  assert.equal(host.calls.filter(call => call.method === 'POST').length, 4)
  assert.equal(host.runs.size, 0, 'a failed start creates no run')

  changeValue(byId(opened.tree, 'sf-new-run-prompt'), '  Another prompt  ')
  const cleared = refresh()

  assert.equal(alertTextOf(cleared), null, 'editing the prompt clears the failure')
  assert.ok(dialogOf(cleared))
})

test('clicking Start twice in one tick issues exactly one host start command', async () => {
  const host = createHostServer()

  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
  })

  click(workItemRunButton(page))
  const opened = refresh()
  const startButton = startRunButton(opened)

  assert.equal(startButton.props.disabled, false)

  click(startButton)
  click(startButton)
  await settle()

  const runsPage = refresh()

  assert.equal(host.calls.filter(call => call.method === 'POST').length, 1, 'one command per click burst')
  assert.equal(host.runs.size, 1)
  assert.equal(textOf(findAll(runsPage.tree, node => node.type === 'h1')[0]), 'Runs')
})

test('closing the New run dialog by its close control, backdrop, or Escape starts nothing', async () => {
  const host = createHostServer()
  const workItem = workItemRecord(1, 'Add toggle', 'Persist the choice.')
  const { page, refresh, storage, state } = await setupWorkspace({ workItems: [workItem], host })
  const workItemSnapshot = storage.values.get(workItemStorageKey('ws-1'))
  const callsBefore = host.calls.length

  click(workItemRunButton(page))
  const opened = refresh()

  assert.equal(state.document.keydownCount(), 1, 'the open dialog listens for Escape')

  changeValue(byId(opened.tree, 'sf-new-run-prompt'), 'Discard this prompt')

  const edited = refresh()

  click(buttonsByClass(edited.tree, 'sf-modal-close')[0])

  const closed = refresh()

  assert.equal(dialogOf(closed), undefined)
  assert.equal(findAll(closed.tree, node => node.props?.className === 'sf-shell')[0].props.inert, undefined)
  assert.equal(state.document.keydownCount(), 0, 'the closed dialog removes its key listener')
  assert.ok(closed.text.includes('Persist the choice.'))
  assert.equal(storage.values.get(runStorageKey('ws-1')), undefined, 'closing does not create a run')
  assert.equal(storage.values.get(workItemStorageKey('ws-1')), workItemSnapshot, 'closing does not modify the work item')

  click(workItemRunButton(closed))

  const reopened = refresh()

  assert.equal(byId(reopened.tree, 'sf-new-run-prompt').props.value, 'Persist the choice.', 'the dialog starts fresh')

  clickBackdrop(findAll(reopened.tree, node => node.props?.className === 'sf-modal-backdrop')[0])

  const afterBackdrop = refresh()

  assert.equal(dialogOf(afterBackdrop), undefined)

  click(workItemRunButton(afterBackdrop))

  const thirdOpen = refresh()

  assert.ok(dialogOf(thirdOpen))

  state.document.dispatchKey('Escape')

  const afterEscape = refresh()

  assert.equal(dialogOf(afterEscape), undefined)
  assert.equal(state.document.keydownCount(), 0)
  const newCalls = host.calls.slice(callsBefore)

  assert.equal(
    newCalls.some(call => call.method !== 'GET'),
    false,
    'closing the dialog must not write to the host',
  )
  assert.equal(
    newCalls.some(call => call.url.includes('/runs/')),
    false,
    'closing the dialog must not start or touch a run',
  )
  assert.deepEqual(state.sessionNavigations, [])
  assert.deepEqual(state.forbiddenSessionCalls, [])
})

test('the session dropdown opens on demand and Escape closes the menu before the dialog', async () => {
  const workspace = { ...WORKSPACE, sessionIds: ['s-one'] }
  const sessions = sessionSnapshot([sessionRecord('s-one', { displayTitle: 'Live conversation' })])

  const { page, refresh, state } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    workspaces: [workspace],
    sessions,
  })

  click(workItemRunButton(page))
  const opened = refresh()

  assert.equal(byId(opened.tree, 'sf-new-run-session-trigger').props['aria-expanded'], false)
  assert.equal(sessionOptionsOf(opened.tree).length, 0)

  const menu = openSessionDropdown(opened, refresh)

  assert.equal(byId(menu.tree, 'sf-new-run-session-trigger').props['aria-expanded'], true)
  assert.equal(byId(menu.tree, 'sf-new-run-session-list').props.role, 'listbox')
  assert.ok(menu.text.includes('Live conversation'))

  changeValue(byId(menu.tree, 'sf-new-run-session-search'), 'nope')
  const searched = refresh()

  assert.ok(searched.text.includes('No sessions match this search.'))

  click(byId(searched.tree, 'sf-new-run-session-trigger'))
  const closed = refresh()

  assert.equal(byId(closed.tree, 'sf-new-run-session-trigger').props['aria-expanded'], false)
  assert.equal(sessionOptionsOf(closed.tree).length, 0)

  const reopened = openSessionDropdown(closed, refresh)

  assert.equal(
    byId(reopened.tree, 'sf-new-run-session-search').props.value,
    '',
    'closing the dropdown resets its search',
  )

  state.document.dispatchKey('Escape')
  const afterFirstEscape = refresh()

  assert.ok(dialogOf(afterFirstEscape), 'Escape closes the dropdown, not the dialog')
  assert.equal(byId(afterFirstEscape.tree, 'sf-new-run-session-trigger').props['aria-expanded'], false)
  assert.equal(sessionOptionsOf(afterFirstEscape.tree).length, 0)

  state.document.dispatchKey('Escape')
  const afterSecondEscape = refresh()

  assert.equal(dialogOf(afterSecondEscape), undefined, 'Escape then closes the dialog')
  assert.equal(JSON.stringify(state.sessions), JSON.stringify(sessions))
  assert.deepEqual(state.sessionNavigations, [])
  assert.deepEqual(state.forbiddenSessionCalls, [])
})

test('the session dropdown keeps only the new option and explains an empty workspace', async () => {
  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    sessions: { ids: [], byId: {} },
  })

  click(workItemRunButton(page))
  const opened = refresh()
  const trigger = byId(opened.tree, 'sf-new-run-session-trigger')

  assert.ok(trigger)
  assert.ok(textOf(trigger).includes('New session for this run'))
  assert.equal(sessionOptionsOf(opened.tree).length, 0)
  assert.equal(byId(opened.tree, 'sf-new-run-session-search'), undefined)
  assert.ok(opened.text.includes('No existing sessions in this workspace.'))
  assert.ok(!opened.text.includes('No sessions match this search.'))

  const menu = openSessionDropdown(opened, refresh)
  const options = sessionOptionsOf(menu.tree)

  assert.equal(options.length, 1)
  assert.equal(options[0].props.id, 'sf-session-option-new')
  assert.equal(options[0].props['aria-selected'], true)
  assert.equal(byId(menu.tree, 'sf-new-run-session-search'), undefined)
  assert.ok(menu.text.includes('No existing sessions in this workspace.'))
  assert.ok(!menu.text.includes('No sessions match this search.'))
})

// ---------------------------------------------------------------------------
// Runs view over host runs
// ---------------------------------------------------------------------------

test('cancelling from the Runs view posts the summary revision, refreshes, and frees the work item', async () => {
  const host = createHostServer({
    runs: [hostSummary('run-1', { workItemId: 'work-item-1', state: 'queued', revision: 1 })],
  })

  const { page, refresh, storage } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
  })

  assert.equal(workItemRunButton(page).props.disabled, true)

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.equal(textOf(findAll(runsPage.tree, node => node.type === 'h1')[0]), 'Runs')
  assert.equal(buttonsByClass(runsPage.tree, 'sf-run-card').length, 1)
  assert.ok(runsPage.text.includes('Run #1'))
  assert.ok(runsPage.text.includes('Queued'))
  assert.ok(runsPage.text.includes('Cancel run'))
  assert.ok(!runsPage.text.includes('Execution is not wired up'), 'the v1 no-engine note is gone')
  assert.ok(!runsPage.text.includes('Earlier browser-local runs'), 'the legacy notice needs preserved v1 runs')

  click(findButtonWithText(runsPage.tree, 'Cancel run')[0])
  await settle()

  const cancelled = refresh()
  const cancelCall = host.calls.find(call => call.method === 'POST' && call.url.endsWith('/cancel'))

  assert.ok(cancelCall, 'cancel must POST to the host cancel route')
  assert.equal(cancelCall.url, '/software-factory/workspaces/ws-1/runs/run-1/cancel')
  assert.deepEqual(cancelCall.body, { expectedRevision: 1 })
  assert.ok(
    host.calls.some(call => call.method === 'GET' && call.url === '/software-factory/workspaces/ws-1/runs'),
    'cancel refreshes the list immediately',
  )
  assert.ok(host.calls.some(call => call.method === 'GET' && call.url === '/software-factory/workspaces/ws-1/runs/run-1'))
  assert.equal(
    host.calls.filter(call => call.method === 'GET' && call.url === '/software-factory/workspaces/ws-1/runs').length,
    2,
    'cancel refreshes the list exactly once more',
  )
  assert.equal(host.runs.get('run-1').state, 'cancelled')
  assert.equal(host.runs.get('run-1').revision, 2)

  assert.equal(buttonsByClass(cancelled.tree, 'sf-run-card')[0].props['aria-pressed'], true)
  assert.ok(cancelled.text.includes('Cancelled'))
  assert.equal(findButtonWithText(cancelled.tree, 'Cancel run').length, 0)
  assert.equal(storage.values.get(runStorageKey('ws-1')), undefined, 'cancel must not write v1 run storage')

  click(navButton(cancelled, 'Work Items'))

  const workItemsPage = refresh()
  const rerun = workItemRunButton(workItemsPage)

  assert.equal(textOf(rerun), 'Run again')
  assert.notEqual(rerun.props.disabled, true)
  assert.ok(!workItemsPage.text.includes('Cancel it before running this work item again.'))
})

test('the Runs page lists host runs and selecting one updates the detail', async () => {
  const host = createHostServer({
    runs: [
      hostSummary('run-1', {
        workItemId: 'work-item-1',
        templateId: 'light',
        state: 'completed',
        createdAt: 2_000,
        stageCount: 5,
        passedStageCount: 5,
        finishedAt: 2_500,
      }),
      hostSummary('run-2', {
        workItemId: 'work-item-2',
        templateId: 'plan',
        state: 'completed',
        createdAt: 3_000,
        number: 2,
        finishedAt: 3_500,
      }),
    ],
  })

  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'First work item', 'First body'), workItemRecord(2, 'Second work item', 'Second body')],
    host,
  })

  click(navButton(page, 'Runs'))

  const runsPage = refresh()
  const cards = buttonsByClass(runsPage.tree, 'sf-run-card')

  assert.equal(cards.length, 2)
  assert.equal(cards[0].props['aria-pressed'], true, 'the newest host run is selected')
  assert.ok(textOf(cards[0]).includes('Run #2'))
  assert.ok(textOf(cards[0]).includes('Work Item #2'))
  assert.ok(textOf(cards[0]).includes('Second work item'))
  assert.ok(textOf(cards[0]).includes('Plan'))
  assert.ok(textOf(cards[0]).includes('3 stages'))
  assert.ok(textOf(cards[0]).includes('Completed'))
  assert.ok(textOf(cards[1]).includes('Work Item #1'))
  assert.ok(textOf(cards[1]).includes('Light'))
  assert.ok(textOf(cards[1]).includes('5 stages'))

  const firstHeading = findAll(runsPage.tree, node => node.props?.className === 'sf-run-heading')[0]

  assert.equal(textOf(firstHeading), 'Work Item #2 · Second work item')

  const steps = buttonsByClass(runsPage.tree, 'sf-stage-step')

  assert.deepEqual(steps.map(textOf), ['Brief', 'Requirement', 'Design'])
  assert.ok(runsPage.text.includes('0 of 3 complete') || runsPage.text.includes('3 of 3 complete'))

  click(cards[1])
  await settle()

  const selected = refresh()
  const secondHeading = findAll(selected.tree, node => node.props?.className === 'sf-run-heading')[0]

  assert.equal(buttonsByClass(selected.tree, 'sf-run-card')[1].props['aria-pressed'], true)
  assert.equal(textOf(secondHeading), 'Work Item #1 · First work item')
  assert.deepEqual(
    buttonsByClass(selected.tree, 'sf-stage-step').map(textOf),
    ['Brief', 'Plan', 'Implement', 'Test', 'Deliver'],
  )
  assert.ok(host.calls.some(call => call.url === '/software-factory/workspaces/ws-1/runs/run-1'))
})

test('the run detail shows the blocked reason, root session, stage steps, attempts, gates, and artifacts', async () => {
  const blocked = { code: 'gate-failed', message: 'The requirement gate failed.' }

  const run = hostSummary('run-blocked', {
    number: 1,
    workItemId: 'work-item-1',
    state: 'blocked',
    blocked,
    activeStageId: null,
    revision: 4,
    passedStageCount: 1,
    createdAt: 2_000,
  })

  const artifact = {
    id: 'art-brief',
    name: 'brief.md',
    format: 'markdown',
    sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    bytes: 1234,
    attachmentId: 'sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    stageId: 'brief',
    attemptId: 'att-brief-1',
    acceptedAt: 200,
  }

  const detail = hostDetailFrom(run, {
    session: { mode: 'new', mainSessionId: 's-root' },
    stages: [
      {
        id: 'brief',
        name: 'Brief',
        description: 'Write the brief',
        output: 'brief.md',
        state: 'passed',
        attemptCount: 1,
      },
      {
        id: 'requirement',
        name: 'Requirement',
        description: 'Write the requirements',
        output: 'requirements.md',
        state: 'blocked',
        attemptCount: 1,
      },
      {
        id: 'design',
        name: 'Design',
        description: 'Write the design',
        output: 'design.md',
        state: 'blocked',
        attemptCount: 0,
      },
    ],
    attempts: [
      {
        id: 'att-brief-1',
        stageId: 'brief',
        number: 1,
        fencingToken: 1,
        state: 'passed',
        inputRefs: [],
        feedback: null,
        notBefore: 0,
        createdAt: 100,
        startedAt: 100,
        deadlineAt: null,
        finishedAt: 200,
        result: {
          attemptId: 'att-brief-1',
          producerStatus: 'completed',
          summary: 'Brief accepted.',
          outputs: [artifact],
          acceptedAt: 200,
        },
        gateResults: [
          {
            gateId: 'brief-gate',
            type: 'artifact',
            status: 'pass',
            reasons: [],
            evidence: [{ kind: 'artifact', detail: 'brief.md' }],
            evaluatedAt: 200,
          },
        ],
        failure: null,
      },
      {
        id: 'att-requirement-1',
        stageId: 'requirement',
        number: 1,
        fencingToken: 2,
        state: 'failed',
        inputRefs: [artifact],
        feedback: null,
        notBefore: 0,
        createdAt: 300,
        startedAt: 300,
        deadlineAt: null,
        finishedAt: 400,
        result: null,
        gateResults: [
          {
            gateId: 'requirement-gate',
            type: 'artifact',
            status: 'fail',
            reasons: ['Missing section "Acceptance Criteria".'],
            evidence: [{ kind: 'artifact', detail: 'requirements.md' }],
            evaluatedAt: 400,
          },
        ],
        failure: { code: 'gate-failed', message: 'The requirement gate failed.' },
      },
    ],
    artifacts: [artifact],
  })

  const host = createHostServer({ runs: [run], details: { 'run-blocked': detail } })
  const workspace = { ...WORKSPACE, sessionIds: ['s-root'] }
  const sessions = sessionSnapshot([sessionRecord('s-root', { displayTitle: 'Root conversation' })])

  const { page, refresh, state } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
    workspaces: [workspace],
    sessions,
  })

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.ok(runsPage.text.includes('Blocked'))
  assert.ok(runsPage.text.includes('Gate failed'), 'the blocked code has a localized label')
  assert.ok(runsPage.text.includes('The requirement gate failed.'), 'the host block message is shown')
  assert.ok(!runsPage.text.includes('gate-failed'), 'the raw block code is not shown as visible text')

  const sessionBox = findAll(runsPage.tree, node => node.props?.className === 'sf-session-fact')[0]

  assert.ok(sessionBox, 'the root session fact is shown')
  assert.ok(textOf(sessionBox).includes('Captain session'))
  assert.ok(textOf(sessionBox).includes('Root conversation'), 'the live session title is resolved')
  assert.ok(textOf(sessionBox).includes('s-root'), 'the session id is shown')
  assert.equal(findButtonWithText(runsPage.tree, 'Open session').length, 1)
  assert.deepEqual(state.sessionNavigations, [], 'the page never opens a session automatically')

  click(findButtonWithText(runsPage.tree, 'Open session')[0])
  refresh()

  assert.deepEqual(state.sessionNavigations, ['s-root'])
  assert.deepEqual(state.forbiddenSessionCalls, [])

  const steps = buttonsByClass(runsPage.tree, 'sf-stage-step')

  assert.deepEqual(steps.map(textOf), ['Brief', 'Requirement', 'Design'])
  assert.deepEqual(
    steps.map(step => step.props['aria-label']),
    ['Brief — Passed', 'Requirement — Blocked', 'Design — Blocked'],
  )
  assert.equal(steps[0].props['aria-pressed'], true, 'the first stage is inspected by default')

  assert.ok(runsPage.text.includes('Attempts'))
  assert.ok(runsPage.text.includes('Attempt 1'))
  assert.ok(runsPage.text.includes('Passed'))
  assert.ok(runsPage.text.includes('brief-gate'))
  assert.ok(runsPage.text.includes('Artifact gate'))
  assert.ok(runsPage.text.includes('Pass'))
  assert.ok(runsPage.text.includes('Accepted artifacts'))
  assert.ok(runsPage.text.includes('brief.md'))
  assert.ok(runsPage.text.includes('01234567'), 'the short content hash is shown')
  assert.ok(runsPage.text.includes('1234 bytes'))
  assert.ok(!runsPage.text.includes('not independently reviewed'), 'a blocked run is not labelled reviewed')

  click(steps[1])

  const requirement = refresh()

  assert.equal(buttonsByClass(requirement.tree, 'sf-stage-step')[1].props['aria-pressed'], true)
  assert.ok(requirement.text.includes('Attempt 1'))
  assert.ok(requirement.text.includes('Failed'))
  assert.ok(requirement.text.includes('Gate failed'))
  assert.ok(requirement.text.includes('The requirement gate failed.'))
  assert.ok(requirement.text.includes('requirement-gate'))
  assert.ok(requirement.text.includes('Missing section "Acceptance Criteria".'))
  assert.ok(requirement.text.includes('Fail'))

  click(buttonsByClass(requirement.tree, 'sf-stage-step')[2])

  const design = refresh()

  assert.ok(design.text.includes('No attempts yet.'))
  assert.ok(!design.text.includes('brief-gate'), 'a stage only shows its own attempts')

  const cancelButton = findButtonWithText(design.tree, 'Cancel run')

  assert.equal(cancelButton.length, 1, 'blocked runs can be cancelled')

  click(cancelButton[0])
  await settle()

  const cancelled = refresh()
  const cancelCall = host.calls.find(call => call.method === 'POST' && call.url.endsWith('/cancel'))

  assert.ok(cancelCall)
  assert.deepEqual(cancelCall.body, { expectedRevision: 4 })
  assert.ok(cancelled.text.includes('Cancelled'))
  assert.equal(findButtonWithText(cancelled.tree, 'Cancel run').length, 0, 'terminal runs hide Cancel')
})

test('a completed Light run shows its template-specific review language and hides Cancel', async () => {
  const host = createHostServer({
    runs: [
      hostSummary('run-done', {
        state: 'completed',
        templateId: 'light',
        passedStageCount: 3,
        finishedAt: 3_000,
        reviewRequired: false,
        reviewOutcome: null,
        reviewRounds: 0,
      }),
    ],
  })

  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
  })

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.ok(runsPage.text.includes('None — Light has no independent review by design.'))
  assert.ok(!runsPage.text.includes('This M1 run is not independently reviewed.'), 'M1 wording is gone')
  assert.equal(findButtonWithText(runsPage.tree, 'Cancel run').length, 0, 'terminal runs do not offer Cancel')
  assert.ok(!runsPage.text.includes('Execution is not wired up'), 'the v1 no-engine note is gone')
  assert.ok(runsPage.text.includes('New session — created when the run starts'))
  assert.equal(findButtonWithText(runsPage.tree, 'Open session').length, 0)
  assert.ok(runsPage.text.includes('No attempts yet.'))
  assert.ok(runsPage.text.includes('No accepted artifacts yet.'))
})

test('a completed Full run shows its independent review outcome and retained branch', async () => {
  const host = createHostServer({
    runs: [
      hostSummary('run-full', {
        state: 'completed',
        templateId: 'full',
        passedStageCount: 4,
        finishedAt: 3_000,
        branch: 'factory/run-full',
        baseCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        headCommit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        reviewRequired: true,
        reviewOutcome: 'pass',
        repairRounds: 1,
      }),
    ],
  })

  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Review me', 'Persist the choice.')],
    host,
  })

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.ok(runsPage.text.includes('factory/run-full'))
  assert.ok(runsPage.text.includes('Passed'))
  assert.ok(runsPage.text.includes('8 stages'))
})

test('a root session that is no longer live shows unavailable without an open action', async () => {
  const run = hostSummary('run-live', { state: 'running' })
  const detail = hostDetailFrom(run, { session: { mode: 'new', mainSessionId: 's-gone' } })
  const host = createHostServer({ runs: [run], details: { 'run-live': detail } })
  const workspace = { ...WORKSPACE, sessionIds: ['s-gone'] }

  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
    workspaces: [workspace],
  })

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.ok(runsPage.text.includes('Session unavailable'))
  assert.ok(runsPage.text.includes('s-gone'))
  assert.equal(findButtonWithText(runsPage.tree, 'Open session').length, 0)
  assert.equal(findButtonWithText(runsPage.tree, 'Cancel run').length, 1, 'running runs can be cancelled')
})

test('a host run whose work item is unknown shows Work Item unavailable', async () => {
  const host = createHostServer({
    runs: [hostSummary('run-1', { workItemId: 'work-item-404', state: 'completed' })],
  })

  const { page, refresh } = await setupWorkspace({ workItems: [], host })

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.ok(runsPage.text.includes('Work Item unavailable'))
  assert.ok(!runsPage.text.includes('Work Item #'))

  const heading = findAll(runsPage.tree, node => node.props?.className === 'sf-run-heading')[0]

  assert.equal(textOf(heading), 'Work Item unavailable')
})

test('browser-local v1 runs are preserved, only noticed, and never listed or written', async () => {
  const legacy = [
    { id: 'run-work-item-1-1', workItemId: 'work-item-1', number: 1, state: 'queued' },
    { id: 'run-work-item-1-2', workItemId: 'work-item-1', number: 2, state: 'queued' },
  ]

  const { state, page, refresh, storage, host } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    legacyRuns: legacy,
  })

  const legacyBefore = storage.values.get(runStorageKey('ws-1'))

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.ok(
    runsPage.text.includes(
      'Earlier browser-local runs are preserved in this browser but are not shown or executed.',
    ),
  )
  assert.equal(buttonsByClass(runsPage.tree, 'sf-run-card').length, 0, 'legacy runs are never listed')
  assert.ok(runsPage.text.includes('No runs yet'))
  assert.equal(storage.values.get(runStorageKey('ws-1')), legacyBefore, 'legacy storage is never rewritten')
  assert.equal(host.calls.every(call => call.method === 'GET'), true, 'the page only reads host runs')

  const hostSnapshot = hostRunsSnapshotOf(state)

  assert.equal(hostSnapshot.runs.length, 0, 'legacy runs are never imported into host runs')
  assert.equal(hostSnapshot.loaded, true)
})

test('a host-unavailable runs load shows the banner and recovers on retry', async () => {
  const host = createHostServer({
    offline: true,
    runs: [hostSummary('run-1', { state: 'completed' })],
  })

  const { page, refresh, host: hostRef } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
  })

  click(navButton(page, 'Runs'))

  const offline = refresh()

  assert.ok(offline.text.includes('Host unavailable. Runs could not be refreshed.'))
  assert.equal(findButtonWithText(offline.tree, 'Retry').length, 1)
  assert.equal(buttonsByClass(offline.tree, 'sf-run-card').length, 0)

  hostRef.setOffline(false)
  click(findButtonWithText(offline.tree, 'Retry')[0])
  await settle()

  const recovered = refresh()

  assert.ok(!recovered.text.includes('Host unavailable. Runs could not be refreshed.'))
  assert.equal(buttonsByClass(recovered.tree, 'sf-run-card').length, 1)
  assert.ok(recovered.text.includes('Completed'))
  assert.equal(
    hostRef.calls.filter(call => call.method === 'GET' && call.url === '/software-factory/workspaces/ws-1/runs').length,
    2,
    'retry issues exactly one more list request',
  )
})

// ---------------------------------------------------------------------------
// Work Items (browser-local)
// ---------------------------------------------------------------------------

test('the New Work Item form requires both fields, creates a trimmed work item, and persists it', async () => {
  const { page, refresh, storage } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Existing work item', 'Existing body')],
  })

  click(findButtonWithText(page.tree, 'New Work Item')[0])

  const opened = refresh()
  const dialog = dialogOf(opened)

  assert.ok(dialog)
  assert.equal(findAll(dialog, node => node.type === 'label').map(textOf).join('|').includes('Title'), true)
  assert.equal(findAll(dialog, node => node.type === 'label').map(textOf).join('|').includes('Description'), true)
  assert.equal(findButtonWithText(opened.tree, 'Create Work Item')[0].props.disabled, true)

  changeValue(byId(opened.tree, 'sf-new-work-item-title'), '  New work  ')

  const withTitle = refresh()

  assert.equal(findButtonWithText(withTitle.tree, 'Create Work Item')[0].props.disabled, true)

  changeValue(byId(withTitle.tree, 'sf-new-work-item-description'), '  Details for the work  ')

  const filled = refresh()

  assert.equal(findButtonWithText(filled.tree, 'Create Work Item')[0].props.disabled, false)

  submitForm(findAll(filled.tree, node => node.type === 'form')[0])

  const created = refresh()

  assert.equal(dialogOf(created), undefined)
  assert.ok(created.text.includes('New work'))
  assert.ok(created.text.includes('Details for the work'))
  assert.ok(!created.text.includes('  New work  '))

  const cards = buttonsByClass(created.tree, 'sf-work-item-card')

  assert.equal(cards.length, 2)
  assert.equal(textOf(cards[0]).startsWith('#2'), true)
  assert.equal(cards[0].props['aria-pressed'], true)
  assert.equal(textOf(workItemRunButton(created)), 'Run')

  const storedWorkItems = JSON.parse(storage.values.get(workItemStorageKey('ws-1')))

  assert.equal(storedWorkItems.length, 2)
  assert.equal(storedWorkItems[0].number, 2)
  assert.equal(storedWorkItems[0].title, 'New work')
  assert.equal(storedWorkItems[0].description, 'Details for the work')
  assert.equal(storedWorkItems[1].number, 1)
})

test('the prompt template defaults to Free-form and Basic inserts a scaffold into a blank description', async () => {
  const { page, refresh } = await setupWorkspace({ workItems: [] })

  click(findButtonWithText(page.tree, 'New Work Item')[0])

  const opened = refresh()
  const select = byId(opened.tree, 'sf-new-work-item-template')
  const description = byId(opened.tree, 'sf-new-work-item-description')

  assert.ok(select)
  assert.equal(select.props.value, 'freeform')
  assert.deepEqual(
    findAll(select, node => node.type === 'option').map(textOf),
    ['Free-form', 'Basic'],
  )
  assert.equal(description.props.value, '')
  assert.ok(opened.text.includes('Prompt template'))
  assert.ok(opened.text.includes('The template only adds structure to Description. You can edit it freely.'))

  changeValue(select, 'basic')

  const inserted = refresh()

  assert.equal(byId(inserted.tree, 'sf-new-work-item-template').props.value, 'basic')
  assert.equal(
    byId(inserted.tree, 'sf-new-work-item-description').props.value,
    '## Overview\n\n## Requirements\n- \n\n## Constraints\n- ',
  )
})

test('Basic over existing text asks before replacing, and Keep current text preserves it', async () => {
  const { page, refresh } = await setupWorkspace({ workItems: [] })

  click(findButtonWithText(page.tree, 'New Work Item')[0])
  changeValue(byId(refresh().tree, 'sf-new-work-item-description'), 'Custom description')

  const withText = refresh()

  changeValue(byId(withText.tree, 'sf-new-work-item-template'), 'basic')

  const pending = refresh()

  assert.equal(byId(pending.tree, 'sf-new-work-item-template').props.value, 'freeform')
  assert.equal(byId(pending.tree, 'sf-new-work-item-description').props.value, 'Custom description')
  assert.ok(pending.text.includes('Replace the current description with this template?'))
  assert.ok(pending.text.includes('Replace description'))
  assert.ok(pending.text.includes('Keep current text'))

  click(findButtonWithText(pending.tree, 'Keep current text')[0])

  const kept = refresh()

  assert.equal(byId(kept.tree, 'sf-new-work-item-template').props.value, 'freeform')
  assert.equal(byId(kept.tree, 'sf-new-work-item-description').props.value, 'Custom description')
  assert.ok(!kept.text.includes('Replace the current description with this template?'))

  changeValue(byId(kept.tree, 'sf-new-work-item-template'), 'basic')
  click(findButtonWithText(refresh().tree, 'Replace description')[0])

  const replaced = refresh()

  assert.equal(byId(replaced.tree, 'sf-new-work-item-template').props.value, 'basic')
  assert.equal(
    byId(replaced.tree, 'sf-new-work-item-description').props.value,
    '## Overview\n\n## Requirements\n- \n\n## Constraints\n- ',
  )
  assert.ok(!replaced.text.includes('Replace the current description with this template?'))
})

test('selecting Free-form never clears the description and cancels a pending replace', async () => {
  const { page, refresh } = await setupWorkspace({ workItems: [] })

  click(findButtonWithText(page.tree, 'New Work Item')[0])
  changeValue(byId(refresh().tree, 'sf-new-work-item-description'), 'Keep this text')
  changeValue(byId(refresh().tree, 'sf-new-work-item-template'), 'basic')

  const pending = refresh()

  assert.ok(pending.text.includes('Replace the current description with this template?'))

  changeValue(byId(pending.tree, 'sf-new-work-item-template'), 'freeform')

  const after = refresh()

  assert.equal(byId(after.tree, 'sf-new-work-item-description').props.value, 'Keep this text')
  assert.equal(byId(after.tree, 'sf-new-work-item-template').props.value, 'freeform')
  assert.ok(!after.text.includes('Replace the current description with this template?'))
})

test('creating with Basic stores only work item fields and reopening starts on Free-form', async () => {
  const { page, refresh, storage } = await setupWorkspace({ workItems: [] })

  click(findButtonWithText(page.tree, 'New Work Item')[0])
  changeValue(byId(refresh().tree, 'sf-new-work-item-title'), 'Add dark mode')
  changeValue(byId(refresh().tree, 'sf-new-work-item-template'), 'basic')

  const filled = refresh()

  submitForm(findAll(filled.tree, node => node.type === 'form')[0])

  const created = refresh()
  const stored = JSON.parse(storage.values.get(workItemStorageKey('ws-1')))

  assert.equal(stored.length, 1)
  assert.deepEqual(Object.keys(stored[0]).sort(), ['createdAt', 'description', 'id', 'number', 'title'])
  assert.equal(Object.hasOwn(stored[0], 'templateId'), false)
  assert.equal(stored[0].title, 'Add dark mode')
  assert.equal(stored[0].description, '## Overview\n\n## Requirements\n- \n\n## Constraints\n-')

  click(findButtonWithText(created.tree, 'New Work Item')[0])

  const reopened = refresh()

  assert.equal(byId(reopened.tree, 'sf-new-work-item-template').props.value, 'freeform')
  assert.equal(byId(reopened.tree, 'sf-new-work-item-description').props.value, '')
})

test('the Basic scaffold follows the active UI locale', async () => {
  const { state, refresh } = await setupWorkspace({ workItems: [] })

  state.setActiveLocale('zh')

  const page = refresh()

  click(findButtonWithText(page.tree, '新建工作项')[0])
  changeValue(byId(refresh().tree, 'sf-new-work-item-template'), 'basic')

  const inserted = refresh()

  assert.equal(
    byId(inserted.tree, 'sf-new-work-item-description').props.value,
    '## 概述\n\n## 需求\n- \n\n## 约束\n- ',
  )
})

test('legacy Issue data loads as a Work Item with the new Run action', async () => {
  const storage = makeStorage()

  storage.values.set(FACTORY_PROJECT_STORAGE_KEY, 'ws-1')
  storage.values.set(
    legacyIssueStorageKey('ws-1'),
    JSON.stringify([
      { id: 'issue-1', number: 1, title: 'Legacy work', description: 'Old body', createdAt: 10 },
    ]),
  )

  const { state } = setup({ localStorage: storage.localStorage })
  const snapshot = { items: [WORKSPACE], phase: 'ready', archivedSessionIds: [] }
  const pickerCalls = []
  const page = renderPage(state, snapshot, pickerCalls)

  await settle()

  const settled = renderPage(state, snapshot, pickerCalls)

  assert.ok(page.text.includes('Legacy work'))
  assert.ok(settled.text.includes('Legacy work'))
  assert.ok(settled.text.includes('Old body'))
  assert.ok(settled.text.includes('Work Item #1'))
  assert.equal(textOf(workItemRunButton(settled)), 'Run')
  assert.notEqual(workItemRunButton(settled).props.disabled, true)
  assert.equal(storage.values.get(runStorageKey('ws-1')), undefined)
})

// ---------------------------------------------------------------------------
// T3.5: UI verification in the VM harness
// ---------------------------------------------------------------------------

test('the built client bundle loads through the module loader with entry and slot integrity and no console output', () => {
  const { entry, consoleEvents } = loadFactory()

  assert.equal(entry.id, PACKAGE_NAME)
  assert.equal(isFunction(entry.factory), true)

  const { state } = setup()

  assert.equal(state.consoleEvents.length, 0)
  assert.deepEqual(state.injectedSlots, ['main', 'sidebar.panellist'])
  assert.equal(state.registered.length, 2)
  assert.equal(state.registered[0].name, 'main')
  assert.equal(state.registered[1].name, 'sidebar.panellist')
  assert.equal(state.registered[0].key, state.registered[1].id)
  assert.equal(state.registered[0].locale, PACKAGE_NAME)
  assert.equal(state.registered[1].locale, PACKAGE_NAME)
  assert.equal(state.components[0].name, 'Page')
  assert.equal(state.components[1].name, 'BrandIcon')

  renderPage(state, { items: [], phase: 'ready', archivedSessionIds: [] }, [])

  assert.deepEqual(state.consoleEvents, [])
  assert.deepEqual(consoleEvents, [])
})

test('the Runs view shows loading then the empty state without console errors', async () => {
  const host = createHostServer()
  const storage = makeStorage()

  storage.values.set(FACTORY_PROJECT_STORAGE_KEY, 'ws-1')
  storage.values.set(
    workItemStorageKey('ws-1'),
    JSON.stringify([workItemRecord(1, 'Add toggle', 'Persist the choice.')]),
  )

  const { state } = setup({ localStorage: storage.localStorage, fetch: host.fetch })

  state.sessions = { ids: [], byId: {} }
  const snapshot = { items: [WORKSPACE], phase: 'ready', archivedSessionIds: [] }
  const refresh = () => renderPage(state, snapshot, [])
  const first = refresh()

  click(navButton(first, 'Runs'))

  const loading = refresh()

  assert.ok(loading.text.includes('Loading runs…'), 'the loading state is visible before the first list arrives')
  assert.ok(!loading.text.includes('No runs yet'))

  await settle()

  const empty = refresh()

  assert.ok(empty.text.includes('No runs yet'))
  assert.ok(!empty.text.includes('Loading runs…'))
  assert.deepEqual(state.consoleEvents, [])
})

test('a failed poll keeps the last run view, says retrying, and the next poll recovers', async () => {
  const host = createHostServer({ runs: [hostSummary('run-1', { state: 'queued' })] })

  const { page, refresh, state } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
  })

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.equal(buttonsByClass(runsPage.tree, 'sf-run-card').length, 1)
  assert.ok(runsPage.text.includes('Queued'))
  assert.equal(pendingTimer(state).ms, 1500, 'an active run schedules the ~1.5s poll')

  host.setOffline(true)
  runNextTimer(state)
  await settle()

  const failed = refresh()

  assert.ok(failed.text.includes('Host unavailable — retrying…'))
  assert.equal(buttonsByClass(failed.tree, 'sf-run-card').length, 1, 'the last known list stays visible')
  assert.ok(failed.text.includes('Queued'), 'an absent response never marks the run failed or complete')
  assert.ok(!failed.text.includes('Failed'))
  assert.equal(pendingTimer(state).ms, 1500, 'the failed poll keeps polling the active last view')

  host.setOffline(false)
  runNextTimer(state)
  await settle()

  const recovered = refresh()

  assert.ok(!recovered.text.includes('Host unavailable'))
  assert.equal(buttonsByClass(recovered.tree, 'sf-run-card').length, 1)
  assert.ok(recovered.text.includes('Queued'))
  assert.deepEqual(state.consoleEvents, [])
})

test('clicking Start and Cancel each issue one host command, refresh, and never write run storage', async () => {
  const host = createHostServer()

  const { page, refresh, storage, state } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    host,
  })

  const listCalls = () =>
    host.calls.filter(
      call => call.method === 'GET' && call.url === '/software-factory/workspaces/ws-1/runs',
    ).length

  const detailCalls = () =>
    host.calls.filter(call => call.method === 'GET' && call.url.includes('/runs/run-1')).length

  const postCalls = suffix =>
    host.calls.filter(call => call.method === 'POST' && call.url.endsWith(suffix)).length

  click(workItemRunButton(page))

  const dialog = refresh()

  click(findButtonWithText(dialog.tree, 'Start run')[0])
  await settle()

  const afterStart = refresh()

  assert.equal(postCalls('/runs'), 1, 'one start command')
  assert.equal(listCalls(), 2, 'start refreshes the list exactly once')
  assert.equal(detailCalls(), 1, 'start loads the new run detail')
  assert.ok(afterStart.text.includes('Run #1'))

  click(findButtonWithText(afterStart.tree, 'Cancel run')[0])
  await settle()

  const afterCancel = refresh()

  assert.equal(postCalls('/cancel'), 1, 'one cancel command')
  assert.equal(listCalls(), 3, 'cancel refreshes the list exactly once')
  assert.equal(detailCalls(), 2, 'cancel refreshes the selected detail exactly once')
  assert.ok(afterCancel.text.includes('Cancelled'))
  assert.equal(findButtonWithText(afterCancel.tree, 'Cancel run').length, 0)
  assert.equal(
    storage.writes.some(([, key]) => key.startsWith('dsh-agentic-software-factory.runs')),
    false,
    'no browser write targets run storage',
  )
  assert.equal(storage.values.get(runStorageKey('ws-1')), undefined)
  assert.deepEqual(state.consoleEvents, [])
})

test('the legacy notice reads browser-local v1 runs without writing or executing them', async () => {
  const legacy = [
    { id: 'run-work-item-1-1', workItemId: 'work-item-1', number: 1, state: 'queued' },
  ]

  const { page, refresh, storage, state, host } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Add toggle', 'Persist the choice.')],
    legacyRuns: legacy,
  })

  const legacyBefore = storage.values.get(runStorageKey('ws-1'))

  click(navButton(page, 'Runs'))

  const runsPage = refresh()

  assert.ok(
    runsPage.text.includes(
      'Earlier browser-local runs are preserved in this browser but are not shown or executed.',
    ),
  )
  assert.equal(buttonsByClass(runsPage.tree, 'sf-run-card').length, 0, 'legacy runs are never listed')
  assert.ok(
    storage.reads.includes(runStorageKey('ws-1')),
    'the notice comes from reading the browser-local v1 key',
  )
  assert.equal(storage.values.get(runStorageKey('ws-1')), legacyBefore, 'legacy storage is byte-identical')
  assert.equal(
    storage.writes.some(([, key]) => key === runStorageKey('ws-1')),
    false,
    'the legacy key is never written or removed',
  )
  assert.equal(host.calls.every(call => call.method === 'GET'), true, 'legacy runs are never executed')
  assert.deepEqual(state.consoleEvents, [])
})

test('the built client works against the real owner-only routes, app service, and projection', async () => {
  const bridge = createBridgeHost()
  const storage = makeStorage()

  storage.values.set(FACTORY_PROJECT_STORAGE_KEY, 'ws-1')
  storage.values.set(
    workItemStorageKey('ws-1'),
    JSON.stringify([workItemRecord(1, 'Add toggle', 'Persist the choice.')]),
  )

  const { state } = setup({ localStorage: storage.localStorage, fetch: bridge.fetch })

  state.sessions = { ids: [], byId: {} }
  const snapshot = { items: [WORKSPACE], phase: 'ready', archivedSessionIds: [] }
  const pickerCalls = []
  const refresh = () => renderPage(state, snapshot, pickerCalls)

  refresh()
  await settle()

  const page = refresh()

  assert.equal(workItemRunButton(page).props.disabled, false)

  click(workItemRunButton(page))

  const dialog = refresh()

  click(findButtonWithText(dialog.tree, 'Start run')[0])
  await settle()

  const runsPage = refresh()

  assert.ok(runsPage.text.includes('Run #1'), 'the real route creates and lists the run')
  assert.ok(runsPage.text.includes('Queued'))
  assert.ok(runsPage.text.includes('Light'))
  assert.ok(runsPage.text.includes('Implement'))
  assert.ok(runsPage.text.includes('No attempts yet.'))
  assert.ok(runsPage.text.includes('New session — created when the run starts'))

  const cancel = findButtonWithText(runsPage.tree, 'Cancel run')

  assert.equal(cancel.length, 1)

  click(cancel[0])
  await settle()

  const cancelled = refresh()

  assert.ok(cancelled.text.includes('Cancelled'), 'the real cancel transition reaches the UI')
  assert.equal(findButtonWithText(cancelled.tree, 'Cancel run').length, 0)
  assert.equal(bridge.records.size, 1)
  assert.equal(
    storage.writes.some(([, key]) => key.startsWith('dsh-agentic-software-factory.runs')),
    false,
  )
  assert.deepEqual(state.consoleEvents, [])
})

test('icon is a sized, accessible SVG that reacts to active/size', () => {
  const { state } = setup()
  const Icon = state.components[1]
  const active = Icon({ size: 22, active: true })
  const idle = Icon({ size: 22, active: false })

  assert.equal(active.type, 'svg')
  assert.equal(active.props.width, 22)
  assert.equal(active.props.height, 22)
  assert.equal(active.props.viewBox, '0 0 24 24')
  assert.equal(active.props.stroke, 'currentColor')
  assert.equal(active.props['aria-hidden'], true)
  assert.ok(active.children.length >= 2)
  assert.notEqual(active.props.strokeWidth, idle.props.strokeWidth)

  const fallback = Icon({})

  assert.equal(fallback.props.width, 20)
  assert.equal(fallback.props.width, fallback.props.height)
  assert.deepEqual(collectVisibleText(active), [])
})

const PLAN_GRAPH = {
  tasks: [
    {
      id: 't1',
      title: 'Core model',
      description: 'Build the core model.',
      dependsOn: [],
      writeScope: ['src/core/**'],
      acceptance: ['Core works'],
      checks: [],
      role: 'core',
    },
    {
      id: 't2',
      title: 'UI view',
      description: 'Build the UI.',
      dependsOn: ['t1'],
      writeScope: ['src/ui/**'],
      acceptance: ['UI works'],
      checks: [],
      role: 'ui',
    },
  ],
  roles: [
    {
      id: 'core',
      name: 'Core Modeler',
      description: 'Models the core.',
      preset: 'software-factory-implementer',
      instructions: 'Implement the core.',
      capability: 'workspace',
    },
    {
      id: 'ui',
      name: 'UI Designer',
      description: 'Designs the UI.',
      preset: 'software-factory-implementer',
      instructions: 'Implement the UI.',
      capability: 'workspace',
    },
  ],
}

function awaitingApprovalHost(options = {}) {
  const run = hostSummary('run-1', {
    templateId: 'light',
    templateVersion: 4,
    state: 'awaiting_approval',
    approvalMode: 'human',
    revision: 3,
  })

  const plan = {
    revision: 1,
    graph: options.graph ?? PLAN_GRAPH,
    roleModels: options.roleModels ?? { core: 'test/model-a', ui: 'test/model-a' },
    planHash: 'a'.repeat(64),
    requestId: 'plan-request-run-1-1',
    requestedAt: 1_000,
    approvedAt: null,
    approvalSource: null,
    decisions: [],
    spec: [],
  }

  const detail = hostDetailFrom(run, {
    approvalMode: 'human',
    plan,
    planSupport: options.planSupport ?? {
      presets: [{ preset: 'software-factory-implementer', capability: 'workspace' }],
      models: [
        { provider: 'test', model: 'model-a', name: 'Model A' },
        { provider: 'test', model: 'model-b', name: 'Model B' },
      ],
      defaultModel: 'test/model-a',
    },
    tasks: [],
    taskAttempts: [],
    verification: [],
  })

  return createHostServer({ runs: [run], details: { 'run-1': detail } })
}

async function openRunsView(host) {
  const { page, refresh, storage, state } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Ship the plan gate', 'Plan it first.')],
    host,
  })

  const runsNav = buttonsByClass(page.tree, 'sf-nav-item').find(node => textOf(node) === 'Runs')

  click(runsNav)

  for (let index = 0; index < 5; index++) await settle()

  return { page: refresh(), refresh, storage, state }
}

async function settleCommands() {
  for (let index = 0; index < 8; index++) await settle()
}

test('the Runs view shows the plan approval panel, model selectors, and binds Approve to the updated hash', async () => {
  const host = awaitingApprovalHost()
  const first = await openRunsView(host)
  const page = first.page
  const text = textOf(page.tree)

  assert.ok(text.includes('Plan approval'))
  assert.ok(text.includes('Tasks preview'))
  assert.ok(text.includes('t1 · Core model'))
  assert.ok(text.includes('t2 · UI view'))
  assert.ok(text.includes('t1 → t2'), 'dependency edges are previewed')
  assert.ok(text.includes('src/core/**'), 'write scope is previewed')
  assert.ok(text.includes('Core Modeler'))
  assert.ok(text.includes('UI Designer'))
  assert.ok(text.includes('No task or subagent starts until you approve this plan revision.'))

  const selects = findAll(page.tree, node => node.type === 'select')

  assert.equal(selects.length, 2, 'one model selector per distinct role')
  assert.deepEqual(
    selects.map(select => select.props.value),
    ['test/model-a', 'test/model-a'],
  )

  assert.equal(findButtonWithText(page.tree, 'Approve')[0].props.disabled, false)

  changeValue(selects[0], 'test/model-b')
  await settleCommands()

  const modelCall = host.calls.find(call => call.method === 'POST' && call.url.endsWith('/plan-models'))

  assert.ok(modelCall, 'changing a role model posts the pending plan mapping')
  assert.deepEqual(modelCall.body, {
    expectedRevision: 3,
    requestId: 'plan-request-run-1-1',
    planRevision: 1,
    planHash: 'a'.repeat(64),
    roleModels: { core: 'test/model-b', ui: 'test/model-a' },
  })

  const updated = first.refresh()

  assert.ok(textOf(updated.tree).includes('bbbbbbbb'), 'the pending plan hash is shown after the model edit')

  const selectsAfter = findAll(updated.tree, node => node.type === 'select')

  assert.deepEqual(
    selectsAfter.map(select => select.props.value),
    ['test/model-b', 'test/model-a'],
  )

  click(findButtonWithText(updated.tree, 'Approve')[0])
  await settleCommands()

  const decisionCall = host.calls.find(
    call => call.method === 'POST' && call.url.endsWith('/plan-decision'),
  )

  assert.ok(decisionCall, 'Approve posts the bound plan decision')
  assert.deepEqual(decisionCall.body, {
    expectedRevision: 4,
    requestId: 'plan-request-run-1-1',
    planRevision: 1,
    planHash: 'b'.repeat(64),
    outcome: 'approve',
  })
})

test('the approval panel renders only roles used by tasks and disables Approve for an unsupported preset', async () => {
  const unusedRole = {
    id: 'reviewer',
    name: 'Unused Reviewer',
    description: 'Not assigned to any task.',
    preset: 'software-factory-reviewer',
    instructions: 'Review.',
    capability: 'readOnly',
  }

  const unusedHost = awaitingApprovalHost({
    graph: { ...PLAN_GRAPH, roles: [...PLAN_GRAPH.roles, unusedRole] },
  })

  const unusedView = await openRunsView(unusedHost)
  const unusedText = textOf(unusedView.page.tree)

  assert.ok(unusedText.includes('Core Modeler'))
  assert.ok(unusedText.includes('UI Designer'))
  assert.equal(unusedText.includes('Unused Reviewer'), false, 'roles no task uses are not rendered')
  assert.equal(findAll(unusedView.page.tree, node => node.type === 'select').length, 2)

  const invalidHost = awaitingApprovalHost({
    graph: {
      ...PLAN_GRAPH,
      roles: PLAN_GRAPH.roles.map(role =>
        role.id === 'ui' ? { ...role, preset: 'missing-preset' } : role,
      ),
    },
  })

  const invalidView = await openRunsView(invalidHost)

  assert.equal(findButtonWithText(invalidView.page.tree, 'Approve')[0].props.disabled, true)
  assert.ok(textOf(invalidView.page.tree).includes('This plan cannot be approved'))
})

test('Disapprove requires a reason and offers Request changes or Cancel run', async () => {
  const changeHost = awaitingApprovalHost()
  const first = await openRunsView(changeHost)

  click(findButtonWithText(first.page.tree, 'Disapprove')[0])
  let view = first.refresh()

  assert.ok(textOf(view.tree).includes('Explain what must change'))
  assert.equal(findButtonWithText(view.tree, 'Request changes')[0].props.disabled, true)
  assert.equal(findButtonWithText(view.tree, 'Cancel run').at(-1).props.disabled, true)

  const reason = findAll(view.tree, node => node.type === 'textarea')[0]

  changeValue(reason, 'Split t2 into two tasks.')
  view = first.refresh()
  assert.equal(findButtonWithText(view.tree, 'Request changes')[0].props.disabled, false)

  click(findButtonWithText(view.tree, 'Request changes')[0])
  await settleCommands()

  const changeCall = changeHost.calls.find(
    call => call.method === 'POST' && call.url.endsWith('/plan-decision'),
  )

  assert.deepEqual(changeCall.body, {
    expectedRevision: 3,
    requestId: 'plan-request-run-1-1',
    planRevision: 1,
    planHash: 'a'.repeat(64),
    outcome: 'request_changes',
    message: 'Split t2 into two tasks.',
  })

  const cancelHost = awaitingApprovalHost()
  const second = await openRunsView(cancelHost)

  click(findButtonWithText(second.page.tree, 'Disapprove')[0])
  let cancelView = second.refresh()
  const cancelReason = findAll(cancelView.tree, node => node.type === 'textarea')[0]

  changeValue(cancelReason, 'Wrong approach.')
  cancelView = second.refresh()
  click(findButtonWithText(cancelView.tree, 'Cancel run').at(-1))
  await settleCommands()

  const cancelCall = cancelHost.calls.find(
    call => call.method === 'POST' && call.url.endsWith('/plan-decision'),
  )

  assert.deepEqual(cancelCall.body, {
    expectedRevision: 3,
    requestId: 'plan-request-run-1-1',
    planRevision: 1,
    planHash: 'a'.repeat(64),
    outcome: 'reject',
    message: 'Wrong approach.',
  })
})

test('Human approval is selectable on Light and starts with the plan gate', async () => {
  const host = createHostServer()

  const { page, refresh } = await setupWorkspace({
    workItems: [workItemRecord(1, 'Ship the task graph', 'Plan it first.')],
    host,
  })

  click(workItemRunButton(page))
  let opened = refresh()

  assert.equal(approvalButton(opened, 'Auto (agent)').props['aria-pressed'], true)
  assert.equal(templateButton(opened, 'DAG'), undefined, 'the DAG template option is gone')
  assert.deepEqual(
    buttonsByClass(opened.tree, 'sf-template-option').map(textOf),
    ['Light 5 stages', 'Full 8 stages'],
  )

  click(approvalButton(opened, 'Human'))
  opened = refresh()

  assert.equal(templateButton(opened, 'Light').props['aria-pressed'], true)
  assert.equal(approvalButton(opened, 'Human').props['aria-pressed'], true)
  assert.equal(approvalButton(opened, 'Auto (agent)').props['aria-pressed'], false)
  assert.equal(supportReasonOf(opened), null)
  assert.equal(startRunButton(opened).props.disabled, false)

  click(startRunButton(opened))
  await settleCommands()

  const post = host.calls.find(call => call.method === 'POST' && call.url.endsWith('/runs'))

  assert.deepEqual(post.body, {
    workItemId: 'work-item-1',
    prompt: 'Plan it first.',
    templateId: 'light',
    approvalMode: 'human',
    session: { mode: 'new' },
  })
})
