import test from 'node:test'
import assert from 'node:assert/strict'
import { createAgentAdapter, extractStructuredOutput } from '../src/host/agents.ts'
import { CAPTAIN_PRESET_ID } from '../src/host/plugin.ts'
import {
  apply as applyPlannerRole,
  inject as plannerRoleInject,
  name as plannerRoleName,
} from '../src/host/planner-role.ts'

const DEFAULT_SELECTION = {
  provider: 'deepseek-account',
  model: 'deepseek-flash',
  reasoningEffort: 'max',
}

const RESULT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs'],
  properties: {
    runId: { type: 'string' },
    stageId: { type: 'string' },
    attemptId: { type: 'string' },
    producerStatus: { type: 'string' },
    summary: { type: 'string' },
    outputs: { type: 'array', items: { type: 'object' } },
  },
}

function makeProvider(capabilities = {}) {
  return {
    name: 'spawn',
    capabilities: {
      agentOptions: true,
      agentPreset: true,
      depthLimit: true,
      ...capabilities,
    },
    inheritsParentContext: false,
  }
}

function makeHandle(id) {
  const handle = {
    agent: {
      id,
      status: 'idle',
      session: { id },
      ctx: { id },
      followups: [],
      followup(message) {
        this.followups.push(message)
      },
      async whenIdle() {},
    },
    disposeCalls: 0,
    async dispose() {
      handle.disposeCalls += 1
    },
  }

  return handle
}

function makeActivation(childId) {
  let settle
  let fail

  const result = new Promise((resolve, reject) => {
    settle = resolve
    fail = reject
  })

  const activation = {
    childId,
    name: 'agent-1',
    result,
    disposeCalls: 0,
    settle,
    fail,
    async dispose() {
      activation.disposeCalls += 1
    },
  }

  return activation
}

