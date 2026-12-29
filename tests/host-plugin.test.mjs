import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { apply as hostApply, inject as hostInject, name as hostName } from '../src/index.ts'
import { newRunRecord } from '../src/factory/execution/index.ts'
import { PLAN_TEMPLATE } from '../src/factory/workflow/index.ts'
import { parseProjectRecordJson } from '../src/factory/project-record/index.ts'
import {
  SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE,
  SOFTWARE_FACTORY_DOMAIN_SPEC,
  SOFTWARE_FACTORY_RUNS_TABLE,
  runsKey,
} from '../src/host/domain.ts'
import {
  CAPTAIN_PRESET_ID,
  IMPLEMENTER_TOOL_ALLOW,
  PLANNER_PRESET_ID,
  PLANNER_ROLE_PLUGIN,
  REVIEWER_TOOL_ALLOW,
  ROLE_BOUNDARY_PLUGIN,
  applyHostPlugin,
} from '../src/host/plugin.ts'
import { name as plannerRoleName } from '../src/host/planner-role.ts'
import { readPluginVersion } from '../src/host/plugin-version.ts'

const REQUIRED_SERVICES = [
  'webServer',
  'workspaceRegistry',
  'agents',
  'subagents',
  'agentPresets',
  'attachments',
  'storageDomain',
  'credentials',
  'sessions',
  'subprocess',
  'agentDefaultModel',
  'llm',
]

const TEARDOWN_EVENTS = [
  'routes.dispose',
  'engine.dispose',
  'domain.close',
  'preset.dispose',
  'preset.dispose',
  'preset.dispose',
  'preset.dispose',
]

const encoder = new TextEncoder()

/** Build a terminal run record for startup-backfill tests. */
function terminalRecord(options = {}) {
  const runId = options.runId ?? 'run-seeded'
  const workspaceId = options.workspaceId ?? 'workspace-1'

  const base = newRunRecord(
    {
      workspaceId,
      workspacePath: '/stale/record/workspace/path',
      number: 1,
      workItemId: 'work-item-1',
      prompt: 'SECRET SEEDED PROMPT',
    },
    PLAN_TEMPLATE,
    { runId, owner: 'owner-1' },
    1_000_000,
  )

  return {
    ...base,
    state: options.state ?? 'completed',
    revision: 5,
    finishedAt: options.state === 'blocked' ? null : 1_004_000,
    artifacts: options.artifact === undefined ? [] : [options.artifact],
    attempts: [],
  }
}

function artifactFixture(name, content) {
  const bytes = encoder.encode(content)
  const sha256 = createHash('sha256').update(bytes).digest('hex')

  return {
    content,
    bytes,
    ref: {
      id: 'art-seeded',
      name,
      format: 'markdown',
      sha256,
      bytes: bytes.byteLength,
      attachmentId: `sha256:${sha256}`,
      stageId: 'brief',
      attemptId: 'att-seeded',
      acceptedAt: 1_001_000,
    },
  }
}

