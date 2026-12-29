import { createHash } from 'node:crypto'
import { EngineError, ExecutionEngine } from '../../src/factory/execution/index.ts'
import { PLAN_TEMPLATE, validateTemplate } from '../../src/factory/workflow/index.ts'

export const encoder = new TextEncoder()

export const hashPort = {
  async sha256Hex(data) {
    const bytes = data instanceof Uint8Array ? data : encoder.encode(data)

    return createHash('sha256').update(bytes).digest('hex')
  },
}

export function utf8Bytes(text) {
  return encoder.encode(text).byteLength
}

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

export class FakeClock {
  constructor(start = 1_000_000) {
    this.time = start
    this.timers = []
    this.sequence = 0
  }

  now() {
    return this.time
  }

  setTimeout(run, ms) {
    const timer = { id: (this.sequence += 1), at: this.time + Math.max(0, ms), run, cancelled: false }
    this.timers.push(timer)

    return () => {
      timer.cancelled = true
    }
  }

  advance(ms) {
    const target = this.time + ms

    for (;;) {
      let next = null

      for (const timer of this.timers) {
        if (timer.cancelled) continue

        if (timer.at > target) continue

        if (next === null || timer.at < next.at || (timer.at === next.at && timer.id < next.id)) next = timer
      }

      if (next === null) break
      this.timers = this.timers.filter(timer => timer !== next)
      this.time = next.at
      next.run()
    }

    this.time = target
  }

  pendingTimers() {
    return this.timers.filter(timer => !timer.cancelled).length
  }
}

export class FakeStore {
  constructor(log) {
    this.records = new Map()
    this.createCalls = 0
    this.updateCalls = 0
    this.log = log
    this.beforeUpdate = null
    this.afterUpdate = null
  }

  async loadAll() {
    return [...this.records.values()]
  }

  async create(record) {
    this.createCalls += 1

    if (this.records.has(record.id)) throw new Error(`duplicate run ${record.id}`)
    this.records.set(record.id, record)
    this.log.push(`record.create:${record.id}:${record.revision}`)
  }

  async update(current, next) {
    const stored = this.records.get(current.id)

    if (stored === undefined || stored.revision !== current.revision) throw new Error('stale-revision')

    if (this.beforeUpdate !== null) {
      const verdict = this.beforeUpdate(current, next, this)

      if (verdict === 'conflict') throw new Error('stale-revision')

      if (verdict === 'crash') throw new Error('simulated storage crash')
    }

    this.updateCalls += 1
    this.records.set(next.id, next)
    this.log.push(`record.update:${next.id}:${next.revision}:${next.state}:${next.artifacts.length}`)

    if (this.afterUpdate !== null) this.afterUpdate(current, next, this)
  }
}

export class FakeArtifacts {
  constructor(log) {
    this.log = log
    this.blobs = new Map()
    this.putCalls = []
    this.getCalls = []
    this.corruptPut = 0
    this.tamperNextGet = false
    this.putError = null
  }

  async put({ name, content }) {
    this.putCalls.push(name)

    if (this.putError !== null) {
      const error = this.putError
      this.putError = null
      throw error
    }

    const bytes = encoder.encode(content)
    const sha256 = await hashPort.sha256Hex(bytes)
    const attachmentId = `sha256:${sha256}`
    this.blobs.set(attachmentId, bytes)
    this.log.push(`artifact.put:${name}`)

    if (this.corruptPut > 0) {
      this.corruptPut -= 1

      return { sha256: '0'.repeat(64), bytes: bytes.byteLength, attachmentId }
    }

    return { sha256, bytes: bytes.byteLength, attachmentId }
  }

  async get(ref) {
    this.getCalls.push(ref.name)
    const stored = this.blobs.get(ref.attachmentId)

    if (stored === undefined) throw new Error(`missing blob ${ref.attachmentId}`)
    const copy = stored.slice()

    if (this.tamperNextGet) {
      this.tamperNextGet = false
      copy[0] = copy[0] ^ 0x01
    }

    return copy
  }
}