function makeServices(options = {}) {
  const calls = {
    archivedReads: 0,
    attachSession: [],
    create: [],
    currentSelection: 0,
    getProvider: [],
    permissionSet: [],
    sandboxResolve: [],
    presetForSession: [],
    recompose: [],
    select: [],
    resume: [],
    startActivation: [],
    sessionSubscriptions: 0,
    sessionUnsubscribes: 0,
    workspaceGet: [],
  }

  const handles = new Map()
  const activations = []
  let selection = { ...DEFAULT_SELECTION }
  let archived = [...(options.archived ?? [])]
  let provider = Object.hasOwn(options, 'provider') ? options.provider : makeProvider()
  let createError = options.createError ?? null
  let resumeError = options.resumeError ?? null

  let attachError = options.attachError ?? null
  let selectError = options.selectError ?? null
  const presets = new Map()
  const sessionListeners = new Set()

  const llm =
    options.llm === false
      ? undefined
      : {
          listProviders() {
            return [{ id: 'test', name: 'Test' }]
          },
          async listModels(provider) {
            return provider === 'test'
              ? [
                  { provider: 'test', id: 'model-a', name: 'Model A' },
                  { provider: 'test', id: 'model-b', name: 'Model B' },
                ]
              : []
          },
        }

  const workspace = {
    id: 'ws-1',
    defaultEnvironmentId: 'env-1',
    async attachSession(sessionId) {
      calls.attachSession.push(sessionId)

      if (attachError !== null) throw attachError
    },
  }

  const ctx = {
    on(eventName, listener) {
      if (eventName !== 'session/event') {
        throw new Error(`unexpected event subscription "${eventName}"`)
      }

      calls.sessionSubscriptions += 1
      sessionListeners.add(listener)

      let disposed = false

      return () => {
        if (disposed) return

        disposed = true
        calls.sessionUnsubscribes += 1
        sessionListeners.delete(listener)
      }
    },
    agents: {
      async create(createOptions) {
        calls.create.push(createOptions)

        if (createError !== null) throw createError

        const handle = makeHandle(createOptions.sessionId)

        handles.set(createOptions.sessionId, handle)

        return handle
      },
      async resume(resumeOptions) {
        calls.resume.push(resumeOptions)

        if (resumeError !== null) throw resumeError

        const handle = makeHandle(resumeOptions.resumeSessionId)

        handles.set(resumeOptions.resumeSessionId, handle)

        return handle
      },
    },
    subagents: {
      getProvider(name) {
        calls.getProvider.push(name)

        return name === 'spawn' ? provider : undefined
      },
      async startActivation(spec) {
        calls.startActivation.push(spec)

        const activation = makeActivation(`child-${activations.length + 1}`)

        activations.push(activation)

        return activation
      },
    },
    get(name) {
      if (name === 'permissionPresets') return ctx.permissionPresets

      if (name === 'sandboxPolicy') return ctx.sandboxPolicy

      if (name === 'llm') return ctx.llm

      return undefined
    },
    llm,
    agentDefaultModel: {
      currentSelection() {
        calls.currentSelection += 1

        return selection
      },
    },
    workspaceRegistry: {
      get(id) {
        calls.workspaceGet.push(id)

        return id === 'ws-1' ? workspace : undefined
      },
      get archivedSessionIds() {
        calls.archivedReads += 1

        return archived
      },
    },
    permissionPresets:
      options.writeServices === false
        ? undefined
        : {
            set(session, name) {
              calls.permissionSet.push({ session, name })
            },
          },
    sandboxPolicy:
      options.writeServices === false
        ? undefined
        : {
            resolve(request) {
              calls.sandboxResolve.push(request)

              return {
                mode: options.sandboxMode ?? 'workspace-write',
                workspaceRoot: '/workspace/demo',
              }
            },
          },
    agentPresets: {
      presetForSession(session) {
        calls.presetForSession.push(session.id)

        return presets.get(session.id) ?? null
      },
      async select(agent, agentPreset) {
        calls.select.push({ agentId: agent.id, agentPreset })

        if (selectError !== null) throw selectError

        presets.set(agent.id, agentPreset)

        return agentPreset
      },
      async recompose(agentCtx, agentPreset) {
        calls.recompose.push({ agentCtx, agentPreset })

        return { id: agentPreset }
      },
      async list() {
        const broken = options.brokenPresets ?? []
        const row = id => (broken.includes(id) ? { id, broken: 'compose failed' } : { id })

        return [
          row('software-factory-implementer'),
          row('software-factory-reviewer'),
          row('software-factory-planner'),
        ]
      },
    },
  }

  return {
    ctx,
    calls,
    handles,
    activations,
    adapter: createAgentAdapter(ctx, { captainPresetId: CAPTAIN_PRESET_ID }),
    setArchived(next) {
      archived = [...next]
    },
    setProvider(next) {
      provider = next
    },
    setSelection(next) {
      selection = { ...next }
    },
    setCreateError(next) {
      createError = next
    },
    setResumeError(next) {
      resumeError = next
    },
    setAttachError(next) {
      attachError = next
    },
    setSelectError(next) {
      selectError = next
    },
    setRecordedPreset(sessionId, presetId) {
      if (presetId === null) presets.delete(sessionId)
      else presets.set(sessionId, presetId)
    },
    emitSessionEvent(session, event) {
      for (const listener of sessionListeners) listener(session, event)
    },
    sessionListenerCount() {
      return sessionListeners.size
    },
  }
}

function makeStageInput(overrides = {}) {
  return {
    rootSessionId: 'root-1',
    attemptId: 'attempt-1',
    stageId: 'requirement',
    cwd: '/workspace/demo',
    rolePreset: 'software-factory-planner',
    prompt: 'Produce the requirement document.',
    outputSchema: RESULT_SCHEMA,
    signal: new AbortController().signal,
    ...overrides,
  }
}

function makeRoleContext(options = {}) {
  const restrictCalls = []
  const effects = []
  let disposals = 0
  let restrictDisposer = null

  const ctx = {
    tools: {
      restrict(filter) {
        restrictCalls.push(filter)

        if (options.restrictError !== undefined) throw options.restrictError

        restrictDisposer = () => {
          disposals += 1
        }

        return restrictDisposer
      },
    },
    effect(callback, label) {
      effects.push({ callback, label })
    },
  }

  return {
    ctx,
    restrictCalls,
    effects,
    disposalCount: () => disposals,
    restrictDisposer: () => restrictDisposer,
  }
}