/** Fake DSH context plus a fake route registrar; no real host or model is used. */
function createHarness(options = {}) {
  const state = {
    presetDisposeCalls: 0,
    domainCloseCalls: 0,
    routeDisposeCalls: 0,
    recoveryLoads: 0,
  }

  const events = []
  const logs = []
  const effects = []
  const presetDefinitions = []
  const domainOpens = []
  const tableNames = []
  const routeRegistrations = []
  const webServerRoutes = []
  const records = new Map()
  const connectionRecords = new Map()

  for (const record of options.seedRecords ?? []) {
    records.set(runsKey(record.workspaceId, record.id), record)
  }

  const table = {
    get(key) {
      return records.get(key)
    },
    entries() {
      state.recoveryLoads += 1

      if (options.loadError !== undefined) throw options.loadError

      return records.entries()
    },
    async put(key, value) {
      records.set(key, value)
    },
    async update(key, updateRecord) {
      const current = records.get(key)

      if (current === undefined) throw new Error(`missing key "${key}"`)

      records.set(key, updateRecord(current))
    },
  }

  const connectionTable = {
    get(key) {
      return connectionRecords.get(key)
    },
    entries() {
      return connectionRecords.entries()
    },
    async put(key, value) {
      connectionRecords.set(key, value)
    },
    async delete(key) {
      return connectionRecords.delete(key)
    },
  }

  const domain = {
    name: SOFTWARE_FACTORY_DOMAIN_SPEC.name,
    table(name) {
      tableNames.push(name)

      if (name === SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE) return connectionTable

      if (name !== SOFTWARE_FACTORY_RUNS_TABLE) throw new Error(`unexpected table "${name}"`)

      return table
    },
    async close() {
      state.domainCloseCalls += 1
      events.push('domain.close')

      if (options.closeError !== undefined) throw options.closeError
    },
  }

  const ctx = {
    logger(name) {
      const record = level => (message) => {
        logs.push({ name, level, message: String(message) })
      }

      return { error: record('error'), warn: record('warn'), info: record('info'), debug: record('debug') }
    },
    agentPresets: {
      async register(definition) {
        presetDefinitions.push(definition)
        events.push('preset.register')

        if (options.presetError !== undefined) throw options.presetError

        return async () => {
          state.presetDisposeCalls += 1
          events.push('preset.dispose')
        }
      },
      async list() {
        events.push('preset.list')

        const broken = options.brokenPresets ?? []

        return presetDefinitions.map(definition =>
          broken.includes(definition.id)
            ? { id: definition.id, isDefault: false, broken: 'compose failed' }
            : { id: definition.id, isDefault: false },
        )
      },
    },
    storageDomain: {
      async open(spec) {
        domainOpens.push(spec)
        events.push('domain.open')

        if (options.domainError !== undefined) throw options.domainError

        return domain
      },
    },
    credentials: {
      async readRecord() {
        return undefined
      },
      async modifyRecord() {
        return undefined
      },
      async deleteRecord() {},
    },
    effect(execute, label) {
      const dispose = execute()

      effects.push({ label, dispose })

      return dispose
    },
    webServer: {
      register(route) {
        webServerRoutes.push(route)

        return () => {}
      },
    },
    workspaceRegistry: {
      get: () => (options.workspacePath === undefined ? undefined : { defaultEnvironmentId: 'env-1' }),
      environments: {
        mainDirectory: () => {
          if (options.workspacePath === undefined) throw new Error('no workspace environment')

          return options.workspacePath
        },
      },
      archivedSessionIds: [],
    },
    agents: {
      async create() {
        throw new Error('the plugin must not create a root during activation')
      },
      async resume() {
        throw new Error('the plugin must not resume a root during activation')
      },
    },
    subagents: { getProvider: () => undefined },
    attachments: {
      async saveFile() {
        throw new Error('the plugin must not store artifacts during activation')
      },
      readFileStream(ref) {
        const bytes = (options.attachmentBodies ?? new Map()).get(ref.attachmentId)

        return (async function* () {
          if (bytes === undefined) {
            const error = new Error('File attachment object is missing.')

            error.name = 'AttachmentError'
            error.code = 'ATTACHMENT_NOT_FOUND'
            throw error
          }

          yield bytes
        })()
      },
      fileHostPath() {
        throw new Error('the plugin must not resolve attachment host paths')
      },
    },
    subprocess: {},
    sessions: {},
    agentDefaultModel: {
      currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'max' }),
    },
    llm: {
      listProviders: () => [{ id: 'deepseek-account', name: 'DeepSeek Account' }],
      listModels: async () => [
        { provider: 'deepseek-account', id: 'deepseek-flash', name: 'DeepSeek Flash' },
      ],
    },
  }

  const deps = {
    registerRoutes(routeCtx, service) {
      events.push('routes.register')
      routeRegistrations.push({ ctx: routeCtx, service })

      if (options.routeError !== undefined) throw options.routeError

      return () => {
        state.routeDisposeCalls += 1
        events.push('routes.dispose')
      }
    },
  }

  return {
    ctx,
    deps,
    state,
    events,
    logs,
    effects,
    presetDefinitions,
    domainOpens,
    tableNames,
    routeRegistrations,
    webServerRoutes,
  }
}

