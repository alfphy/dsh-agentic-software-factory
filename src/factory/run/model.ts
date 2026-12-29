export type RunState =
  | 'queued'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled'

/** Stages use the same lifecycle vocabulary as the run that owns them. */
export type StageState = RunState

export type ApprovalMode = 'auto' | 'human'

/** How a run is bound to a DSH session: created fresh, or attached to one that exists. */
export type RunSessionMode = 'new' | 'existing'

/**
 * The session a run is bound to.
 *
 * A `new` run starts without a session id; the engine may later materialize one
 * without changing the mode. An `existing` run always carries a session id.
 */
export interface RunSessionBinding {
  readonly mode: RunSessionMode
  readonly mainSessionId: string | null
}

/** What the caller chooses when starting a run, before the binding is normalized. */
export type RunSessionChoice =
  | { readonly mode: 'new' }
  | { readonly mode: 'existing'; readonly sessionId: string }

export type RunTemplateId = 'full' | 'light' | 'plan'

/** One stage of a built-in workflow template. */
export interface RunTemplateStage {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly output: string
}

export interface RunTemplate {
  readonly id: RunTemplateId
  readonly name: string
  readonly stages: readonly RunTemplateStage[]
}

/** A template stage as frozen into one run; later template edits never reach it. */
export interface RunStage extends RunTemplateStage {
  readonly state: StageState
}

/**
 * One configured attempt to execute a work item.
 *
 * The prompt, template stages, approval mode, and session binding are snapshotted
 * when the run starts. The Work Item is never modified by starting, cancelling, or rerunning.
 */
export interface Run {
  readonly id: string
  readonly number: number
  readonly workItemId: string
  readonly prompt: string
  readonly templateId: string
  readonly approvalMode: ApprovalMode
  readonly session: RunSessionBinding
  readonly stages: readonly RunStage[]
  readonly state: RunState
  readonly activeStageId: string | null
  readonly createdAt: number
}

/** Input to a new run; fields are validated before the run is created. */
export interface RunStartInput {
  readonly workItemId: string
  readonly prompt: string
  readonly templateId: string
  readonly approvalMode: string
  readonly session: RunSessionChoice
}

export type RunConfigField = 'workItemId' | 'prompt' | 'templateId' | 'approvalMode' | 'session'

export class RunValidationError extends RangeError {
  readonly field: RunConfigField

  constructor(field: RunConfigField, message: string) {
    super(message)
    this.name = 'RunValidationError'
    this.field = field
  }
}

/** Raised when a work item already has a queued, running, or awaiting run. */
export class ActiveRunConflictError extends Error {
  readonly workItemId: string
  readonly activeRunId: string

  constructor(workItemId: string, activeRunId: string) {
    super(`Work Item ${workItemId} already has active run ${activeRunId}`)
    this.name = 'ActiveRunConflictError'
    this.workItemId = workItemId
    this.activeRunId = activeRunId
  }
}

/** Raised when the existing session a run wants is already held by an active run. */
export class SessionBusyConflictError extends Error {
  readonly sessionId: string
  readonly blockingRunId: string

  constructor(sessionId: string, blockingRunId: string) {
    super(`Session ${sessionId} is already held by active run ${blockingRunId}`)
    this.name = 'SessionBusyConflictError'
    this.sessionId = sessionId
    this.blockingRunId = blockingRunId
  }
}

export function isRunState(value: string): value is RunState {
  return (
    value === 'queued' ||
    value === 'running' ||
    value === 'awaiting_approval' ||
    value === 'completed' ||
    value === 'failed' ||
    value === 'cancelled'
  )
}

export function isApprovalMode(value: string): value is ApprovalMode {
  return value === 'auto' || value === 'human'
}

function isSessionMode(value: string): value is RunSessionMode {
  return value === 'new' || value === 'existing'
}

/** Active means queued, running, or awaiting approval. */
export function isActiveRunState(state: RunState): boolean {
  return state === 'queued' || state === 'running' || state === 'awaiting_approval'
}

export function isActiveRun(run: Run): boolean {
  return isActiveRunState(run.state)
}