test('createRoot creates an owned root with the current host default route', async () => {
  const harness = makeServices()
  const customRoute = { provider: 'custom-provider', model: 'custom-model', reasoningEffort: 'low' }

  harness.setSelection(customRoute)
  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })

  assert.equal(harness.calls.create.length, 1)
  assert.deepEqual(harness.calls.create[0], {
    sessionId: 'root-1',
    meta: { cwd: '/workspace/demo' },
    agentOptions: customRoute,
  })
  assert.deepEqual(Object.keys(harness.calls.create[0]).sort(), ['agentOptions', 'meta', 'sessionId'])
  assert.equal(harness.calls.currentSelection, 1)
  assert.deepEqual(harness.calls.workspaceGet, ['ws-1'])
  assert.deepEqual(harness.calls.attachSession, ['root-1'])
  assert.deepEqual(harness.calls.select, [
    { agentId: 'root-1', agentPreset: CAPTAIN_PRESET_ID },
  ], 'the run root is composed as the Captain session')
  assert.ok(harness.handles.has('root-1'))
})

test('createRoot pins the run root to workspace-write before stages', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })

  assert.equal(harness.calls.permissionSet.length, 1)
  assert.equal(harness.calls.permissionSet[0].name, 'workspace-write')
  assert.equal(harness.calls.permissionSet[0].session.id, 'root-1')
  assert.equal(harness.calls.sandboxResolve.length, 1)
  assert.equal(harness.calls.sandboxResolve[0].session.id, 'root-1')
})

test('createRoot refuses a run root whose sandbox is not workspace-write', async () => {
  const harness = makeServices({ sandboxMode: 'read-only' })

  await assert.rejects(
    () => harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' }),
    /resolved sandbox mode "read-only", not "workspace-write"/,
  )
  assert.equal(harness.handles.get('root-1').disposeCalls, 1)
})

test('createRoot disposes the root when the Captain preset cannot be applied', async () => {
  const harness = makeServices({ selectError: new Error('captain preset unavailable') })

  await assert.rejects(
    () => harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' }),
    /captain preset unavailable/,
  )
  assert.equal(harness.handles.get('root-1').disposeCalls, 1)
  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput()),
    /Run root "root-1" is not available/,
  )
})

test('wakeCaptain queues one user-role coordination message on the root session', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })

  const handle = harness.handles.get('root-1')

  harness.adapter.wakeCaptain({ rootSessionId: 'root-1', message: 'Stage "brief" passed.' })

  assert.equal(handle.agent.followups.length, 1)
  assert.equal(handle.agent.followups[0].role, 'user')
  assert.equal(handle.agent.followups[0].source.kind, 'user')
  assert.equal(handle.agent.followups[0].content[0].text, 'Stage "brief" passed.')
  assert.ok(handle.agent.followups[0].id.length > 0)

  assert.throws(
    () => harness.adapter.wakeCaptain({ rootSessionId: 'root-missing', message: 'x' }),
    /Run root "root-missing" is not available/,
  )
})

test('createRoot rejects when DSH cannot create the root and holds no handle', async () => {
  const harness = makeServices({ createError: new Error('MODEL_UNAVAILABLE') })

  await assert.rejects(
    () => harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' }),
    error => {
      assert.match(error.message, /MODEL_UNAVAILABLE/)

      return true
    },
  )
  assert.equal(harness.handles.has('root-1'), false)

  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput()),
    /Run root "root-1" is not available/,
  )
  assert.equal(harness.calls.startActivation.length, 0)
})