async function waitFor(predicate, timeoutMs = 1000) {
  const started = Date.now()

  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('condition was not met in time')

    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

test('host entry declares the factory plugin and every required DSH service', () => {
  assert.equal(hostName, 'dsh-agentic-software-factory')
  assert.equal(hostApply.name, 'apply')
  assert.equal(hostApply.constructor.name, 'AsyncFunction')
  assert.deepEqual(hostInject, REQUIRED_SERVICES)
  assert.ok(hostInject.includes('agentDefaultModel'), 'the agent adapter needs the host default route')

  // The empty allow-list restriction lives in the preset scope; the host plugin
  // never injects or touches the tool service itself.
  assert.ok(!hostInject.includes('tools'))
})

test('activation registers the planner, captain, implementer, and reviewer presets', async () => {
  const h = createHarness()
  await applyHostPlugin(h.ctx, h.deps)

  assert.equal(h.presetDefinitions.length, 4)

  const definition = h.presetDefinitions.find(entry => entry.id === PLANNER_PRESET_ID)
  const captain = h.presetDefinitions.find(entry => entry.id === CAPTAIN_PRESET_ID)
  const implementer = h.presetDefinitions.find(entry => entry.id === 'software-factory-implementer')
  const reviewer = h.presetDefinitions.find(entry => entry.id === 'software-factory-reviewer')

  assert.ok(definition)
  assert.ok(captain)
  assert.ok(implementer)
  assert.ok(reviewer)
  assert.equal(definition.id, PLANNER_PRESET_ID)
  assert.equal(definition.id, 'software-factory-planner')
  assert.deepEqual(definition.plugins, [
    { id: 'planner-role', name: 'dsh-agentic-software-factory/planner-role' },
  ])
  assert.equal(definition.plugins[0].name, PLANNER_ROLE_PLUGIN)
  assert.equal(captain.id, 'software-factory-captain')
  assert.deepEqual(captain.plugins, [
    { id: 'captain-role', name: 'dsh-agentic-software-factory/planner-role' },
  ])
  assert.equal(captain.plugins[0].name, PLANNER_ROLE_PLUGIN)

  // Mounted by package export name, never a file URL or a relative path.
  assert.ok(!definition.plugins[0].name.includes('://'))
  assert.ok(!definition.plugins[0].name.startsWith('file:'))
  assert.ok(!definition.plugins[0].name.startsWith('/'))
  assert.ok(!definition.plugins[0].name.startsWith('.'))

  // The declared specifier resolves the installed package export (T2.8/T4.3
  // repeat this against a truly installed bundle).
  const resolved = await import(PLANNER_ROLE_PLUGIN)

  assert.equal(resolved.name, plannerRoleName)
  assert.ok(resolved.inject.includes('tools'))
  assert.ok(!resolved.inject.includes('agents'))

  assert.deepEqual(
    implementer.plugins.map(row => row.name),
    [
      ROLE_BOUNDARY_PLUGIN,
      '@deepseek-ai/dsh-tool-fs',
      '@deepseek-ai/dsh-tool-fs-search',
      '@deepseek-ai/dsh-tool-bash',
    ],
  )
  assert.deepEqual(implementer.plugins[0].config, {
    presetId: 'software-factory-implementer',
    allow: [...IMPLEMENTER_TOOL_ALLOW],
  })
  assert.deepEqual(implementer.plugins[2].config, { sampleOverCapGlobResults: false })

  assert.deepEqual(
    reviewer.plugins.map(row => row.name),
    [ROLE_BOUNDARY_PLUGIN, '@deepseek-ai/dsh-tool-fs', '@deepseek-ai/dsh-tool-fs-search'],
  )
  assert.deepEqual(reviewer.plugins[0].config, {
    presetId: 'software-factory-reviewer',
    allow: [...REVIEWER_TOOL_ALLOW],
  })
  assert.deepEqual(reviewer.plugins[1].config, { write: false, edit: false, applyPatch: false })
  assert.deepEqual(reviewer.plugins[2].config, { sampleOverCapGlobResults: false })
  assert.deepEqual(reviewer.plugins.map(row => row.name).includes('@deepseek-ai/dsh-tool-bash'), false)

  const boundary = await import(ROLE_BOUNDARY_PLUGIN)

  assert.ok(boundary.inject.includes('tools'))
  assert.ok(boundary.inject.includes('agentPresets'))
})

test('activation opens the per-record domain, wires the service, registers routes, and starts recovery', async () => {
  const h = createHarness()
  const host = await applyHostPlugin(h.ctx, h.deps)

  await host.whenIdle()

  assert.equal(h.domainOpens.length, 1)
  assert.equal(h.domainOpens[0], SOFTWARE_FACTORY_DOMAIN_SPEC)
  assert.deepEqual(h.tableNames, [
    SOFTWARE_FACTORY_RUNS_TABLE,
    SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE,
  ])
  assert.equal(h.routeRegistrations.length, 1)
  assert.equal(h.routeRegistrations[0].ctx, h.ctx)
  assert.equal(h.routeRegistrations[0].service, host.service)
  assert.equal(h.effects.length, 1)
  assert.ok(h.effects[0].label.includes('host service'))

  const registered = h.events.indexOf('preset.register')
  const opened = h.events.indexOf('domain.open')
  const routed = h.events.indexOf('routes.register')

  assert.ok(registered >= 0 && registered < opened, 'preset registration precedes the domain open')
  assert.ok(opened < routed, 'the domain opens before the routes are registered')

  // Recovery and the startup `.factory` backfill each kick off without waiting
  // for the host, so both read the runs table.
  assert.equal(h.state.recoveryLoads, 2)

  // The app service is wired through the engine, records, and workspaces ports.
  await assert.rejects(host.service.listRuns('workspace-1'), error => error.code === 'workspace-not-found')
  await assert.rejects(host.service.getRun('workspace-1', 'run-missing'), error => error.code === 'run-not-found')

  assert.equal(h.logs.filter(entry => entry.level === 'error').length, 0)
  assert.ok(h.logs.some(entry => entry.level === 'info' && entry.message.includes('recovery')))
})

test('activation fails and disposes every preset when a registered preset is broken', async () => {
  const h = createHarness({ brokenPresets: ['software-factory-implementer'] })

  await assert.rejects(applyHostPlugin(h.ctx, h.deps), /could not be composed/)

  assert.equal(h.state.presetDisposeCalls, 4)
  assert.equal(h.state.domainCloseCalls, 0)
  assert.ok(h.logs.some(entry => entry.level === 'error' && entry.message.includes('could not be composed')))
})

test('the plugin version is read from the package export, not hardcoded', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

  assert.equal(manifest.exports['./package.json'], './package.json')
  assert.equal(readPluginVersion(), manifest.version)
})