export class FakeAgent {
  constructor() {
    this.createRootCalls = []
    this.releaseCalls = []
    this.resumeCalls = []
    this.starts = []
    this.activations = []
    this.captainMessages = []
    this.capabilities = { ok: true }
    this.createRootError = null
    this.resumeOverride = null
    this.handler = null
    this.persisted = new Set()
    this.liveRoots = new Set()
    // A strict double refuses a stage whose root is not actually live.
    this.requireLiveRoot = false
    this.activityListeners = new Map()
    this.watchActivityCalls = []
    this.watchActivityUnsubscribes = 0
    this.planSupport = {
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
  }

  async listPlanSupport() {
    return this.planSupport
  }

  async createRoot(input) {
    this.createRootCalls.push(input)

    if (this.createRootError !== null) throw this.createRootError
    this.persisted.add(input.sessionId)
    this.liveRoots.add(input.sessionId)
  }

  async resumeRoot(sessionId) {
    this.resumeCalls.push(sessionId)

    const outcome = this.resumeOverride !== null
      ? this.resumeOverride(sessionId)
      : this.persisted.has(sessionId) ? 'resumed' : 'unavailable'

    if (outcome === 'resumed') this.liveRoots.add(sessionId)

    return outcome
  }

  async releaseRoot(sessionId) {
    this.releaseCalls.push(sessionId)
    this.liveRoots.delete(sessionId)
  }

  wakeCaptain(input) {
    this.captainMessages.push(input)
  }

  checkCapabilities() {
    return this.capabilities
  }

  checkWriteCapabilities() {
    return this.writeCapabilities ?? this.capabilities
  }

  /**
   * Subscribe to simulated child-session activity. A test can opt out of the
   * activity-aware engine path with `setup.agent.watchActivity = undefined`.
   */
  watchActivity(childSessionId, listener) {
    this.watchActivityCalls.push(childSessionId)

    let listeners = this.activityListeners.get(childSessionId)

    if (listeners === undefined) {
      listeners = new Set()
      this.activityListeners.set(childSessionId, listeners)
    }

    listeners.add(listener)
    let active = true

    return () => {
      if (!active) return

      active = false
      this.watchActivityUnsubscribes += 1
      listeners.delete(listener)

      if (listeners.size === 0) this.activityListeners.delete(childSessionId)
    }
  }

  /** Deliver one activity signal to every watcher of the child session. */
  emitActivity(childSessionId) {
    const listeners = this.activityListeners.get(childSessionId)

    if (listeners === undefined) return

    for (const listener of listeners) listener()
  }

  /** Number of live activity subscriptions across all child sessions. */
  activityWatcherCount() {
    let count = 0

    for (const listeners of this.activityListeners.values()) count += listeners.size

    return count
  }

  async startStage(input) {
    this.starts.push(input)

    if (this.requireLiveRoot && !this.liveRoots.has(input.rootSessionId)) {
      throw new Error(`Run root "${input.rootSessionId}" is not live.`)
    }

    const spec = this.handler === null ? {} : this.handler(input)

    if (spec.throwError !== undefined) throw spec.throwError
    let resolveResult
    let rejectResult

    const result = new Promise((resolve, reject) => {
      resolveResult = resolve
      rejectResult = reject
    })

    const activation = {
      childSessionId: `child-${this.starts.length}`,
      result,
      attemptId: input.attemptId,
      stageId: input.stageId,
      input,
      signal: input.signal,
      disposed: 0,
      resolve: value => resolveResult(value),
      reject: error => rejectResult(error),
      dispose: async () => {
        activation.disposed += 1
      },
    }

    this.activations.push(activation)

    if (spec.result !== undefined) activation.resolve(spec.result)

    if (spec.reject !== undefined) activation.reject(spec.reject)

    return activation
  }
}

export class FakeCommands {
  constructor() {
    this.calls = []
    this.handler = null
  }

  async run(input) {
    this.calls.push({ ...input })

    if (this.handler !== null) return this.handler(input)

    return { exitCode: 0, signal: null, timedOut: false, stdout: '', stderr: '', truncated: false }
  }
}

export class FakeWorktree {
  constructor() {
    this.inspectResult = {
      isRepository: true,
      clean: true,
      headCommit: 'base-commit-0',
      repositoryRoot: '/workspace/ws-1',
    }
    this.created = []
    this.snapshotCalls = []
    this.snapshotResult = 'snapshot-commit-0'
    this.snapshotError = null
    this.ensureCalls = []
    this.removed = []
    this.removeOptions = []
    this.published = []
    this.publishResult = null
    this.commits = []
    this.diffs = []
    this.headCalls = []
    this.nextCommit = 0
    this.headCommit = 'base-commit-0'
    this.headError = null
    this.headResult = undefined
    this.noChanges = false
    this.createError = null
    this.commitError = null
    this.diffError = null
    this.diffContent = 'diff --git a/file.txt b/file.txt\n+change\n'
    this.taskCreated = []
    this.mergeCalls = []
    this.mergeResults = []
    this.resetCalls = []
    this.changedFilesResult = ['src/file.txt']
    this.changedFilesError = null
    this.changedFilesHandler = null
    this.taskMergeCommit = 0
    this.diffByRange = null
  }