test('createRoot disposes the new DSH root when workspace attachment fails', async () => {
  const harness = makeServices({ attachError: new Error('attach failed') })

  await assert.rejects(
    () => harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' }),
    /attach failed/,
  )
  assert.equal(harness.handles.get('root-1').disposeCalls, 1)
  assert.deepEqual(harness.calls.attachSession, ['root-1'])

  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput()),
    /Run root "root-1" is not available/,
  )
  assert.equal(harness.calls.startActivation.length, 0)
})

test('resumeRoot resumes with the current default route and holds the handle', async () => {
  const harness = makeServices()
  const customRoute = { provider: 'another-provider', model: 'another-model' }

  harness.setSelection(customRoute)
  const outcome = await harness.adapter.resumeRoot('root-9')

  assert.equal(outcome, 'resumed')
  assert.deepEqual(harness.calls.resume[0], {
    resumeSessionId: 'root-9',
    agentOptions: customRoute,
  })
  assert.deepEqual(Object.keys(harness.calls.resume[0]).sort(), ['agentOptions', 'resumeSessionId'])
  assert.equal(harness.calls.archivedReads, 1)
  assert.equal(harness.calls.currentSelection, 1)
  assert.ok(harness.handles.has('root-9'))
  assert.deepEqual(harness.calls.recompose, [
    { agentCtx: harness.handles.get('root-9').agent.ctx, agentPreset: CAPTAIN_PRESET_ID },
  ], 'the resumed root gets the Captain composition again')

  const stage = await harness.adapter.startStage(makeStageInput({ rootSessionId: 'root-9' }))

  assert.equal(harness.calls.startActivation[0].parent, harness.handles.get('root-9').agent)
  assert.equal(stage.childSessionId, 'child-1')
})

test('resumeRoot returns unavailable for an archived root without calling DSH resume', async () => {
  const harness = makeServices({ archived: ['root-archived'] })

  const archived = await harness.adapter.resumeRoot('root-archived')

  assert.equal(archived, 'unavailable')
  assert.equal(harness.calls.resume.length, 0)
  assert.equal(harness.handles.has('root-archived'), false)
  assert.equal(harness.calls.archivedReads, 1)

  // The fake's raw resume would succeed; the archive gate is what refuses it.
  const resumed = await harness.adapter.resumeRoot('root-live')

  assert.equal(resumed, 'resumed')
  assert.equal(harness.calls.resume.length, 1)
  assert.equal(harness.calls.resume[0].resumeSessionId, 'root-live')
})

test('resumeRoot never silently creates a replacement root for an unavailable session', async () => {
  const archived = makeServices({ archived: ['root-archived'] })

  archived.setSelection({ provider: 'host-provider', model: 'host-model' })
  assert.equal(await archived.adapter.resumeRoot('root-archived'), 'unavailable')
  assert.equal(archived.calls.create.length, 0, 'an archived root must not be replaced by a new root')
  assert.equal(archived.calls.resume.length, 0)
  assert.equal(archived.handles.size, 0)

  const unresumable = makeServices({ resumeError: new Error('session "root-gone" not found') })

  assert.equal(await unresumable.adapter.resumeRoot('root-gone'), 'unavailable')
  assert.equal(unresumable.calls.create.length, 0, 'a missing root must not be replaced by a new root')
  assert.equal(unresumable.handles.size, 0)

  // Nothing was held, so no stage can start against the unavailable root.
  await assert.rejects(
    () => unresumable.adapter.startStage(makeStageInput({ rootSessionId: 'root-gone' })),
    /Run root "root-gone" is not available/,
  )
  assert.equal(unresumable.calls.startActivation.length, 0)
})

test('resumeRoot returns unavailable when DSH cannot resume the persisted root', async () => {
  const harness = makeServices({ resumeError: new Error('session "root-gone" not found') })

  const outcome = await harness.adapter.resumeRoot('root-gone')

  assert.equal(outcome, 'unavailable')
  assert.equal(harness.calls.resume.length, 1)
  assert.deepEqual(harness.calls.resume[0].agentOptions, DEFAULT_SELECTION)
  assert.equal(harness.handles.has('root-gone'), false)

  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput({ rootSessionId: 'root-gone' })),
    /Run root "root-gone" is not available/,
  )
})