test('startup backfill exports existing terminal runs and whenIdle waits for the export', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'factory-plugin-export-'))

  t.after(() => rm(workspace, { recursive: true, force: true }))

  const brief = artifactFixture('brief.md', `# Brief\n\n${'B'.repeat(400)}\n`)
  const completed = terminalRecord({ runId: 'run-seeded-completed', artifact: brief.ref })
  const cancelled = terminalRecord({ runId: 'run-seeded-cancelled', state: 'cancelled' })

  const h = createHarness({
    workspacePath: workspace,
    seedRecords: [completed, cancelled],
    attachmentBodies: new Map([[brief.ref.attachmentId, brief.bytes]]),
  })

  const host = await applyHostPlugin(h.ctx, h.deps)

  // No extra waiting: whenIdle includes startup backfill and its exports.
  await host.whenIdle()

  const project = parseProjectRecordJson(await readFile(join(workspace, '.factory', 'project.json'), 'utf8'))

  assert.match(project.factoryProjectId, /^prj_[0-9a-f-]{36}$/)

  const manifest = JSON.parse(
    await readFile(join(workspace, '.factory', 'runs', 'run-seeded-completed', 'manifest.json'), 'utf8'),
  )

  assert.equal(manifest.factoryProjectId, project.factoryProjectId)
  assert.equal(manifest.pluginVersion, readPluginVersion())
  assert.equal(manifest.run.id, 'run-seeded-completed')
  assert.equal(manifest.run.state, 'completed')
  assert.equal(manifest.run.revision, completed.revision)
  assert.deepEqual(
    manifest.artifacts.map(entry => [entry.name, entry.path, entry.bytes, entry.sha256]),
    [[brief.ref.name, 'artifacts/brief.md', brief.ref.bytes, brief.ref.sha256]],
  )
  assert.equal(
    await readFile(join(workspace, '.factory', 'runs', 'run-seeded-completed', 'artifacts', 'brief.md'), 'utf8'),
    brief.content,
  )

  const cancelledManifest = JSON.parse(
    await readFile(join(workspace, '.factory', 'runs', 'run-seeded-cancelled', 'manifest.json'), 'utf8'),
  )

  assert.equal(cancelledManifest.run.state, 'cancelled')
  assert.deepEqual(cancelledManifest.artifacts, [])
  assert.equal(h.logs.filter(entry => entry.level === 'error').length, 0)
  assert.equal(h.logs.filter(entry => entry.level === 'warn').length, 0)
})