  async inspect() {
    return this.inspectResult
  }

  async head(binding) {
    this.headCalls.push(binding)

    if (this.headError !== null) throw this.headError

    return this.headResult === undefined ? this.headCommit : this.headResult
  }

  async snapshot(workspacePath) {
    this.snapshotCalls.push(workspacePath)

    if (this.snapshotError !== null) throw this.snapshotError

    return this.snapshotResult
  }

  async create(input) {
    if (this.createError !== null) throw this.createError

    const binding = {
      path: `${input.workspacePath}/.agents/worktrees/${input.runId}`,
      workspaceRoot: `${input.workspacePath}/.agents/worktrees/${input.runId}`,
      branch: `factory/${input.runId}`,
      baseCommit: input.baseCommit,
      repositoryRoot: input.workspacePath,
      targetBranch: 'main',
    }

    this.created.push(binding)

    return binding
  }

  async ensure(binding) {
    this.ensureCalls.push(binding)
  }

  async remove(binding, _workspacePath, options = {}) {
    this.removed.push(binding)
    this.removeOptions.push(options)
  }

  async publish(input) {
    this.published.push(input)

    return (
      this.publishResult ?? {
        status: 'published',
        branch: 'main',
        commitId: input.commitId,
      }
    )
  }

  async commit(input) {
    this.commits.push(input)

    if (this.commitError !== null) throw this.commitError

    if (this.noChanges) return { commitId: null, headCommit: this.headCommit }

    this.nextCommit += 1
    this.headCommit = `commit-${this.nextCommit}`

    return { commitId: this.headCommit, headCommit: this.headCommit }
  }

  async diff(input) {
    this.diffs.push(input)

    if (this.diffError !== null) throw this.diffError

    if (this.diffByRange !== null) return this.diffByRange(input)

    return this.diffContent
  }

  async createTask(input) {
    if (this.createError !== null) throw this.createError

    const slug = String(input.taskId).replace(/[^A-Za-z0-9._-]/g, '-')
    const directory = `${input.runId}-task-${slug}-a${input.attemptNumber}`

    const binding = {
      path: `${input.workspacePath}/.agents/worktrees/${directory}`,
      workspaceRoot: `${input.workspacePath}/.agents/worktrees/${directory}`,
      branch: `factory/${input.runId}-task-${slug}-a${input.attemptNumber}`,
      baseCommit: input.baseCommit,
      repositoryRoot: input.workspacePath,
      targetBranch: null,
    }

    this.taskCreated.push(binding)

    return binding
  }

  async changedFiles(input) {
    if (this.changedFilesError !== null) throw this.changedFilesError

    if (this.changedFilesHandler !== null) return this.changedFilesHandler(input)

    return this.changedFilesResult
  }

  async merge(input) {
    this.mergeCalls.push(input)

    const scripted = this.mergeResults.shift()

    if (scripted !== undefined) {
      if (scripted.status === 'merged' || scripted.status === 'up-to-date') {
        if (scripted.status === 'merged') {
          this.taskMergeCommit += 1
          this.headCommit = `merge-${this.taskMergeCommit}`
        }

        return { ...scripted, commitId: scripted.commitId ?? this.headCommit }
      }

      return scripted
    }

    this.taskMergeCommit += 1
    this.headCommit = `merge-${this.taskMergeCommit}`

    return { status: 'merged', commitId: this.headCommit }
  }

  async reset(input) {
    this.resetCalls.push(input)
    this.headCommit = input.commitId
  }
}

export class FakeConfig {
  constructor(commands) {
    this.result = {
      kind: 'ok',
      commands:
        commands ?? [
          { id: 'tests', argv: ['npm', 'test'], timeoutMs: 60_000, maxOutputBytes: 1024 },
        ],
    }
    this.calls = []
  }

  async readVerificationConfig(workspacePath) {
    this.calls.push(workspacePath)

    return this.result
  }
}

export class FakeWorkspaces {
  constructor(initial = { 'ws-1': '/workspace/ws-1', 'ws-2': '/workspace/ws-2' }) {
    this.workspaces = new Map(Object.entries(initial))
    this.resolveCalls = []
  }