test('resumeRoot treats an already-held root as resumed without a second DSH resume', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-live', workspaceId: 'ws-1', cwd: '/workspace/demo' })
  const outcome = await harness.adapter.resumeRoot('root-live')

  assert.equal(outcome, 'resumed')
  assert.equal(harness.calls.resume.length, 0)
  assert.equal(harness.calls.create.length, 1)
})

test('resumeRoot refuses a root recorded under a different preset', async () => {
  const harness = makeServices()

  harness.setRecordedPreset('root-foreign', 'some-other-preset')

  assert.equal(await harness.adapter.resumeRoot('root-foreign'), 'unavailable')
  assert.equal(harness.handles.get('root-foreign').disposeCalls, 1)
  assert.equal(harness.calls.recompose.length, 0, 'a foreign preset is never overwritten')
})

test('releaseRoot disposes the held handle and tolerates a second release', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })
  const handle = harness.handles.get('root-1')

  await harness.adapter.releaseRoot('root-1')
  assert.equal(handle.disposeCalls, 1)

  await harness.adapter.releaseRoot('root-1')
  assert.equal(handle.disposeCalls, 1)

  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput()),
    /Run root "root-1" is not available/,
  )
})

test('checkCapabilities requires the spawn provider and its stage capabilities', () => {
  const harness = makeServices({ provider: undefined })

  assert.deepEqual(harness.adapter.checkCapabilities(), {
    ok: false,
    message: 'Subagent provider "spawn" is not available.',
  })
  assert.ok(harness.calls.getProvider.length > 0)
  assert.ok(harness.calls.getProvider.every(name => name === 'spawn'))

  harness.setProvider(makeProvider({ agentPreset: false, depthLimit: false }))

  const missing = harness.adapter.checkCapabilities()

  assert.equal(missing.ok, false)
  assert.match(missing.message, /Subagent provider "spawn" lacks required capabilities: agentPreset, depthLimit\./)

  // Stage children use no model override, so `agentOptions` capability is not required.
  harness.setProvider(makeProvider({ agentOptions: false }))

  assert.deepEqual(harness.adapter.checkCapabilities(), { ok: true })
})

test('write capabilities require the optional permission and sandbox services', () => {
  const harness = makeServices()
  const missing = makeServices({ writeServices: false })

  assert.deepEqual(harness.adapter.checkCapabilities(), { ok: true })
  assert.deepEqual(harness.adapter.checkWriteCapabilities(), { ok: true })
  assert.deepEqual(missing.adapter.checkCapabilities(), { ok: true })
  assert.equal(missing.adapter.checkWriteCapabilities().ok, false)
  assert.match(
    missing.adapter.checkWriteCapabilities().message,
    /permissionPresets and sandboxPolicy/,
  )
})

test('resumeRoot re-pins workspace-write on the resumed root', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })
  await harness.adapter.releaseRoot('root-1')
  harness.calls.permissionSet.length = 0
  harness.calls.sandboxResolve.length = 0

  assert.equal(await harness.adapter.resumeRoot('root-1'), 'resumed')
  assert.equal(harness.calls.permissionSet.length, 1)
  assert.equal(harness.calls.permissionSet[0].name, 'workspace-write')
  assert.equal(harness.calls.sandboxResolve.length, 1)
})

test('startStage refuses to spawn when provider capabilities are missing', async () => {
  const harness = makeServices({ provider: makeProvider({ agentPreset: false, depthLimit: false }) })

  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput()),
    /Subagent provider "spawn" lacks required capabilities: agentPreset, depthLimit\./,
  )
  assert.equal(harness.calls.startActivation.length, 0)
  assert.equal(harness.calls.create.length, 0)

  harness.setProvider(undefined)

  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput()),
    /Subagent provider "spawn" is not available\./,
  )
  assert.equal(harness.calls.startActivation.length, 0)
})

test('startStage refuses when the run root handle is not held', async () => {
  const harness = makeServices()

  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput()),
    /Run root "root-1" is not available/,
  )
  assert.equal(harness.calls.startActivation.length, 0)
})