test('a failed .factory export is logged and does not fail activation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'factory-plugin-export-fail-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  // A regular file as the workspace path makes `.factory` creation fail.
  const notADirectory = join(root, 'workspace-file')

  await writeFile(notADirectory, 'not a directory')

  const cancelled = terminalRecord({ runId: 'run-seeded-cancelled', state: 'cancelled' })
  const h = createHarness({ workspacePath: notADirectory, seedRecords: [cancelled] })
  const host = await applyHostPlugin(h.ctx, h.deps)

  await host.whenIdle()

  assert.equal(h.routeRegistrations.length, 1)
  assert.ok(
    h.logs.some(entry => entry.level === 'warn' && entry.message.includes('Project export diagnostic')),
    'the export failure is logged as a diagnostic',
  )
  assert.equal(h.logs.filter(entry => entry.level === 'error').length, 0)
})

test('a recovery load failure is logged and does not fail activation', async () => {
  const h = createHarness({ loadError: new Error('storage backend offline') })
  const host = await applyHostPlugin(h.ctx, h.deps)

  await host.whenIdle()
  await new Promise(resolve => setTimeout(resolve, 0))

  assert.ok(
    h.logs.some(
      entry => entry.level === 'error' && entry.message.includes('recovery') && entry.message.includes('storage backend offline'),
    ),
  )
  assert.equal(h.domainOpens.length, 1)
  assert.equal(h.routeRegistrations.length, 1)
})

test('the host entry stays inactive while an injected service (including agentDefaultModel) is missing', async () => {
  const h = createHarness()
  const cordis = new Context()

  for (const service of REQUIRED_SERVICES) {
    if (service === 'agentDefaultModel') continue
    cordis.provide(service, h.ctx[service])
  }

  const fiber = cordis.plugin({ name: hostName, inject: hostInject, apply: hostApply })

  await new Promise(resolve => setTimeout(resolve, 20))

  assert.equal(fiber.state, 0, 'the plugin must stay pending without agentDefaultModel')
  assert.equal(h.presetDefinitions.length, 0)
  assert.equal(h.domainOpens.length, 0)
  assert.equal(h.webServerRoutes.length, 0)

  cordis.provide('agentDefaultModel', h.ctx.agentDefaultModel)
  await waitFor(() => fiber.state === 2)

  assert.equal(h.presetDefinitions.length, 4)
  assert.equal(h.domainOpens.length, 1)
  assert.equal(h.webServerRoutes.length, 1)
  assert.equal(h.webServerRoutes[0].kind, 'prefix')
  assert.equal(h.webServerRoutes[0].path, '/software-factory')
  assert.equal(h.webServerRoutes[0].auth, 'required')

  // A later missing service would only be visible through the same pending
  // state; the inject list covers every service the host half reads.
  await fiber.dispose()

  assert.ok(h.events.includes('domain.close'))
  assert.ok(h.events.includes('preset.dispose'))
  assert.ok(h.events.indexOf('domain.close') < h.events.indexOf('preset.dispose'))
})

test('the host entry stays inactive while the sessions service is missing', async () => {
  const h = createHarness()
  const cordis = new Context()

  for (const service of REQUIRED_SERVICES) {
    if (service === 'sessions') continue
    cordis.provide(service, h.ctx[service])
  }

  const fiber = cordis.plugin({ name: hostName, inject: hostInject, apply: hostApply })

  await new Promise(resolve => setTimeout(resolve, 20))

  assert.equal(fiber.state, 0, 'the plugin must stay pending without sessions')
  assert.equal(h.presetDefinitions.length, 0)
  assert.equal(h.domainOpens.length, 0)
  assert.equal(h.webServerRoutes.length, 0)

  cordis.provide('sessions', h.ctx.sessions)
  await waitFor(() => fiber.state === 2)

  assert.equal(h.presetDefinitions.length, 4)
  assert.equal(h.domainOpens.length, 1)
  assert.equal(h.webServerRoutes.length, 1)

  await fiber.dispose()
})

test('planner preset registration failure is fatal and registers nothing else', async () => {
  const presetError = new Error('preset definition was refused')
  const h = createHarness({ presetError })

  await assert.rejects(applyHostPlugin(h.ctx, h.deps), error => error === presetError)

  assert.deepEqual(h.events, ['preset.register'])
  assert.equal(h.domainOpens.length, 0)
  assert.equal(h.routeRegistrations.length, 0)
  assert.equal(h.effects.length, 0)
  assert.equal(h.state.presetDisposeCalls, 0)
  assert.ok(
    h.logs.some(
      entry =>
        entry.level === 'error' && entry.message.includes(PLANNER_PRESET_ID) && entry.message.includes('preset definition was refused'),
    ),
  )
})