export function activeRunForWorkItem(runs: readonly Run[], workItemId: string): Run | null {
  for (const run of runs) {
    if (run.workItemId === workItemId && isActiveRun(run)) return run
  }

  return null
}

/**
 * The active run holding a session, if any.
 *
 * A materialized `new` run holds its session like an `existing` run; terminal
 * runs hold nothing, so cancelling or completing a run releases the session.
 */
export function activeRunForSession(runs: readonly Run[], sessionId: string): Run | null {
  for (const run of runs) {
    if (run.session.mainSessionId === sessionId && isActiveRun(run)) return run
  }

  return null
}

/** Per-work-item numbering: the next number follows the highest existing one. */
export function nextRunNumber(runs: readonly Run[], workItemId: string): number {
  let highest = 0

  for (const run of runs) {
    if (run.workItemId === workItemId && run.number > highest) highest = run.number
  }

  return highest + 1
}

export function workItemHasRuns(runs: readonly Run[], workItemId: string): boolean {
  return runs.some(run => run.workItemId === workItemId)
}

/** Cancel an active run; terminal runs are returned unchanged. */
export function cancelRun(run: Run): Run {
  if (!isActiveRun(run)) return run

  return {
    ...run,
    state: 'cancelled',
    activeStageId: null,
    stages: run.stages.map<RunStage>(stage =>
      isActiveRunState(stage.state) ? { ...stage, state: 'cancelled' } : stage,
    ),
  }
}

function normalizeStoredStage(stage: RunStage): RunStage | null {
  try {
    const id = stage.id.trim()
    const name = stage.name.trim()
    const description = stage.description.trim()
    const output = stage.output.trim()
    const state = stage.state

    if (id.length === 0 || name.length === 0 || output.length === 0) return null

    if (!isRunState(state)) return null

    return { id, name, description, output, state }
  } catch {
    return null
  }
}

function normalizeStoredSession(session: RunSessionBinding): RunSessionBinding | null {
  try {
    const mode = session.mode

    if (!isSessionMode(mode)) return null

    const current = session.mainSessionId

    if (mode === 'new' && current === null) return { mode, mainSessionId: null }

    if (current === null) return null

    const mainSessionId = current.trim()

    if (mainSessionId.length === 0) return null

    return { mode, mainSessionId }
  } catch {
    return null
  }
}

/** Normalize a stored run, returning null when its snapshot is unusable. */
export function normalizeStoredRun(run: Run): Run | null {
  try {
    const id = run.id.trim()
    const workItemId = run.workItemId.trim()
    const prompt = run.prompt.trim()
    const templateId = run.templateId.trim()
    const number = run.number
    const createdAt = run.createdAt
    const state = run.state
    const approvalMode = run.approvalMode
    let session: RunSessionBinding

    if (run.session === undefined) {
      session = { mode: 'new', mainSessionId: null }
    } else {
      const normalized = normalizeStoredSession(run.session)

      if (normalized === null) return null

      session = normalized
    }

    if (id.length === 0 || workItemId.length === 0 || prompt.length === 0 || templateId.length === 0) return null

    const canonical = /^run-work-item-\d+-(\d+)$/.exec(id)

    if (canonical !== null && Number(canonical[1]) !== number) return null

    if (!Number.isInteger(number) || number < 1) return null

    if (!Number.isFinite(createdAt)) return null

    if (!isRunState(state)) return null

    if (!isApprovalMode(approvalMode)) return null

    if (!Array.isArray(run.stages) || run.stages.length === 0) return null

    const stages: RunStage[] = []
    const stageIds = new Set<string>()

    for (const stage of run.stages) {
      const normalized = normalizeStoredStage(stage)

      if (normalized === null || stageIds.has(normalized.id)) return null

      stageIds.add(normalized.id)
      stages.push(normalized)
    }

    const activeStageId = run.activeStageId === null ? null : run.activeStageId.trim()

    if (activeStageId !== null && !stageIds.has(activeStageId)) return null

    return { id, number, workItemId, prompt, templateId, approvalMode, session, stages, state, activeStageId, createdAt }
  } catch {
    return null
  }
}