test('startStage starts a caller-delivery spawn child with the role preset', async () => {
  const harness = makeServices()
  const controller = new AbortController()
  const input = makeStageInput({ signal: controller.signal })

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })
  const rootHandle = harness.handles.get('root-1')
  const stage = await harness.adapter.startStage(input)

  assert.equal(harness.calls.startActivation.length, 1)
  const spec = harness.calls.startActivation[0]

  assert.deepEqual(Object.keys(spec).sort(), [
    'agentPreset',
    'cwd',
    'delivery',
    'label',
    'maxDepth',
    'parent',
    'prompt',
    'provider',
    'signal',
  ])
  assert.equal(spec.provider, 'spawn')
  assert.equal(spec.label, 'factory-requirement')
  assert.equal(spec.delivery, 'caller')
  assert.equal(spec.parent, rootHandle.agent)
  assert.equal(spec.agentPreset, 'software-factory-planner')
  assert.equal(spec.maxDepth, 1)
  assert.equal(spec.cwd, '/workspace/demo')
  assert.deepEqual(spec.prompt, [{ type: 'text', text: 'Produce the requirement document.' }])
  assert.equal(spec.signal, controller.signal)
  assert.equal(Object.hasOwn(spec, 'outputSchema'), false)
  assert.equal(Object.hasOwn(spec, 'agentOptions'), false)
  assert.equal(harness.calls.currentSelection, 1)
  assert.equal(stage.childSessionId, 'child-1')
})

test('watchActivity forwards only events for the watched child session', () => {
  const harness = makeServices()
  const notified = []

  const dispose = harness.adapter.watchActivity('child-1', () => {
    notified.push('activity')
  })

  assert.equal(harness.calls.sessionSubscriptions, 1)
  assert.equal(harness.sessionListenerCount(), 1)

  harness.emitSessionEvent({ id: 'child-1' })
  harness.emitSessionEvent({ id: 'root-1' })
  harness.emitSessionEvent({ id: 'child-2' })
  harness.emitSessionEvent({ id: 'child-1' })

  assert.equal(notified.length, 2, 'only the watched child session counts as activity')
  assert.equal(harness.sessionListenerCount(), 1)

  dispose()
  assert.equal(harness.calls.sessionUnsubscribes, 1)
  assert.equal(harness.sessionListenerCount(), 0)

  harness.emitSessionEvent({ id: 'child-1' })
  assert.equal(notified.length, 2, 'disposing stops delivery')
})

test('watchActivity accepts the child id returned by startStage', async () => {
  const harness = makeServices()
  const notified = []

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })
  const stage = await harness.adapter.startStage(makeStageInput())

  const dispose = harness.adapter.watchActivity(stage.childSessionId, () => {
    notified.push('activity')
  })

  harness.emitSessionEvent({ id: 'root-1' })
  harness.emitSessionEvent({ id: 'child-2' })
  assert.equal(notified.length, 0)

  harness.emitSessionEvent({ id: stage.childSessionId })
  assert.equal(notified.length, 1)

  dispose()
  harness.emitSessionEvent({ id: stage.childSessionId })
  assert.equal(notified.length, 1)
  assert.equal(harness.sessionListenerCount(), 0)
})