test('storage domain open failure is fatal and disposes the preset', async () => {
  const domainError = Object.assign(new Error('stored record is invalid'), { code: 'invalid-record' })
  const h = createHarness({ domainError })

  await assert.rejects(applyHostPlugin(h.ctx, h.deps), error => error === domainError)

  assert.deepEqual(h.events, [
    'preset.register',
    'preset.register',
    'preset.register',
    'preset.register',
    'preset.list',
    'domain.open',
    'preset.dispose',
    'preset.dispose',
    'preset.dispose',
    'preset.dispose',
  ])
  assert.equal(h.state.presetDisposeCalls, 4)
  assert.equal(h.routeRegistrations.length, 0)
  assert.equal(h.effects.length, 0)
  assert.ok(
    h.logs.some(
      entry =>
        entry.level === 'error' &&
        entry.message.includes(SOFTWARE_FACTORY_DOMAIN_SPEC.name) &&
        entry.message.includes('invalid-record'),
    ),
  )
})

test('route registration failure is fatal and tears down the engine, domain, and preset in order', async () => {
  const routeError = new Error('route path is already registered')
  const h = createHarness({ routeError })

  await assert.rejects(applyHostPlugin(h.ctx, h.deps), error => error === routeError)

  const routed = h.events.indexOf('routes.register')
  const closed = h.events.indexOf('domain.close')
  const presetDisposed = h.events.indexOf('preset.dispose')

  assert.ok(routed > h.events.indexOf('domain.open'))
  assert.ok(closed > routed)
  assert.ok(presetDisposed > closed)
  assert.equal(h.state.domainCloseCalls, 1)
  assert.equal(h.state.presetDisposeCalls, 4)
  assert.equal(h.effects.length, 0)
  assert.ok(h.logs.some(entry => entry.level === 'error' && entry.message.includes('route registration failed')))
})

test('unload disposes routes, engine, domain, and preset in that order, exactly once', async () => {
  const h = createHarness()
  const host = await applyHostPlugin(h.ctx, h.deps)

  await host.whenIdle()

  const realDispose = host.engine.dispose.bind(host.engine)

  host.engine.dispose = async () => {
    h.events.push('engine.dispose')
    await realDispose()
  }

  assert.equal(h.effects.length, 1)
  await h.effects[0].dispose()

  const ordered = h.events.filter(event => TEARDOWN_EVENTS.includes(event))

  assert.deepEqual(ordered, TEARDOWN_EVENTS)
  assert.equal(h.state.routeDisposeCalls, 1)
  assert.equal(h.state.domainCloseCalls, 1)
  assert.equal(h.state.presetDisposeCalls, 4)

  // The engine really was disposed: a new run is refused.
  await assert.rejects(
    host.engine.start({
      workspaceId: 'workspace-1',
      workItemId: 'work-item-1',
      prompt: 'Ship it',
      templateId: 'light',
      approvalMode: 'auto',
      sessionMode: 'new',
    }),
    error => error.code === 'engine-disposed',
  )

  // A second unload request reuses the same teardown and does nothing again.
  await h.effects[0].dispose()

  assert.equal(h.state.routeDisposeCalls, 1)
  assert.equal(h.state.domainCloseCalls, 1)
  assert.equal(h.state.presetDisposeCalls, 4)
  assert.equal(h.events.filter(event => event === 'engine.dispose').length, 1)
})

test('a teardown step that fails is logged and the remaining steps still run', async () => {
  const closeError = new Error('domain close failed')
  const h = createHarness({ closeError })

  await applyHostPlugin(h.ctx, h.deps)
  await h.effects[0].dispose()

  assert.equal(h.state.domainCloseCalls, 1)
  assert.equal(h.state.presetDisposeCalls, 4)
  assert.ok(h.events.includes('preset.dispose'), 'the preset is still removed after the domain close fails')
  assert.ok(
    h.logs.some(
      entry => entry.level === 'warn' && entry.message.includes('storage domain') && entry.message.includes('domain close failed'),
    ),
  )
})