  async resolve(workspaceId) {
    this.resolveCalls.push(workspaceId)
    const path = this.workspaces.get(workspaceId)

    return path === undefined ? null : { path }
  }
}

export class FakeGitHub {
  constructor() {
    this.availabilityCalls = []
    this.deliverCalls = []
    this.availabilityResult = {
      gh: {
        installed: true,
        authenticated: true,
        version: 'gh version 2.60.0',
        account: 'tester',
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
      branches: ['main', 'feature'],
      message: null,
    }
    this.deliverHandler = null
    this.deliverResult = null
  }

  async availability(workspacePath) {
    this.availabilityCalls.push(workspacePath)

    return this.availabilityResult
  }

  async deliver(input) {
    this.deliverCalls.push(input)

    if (this.deliverHandler !== null) return this.deliverHandler(input)

    return (
      this.deliverResult ?? {
        status: 'succeeded',
        message: null,
        pullRequest: {
          number: 3,
          url: 'https://github.com/acme/demo/pull/3',
          state: 'OPEN',
          baseBranch: input.baseBranch,
          headBranch: input.branch,
          updatedAt: 1_000,
        },
      }
    )
  }
}

export function createIds() {
  let run = 0
  let attempt = 0
  let root = 0

  return {
    nextRunId: () => `run-${(run += 1)}`,
    nextAttemptId: () => `attempt-${(attempt += 1)}`,
    nextRootSessionId: () => `root-${(root += 1)}`,
    owner: () => 'owner-1',
  }
}

/** The preserved Plan v2 stage flow under the now-startable Light id. */
export const TEST_TEMPLATE = Object.freeze({
  ...PLAN_TEMPLATE,
  id: 'light',
  name: 'Light Test',
  description: 'A test workflow with the Plan v2 stage flow.',
})

export function createSetup(options = {}) {
  const clock = new FakeClock()
  const log = []
  const store = new FakeStore(log)
  const artifacts = new FakeArtifacts(log)
  const agent = new FakeAgent()
  const commands = new FakeCommands()
  const workspaces = new FakeWorkspaces()
  const worktree = new FakeWorktree()
  const config = new FakeConfig()
  const github = new FakeGitHub()
  const ids = createIds()
  const diagnostics = []

  const ports = {
    clock,
    ids,
    hash: hashPort,
    records: store,
    artifacts,
    agent,
    commands,
    workspaces,
    worktree,
    config,
    github,
  }

  const engine = new ExecutionEngine({
    ports,
    templates: options.templates ?? [TEST_TEMPLATE],
    onDiagnostic: diagnostic => diagnostics.push(diagnostic),
  })

  return {
    engine,
    ports,
    clock,
    store,
    artifacts,
    agent,
    commands,
    workspaces,
    worktree,
    config,
    github,
    ids,
    log,
    diagnostics,
  }
}

export function createRecoveryEngine(setup, options = {}) {
  const diagnostics = []

  const engine = new ExecutionEngine({
    ports: setup.ports,
    templates: options.templates ?? [TEST_TEMPLATE],
    onDiagnostic: diagnostic => diagnostics.push(diagnostic),
  })

  return { engine, diagnostics }
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

export function planBrief() {
  return [
    '# Brief',
    '',
    '## Problem',
    'P'.repeat(120),
    '',
    '## Goals',
    'G'.repeat(120),
    '',
    '## Constraints',
    'C'.repeat(60),
    '',
    '## Success Criteria',
    'S'.repeat(60),
  ].join('\n')
}

export function planRequirements() {
  return [
    '# Requirements',
    '',
    '## Functional Requirements',
    'F'.repeat(130),
    '',
    '## Non-functional Requirements',
    'N'.repeat(90),
    '',
    '## Acceptance Criteria',
    'A'.repeat(100),
    '',
    '## Open Questions',
    'Q'.repeat(40),
  ].join('\n')
}

export function planDesign() {
  return [
    '# Design',
    '',
    '## Context',
    'C'.repeat(80),
    '',
    '## Proposed Design',
    'P'.repeat(200),
    '',
    '## Components and Interfaces',
    'I'.repeat(160),
    '',
    '## Data and State',
    'D'.repeat(80),
    '',
    '## Risks',
    'R'.repeat(90),
    '',
    '## Validation Plan',
    'V'.repeat(110),
  ].join('\n')
}

export const PLAN_OUTPUT = {
  brief: { name: 'brief.md', content: planBrief },
  requirement: { name: 'requirements.md', content: planRequirements },
  design: { name: 'design.md', content: planDesign },
}

export function planAgentHandler(overrides = {}) {
  return input => {
    const stage = PLAN_OUTPUT[input.stageId]
    const content = overrides[input.stageId] !== undefined ? overrides[input.stageId]() : stage.content()

    return {
      result: completedFor(input, [{ name: stage.name, content }], {
        summary: `Completed ${input.stageId}.`,
      }),
    }
  }
}

/**
 * Wrap a v3 stage handler so the planning stages (brief, requirement, design)
 * produce their declared artifacts and every other stage uses `handler`.
 */
export function withPlanningStages(handler) {
  const planning = planAgentHandler()

  return input => (PLAN_OUTPUT[input.stageId] !== undefined ? planning(input) : handler(input))
}

export function completedFor(input, outputs, options = {}) {
  const properties = input.outputSchema.properties

  return {
    stopReason: 'completed',
    structured: {
      runId: properties.runId.const,
      stageId: properties.stageId.const,
      attemptId: properties.attemptId.const,
      producerStatus: 'completed',
      summary: options.summary ?? 'Producer reports completion.',
      outputs,
    },
  }
}

export function completedReviewFor(input, content, decision, options = {}) {
  const properties = input.outputSchema.properties

  return {
    stopReason: 'completed',
    structured: {
      runId: properties.runId.const,
      stageId: properties.stageId.const,
      attemptId: properties.attemptId.const,
      producerStatus: 'completed',
      summary: options.summary ?? `Review decision: ${decision}.`,
      outputs: [{ name: 'review.md', content }],
      decision,
    },
  }
}

export function producerFor(input, producerStatus, reason, outputs = []) {
  const properties = input.outputSchema.properties

  return {
    stopReason: 'completed',
    structured: {
      runId: properties.runId.const,
      stageId: properties.stageId.const,
      attemptId: properties.attemptId.const,
      producerStatus,
      summary: 'Producer stopped early.',
      reason,
      outputs,
    },
  }
}

export function validContent() {
  return ['# Brief', '', 'x'.repeat(120)].join('\n')
}

export function makeStage(id, options = {}) {
  const output = { name: options.outputName ?? `${id}.md`, format: 'markdown', required: true }

  const checks = {
    nonEmpty: true,
    maxBytes: options.maxBytes ?? 65_536,
    minChars: options.minChars ?? 10,
    requiredSections: options.requiredSections ?? [],
  }

  const artifact = { id: `${id}.output`, type: 'artifact', required: true, artifact: output.name, checks }

  return {
    id,
    name: options.name ?? id,
    description: options.description ?? `Stage ${id}`,
    kind: 'agent',
    pattern: 'single',
    role: 'planner',
    inputs: options.inputs ?? [],
    outputs: [output],
    gates: options.gates ?? [artifact],
    onPass: options.onPass === undefined ? null : options.onPass,
    retry: options.retry ?? { maxAttempts: 2, backoffMs: [0] },
    limits: options.limits ?? { maxAttemptMs: 60_000, maxStageMs: 180_000 },
    isolation: { mode: 'readOnly' },
  }
}

export function makeTemplate(stages) {
  const last = stages[stages.length - 1]

  const template = {
    id: 'light',
    version: 2,
    name: 'Test Plan',
    description: 'A test workflow.',
    executable: true,
    entryStageId: stages[0].id,
    completion: { stageId: last.id, artifact: last.outputs[0].name },
    roles: [{ id: 'planner', preset: 'software-factory-planner', instructions: 'Test planner instructions.' }],
    stages,
  }

  validateTemplate(template)

  return template
}

export function singleStageTemplate(options = {}) {
  return makeTemplate([makeStage('brief', options)])
}

export function startRequest(overrides = {}) {
  return {
    workspaceId: 'ws-1',
    workItemId: 'wi-1',
    prompt: 'Plan the work.',
    templateId: 'light',
    approvalMode: 'auto',
    sessionMode: 'new',
    ...overrides,
  }
}

export function completedBriefHandler(content = validContent()) {
  return input => ({ result: completedFor(input, [{ name: 'brief.md', content }]) })
}

export async function flushMicrotasks() {
  await new Promise(resolve => setImmediate(resolve))
}

export async function waitFor(predicate, label = 'condition') {
  for (let index = 0; index < 1000; index++) {
    if (await predicate()) return
    await new Promise(resolve => setImmediate(resolve))
  }

  throw new Error(`Timed out waiting for ${label}`)
}

export function isEngineError(code) {
  return error => error instanceof EngineError && error.code === code
}