test('extractStructuredOutput accepts one complete JSON object without prose', () => {
  assert.deepEqual(extractStructuredOutput([{ type: 'text', text: '{"ok":true}' }]), { ok: true })
  assert.deepEqual(
    extractStructuredOutput([{ type: 'text', text: '```json\n{"ok":true}\n```' }]),
    { ok: true },
  )
  assert.deepEqual(
    extractStructuredOutput([{ type: 'text', text: '```\n{"ok":true}\n```' }]),
    { ok: true },
  )
  assert.deepEqual(
    extractStructuredOutput([
      { type: 'reasoning', text: 'ignored reasoning' },
      { type: 'text', text: '{"ok":true}' },
    ]),
    { ok: true },
  )
  assert.deepEqual(
    extractStructuredOutput([
      { type: 'text', text: '{"ok":' },
      { type: 'text', text: 'true}' },
    ]),
    { ok: true },
  )

  assert.equal(extractStructuredOutput([{ type: 'text', text: 'Here is the result: {"ok":true}' }]), undefined)
  assert.equal(extractStructuredOutput([{ type: 'text', text: '[{"ok":true}]' }]), undefined)
  assert.equal(extractStructuredOutput([{ type: 'text', text: '{"ok":true' }]), undefined)
  assert.equal(extractStructuredOutput([{ type: 'text', text: '   ' }]), undefined)
  assert.equal(extractStructuredOutput([]), undefined)
  assert.equal(extractStructuredOutput(undefined), undefined)
})

test('startStage maps the completed final assistant output into a structured result', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })

  const completed = await harness.adapter.startStage(makeStageInput())
  const completedActivation = harness.activations[0]

  completedActivation.settle({
    stopReason: 'completed',
    diagnostic: 'provider note',
    output: [
      { type: 'reasoning', text: 'ignored reasoning' },
      { type: 'text', text: '{"ok":true,' },
      { type: 'text', text: '"note":"final"}' },
    ],
  })

  assert.deepEqual(await completed.result, {
    stopReason: 'completed',
    structured: { ok: true, note: 'final' },
    diagnostic: 'provider note',
  })

  const failed = await harness.adapter.startStage(makeStageInput({ attemptId: 'attempt-2' }))

  harness.activations[1].settle({
    stopReason: 'error',
    output: [{ type: 'text', text: '{"ok":true}' }],
  })

  const failedResult = await failed.result

  assert.deepEqual(failedResult, { stopReason: 'error' })
  assert.equal(Object.hasOwn(failedResult, 'structured'), false)
  assert.equal(Object.hasOwn(failedResult, 'diagnostic'), false)

  const malformed = await harness.adapter.startStage(makeStageInput({ attemptId: 'attempt-3' }))

  harness.activations[2].settle({
    stopReason: 'completed',
    output: [{ type: 'text', text: 'The result is not JSON.' }],
  })

  assert.deepEqual(await malformed.result, { stopReason: 'completed' })

  const rejected = await harness.adapter.startStage(makeStageInput({ attemptId: 'attempt-4' }))
  const rejection = new Error('activation failed')

  harness.activations[3].fail(rejection)

  await assert.rejects(
    () => rejected.result,
    error => {
      assert.equal(error, rejection)

      return true
    },
  )
})

test('startStage exposes a dispose that still runs after the result settles', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })

  const completed = await harness.adapter.startStage(makeStageInput())
  const completedActivation = harness.activations[0]

  completedActivation.settle({ stopReason: 'completed' })
  await completed.result
  await completed.dispose()
  assert.equal(completedActivation.disposeCalls, 1)

  const rejected = await harness.adapter.startStage(makeStageInput({ attemptId: 'attempt-2' }))
  const rejectedActivation = harness.activations[1]

  rejectedActivation.fail(new Error('model error'))
  await assert.rejects(() => rejected.result)
  await rejected.dispose()
  assert.equal(rejectedActivation.disposeCalls, 1)
})

test('planner-role plugin exports its name, tools injection, and apply', () => {
  assert.equal(plannerRoleName, 'dsh-agentic-software-factory-planner-role')
  assert.deepEqual(plannerRoleInject, ['tools'])
  assert.equal(applyPlannerRole.name, 'apply')
})

test('planner-role plugin restricts every tool and registers its disposer', () => {
  const harness = makeRoleContext()

  applyPlannerRole(harness.ctx)

  assert.deepEqual(harness.restrictCalls, [{ allow: [] }])
  assert.equal(harness.effects.length, 1)
  assert.ok(harness.effects[0].label)
  assert.match(harness.effects[0].label, /planner-role/)
  assert.equal(harness.effects[0].callback(), harness.restrictDisposer())
  harness.effects[0].callback()()
  assert.equal(harness.disposalCount(), 1)
})

test('planner-role plugin propagates a restrict failure and registers no disposer', () => {
  const harness = makeRoleContext({
    restrictError: new Error('tools.restrict requires a scoped context'),
  })

  assert.throws(
    () => applyPlannerRole(harness.ctx),
    error => {
      assert.match(error.message, /scoped context/)

      return true
    },
  )
  assert.equal(harness.effects.length, 0)
})

test('the package export resolves the planner-role plugin', async () => {
  const module = await import('dsh-agentic-software-factory/planner-role')
  const harness = makeRoleContext()

  assert.equal(module.name, plannerRoleName)
  assert.deepEqual(module.inject, plannerRoleInject)
  module.apply(harness.ctx)
  assert.deepEqual(harness.restrictCalls, [{ allow: [] }])
  assert.equal(harness.effects.length, 1)
})

test('startStage pins the approved per-role model through agentOptions', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })
  const stage = await harness.adapter.startStage(makeStageInput({ model: 'test/model-b' }))

  assert.deepEqual(harness.calls.startActivation[0].agentOptions, {
    provider: 'test',
    model: 'model-b',
  })
  assert.equal(stage.childSessionId, 'child-1')
})

test('startStage refuses a model route when the provider cannot pin one', async () => {
  const harness = makeServices({ provider: makeProvider({ agentOptions: false }) })

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })

  await assert.rejects(
    () => harness.adapter.startStage(makeStageInput({ model: 'test/model-a' })),
    /cannot pin a per-attempt model/,
  )
  assert.equal(harness.calls.startActivation.length, 0)
})

test('a task child summary and summed token usage come from the final output and session events', async () => {
  const harness = makeServices()

  await harness.adapter.createRoot({ sessionId: 'root-1', workspaceId: 'ws-1', cwd: '/workspace/demo' })
  const stage = await harness.adapter.startStage(makeStageInput({ summaryText: true, model: 'test/model-a' }))

  harness.emitSessionEvent(
    { id: stage.childSessionId },
    {
      type: 'assistant/message',
      data: { usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } },
    },
  )
  harness.emitSessionEvent(
    { id: stage.childSessionId },
    {
      type: 'assistant/message',
      data: { usage: { inputTokens: 2, outputTokens: 3 } },
    },
  )

  harness.activations[0].settle({
    stopReason: 'completed',
    output: [{ type: 'text', text: 'Task t1 done.' }],
  })

  const result = await stage.result

  assert.equal(result.text, 'Task t1 done.')
  assert.equal(result.structured, undefined)
  assert.deepEqual(result.usage, { inputTokens: 12, outputTokens: 8, totalTokens: 15 })

  await stage.dispose()
  assert.equal(harness.sessionListenerCount(), 0)
})

test('listPlanSupport exposes supported role presets, the model catalog, and the default route', async () => {
  const harness = makeServices()

  const support = await harness.adapter.listPlanSupport()

  assert.deepEqual(support.presets, [
    { preset: 'software-factory-implementer', capability: 'workspace' },
    { preset: 'software-factory-reviewer', capability: 'readOnly' },
  ])
  assert.deepEqual(support.models, [
    { provider: 'test', model: 'model-a', name: 'Model A' },
    { provider: 'test', model: 'model-b', name: 'Model B' },
  ])
  assert.equal(support.defaultModel, `${DEFAULT_SELECTION.provider}/${DEFAULT_SELECTION.model}`)
})

test('a broken preset is not advertised as plan support', async () => {
  const harness = makeServices({ brokenPresets: ['software-factory-reviewer'] })

  const support = await harness.adapter.listPlanSupport()

  assert.deepEqual(support.presets, [{ preset: 'software-factory-implementer', capability: 'workspace' }])
})

test('a provider without agentOptions capability still reports plan support but refuses task models', async () => {
  const harness = makeServices({ provider: makeProvider({ agentOptions: false }) })

  const support = await harness.adapter.listPlanSupport()

  assert.equal(support.models.length, 2)
})
