import type { ExecutableWorkflowTemplate, StageSpec, VerificationCommand } from '../workflow/contracts.ts'
import type {
  PlanDecision,
  PlanDecisionOutcome,
  PlanSpecArtifact,
  TaskGraph,
  TaskId,
} from '../workflow/plan.ts'
import {
  MAX_PLAN_REVISIONS,
  readyTaskIds,
  taskLimits,
} from '../workflow/plan.ts'
import type {
  AcceptedResult,
  ArtifactRef,
  AttemptFailure,
  AttemptFailureCode,
  GateResult,
  GitHubDeliveryStatus,
  GitHubPullRequestRef,
  JournalEvent,
  JournalEventBody,
  JournalEventEnvelope,
  PlanState,
  ProducerStatus,
  RunBlockCode,
  RunDelivery,
  RunGitHub,
  RunRecord,
  StageAttempt,
  TaskAttempt,
  TaskRecord,
  WorktreeBinding,
} from './records.ts'
import { MAX_FEEDBACK_CHARS, isActiveArtifact, isActiveRunState } from './records.ts'

/**
 * Pure run transitions (section 4.5 of the plan).
 *
 * Every function takes a `RunRecord` and returns the next record or a typed
 * `TransitionError`; none performs IO or mutates its input. The engine alone
 * calls these and persists the returned record with the expected revision.
 *
 * Attempt-targeted result transitions (`recordAttemptPass`,
 * `recordAttemptFailure`) return the record unchanged when `attemptId` is not
 * the active attempt: a stale or duplicate result can never change the record.
 * `interruptRunningAttempt` returns the record unchanged when there is no
 * running active attempt, and `cancelRun` returns terminal records unchanged.
 */

export type TransitionErrorCode =
  | 'illegal-state'
  | 'not-before'
  | 'stale-fencing-token'
  | 'invalid-attempt-id'
  | 'duplicate-attempt-id'
  | 'missing-stage'
  | 'missing-attempt'
  | 'invalid-input'
  | 'invalid-result'
  | 'gate-missing'
  | 'gate-duplicate'
  | 'gate-unknown'
  | 'gate-type-mismatch'
  | 'gate-failed'
  | 'artifact-missing'
  | 'artifact-duplicate'
  | 'artifact-unknown'
  | 'artifact-invalid'
  | 'completion-invalid'
  | 'completion-artifact-missing'
  | 'successor-missing'
  | 'input-missing'
  | 'invalid-failure'
  | 'stale-evidence'
  | 'invalid-repair'
  | 'stale-plan'
  | 'invalid-plan'
  | 'task-not-ready'
  | 'missing-task'
  | 'missing-task-attempt'

/** Returned (not thrown) by a transition that refuses to produce a new record. */
export class TransitionError extends Error {
  readonly code: TransitionErrorCode

  constructor(code: TransitionErrorCode, message: string) {
    super(message)
    this.name = 'TransitionError'
    this.code = code
  }
}

export type TransitionResult = RunRecord | TransitionError

export function isTransitionError(result: TransitionResult): result is TransitionError {
  return result instanceof TransitionError
}

export interface NewRunInput {
  readonly workspaceId: string
  readonly workspacePath: string
  readonly number: number
  readonly workItemId: string
  readonly prompt: string
}

export interface NewRunIds {
  readonly runId: string
  readonly owner: string
}

/** v3 additions frozen into the first revision of a run record. */
export interface NewRunExtras {
  readonly worktree?: WorktreeBinding | null
  readonly verification?: readonly VerificationCommand[] | null
  /** v3: skip repo hooks for host-driven commits/merges (project opt-in). */
  readonly skipHooks?: boolean
  /** v3+: workflow-role model selections chosen at start. */
  readonly agentModels?: Readonly<Record<string, string>> | undefined
  /** v3+: delivery mode and legacy optional GitHub issue snapshot. */
  readonly delivery?: RunDelivery | undefined
  readonly github?: RunGitHub | undefined
  /** v4: 'human' opens the plan approval gate; defaults to automatic. */
  readonly approvalMode?: 'auto' | 'human'
}

export interface BeginExecutionInput {
  readonly rootSessionId: string
  readonly attemptId: string
  readonly fencingToken: number
  readonly now: number
}

export interface PromoteAttemptInput {
  readonly attemptId: string
  readonly now: number
}

/** The producer-side part of a validated result; only `completed` reaches a pass. */
export interface AttemptPassResult {
  readonly producerStatus: ProducerStatus
  readonly summary: string
}

export interface RecordAttemptPassInput {
  readonly attemptId: string
  readonly result: AttemptPassResult
  readonly artifacts: readonly ArtifactRef[]
  readonly gateResults: readonly GateResult[]
  readonly now: number
  readonly nextAttemptId: string
  readonly fencingToken: number
  /** Implementation commit produced or verified by this attempt (v3). */
  readonly commitId?: string | null
  /** v4 plan stage: the validated graph, role models, hash, and spec artifacts. */
  readonly plan?: PlanSubmissionInput | undefined
}

/** What the engine submits when a plan stage passes. */
export interface PlanSubmissionInput {
  readonly graph: TaskGraph
  readonly roleModels: Readonly<Record<string, string>>
  readonly planHash: string
  readonly spec: readonly PlanSpecArtifact[]
  /** Open human approval request id; required in Human mode. */
  readonly requestId: string | null
}

export interface RecordPlanDecisionInput {
  readonly requestId: string
  readonly planRevision: number
  readonly planHash: string
  readonly outcome: PlanDecisionOutcome
  readonly message?: string | null | undefined
  readonly now: number
  readonly nextAttemptId: string
  readonly fencingToken: number
}

export interface UpdatePlanRoleModelsInput {
  readonly requestId: string
  readonly planRevision: number
  readonly planHash: string
  readonly roleModels: Readonly<Record<string, string>>
  readonly nextPlanHash: string
  readonly now: number
}

export interface ReserveTaskAttemptInput {
  readonly taskId: TaskId
  readonly attemptId: string
  readonly now: number
  readonly fencingToken: number
}

export interface StartTaskAttemptInput {
  readonly attemptId: string
  readonly worktree: WorktreeBinding
  readonly branch: string
  readonly childSessionId?: string | null
  readonly now: number
}

export interface AttachTaskChildInput {
  readonly attemptId: string
  readonly childSessionId: string
  readonly now: number
}

export interface PassTaskAttemptInput {
  readonly attemptId: string
  readonly summary: string
  readonly commitId: string
  readonly gateResults: readonly GateResult[]
  readonly usage?: {
    readonly inputTokens: number
    readonly outputTokens: number
    readonly totalTokens: number | null
  } | null | undefined
  readonly now: number
}

export interface FailTaskAttemptInput {
  readonly attemptId: string
  readonly failure: AttemptFailure
  readonly usage?: {
    readonly inputTokens: number
    readonly outputTokens: number
    readonly totalTokens: number | null
  } | null | undefined
  readonly now: number
}

export interface StartTaskMergeInput {
  readonly taskId: TaskId
  readonly now: number
}

export interface CompleteTaskMergeInput {
  readonly taskId: TaskId
  readonly mergedCommitId: string
  readonly now: number
}

export interface FailTaskMergeInput {
  readonly taskId: TaskId
  readonly code: 'gate-failed' | 'merge-failed'
  readonly message: string
  readonly now: number
}

export interface InterruptTaskAttemptsInput {
  readonly now: number
}

export interface RecordRunDeliveryInput {
  readonly status: GitHubDeliveryStatus
  readonly message?: string | null
  readonly pullRequest?: GitHubPullRequestRef | null
  readonly now: number
}

/**
 * Record a GitHub delivery outcome on a completed run. Delivery failures are
 * never code-run failures; the run stays completed and only its delivery state
 * (and optional pull request) changes. A retry is another call of this
 * transition with the same completed record.
 */
export function recordRunDelivery(
  record: RunRecord,
  input: RecordRunDeliveryInput,
): TransitionResult {
  if (record.state !== 'completed') {
    return new TransitionError(
      'illegal-state',
      `recordRunDelivery requires a completed run, found "${record.state}".`,
    )
  }

  const message =
    input.message === undefined || input.message === null
      ? null
      : truncateFeedback(input.message, 'gate-failed')

  const delivery = { status: input.status, message, at: input.now }

  const githubBase: RunGitHub = { ...record.github, delivery }

  const github: RunGitHub =
    input.pullRequest === undefined ? githubBase : { ...githubBase, pullRequest: input.pullRequest }

  return {
    ...record,
    revision: record.revision + 1,
    github,
    events: appendEvents(record, input.now, [
      { type: 'run.delivery', status: input.status, message },
    ]),
  }
}

export interface RecordAttemptNeedsRevisionInput {
  readonly attemptId: string
  readonly result: AttemptPassResult
  readonly artifacts: readonly ArtifactRef[]
  readonly gateResults: readonly GateResult[]
  /** Bounded review findings forwarded to the repair target. */
  readonly feedback: string
  readonly now: number
  readonly nextAttemptId: string
  readonly fencingToken: number
  readonly commitId?: string | null
}

export interface RecordAttemptFailureInput {
  readonly attemptId: string
  readonly failure: AttemptFailure
  readonly now: number
  readonly nextAttemptId: string
  readonly fencingToken: number
  /**
   * Newest child-session activity observed by the engine when it is ahead of
   * the persisted `stageActivityAt` (for example inside the persistence
   * throttle). It anchors the stage idle budget for this failure.
   */
  readonly stageActivityAt?: number | null
}

export interface RecordAttemptActivityInput {
  readonly attemptId: string
  readonly now: number
}

export interface InterruptRunningAttemptInput {
  readonly now: number
  readonly nextAttemptId: string
  readonly fencingToken: number
}

export interface BlockRunInput {
  readonly code: RunBlockCode
  readonly message: string
  readonly now: number
}

export interface CancelRunInput {
  readonly now: number
}

export interface TakeLeaseInput {
  readonly owner: string
}

export type NextScheduledAction =
  | { readonly type: 'start-run' }
  | { readonly type: 'promote-attempt'; readonly attemptId: string }
  | { readonly type: 'wait-until'; readonly at: number }
  | { readonly type: 'none' }

interface FailurePolicyInput {
  readonly now: number
  readonly nextAttemptId: string
  readonly fencingToken: number
  readonly stageActivityAt?: number | null
}

type FailureKind = 'block-run' | 'repair' | 'transient' | 'invalid'

function nextEvent<Body extends JournalEventBody>(
  events: readonly JournalEvent[],
  runId: string,
  at: number,
  body: Body,
): Body & JournalEventEnvelope {
  return { ...body, seq: events.length + 1, at, runId }
}

function appendEvents(
  record: RunRecord,
  at: number,
  bodies: readonly JournalEventBody[],
): readonly JournalEvent[] {
  const events: JournalEvent[] = [...record.events]

  for (const body of bodies) {
    events.push(nextEvent(events, record.id, at, body))
  }

  return events
}

function stageById(record: RunRecord, stageId: string): StageSpec | null {
  return record.stages.find(stage => stage.id === stageId) ?? null
}

function attemptById(record: RunRecord, attemptId: string | null): StageAttempt | null {
  if (attemptId === null) return null

  return record.attempts.find(attempt => attempt.id === attemptId) ?? null
}

function replaceAttempt(attempts: readonly StageAttempt[], updated: StageAttempt): readonly StageAttempt[] {
  return attempts.map(attempt => (attempt.id === updated.id ? updated : attempt))
}

function stageStartedAt(record: RunRecord, stageId: string): number | null {
  for (const attempt of record.attempts) {
    if (attempt.stageId === stageId && attempt.startedAt !== null) return attempt.startedAt
  }

  return null
}

function truncateFeedback(message: string, code: AttemptFailureCode): string {
  const text = message.length > 0 ? message : code
  const chars = [...text]

  if (chars.length <= MAX_FEEDBACK_CHARS) return text

  return chars.slice(0, MAX_FEEDBACK_CHARS).join('')
}

function checkNewAttemptId(record: RunRecord, attemptId: string): TransitionError | null {
  if (attemptId.length === 0) {
    return new TransitionError('invalid-attempt-id', 'A new attempt needs a non-empty id.')
  }

  if (record.attempts.some(attempt => attempt.id === attemptId)) {
    return new TransitionError('duplicate-attempt-id', `Attempt id "${attemptId}" is already used in this run.`)
  }

  return null
}

function checkFencingToken(record: RunRecord, fencingToken: number): TransitionError | null {
  if (!Number.isInteger(fencingToken) || fencingToken < record.nextFencingToken) {
    return new TransitionError(
      'stale-fencing-token',
      `Fencing token ${String(fencingToken)} is not ahead of the record's next token ${record.nextFencingToken}.`,
    )
  }

  return null
}

function resolveInputs(
  stage: StageSpec,
  artifacts: readonly ArtifactRef[],
): readonly ArtifactRef[] | TransitionError {
  const refs: ArtifactRef[] = []

  for (const name of stage.inputs) {
    const ref = artifacts.find(artifact => artifact.name === name && isActiveArtifact(artifact))

    if (ref === undefined) {
      return new TransitionError(
        'input-missing',
        `Stage "${stage.id}" input "${name}" has no current accepted artifact.`,
      )
    }

    refs.push(ref)
  }

  return refs
}

/**
 * Supersede every still-current artifact produced at or after the repair
 * target's stage so none can satisfy a later round. Artifacts from earlier
 * stages (the planning documents) are the specification and stay current.
 */
function supersedeArtifactsFromStage(record: RunRecord, targetStageId: string): readonly ArtifactRef[] {
  const targetIndex = record.stages.findIndex(stage => stage.id === targetStageId)

  return record.artifacts.map(artifact => {
    if (artifact.superseded === true) return artifact

    const artifactIndex = record.stages.findIndex(stage => stage.id === artifact.stageId)

    if (artifactIndex !== -1 && artifactIndex < targetIndex) return artifact

    return { ...artifact, superseded: true }
  })
}

/**
 * v3 stage wall clock: every attempt records the start of its stage cycle. A
 * repair re-entry starts a fresh cycle; a retry inherits the failed attempt's
 * cycle. v2 records keep the original first-start semantics.
 */
function attemptCycleStartedAt(record: RunRecord, attempt: StageAttempt, now: number): number {
  if (record.templateVersion < 3) return stageStartedAt(record, attempt.stageId) ?? now

  return attempt.stageCycleStartedAt ?? attempt.startedAt ?? now
}

function withCycleStart(
  record: RunRecord,
  attempt: StageAttempt,
  cycleStartedAt: number,
): StageAttempt {
  if (record.templateVersion < 3) return attempt

  return { ...attempt, stageCycleStartedAt: cycleStartedAt }
}

/** The later of the persisted and newly observed activity anchors. */
function laterStageActivity(
  persisted: number | null | undefined,
  observed: number | null | undefined,
): number | null | undefined {
  if (observed === null || observed === undefined) return persisted

  if (persisted === null || persisted === undefined) return observed

  return Math.max(persisted, observed)
}

/** True when the stage captures a git diff (the implement stage). */
function capturesGitDiff(stage: StageSpec | undefined): boolean {
  return stage?.captures?.some(capture => capture.kind === 'git-diff') ?? false
}

/**
 * v3 evidence binding: the attempt may only pass while every accepted input is
 * still current and tied to the implementation commit the run last produced.
 */
function checkEvidenceBinding(
  record: RunRecord,
  stage: StageSpec,
  attempt: StageAttempt,
): TransitionError | null {
  if (record.templateVersion < 3) return null

  if (attempt.inputRefs.length === 0) return null

  for (const input of attempt.inputRefs) {
    // An identical artifact can be re-accepted in a later round with the same
    // content id; only a still-current copy of that id satisfies the input.
    const current = record.artifacts.find(
      artifact => artifact.id === input.id && isActiveArtifact(artifact),
    )

    if (current === undefined) {
      return new TransitionError(
        'stale-evidence',
        `Stage "${stage.id}" input "${input.name}" was superseded by a later repair round.`,
      )
    }

    if (input.commitId !== undefined && record.headCommit != null && input.commitId !== record.headCommit) {
      return new TransitionError(
        'stale-evidence',
        `Stage "${stage.id}" input "${input.name}" was checked for commit ${input.commitId}, but the current implementation commit is ${record.headCommit}.`,
      )
    }
  }

  return null
}

function classifyFailure(code: AttemptFailureCode): FailureKind {
  switch (code) {
    case 'producer-needs-input':
    case 'producer-blocked':
      return 'block-run'

    case 'invalid-result':
    case 'gate-failed':
    case 'producer-failed':
      return 'repair'

    case 'execution-failed':
    case 'execution-timeout':
    case 'interrupted':
      return 'transient'

    case 'needs-revision':
    case 'cancelled':
      return 'invalid'
  }
}

/**
 * Create a queued run record: revision 1, no attempts, `run.created`, lease
 * `{ owner, epoch: 1 }`, and the template's stages/roles/completion copied in.
 */
export function newRunRecord(
  input: NewRunInput,
  template: ExecutableWorkflowTemplate,
  ids: NewRunIds,
  now: number,
  extras: NewRunExtras = {},
): RunRecord {
  const created = nextEvent([], ids.runId, now, { type: 'run.created' })
  const v3 = template.version >= 3

  const record: RunRecord = {
    workspaceId: input.workspaceId,
    workspacePath: input.workspacePath,
    id: ids.runId,
    number: input.number,
    workItemId: input.workItemId,
    prompt: input.prompt,
    templateId: template.id,
    templateVersion: template.version,
    approvalMode: extras.approvalMode ?? 'auto',
    session: { mode: 'new', mainSessionId: null },
    stages: template.stages,
    roles: template.roles,
    completion: template.completion,
    createdAt: now,
    state: 'queued',
    revision: 1,
    startedAt: null,
    finishedAt: null,
    activeStageId: null,
    activeAttemptId: null,
    attempts: [],
    artifacts: [],
    events: [created],
    blocked: null,
    lease: { owner: ids.owner, epoch: 1 },
    nextFencingToken: 1,
  }

  if (!v3) return record

  const base: RunRecord = {
    ...record,
    worktree: extras.worktree ?? null,
    headCommit: null,
    verification: extras.verification ?? null,
    repairRounds: 0,
  }

  let extended: RunRecord = extras.skipHooks === true ? { ...base, skipHooks: true } : base

  if (extras.delivery !== undefined) extended = { ...extended, delivery: extras.delivery }

  if (extras.github !== undefined) extended = { ...extended, github: extras.github }

  if (extras.agentModels !== undefined) extended = { ...extended, agentModels: extras.agentModels }

  if (template.version !== 4) return extended

  return { ...extended, plan: null, tasks: [], taskAttempts: [] }
}

/** queued → running: set the root session, activate the first stage, queue attempt 1. */
export function beginExecution(record: RunRecord, input: BeginExecutionInput): TransitionResult {
  if (record.state !== 'queued') {
    return new TransitionError(
      'illegal-state',
      `beginExecution requires a queued run, found "${record.state}".`,
    )
  }

  if (record.activeStageId !== null || record.activeAttemptId !== null) {
    return new TransitionError('illegal-state', 'A queued run must not have an active stage or attempt.')
  }

  if (input.rootSessionId.length === 0) {
    return new TransitionError('invalid-input', 'beginExecution needs a root session id.')
  }

  const stage = record.stages[0]

  if (stage === undefined) {
    return new TransitionError('missing-stage', 'The run has no stages.')
  }

  const idError = checkNewAttemptId(record, input.attemptId)

  if (idError !== null) return idError

  const tokenError = checkFencingToken(record, input.fencingToken)

  if (tokenError !== null) return tokenError

  const queued: StageAttempt = {
    id: input.attemptId,
    stageId: stage.id,
    number: 1,
    fencingToken: input.fencingToken,
    state: 'queued',
    inputRefs: [],
    feedback: null,
    notBefore: input.now,
    createdAt: input.now,
    startedAt: null,
    deadlineAt: null,
    finishedAt: null,
    result: null,
    gateResults: [],
    failure: null,
  }

  const attempt = withCycleStart(record, queued, input.now)

  return {
    ...record,
    session: { mode: 'new', mainSessionId: input.rootSessionId },
    state: 'running',
    revision: record.revision + 1,
    startedAt: input.now,
    activeStageId: stage.id,
    activeAttemptId: input.attemptId,
    attempts: [...record.attempts, attempt],
    events: appendEvents(record, input.now, [
      {
        type: 'run.started',
        rootSessionId: input.rootSessionId,
        stageId: stage.id,
        attemptId: input.attemptId,
      },
      { type: 'attempt.queued', stageId: stage.id, attemptId: input.attemptId },
    ]),
    nextFencingToken: input.fencingToken + 1,
  }
}

/** queued → running for the active attempt; sets `deadlineAt` from both limits. */
export function promoteAttempt(record: RunRecord, input: PromoteAttemptInput): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError(
      'illegal-state',
      `promoteAttempt requires a running run, found "${record.state}".`,
    )
  }

  if (record.activeAttemptId !== input.attemptId) {
    return new TransitionError(
      'illegal-state',
      `Attempt "${input.attemptId}" is not the active attempt of run "${record.id}".`,
    )
  }

  const attempt = attemptById(record, input.attemptId)

  if (attempt === null) {
    return new TransitionError('missing-attempt', `Attempt "${input.attemptId}" does not exist.`)
  }

  if (attempt.state !== 'queued') {
    return new TransitionError(
      'illegal-state',
      `Attempt "${attempt.id}" is ${attempt.state}, not queued.`,
    )
  }

  if (input.now < attempt.notBefore) {
    return new TransitionError(
      'not-before',
      `Attempt "${attempt.id}" cannot run before ${attempt.notBefore} (now is ${input.now}).`,
    )
  }

  const stage = stageById(record, attempt.stageId)

  if (stage === null) {
    return new TransitionError('missing-stage', `Stage "${attempt.stageId}" does not exist.`)
  }

  const stageStart = attempt.stageActivityAt ?? attemptCycleStartedAt(record, attempt, input.now)

  const deadlineAt = Math.min(
    input.now + stage.limits.maxAttemptMs,
    stageStart + stage.limits.maxStageMs,
  )

  const updated: StageAttempt = {
    ...attempt,
    state: 'running',
    startedAt: input.now,
    deadlineAt,
  }

  return {
    ...record,
    revision: record.revision + 1,
    attempts: replaceAttempt(record.attempts, updated),
    events: appendEvents(record, input.now, [
      { type: 'attempt.started', stageId: attempt.stageId, attemptId: attempt.id },
    ]),
  }
}

/**
 * Record observable child-session activity for the active running attempt.
 * Activity extends the attempt deadline and anchors the stage inactivity
 * budget. It is not a stage outcome: no journal event is appended, and late
 * activity for a settled or superseded attempt returns the record unchanged.
 */
export function recordAttemptActivity(
  record: RunRecord,
  input: RecordAttemptActivityInput,
): TransitionResult {
  if (record.state !== 'running' || record.activeAttemptId !== input.attemptId) return record

  const attempt = attemptById(record, input.attemptId)

  if (attempt === null || attempt.state !== 'running') return record

  const stage = stageById(record, attempt.stageId)

  if (stage === null) return record

  const updated: StageAttempt = {
    ...attempt,
    stageActivityAt: input.now,
    deadlineAt: input.now + stage.limits.maxAttemptMs,
  }

  return {
    ...record,
    revision: record.revision + 1,
    attempts: replaceAttempt(record.attempts, updated),
  }
}

function checkGateResults(stage: StageSpec, gateResults: readonly GateResult[]): TransitionError | null {
  const declared = new Map(stage.gates.map(gate => [gate.id, gate]))
  const seen = new Set<string>()

  for (const result of gateResults) {
    const gate = declared.get(result.gateId)

    if (gate === undefined) {
      return new TransitionError(
        'gate-unknown',
        `Gate result "${result.gateId}" does not belong to stage "${stage.id}".`,
      )
    }

    if (seen.has(result.gateId)) {
      return new TransitionError('gate-duplicate', `Gate "${result.gateId}" was evaluated more than once.`)
    }

    seen.add(result.gateId)

    if (result.type !== gate.type) {
      return new TransitionError(
        'gate-type-mismatch',
        `Gate "${result.gateId}" is a ${gate.type} gate but its result is typed ${result.type}.`,
      )
    }
  }

  for (const gate of stage.gates) {
    if (gate.required !== true) continue

    const result = gateResults.find(candidate => candidate.gateId === gate.id)

    if (result === undefined) {
      return new TransitionError('gate-missing', `Required gate "${gate.id}" has no result.`)
    }

    if (result.status !== 'pass') {
      const reasons = result.reasons.length > 0 ? result.reasons.join('; ') : 'no reason given'

      return new TransitionError('gate-failed', `Required gate "${gate.id}" did not pass: ${reasons}.`)
    }
  }

  return null
}

function checkPassArtifacts(
  stage: StageSpec,
  attempt: StageAttempt,
  artifacts: readonly ArtifactRef[],
): TransitionError | null {
  const declared = new Map<string, { readonly format: ArtifactRef['format'] }>()

  for (const output of stage.outputs) declared.set(output.name, { format: output.format })

  for (const capture of stage.captures ?? []) declared.set(capture.name, { format: capture.format })

  const seen = new Set<string>()

  for (const artifact of artifacts) {
    const output = declared.get(artifact.name)

    if (output === undefined) {
      return new TransitionError(
        'artifact-unknown',
        `Artifact "${artifact.name}" is not a declared output of stage "${stage.id}".`,
      )
    }

    if (seen.has(artifact.name)) {
      return new TransitionError('artifact-duplicate', `Output "${artifact.name}" was accepted more than once.`)
    }

    seen.add(artifact.name)

    if (artifact.stageId !== stage.id || artifact.attemptId !== attempt.id) {
      return new TransitionError(
        'artifact-invalid',
        `Artifact "${artifact.name}" belongs to stage "${artifact.stageId}" attempt "${artifact.attemptId}", not this attempt.`,
      )
    }

    if (artifact.format !== output.format) {
      return new TransitionError(
        'artifact-invalid',
        `Artifact "${artifact.name}" has format "${artifact.format}", expected "${output.format}".`,
      )
    }

    if (artifact.superseded === true) {
      return new TransitionError(
        'artifact-invalid',
        `Artifact "${artifact.name}" is already superseded.`,
      )
    }

    const capture = (stage.captures ?? []).find(candidate => candidate.name === artifact.name)

    if (capture !== undefined) {
      if (artifact.bytes <= 0) {
        return new TransitionError(
          'artifact-invalid',
          `Captured artifact "${artifact.name}" must not be empty.`,
        )
      }

      if (artifact.bytes > capture.maxBytes) {
        return new TransitionError(
          'artifact-invalid',
          `Captured artifact "${artifact.name}" is ${artifact.bytes} bytes; the limit is ${capture.maxBytes}.`,
        )
      }
    }
  }

  for (const output of stage.outputs) {
    if (!seen.has(output.name)) {
      return new TransitionError(
        'artifact-missing',
        `Declared output "${output.name}" of stage "${stage.id}" has no accepted artifact.`,
      )
    }
  }

  for (const capture of stage.captures ?? []) {
    if (!seen.has(capture.name)) {
      return new TransitionError(
        'artifact-missing',
        `Captured artifact "${capture.name}" of stage "${stage.id}" has no accepted artifact.`,
      )
    }
  }

  return null
}

/**
 * Record a passing attempt. Refuses unless the attempt is the active running
 * attempt, every required gate has exactly one passing result, and exactly the
 * declared outputs were accepted. Then queues the successor attempt or, at the
 * final stage, verifies the completion artifact and completes the run.
 */
export function recordAttemptPass(
  record: RunRecord,
  input: RecordAttemptPassInput,
): TransitionResult {
  if (record.activeAttemptId !== input.attemptId) return record

  if (record.state !== 'running') {
    return new TransitionError(
      'illegal-state',
      `recordAttemptPass requires a running run, found "${record.state}".`,
    )
  }

  const attempt = attemptById(record, input.attemptId)

  if (attempt === null) {
    return new TransitionError('missing-attempt', `Attempt "${input.attemptId}" does not exist.`)
  }

  if (attempt.state !== 'running') {
    return new TransitionError(
      'illegal-state',
      `Attempt "${attempt.id}" is ${attempt.state}; only a running attempt can pass.`,
    )
  }

  if (input.result.producerStatus !== 'completed') {
    return new TransitionError(
      'invalid-result',
      `recordAttemptPass requires producerStatus "completed", found "${String(input.result.producerStatus)}".`,
    )
  }

  const stage = stageById(record, attempt.stageId)

  if (stage === null) {
    return new TransitionError('missing-stage', `Stage "${attempt.stageId}" does not exist.`)
  }

  const gateError = checkGateResults(stage, input.gateResults)

  if (gateError !== null) return gateError

  const artifactError = checkPassArtifacts(stage, attempt, input.artifacts)

  if (artifactError !== null) return artifactError

  const evidenceError = checkEvidenceBinding(record, stage, attempt)

  if (evidenceError !== null) return evidenceError

  const v3 = record.templateVersion >= 3

  const nextHeadCommit =
    v3 && capturesGitDiff(stage) && input.commitId != null ? input.commitId : record.headCommit

  const acceptedResult: AcceptedResult = {
    attemptId: attempt.id,
    producerStatus: 'completed',
    summary: input.result.summary,
    outputs: input.artifacts,
    acceptedAt: input.now,
  }

  const passedBase: StageAttempt = {
    ...attempt,
    state: 'passed',
    finishedAt: input.now,
    result: acceptedResult,
    gateResults: input.gateResults,
    failure: null,
  }

  const passedAttempt: StageAttempt = v3
    ? { ...passedBase, commitId: input.commitId ?? record.headCommit ?? null }
    : passedBase

  const attempts = replaceAttempt(record.attempts, passedAttempt)
  const artifacts = [...record.artifacts, ...input.artifacts]

  const gateEvents: JournalEventBody[] = input.gateResults.map(result => ({
    type: 'gate.evaluated',
    stageId: stage.id,
    attemptId: attempt.id,
    gateId: result.gateId,
    status: result.status,
  }))

  const artifactEvents: JournalEventBody[] = input.artifacts.map(artifact => ({
    type: 'artifact.accepted',
    stageId: stage.id,
    attemptId: attempt.id,
    artifactId: artifact.id,
    name: artifact.name,
    sha256: artifact.sha256,
    bytes: artifact.bytes,
  }))

  const passedEvents: JournalEventBody[] = [
    ...gateEvents,
    ...artifactEvents,
    { type: 'attempt.passed', stageId: stage.id, attemptId: attempt.id },
  ]

  const planStage = stage.plan !== null && stage.plan !== undefined && stage.plan.producesGraph === true
  let planState: PlanState | null = null
  const planEvents: JournalEventBody[] = []

  if (planStage) {
    if (input.plan === undefined) {
      return new TransitionError('invalid-plan', `Plan stage "${stage.id}" passed without a plan graph.`)
    }

    if (stage.onPass === null || stageById(record, stage.onPass) === null) {
      return new TransitionError(
        'invalid-plan',
        `Plan stage "${stage.id}" has no executable successor stage.`,
      )
    }

    const revision = (record.plan?.revision ?? 0) + 1

    if (revision > MAX_PLAN_REVISIONS) {
      return new TransitionError(
        'invalid-plan',
        `Plan revision ${revision} exceeds the limit of ${MAX_PLAN_REVISIONS}.`,
      )
    }

    const human = record.approvalMode === 'human'

    if (human && (input.plan.requestId === null || input.plan.requestId.length === 0)) {
      return new TransitionError('invalid-plan', 'Human-approved plans need an approval request id.')
    }

    planState = {
      revision,
      graph: input.plan.graph,
      roleModels: input.plan.roleModels,
      planHash: input.plan.planHash,
      requestId: human ? input.plan.requestId : null,
      requestedAt: human ? input.now : null,
      approvedAt: human ? null : input.now,
      approvalSource: human ? null : 'auto',
      decisions: record.plan?.decisions ?? [],
      spec: input.plan.spec,
    }

    planEvents.push({
      type: 'plan.submitted',
      planRevision: revision,
      planHash: input.plan.planHash,
    })

    if (human) {
      planEvents.push({
        type: 'plan.approval_requested',
        requestId: input.plan.requestId ?? '',
        planRevision: revision,
        planHash: input.plan.planHash,
      })
    } else {
      planEvents.push({
        type: 'plan.decided',
        requestId: 'auto',
        planRevision: revision,
        planHash: input.plan.planHash,
        outcome: 'approve',
        actor: 'auto',
      })
    }
  } else if (input.plan !== undefined) {
    return new TransitionError(
      'invalid-plan',
      `Stage "${stage.id}" is not a plan stage but a plan graph was submitted.`,
    )
  }

  if (planState !== null && record.approvalMode === 'human') {
    return {
      ...record,
      revision: record.revision + 1,
      state: 'awaiting_approval',
      activeStageId: stage.id,
      activeAttemptId: null,
      attempts,
      artifacts,
      events: appendEvents(record, input.now, [...passedEvents, ...planEvents]),
      plan: planState,
      tasks: [],
      taskAttempts: [],
    }
  }

  const planExtras: Partial<RunRecord> =
    planState === null
      ? {}
      : {
          plan: planState,
          tasks: initialTaskRecords(planState.graph),
          taskAttempts: [],
        }

  if (stage.onPass === null) {
    if (stage.id !== record.completion.stageId) {
      return new TransitionError(
        'completion-invalid',
        `Stage "${stage.id}" has no successor but is not the completion stage "${record.completion.stageId}".`,
      )
    }

    const completionArtifact = input.artifacts.find(
      artifact => artifact.name === record.completion.artifact,
    )

    if (completionArtifact === undefined) {
      return new TransitionError(
        'completion-artifact-missing',
        `Stage "${stage.id}" did not accept the completion artifact "${record.completion.artifact}".`,
      )
    }

    const completed: RunRecord = {
      ...record,
      revision: record.revision + 1,
      state: 'completed',
      finishedAt: input.now,
      activeStageId: null,
      activeAttemptId: null,
      attempts,
      artifacts,
      events: appendEvents(record, input.now, [
        ...passedEvents,
        ...planEvents,
        { type: 'run.completed', artifactId: completionArtifact.id },
      ]),
      blocked: null,
      lease: null,
    }

    return v3 ? { ...completed, headCommit: nextHeadCommit ?? null } : completed
  }

  const successor = stageById(record, stage.onPass)

  if (successor === null) {
    return new TransitionError(
      'successor-missing',
      `Stage "${stage.id}" continues to unknown stage "${stage.onPass}".`,
    )
  }

  if (
    record.templateVersion < 3 &&
    record.attempts.some(candidate => candidate.stageId === successor.id && candidate.state === 'passed')
  ) {
    return new TransitionError(
      'illegal-state',
      `Successor stage "${successor.id}" has already passed and is never rerun.`,
    )
  }

  const idError = checkNewAttemptId(record, input.nextAttemptId)

  if (idError !== null) return idError

  const tokenError = checkFencingToken(record, input.fencingToken)

  if (tokenError !== null) return tokenError

  const inputRefs = resolveInputs(successor, artifacts)

  if (inputRefs instanceof TransitionError) return inputRefs

  const nextNumber = record.attempts.filter(candidate => candidate.stageId === successor.id).length + 1

  const queuedNext: StageAttempt = {
    id: input.nextAttemptId,
    stageId: successor.id,
    number: nextNumber,
    fencingToken: input.fencingToken,
    state: 'queued',
    inputRefs,
    feedback: null,
    notBefore: input.now,
    createdAt: input.now,
    startedAt: null,
    deadlineAt: null,
    finishedAt: null,
    result: null,
    gateResults: [],
    failure: null,
  }

  const nextAttempt = withCycleStart(record, queuedNext, input.now)

  const next: RunRecord = {
    ...record,
    revision: record.revision + 1,
    activeStageId: successor.id,
    activeAttemptId: input.nextAttemptId,
    attempts: [...attempts, nextAttempt],
    artifacts,
    events: appendEvents(record, input.now, [
      ...passedEvents,
      ...planEvents,
      { type: 'attempt.queued', stageId: successor.id, attemptId: input.nextAttemptId },
    ]),
    nextFencingToken: input.fencingToken + 1,
  }

  const withPlan: RunRecord = { ...next, ...planExtras }

  return v3 ? { ...withPlan, headCommit: nextHeadCommit ?? null } : withPlan
}

/**
 * Record a review attempt whose structured decision is `needs_revision`.
 *
 * The review artifact and its gates must be valid and are accepted first, then
 * every current artifact is superseded and the run returns to the stage's
 * repair target with the bounded findings as feedback. The attempt is kept in
 * the `needs_revision` state for the read model.
 */
export function recordAttemptNeedsRevision(
  record: RunRecord,
  input: RecordAttemptNeedsRevisionInput,
): TransitionResult {
  if (record.activeAttemptId !== input.attemptId) return record

  if (record.state !== 'running') {
    return new TransitionError(
      'illegal-state',
      `recordAttemptNeedsRevision requires a running run, found "${record.state}".`,
    )
  }

  const attempt = attemptById(record, input.attemptId)

  if (attempt === null) {
    return new TransitionError('missing-attempt', `Attempt "${input.attemptId}" does not exist.`)
  }

  if (attempt.state !== 'running') {
    return new TransitionError(
      'illegal-state',
      `Attempt "${attempt.id}" is ${attempt.state}; only a running attempt can request a revision.`,
    )
  }

  const stage = stageById(record, attempt.stageId)

  if (stage === null) {
    return new TransitionError('missing-stage', `Stage "${attempt.stageId}" does not exist.`)
  }

  if (stage.review === null || stage.review === undefined || stage.repair === null || stage.repair === undefined) {
    return new TransitionError(
      'invalid-repair',
      `Stage "${stage.id}" has no review/repair contract for a needs_revision decision.`,
    )
  }

  const gateError = checkGateResults(stage, input.gateResults)

  if (gateError !== null) return gateError

  const artifactError = checkPassArtifacts(stage, attempt, input.artifacts)

  if (artifactError !== null) return artifactError

  const evidenceError = checkEvidenceBinding(record, stage, attempt)

  if (evidenceError !== null) return evidenceError

  const acceptedResult: AcceptedResult = {
    attemptId: attempt.id,
    producerStatus: 'completed',
    summary: input.result.summary,
    outputs: input.artifacts,
    acceptedAt: input.now,
  }

  const revisedAttempt: StageAttempt = {
    ...attempt,
    state: 'needs_revision',
    finishedAt: input.now,
    result: acceptedResult,
    gateResults: input.gateResults,
    failure: {
      code: 'needs-revision',
      message: truncateFeedback(input.feedback, 'needs-revision'),
    },
    commitId: input.commitId ?? record.headCommit ?? null,
  }

  const attempts = replaceAttempt(record.attempts, revisedAttempt)
  const artifacts = [...record.artifacts, ...input.artifacts]

  const events: JournalEventBody[] = [
    ...input.gateResults.map<JournalEventBody>(result => ({
      type: 'gate.evaluated',
      stageId: stage.id,
      attemptId: attempt.id,
      gateId: result.gateId,
      status: result.status,
    })),
    ...input.artifacts.map<JournalEventBody>(artifact => ({
      type: 'artifact.accepted',
      stageId: stage.id,
      attemptId: attempt.id,
      artifactId: artifact.id,
      name: artifact.name,
      sha256: artifact.sha256,
      bytes: artifact.bytes,
    })),
    {
      type: 'attempt.needs_revision',
      stageId: stage.id,
      attemptId: attempt.id,
      targetStageId: stage.repair.targetStageId,
    },
  ]

  const base: RunRecord = { ...record, attempts, artifacts }

  return routeRepair(base, stage, attempts, events, input.feedback, input)
}

function blockAfterFailure(
  record: RunRecord,
  stageId: string,
  attempts: readonly StageAttempt[],
  eventBodies: readonly JournalEventBody[],
  code: RunBlockCode,
  message: string,
  now: number,
): RunRecord {
  return {
    ...record,
    revision: record.revision + 1,
    state: 'blocked',
    finishedAt: now,
    activeStageId: stageId,
    activeAttemptId: null,
    attempts,
    tasks: record.tasks === undefined ? undefined : blockedTaskRecords(record.tasks, now, message),
    taskAttempts:
      record.taskAttempts === undefined
        ? undefined
        : settledTaskAttempts(record.taskAttempts, now, message),
    events: appendEvents(record, now, [
      ...eventBodies,
      { type: 'run.blocked', code, message },
    ]),
    blocked: { code, message },
    lease: null,
  }
}

/**
 * Route a rejected checks result or review `needs_revision` decision back to
 * the repair target, superseding every current artifact so earlier evidence can
 * never satisfy the next round. Exceeding the declared repair-round cap (or the
 * target's own attempt cap) blocks the run with a typed code.
 */
function routeRepair(
  record: RunRecord,
  fromStage: StageSpec,
  attempts: readonly StageAttempt[],
  leadingEvents: readonly JournalEventBody[],
  feedback: string,
  input: FailurePolicyInput,
): TransitionResult {
  const repair = fromStage.repair

  if (repair === null || repair === undefined) {
    return new TransitionError('invalid-repair', `Stage "${fromStage.id}" has no repair target.`)
  }

  const rounds = record.repairRounds ?? 0

  if (rounds >= repair.maxRounds) {
    return blockAfterFailure(
      record,
      fromStage.id,
      attempts,
      leadingEvents,
      'repair-limit',
      `Stage "${fromStage.id}" reached its repair-round limit of ${repair.maxRounds}.`,
      input.now,
    )
  }

  const target = stageById(record, repair.targetStageId)

  if (target === null) {
    return new TransitionError(
      'missing-stage',
      `Stage "${fromStage.id}" repairs to unknown stage "${repair.targetStageId}".`,
    )
  }

  const targetAttempts = attempts.filter(attempt => attempt.stageId === target.id)

  if (targetAttempts.length >= target.retry.maxAttempts) {
    return blockAfterFailure(
      record,
      target.id,
      attempts,
      leadingEvents,
      'attempt-limit',
      `Repair target stage "${target.id}" reached its attempt limit of ${target.retry.maxAttempts}.`,
      input.now,
    )
  }

  const idError = checkNewAttemptId(record, input.nextAttemptId)

  if (idError !== null) return idError

  const tokenError = checkFencingToken(record, input.fencingToken)

  if (tokenError !== null) return tokenError

  const artifacts = supersedeArtifactsFromStage(record, target.id)
  const inputRefs = resolveInputs(target, artifacts)

  if (inputRefs instanceof TransitionError) return inputRefs

  const queuedRepair: StageAttempt = {
    id: input.nextAttemptId,
    stageId: target.id,
    number: targetAttempts.length + 1,
    fencingToken: input.fencingToken,
    state: 'queued',
    inputRefs,
    feedback: truncateFeedback(feedback, 'gate-failed'),
    notBefore: input.now,
    createdAt: input.now,
    startedAt: null,
    deadlineAt: null,
    finishedAt: null,
    result: null,
    gateResults: [],
    failure: null,
  }

  const nextAttempt = withCycleStart(record, queuedRepair, input.now)
  const rearmed = target.graph === null || target.graph === undefined ? record.tasks : rearmedTaskRecords(record, feedback)

  return {
    ...record,
    revision: record.revision + 1,
    activeStageId: target.id,
    activeAttemptId: input.nextAttemptId,
    attempts: [...attempts, nextAttempt],
    tasks: rearmed,
    artifacts,
    repairRounds: rounds + 1,
    events: appendEvents(record, input.now, [
      ...leadingEvents,
      { type: 'attempt.queued', stageId: target.id, attemptId: input.nextAttemptId },
    ]),
    nextFencingToken: input.fencingToken + 1,
  }
}

function applyFailure(
  record: RunRecord,
  attempt: StageAttempt,
  stage: StageSpec,
  failure: AttemptFailure,
  input: FailurePolicyInput,
  kind: FailureKind,
  leadingEvents: readonly JournalEventBody[],
): TransitionResult {
  const failedState = kind === 'block-run' ? 'blocked' : 'failed'
  const stageActivityAt = laterStageActivity(attempt.stageActivityAt, input.stageActivityAt)

  const failedAttempt: StageAttempt = {
    ...attempt,
    state: failedState,
    finishedAt: input.now,
    failure,
  }

  const attempts = replaceAttempt(
    record.attempts,
    stageActivityAt === undefined ? failedAttempt : { ...failedAttempt, stageActivityAt },
  )

  if (kind === 'block-run') {
    return {
      ...record,
      revision: record.revision + 1,
      state: 'blocked',
      finishedAt: input.now,
      activeStageId: attempt.stageId,
      activeAttemptId: null,
      attempts,
      tasks:
        record.tasks === undefined
          ? undefined
          : blockedTaskRecords(record.tasks, input.now, failure.message),
      taskAttempts:
        record.taskAttempts === undefined
          ? undefined
          : settledTaskAttempts(record.taskAttempts, input.now, failure.message),
      events: appendEvents(record, input.now, [
        ...leadingEvents,
        {
          type: 'attempt.blocked',
          stageId: attempt.stageId,
          attemptId: attempt.id,
          code: failure.code,
          message: failure.message,
        },
        { type: 'run.blocked', code: failure.code, message: failure.message },
      ]),
      blocked: { code: failure.code, message: failure.message },
      lease: null,
    }
  }

  const attemptEvents: JournalEventBody[] = [
    ...leadingEvents,
    {
      type: 'attempt.failed',
      stageId: attempt.stageId,
      attemptId: attempt.id,
      code: failure.code,
      message: failure.message,
    },
  ]

  if (kind === 'repair' && stage.kind === 'checks' && stage.repair !== null && stage.repair !== undefined) {
    return routeRepair(record, stage, attempts, attemptEvents, failure.message, input)
  }

  const attemptCount = record.attempts.filter(candidate => candidate.stageId === stage.id).length

  if (attemptCount >= stage.retry.maxAttempts) {
    const planStage =
      stage.plan !== null && stage.plan !== undefined && stage.plan.producesGraph === true

    if (planStage) {
      return blockAfterFailure(
        record,
        stage.id,
        attempts,
        attemptEvents,
        'plan-invalid',
        `Plan stage "${stage.id}" could not produce a valid task graph after ${attemptCount} attempt(s): ${truncateFeedback(failure.message, failure.code)}`,
        input.now,
      )
    }

    return blockAfterFailure(
      record,
      stage.id,
      attempts,
      attemptEvents,
      'attempt-limit',
      `Stage "${stage.id}" reached its attempt limit of ${stage.retry.maxAttempts}.`,
      input.now,
    )
  }

  const stageStart = stageActivityAt ?? attemptCycleStartedAt(record, attempt, input.now)
  const stageDeadline = stageStart + stage.limits.maxStageMs
  const backoff = kind === 'transient' ? (stage.retry.backoffMs[attempt.number - 1] ?? 0) : 0
  const notBefore = input.now + backoff

  if (notBefore >= stageDeadline) {
    return blockAfterFailure(
      record,
      stage.id,
      attempts,
      attemptEvents,
      'stage-time-limit',
      `Stage "${stage.id}" would exceed its stage time limit of ${stage.limits.maxStageMs} ms.`,
      input.now,
    )
  }

  const idError = checkNewAttemptId(record, input.nextAttemptId)

  if (idError !== null) return idError

  const tokenError = checkFencingToken(record, input.fencingToken)

  if (tokenError !== null) return tokenError

  const inputRefs = resolveInputs(stage, record.artifacts)

  if (inputRefs instanceof TransitionError) return inputRefs

  const queuedRetry: StageAttempt = {
    id: input.nextAttemptId,
    stageId: stage.id,
    number: attempt.number + 1,
    fencingToken: input.fencingToken,
    state: 'queued',
    inputRefs,
    feedback: truncateFeedback(failure.message, failure.code),
    notBefore,
    createdAt: input.now,
    startedAt: null,
    deadlineAt: null,
    finishedAt: null,
    result: null,
    gateResults: [],
    failure: null,
    stageActivityAt: stageActivityAt ?? null,
  }

  const nextAttempt = withCycleStart(record, queuedRetry, stageStart)
  const graphRetry = stage.graph !== null && stage.graph !== undefined

  const retryRecord: RunRecord = {
    ...record,
    revision: record.revision + 1,
    activeStageId: stage.id,
    activeAttemptId: input.nextAttemptId,
    attempts: [...attempts, nextAttempt],
    events: appendEvents(record, input.now, [
      ...attemptEvents,
      { type: 'attempt.queued', stageId: stage.id, attemptId: input.nextAttemptId },
    ]),
    nextFencingToken: input.fencingToken + 1,
  }

  if (!graphRetry) return retryRecord

  return {
    ...retryRecord,
    tasks: resumedTaskRecords(record, failure.message),
    taskAttempts:
      record.taskAttempts === undefined
        ? undefined
        : settledTaskAttempts(record.taskAttempts, input.now, failure.message),
  }
}

/**
 * Record a failed running attempt: marks it failed, applies the retry policy
 * (repair, transient backoff, attempt cap, or stage wall clock), and queues the
 * next attempt or blocks the run. `producer-needs-input` and `producer-blocked`
 * block immediately.
 */
export function recordAttemptFailure(
  record: RunRecord,
  input: RecordAttemptFailureInput,
): TransitionResult {
  if (record.activeAttemptId !== input.attemptId) return record

  if (record.state !== 'running') {
    return new TransitionError(
      'illegal-state',
      `recordAttemptFailure requires a running run, found "${record.state}".`,
    )
  }

  const attempt = attemptById(record, input.attemptId)

  if (attempt === null) {
    return new TransitionError('missing-attempt', `Attempt "${input.attemptId}" does not exist.`)
  }

  if (attempt.state !== 'running') {
    return new TransitionError(
      'illegal-state',
      `Attempt "${attempt.id}" is ${attempt.state}; only a running attempt can fail.`,
    )
  }

  const kind = classifyFailure(input.failure.code)

  if (kind === 'invalid') {
    return new TransitionError(
      'invalid-failure',
      `Failure code "${input.failure.code}" cannot be recorded with recordAttemptFailure; use cancelRun.`,
    )
  }

  const stage = stageById(record, attempt.stageId)

  if (stage === null) {
    return new TransitionError('missing-stage', `Stage "${attempt.stageId}" does not exist.`)
  }

  return applyFailure(record, attempt, stage, input.failure, input, kind, [])
}

/**
 * Recovery-only: a persisted running attempt becomes failed with `interrupted`
 * and follows the normal retry policy. A queued attempt, or a run without a
 * running active attempt, is returned unchanged for the scheduler.
 */
export function interruptRunningAttempt(
  record: RunRecord,
  input: InterruptRunningAttemptInput,
): TransitionResult {
  if (record.state !== 'running') return record

  const attempt = attemptById(record, record.activeAttemptId)

  if (attempt === null || attempt.state !== 'running') return record

  const stage = stageById(record, attempt.stageId)

  if (stage === null) {
    return new TransitionError('missing-stage', `Stage "${attempt.stageId}" does not exist.`)
  }

  const failure: AttemptFailure = {
    code: 'interrupted',
    message: 'Attempt was interrupted by a host or plugin restart.',
  }

  return applyFailure(record, attempt, stage, failure, input, 'transient', [
    { type: 'run.recovered', stageId: attempt.stageId, attemptId: attempt.id },
  ])
}

/**
 * Block a queued or running run for a pre-attempt capability/root or invariant
 * failure. Clears the active attempt pointer, keeps the active stage id, records
 * `run.blocked`, and clears the lease. An active queued attempt is cancelled; an
 * active running attempt fails as `interrupted`.
 */
export function blockRun(record: RunRecord, input: BlockRunInput): TransitionResult {
  if (
    record.state !== 'queued' &&
    record.state !== 'running' &&
    record.state !== 'awaiting_approval'
  ) {
    return new TransitionError(
      'illegal-state',
      `blockRun requires a queued, running, or awaiting_approval run, found "${record.state}".`,
    )
  }

  const active = attemptById(record, record.activeAttemptId)
  const leadingEvents: JournalEventBody[] = []
  let attempts = record.attempts

  if (active !== null && active.state === 'running') {
    const failed: StageAttempt = {
      ...active,
      state: 'failed',
      finishedAt: input.now,
      failure: { code: 'interrupted', message: input.message },
    }

    attempts = replaceAttempt(attempts, failed)
    leadingEvents.push({
      type: 'attempt.failed',
      stageId: active.stageId,
      attemptId: active.id,
      code: 'interrupted',
      message: input.message,
    })
  } else if (active !== null && active.state === 'queued') {
    const cancelled: StageAttempt = {
      ...active,
      state: 'cancelled',
      finishedAt: input.now,
      failure: { code: 'cancelled', message: 'Run blocked before the attempt started.' },
    }

    attempts = replaceAttempt(attempts, cancelled)
    leadingEvents.push({ type: 'attempt.cancelled', stageId: active.stageId, attemptId: active.id })
  }

  return {
    ...record,
    revision: record.revision + 1,
    state: 'blocked',
    finishedAt: input.now,
    activeAttemptId: null,
    attempts,
    tasks:
      record.tasks === undefined
        ? undefined
        : blockedTaskRecords(record.tasks, input.now, input.message),
    taskAttempts:
      record.taskAttempts === undefined
        ? undefined
        : settledTaskAttempts(record.taskAttempts, input.now, input.message),
    events: appendEvents(record, input.now, [
      ...leadingEvents,
      { type: 'run.blocked', code: input.code, message: input.message },
    ]),
    blocked: { code: input.code, message: input.message },
    lease: null,
  }
}

/**
 * Cancel a queued, running, or blocked run. A queued/running active attempt
 * becomes cancelled; active pointers, the blocked reason, and the lease are
 * cleared. Terminal runs are returned unchanged.
 */
export function cancelRun(record: RunRecord, input: CancelRunInput): RunRecord {
  if (
    record.state !== 'queued' &&
    record.state !== 'running' &&
    record.state !== 'blocked' &&
    record.state !== 'awaiting_approval'
  ) {
    return record
  }

  const active = attemptById(record, record.activeAttemptId)
  const leadingEvents: JournalEventBody[] = []
  let attempts = record.attempts

  if (active !== null && (active.state === 'queued' || active.state === 'running')) {
    const cancelled: StageAttempt = {
      ...active,
      state: 'cancelled',
      finishedAt: input.now,
      failure: { code: 'cancelled', message: 'Run cancelled.' },
    }

    attempts = replaceAttempt(attempts, cancelled)
    leadingEvents.push({ type: 'attempt.cancelled', stageId: active.stageId, attemptId: active.id })
  }

  const taskAttempts = (record.taskAttempts ?? []).map(attempt => {
    if (attempt.state !== 'queued' && attempt.state !== 'running') return attempt

    const startedAt = attempt.startedAt ?? attempt.createdAt

    return {
      ...attempt,
      state: 'cancelled' as const,
      finishedAt: input.now,
      failure: { code: 'cancelled' as const, message: 'Run cancelled.' },
      durationMs: Math.max(0, input.now - startedAt),
    }
  })

  const tasks = (record.tasks ?? []).map(task => {
    if (task.state === 'passed' && task.merge.state === 'merged') return task

    if (task.state === 'cancelled') return task

    return {
      ...task,
      state: 'cancelled' as const,
      merge: { state: 'none' as const, commitId: task.merge.state === 'merged' ? task.merge.commitId : null },
      finishedAt: input.now,
    }
  })

  const plan =
    record.plan === null || record.plan === undefined
      ? record.plan
      : { ...record.plan, requestId: null, requestedAt: null }

  return {
    ...record,
    revision: record.revision + 1,
    state: 'cancelled',
    finishedAt: input.now,
    activeStageId: null,
    activeAttemptId: null,
    attempts,
    tasks: record.tasks === undefined ? undefined : tasks,
    taskAttempts: record.taskAttempts === undefined ? undefined : taskAttempts,
    plan,
    events: appendEvents(record, input.now, [
      ...leadingEvents,
      { type: 'run.cancelled' },
    ]),
    blocked: null,
    lease: null,
  }
}

/**
 * Recovery lease takeover: replace an active (queued or running) run's lease
 * with the next epoch for `owner` (`previous + 1`). Terminal and blocked runs
 * keep their lease (`null`) and are returned unchanged. The revision and
 * journal are untouched; callers that persist the lease alongside a recovery
 * event add their own revision bump.
 */
export function takeLease(record: RunRecord, input: TakeLeaseInput): RunRecord {
  if (!isActiveRunState(record.state)) return record

  return {
    ...record,
    lease: { owner: input.owner, epoch: (record.lease?.epoch ?? 0) + 1 },
  }
}

/**
 * Pure classification of what the engine should do next. A queued run should be
 * started; a running run with a queued active attempt either waits for
 * `notBefore` or promotes it; anything else has no scheduled action.
 */
export function nextScheduledAction(record: RunRecord, now: number): NextScheduledAction {
  if (record.state === 'queued') return { type: 'start-run' }

  if (record.state !== 'running') return { type: 'none' }

  const attempt = attemptById(record, record.activeAttemptId)

  if (attempt === null) return { type: 'none' }

  if (attempt.state !== 'queued') return { type: 'none' }

  if (now < attempt.notBefore) return { type: 'wait-until', at: attempt.notBefore }

  return { type: 'promote-attempt', attemptId: attempt.id }
}

// ---------------------------------------------------------------------------
// v4 plan approval and task-graph transitions
// ---------------------------------------------------------------------------

function initialTaskRecords(graph: TaskGraph): readonly TaskRecord[] {
  return graph.tasks.map(task => ({
    id: task.id,
    state: 'pending' as const,
    attemptIds: [],
    acceptedAttemptId: null,
    acceptedCommitId: null,
    branch: null,
    worktree: null,
    baseCommit: null,
    dependsOnCommits: {},
    merge: { state: 'none' as const, commitId: null },
    feedback: null,
    attempts: 0,
    repairRounds: 0,
    startedAt: null,
    finishedAt: null,
  }))
}

/**
 * Re-arm a graph stage's task records so a repair runs implementation again.
 * Prior attempts stay in history for evidence; every task returns to pending
 * and carries the repair feedback into its next attempt prompt.
 */
function rearmedTaskRecords(record: RunRecord, feedback: string): readonly TaskRecord[] {
  const graph = record.plan === null || record.plan === undefined ? null : record.plan.graph
  const previous = record.tasks ?? []

  if (graph === null) return previous

  return graph.tasks.map(task => {
    const before = previous.find(candidate => candidate.id === task.id)

    return {
      id: task.id,
      state: 'pending' as const,
      attemptIds: before?.attemptIds ?? [],
      acceptedAttemptId: null,
      acceptedCommitId: null,
      branch: null,
      worktree: null,
      baseCommit: null,
      dependsOnCommits: {},
      merge: { state: 'none' as const, commitId: null },
      feedback: truncateFeedback(feedback, 'gate-failed'),
      attempts: before?.attempts ?? 0,
      repairRounds: (before?.repairRounds ?? 0) + 1,
      startedAt: null,
      finishedAt: null,
    }
  })
}

/**
 * Mark every non-final task terminal when its run blocks. Tasks that already
 * passed and merged stay as evidence; a task that failed keeps its failure
 * state. Sibling tasks that were pending, running, or merely passed (never
 * merged) can no longer make progress, so they become blocked with their
 * worktree/branch/merge evidence cleared.
 */
function blockedTaskRecords(
  tasks: readonly TaskRecord[],
  now: number,
  message: string,
): readonly TaskRecord[] {
  return tasks.map(task => {
    if (task.state === 'passed' && task.merge.state === 'merged') return task

    const terminal = task.state === 'failed' || task.state === 'blocked' || task.state === 'cancelled'

    return {
      ...task,
      state: terminal ? task.state : ('blocked' as const),
      merge: { state: 'none' as const, commitId: null },
      worktree: null,
      branch: null,
      feedback: task.feedback ?? message,
      finishedAt: task.finishedAt ?? now,
    }
  })
}

/**
 * Stop sibling task attempts in the same record update that blocks/cancels a
 * run. Running/queued attempts become cancelled with a bounded duration and
 * reason; settled attempts are left untouched.
 */
function settledTaskAttempts(
  attempts: readonly TaskAttempt[],
  now: number,
  message: string,
): readonly TaskAttempt[] {
  return attempts.map(attempt => {
    if (attempt.state !== 'queued' && attempt.state !== 'running') return attempt

    const startedAt = attempt.startedAt ?? attempt.createdAt

    return {
      ...attempt,
      state: 'cancelled' as const,
      finishedAt: now,
      failure: { code: 'cancelled' as const, message },
      durationMs: Math.max(0, now - startedAt),
    }
  })
}

/**
 * Re-open the graph's unfinished tasks for a retried graph stage attempt.
 * Completed (passed and merged) tasks stay done; everything else becomes
 * pending with stale worktree/merge evidence cleared so the scheduler can pick
 * it up again. Prior attempt history is preserved.
 */
function resumedTaskRecords(record: RunRecord, feedback: string): readonly TaskRecord[] {
  return (record.tasks ?? []).map(task => {
    if (task.state === 'passed' && task.merge.state === 'merged') return task

    if (task.state === 'passed') return task

    return {
      ...task,
      state: 'pending' as const,
      merge: { state: 'none' as const, commitId: null },
      worktree: null,
      branch: null,
      baseCommit: null,
      dependsOnCommits: {},
      feedback: task.feedback ?? truncateFeedback(feedback, 'gate-failed'),
      startedAt: null,
      finishedAt: null,
    }
  })
}

function replaceTaskRecord(tasks: readonly TaskRecord[], updated: TaskRecord): readonly TaskRecord[] {
  return tasks.map(task => (task.id === updated.id ? updated : task))
}

function replaceTaskAttempt(
  attempts: readonly TaskAttempt[],
  updated: TaskAttempt,
): readonly TaskAttempt[] {
  return attempts.map(attempt => (attempt.id === updated.id ? updated : attempt))
}

function taskAttemptById(record: RunRecord, attemptId: string): TaskAttempt | null {
  return (record.taskAttempts ?? []).find(attempt => attempt.id === attemptId) ?? null
}

function taskNodeFor(record: RunRecord, taskId: string) {
  return record.plan?.graph.tasks.find(task => task.id === taskId) ?? null
}

function graphStageFor(record: RunRecord): StageSpec | null {
  if (record.activeStageId === null) return null

  const stage = stageById(record, record.activeStageId)

  return stage !== null && stage.graph !== null && stage.graph !== undefined ? stage : null
}

function taskAttemptLimit(record: RunRecord, taskId: string): number {
  const node = taskNodeFor(record, taskId)
  const stage = graphStageFor(record)

  if (node === null) return 0

  return node.limits?.maxAttempts ?? stage?.graph?.maxAttempts ?? taskLimits(node).maxAttempts
}

function taskAttemptMaxMs(record: RunRecord, taskId: string): number {
  const node = taskNodeFor(record, taskId)
  const stage = graphStageFor(record)

  if (node === null) return stage?.graph?.maxAttemptMs ?? 900_000

  return node.limits?.maxAttemptMs ?? stage?.graph?.maxAttemptMs ?? taskLimits(node).maxAttemptMs
}

function taskCapMessage(record: RunRecord, taskId: string): string {
  return `Task "${taskId}" reached its attempt limit of ${taskAttemptLimit(record, taskId)}.`
}

function blockTaskRun(
  record: RunRecord,
  tasks: readonly TaskRecord[],
  taskAttempts: readonly TaskAttempt[],
  code: RunBlockCode,
  message: string,
  now: number,
  leadingEvents: readonly JournalEventBody[],
): RunRecord {
  const settledTasks = blockedTaskRecords(tasks, now, message)
  const settledAttempts = settledTaskAttempts(taskAttempts, now, message)

  return {
    ...record,
    revision: record.revision + 1,
    state: 'blocked',
    finishedAt: now,
    activeAttemptId: null,
    tasks: settledTasks,
    taskAttempts: settledAttempts,
    events: appendEvents(record, now, [
      ...leadingEvents,
      { type: 'run.blocked', code, message },
    ]),
    blocked: { code, message },
    lease: null,
  }
}

/**
 * Record one human plan decision bound to the open request. Approve queues the
 * Implement stage, request_changes re-runs the planner (bounded), reject
 * cancels the run. A stale/duplicate/older-plan decision is refused.
 */
export function recordPlanDecision(
  record: RunRecord,
  input: RecordPlanDecisionInput,
): TransitionResult {
  if (record.state !== 'awaiting_approval') {
    return new TransitionError(
      'illegal-state',
      `recordPlanDecision requires an awaiting_approval run, found "${record.state}".`,
    )
  }

  const plan = record.plan

  if (plan === null || plan === undefined || plan.requestId === null) {
    return new TransitionError('stale-plan', 'The run has no open plan approval request.')
  }

  if (
    input.requestId !== plan.requestId ||
    input.planRevision !== plan.revision ||
    input.planHash !== plan.planHash
  ) {
    return new TransitionError(
      'stale-plan',
      'The plan decision does not match the open request, revision, and plan hash.',
    )
  }

  const outcome = input.outcome

  if (outcome !== 'approve' && outcome !== 'request_changes' && outcome !== 'reject') {
    return new TransitionError('invalid-input', `Unknown plan decision outcome "${String(outcome)}".`)
  }

  const rawMessage = input.message ?? null
  const trimmed = rawMessage === null ? '' : rawMessage.trim()

  if (outcome !== 'approve' && trimmed.length === 0) {
    return new TransitionError(
      'invalid-input',
      `A "${outcome}" decision requires a non-empty message.`,
    )
  }

  const message =
    rawMessage === null || rawMessage.length === 0 ? undefined : truncateFeedback(rawMessage, 'gate-failed')

  const baseDecision = {
    requestId: input.requestId,
    runId: record.id,
    planRevision: plan.revision,
    planHash: plan.planHash,
    outcome,
    actor: 'human' as const,
    decidedAt: input.now,
  }

  const decision: PlanDecision =
    message === undefined ? baseDecision : { ...baseDecision, message }

  const decidedPlan: PlanState = {
    ...plan,
    requestId: null,
    requestedAt: null,
    decisions: [...plan.decisions, decision],
  }

  const decidedEvent: JournalEventBody = {
    type: 'plan.decided',
    requestId: input.requestId,
    planRevision: plan.revision,
    planHash: plan.planHash,
    outcome,
    actor: 'human',
  }

  if (outcome === 'reject') {
    return {
      ...record,
      revision: record.revision + 1,
      state: 'cancelled',
      finishedAt: input.now,
      activeStageId: null,
      activeAttemptId: null,
      plan: decidedPlan,
      lease: null,
      blocked: null,
      events: appendEvents(record, input.now, [
        decidedEvent,
        { type: 'run.cancelled' },
      ]),
    }
  }

  const fromStage = stageById(record, record.activeStageId ?? '')

  if (fromStage === null) {
    return new TransitionError('missing-stage', 'The awaiting run has no active planning stage.')
  }

  if (outcome === 'approve') {
    if (fromStage.onPass === null) {
      return new TransitionError('invalid-plan', `Plan stage "${fromStage.id}" has no successor stage.`)
    }

    const successor = stageById(record, fromStage.onPass)

    if (successor === null) {
      return new TransitionError(
        'successor-missing',
        `Stage "${fromStage.id}" continues to unknown stage "${fromStage.onPass}".`,
      )
    }

    const idError = checkNewAttemptId(record, input.nextAttemptId)

    if (idError !== null) return idError

    const tokenError = checkFencingToken(record, input.fencingToken)

    if (tokenError !== null) return tokenError

    const inputRefs = resolveInputs(successor, record.artifacts)

    if (inputRefs instanceof TransitionError) return inputRefs

    const nextNumber =
      record.attempts.filter(candidate => candidate.stageId === successor.id).length + 1

    const queuedNext: StageAttempt = {
      id: input.nextAttemptId,
      stageId: successor.id,
      number: nextNumber,
      fencingToken: input.fencingToken,
      state: 'queued',
      inputRefs,
      feedback: null,
      notBefore: input.now,
      createdAt: input.now,
      startedAt: null,
      deadlineAt: null,
      finishedAt: null,
      result: null,
      gateResults: [],
      failure: null,
    }

    const nextAttempt = withCycleStart(record, queuedNext, input.now)

    return {
      ...record,
      revision: record.revision + 1,
      state: 'running',
      activeStageId: successor.id,
      activeAttemptId: input.nextAttemptId,
      attempts: [...record.attempts, nextAttempt],
      plan: {
        ...decidedPlan,
        approvedAt: input.now,
        approvalSource: 'human',
      },
      tasks: record.tasks !== undefined && record.tasks.length > 0
        ? record.tasks
        : initialTaskRecords(plan.graph),
      taskAttempts: record.taskAttempts ?? [],
      events: appendEvents(record, input.now, [
        decidedEvent,
        { type: 'attempt.queued', stageId: successor.id, attemptId: input.nextAttemptId },
      ]),
      nextFencingToken: input.fencingToken + 1,
    }
  }

  // request_changes: bounded planner re-run.
  if (plan.revision >= MAX_PLAN_REVISIONS) {
    const blocked = blockAfterFailure(
      record,
      fromStage.id,
      record.attempts,
      [decidedEvent],
      'plan-revision-limit',
      `The plan reached its revision limit of ${MAX_PLAN_REVISIONS}; no further planner revision is allowed.`,
      input.now,
    )

    return { ...blocked, plan: decidedPlan }
  }

  const planAttempts = record.attempts.filter(candidate => candidate.stageId === fromStage.id).length

  if (planAttempts >= fromStage.retry.maxAttempts) {
    const blocked = blockAfterFailure(
      record,
      fromStage.id,
      record.attempts,
      [decidedEvent],
      'attempt-limit',
      `Plan stage "${fromStage.id}" reached its attempt limit of ${fromStage.retry.maxAttempts}.`,
      input.now,
    )

    return { ...blocked, plan: decidedPlan }
  }

  const idError = checkNewAttemptId(record, input.nextAttemptId)

  if (idError !== null) return idError

  const tokenError = checkFencingToken(record, input.fencingToken)

  if (tokenError !== null) return tokenError

  const artifacts = supersedeArtifactsFromStage(record, fromStage.id)
  const inputRefs = resolveInputs(fromStage, artifacts)

  if (inputRefs instanceof TransitionError) return inputRefs

  const queuedRepair: StageAttempt = {
    id: input.nextAttemptId,
    stageId: fromStage.id,
    number: planAttempts + 1,
    fencingToken: input.fencingToken,
    state: 'queued',
    inputRefs,
    feedback: truncateFeedback(message ?? 'Planner revision requested.', 'gate-failed'),
    notBefore: input.now,
    createdAt: input.now,
    startedAt: null,
    deadlineAt: null,
    finishedAt: null,
    result: null,
    gateResults: [],
    failure: null,
  }

  const nextAttempt = withCycleStart(record, queuedRepair, input.now)

  return {
    ...record,
    revision: record.revision + 1,
    state: 'running',
    activeStageId: fromStage.id,
    activeAttemptId: input.nextAttemptId,
    attempts: [...record.attempts, nextAttempt],
    artifacts,
    plan: decidedPlan,
    events: appendEvents(record, input.now, [
      decidedEvent,
      { type: 'attempt.queued', stageId: fromStage.id, attemptId: input.nextAttemptId },
    ]),
    nextFencingToken: input.fencingToken + 1,
  }
}

/**
 * Update the pending plan's role→model mapping before approval. Only legal while
 * awaiting approval and only for the open request, revision, and hash.
 */
export function updatePlanRoleModels(
  record: RunRecord,
  input: UpdatePlanRoleModelsInput,
): TransitionResult {
  if (record.state !== 'awaiting_approval') {
    return new TransitionError('illegal-state', 'Role models can only change while awaiting approval.')
  }

  const plan = record.plan

  if (plan === null || plan === undefined || plan.requestId === null) {
    return new TransitionError('stale-plan', 'The run has no open plan approval request.')
  }

  if (
    input.requestId !== plan.requestId ||
    input.planRevision !== plan.revision ||
    input.planHash !== plan.planHash
  ) {
    return new TransitionError('stale-plan', 'The role-model update targets a stale plan revision.')
  }

  if (input.nextPlanHash.length === 0) {
    return new TransitionError('invalid-plan', 'The updated plan needs a hash.')
  }

  const roleIds = plan.graph.roles.map(role => role.id).sort()
  const keys = Object.keys(input.roleModels).sort()

  if (roleIds.length !== keys.length || roleIds.some((id, index) => id !== keys[index])) {
    return new TransitionError(
      'invalid-plan',
      'Role-model selections must cover exactly the roles in the plan graph.',
    )
  }

  return {
    ...record,
    revision: record.revision + 1,
    plan: {
      ...plan,
      roleModels: { ...input.roleModels },
      planHash: input.nextPlanHash,
    },
    events: appendEvents(record, input.now, [
      { type: 'plan.models_changed', planRevision: plan.revision, planHash: input.nextPlanHash },
    ]),
  }
}

/** Reserve one ready task attempt: pending → running, with a fresh attempt id. */
export function reserveTaskAttempt(
  record: RunRecord,
  input: ReserveTaskAttemptInput,
): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError('illegal-state', `reserveTaskAttempt requires a running run, found "${record.state}".`)
  }

  const plan = record.plan

  if (plan === null || plan === undefined || plan.approvedAt === null) {
    return new TransitionError('invalid-plan', 'No approved plan is available for task dispatch.')
  }

  const stage = graphStageFor(record)

  if (stage === null || stage.graph === null || stage.graph === undefined) {
    return new TransitionError('illegal-state', 'No active Implement stage can execute tasks.')
  }

  const tasks = record.tasks ?? []
  const task = tasks.find(candidate => candidate.id === input.taskId)

  if (task === undefined) {
    return new TransitionError('missing-task', `Task "${input.taskId}" does not exist.`)
  }

  if (task.state !== 'pending') {
    return new TransitionError('task-not-ready', `Task "${input.taskId}" is ${task.state}, not pending.`)
  }

  const ready = readyTaskIds({
    graph: plan.graph,
    tasks: tasks.map(candidate => ({
      id: candidate.id,
      state: candidate.state,
      merged: candidate.merge.state === 'merged',
    })),
    capacity: stage.graph.maxConcurrency,
  })

  if (!ready.some(id => id === input.taskId)) {
    return new TransitionError(
      'task-not-ready',
      `Task "${input.taskId}" is not ready (dependencies, overlapping scope, or capacity).`,
    )
  }

  const tokenError = checkFencingToken(record, input.fencingToken)

  if (tokenError !== null) return tokenError

  if (
    (record.taskAttempts ?? []).some(attempt => attempt.id === input.attemptId) ||
    record.attempts.some(attempt => attempt.id === input.attemptId)
  ) {
    return new TransitionError('duplicate-attempt-id', `Attempt id "${input.attemptId}" is already used in this run.`)
  }

  const node = plan.graph.tasks.find(candidate => candidate.id === input.taskId)

  if (node === undefined) {
    return new TransitionError('missing-task', `Task "${input.taskId}" is missing from the plan graph.`)
  }

  const model = plan.roleModels[node.role]

  if (model === undefined) {
    return new TransitionError('invalid-plan', `Role "${node.role}" has no selected model.`)
  }

  const baseCommit = record.headCommit ?? record.worktree?.baseCommit ?? null

  if (baseCommit === null) {
    return new TransitionError('invalid-plan', 'No base commit is available for a task attempt.')
  }

  const dependsOnCommits: Record<string, string> = {}

  for (const dependency of node.dependsOn) {
    const dependencyTask = tasks.find(candidate => candidate.id === dependency)

    if (dependencyTask?.acceptedCommitId != null) {
      dependsOnCommits[dependency] = dependencyTask.acceptedCommitId
    }
  }

  const attempt: TaskAttempt = {
    id: input.attemptId,
    taskId: input.taskId,
    number: task.attempts + 1,
    fencingToken: input.fencingToken,
    state: 'queued',
    roleId: node.role,
    model,
    baseCommit,
    worktree: null,
    feedback: task.feedback,
    createdAt: input.now,
    startedAt: null,
    deadlineAt: null,
    finishedAt: null,
    summary: null,
    failure: null,
    gateResults: [],
    commitId: null,
    childSessionId: null,
    durationMs: 0,
    usage: null,
  }

  const updatedTask: TaskRecord = {
    ...task,
    state: 'running',
    attemptIds: [...task.attemptIds, input.attemptId],
    attempts: task.attempts + 1,
    baseCommit,
    dependsOnCommits,
    feedback: null,
    startedAt: task.startedAt ?? input.now,
    finishedAt: null,
  }

  return {
    ...record,
    revision: record.revision + 1,
    tasks: replaceTaskRecord(tasks, updatedTask),
    taskAttempts: [...(record.taskAttempts ?? []), attempt],
    events: appendEvents(record, input.now, [
      {
        type: 'task.dispatched',
        taskId: input.taskId,
        attemptId: input.attemptId,
        roleId: node.role,
        model,
      },
    ]),
    nextFencingToken: input.fencingToken + 1,
  }
}

/** Mark a reserved task attempt running once its own worktree exists. */
export function startTaskAttempt(
  record: RunRecord,
  input: StartTaskAttemptInput,
): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError('illegal-state', `startTaskAttempt requires a running run, found "${record.state}".`)
  }

  const attempt = taskAttemptById(record, input.attemptId)

  if (attempt === null) {
    return new TransitionError('missing-task-attempt', `Task attempt "${input.attemptId}" does not exist.`)
  }

  if (attempt.state !== 'queued') {
    return new TransitionError('illegal-state', `Task attempt "${attempt.id}" is ${attempt.state}, not queued.`)
  }

  const tasks = record.tasks ?? []
  const task = tasks.find(candidate => candidate.id === attempt.taskId)

  if (task === undefined) {
    return new TransitionError('missing-task', `Task "${attempt.taskId}" does not exist.`)
  }

  const updatedAttempt: TaskAttempt = {
    ...attempt,
    state: 'running',
    worktree: input.worktree,
    startedAt: input.now,
    deadlineAt: input.now + taskAttemptMaxMs(record, attempt.taskId),
    childSessionId: input.childSessionId ?? null,
  }

  const updatedTask: TaskRecord = {
    ...task,
    state: 'running',
    worktree: input.worktree,
    branch: input.branch,
  }

  return {
    ...record,
    revision: record.revision + 1,
    tasks: replaceTaskRecord(tasks, updatedTask),
    taskAttempts: replaceTaskAttempt(record.taskAttempts ?? [], updatedAttempt),
    events: appendEvents(record, input.now, [
      { type: 'task.started', taskId: attempt.taskId, attemptId: attempt.id },
    ]),
  }
}

/** Record the fresh child session that executes one running task attempt. */
export function attachTaskChild(
  record: RunRecord,
  input: AttachTaskChildInput,
): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError('illegal-state', `attachTaskChild requires a running run, found "${record.state}".`)
  }

  const attempt = taskAttemptById(record, input.attemptId)

  if (attempt === null) {
    return new TransitionError(
      'missing-task-attempt',
      `Task attempt "${input.attemptId}" does not exist.`,
    )
  }

  if (attempt.state !== 'running') {
    return new TransitionError(
      'illegal-state',
      `Task attempt "${attempt.id}" is ${attempt.state}, not running.`,
    )
  }

  if (attempt.childSessionId !== null) return record

  return {
    ...record,
    revision: record.revision + 1,
    taskAttempts: replaceTaskAttempt(record.taskAttempts ?? [], {
      ...attempt,
      childSessionId: input.childSessionId,
    }),
  }
}

/** Accept a task attempt: the task commit is ready for the integration queue. */
export function passTaskAttempt(
  record: RunRecord,
  input: PassTaskAttemptInput,
): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError('illegal-state', `passTaskAttempt requires a running run, found "${record.state}".`)
  }

  const attempt = taskAttemptById(record, input.attemptId)

  if (attempt === null) {
    return new TransitionError('missing-task-attempt', `Task attempt "${input.attemptId}" does not exist.`)
  }

  if (attempt.state !== 'running') {
    return new TransitionError('illegal-state', `Task attempt "${attempt.id}" is ${attempt.state}, not running.`)
  }

  const tasks = record.tasks ?? []
  const task = tasks.find(candidate => candidate.id === attempt.taskId)

  if (task === undefined) {
    return new TransitionError('missing-task', `Task "${attempt.taskId}" does not exist.`)
  }

  if (input.commitId.length === 0) {
    return new TransitionError('invalid-input', 'An accepted task attempt needs a commit id.')
  }

  const finishedAt = input.now
  const startedAt = attempt.startedAt ?? attempt.createdAt

  const updatedAttempt: TaskAttempt = {
    ...attempt,
    state: 'passed',
    finishedAt,
    summary: input.summary,
    gateResults: input.gateResults,
    failure: null,
    commitId: input.commitId,
    durationMs: Math.max(0, finishedAt - startedAt),
    usage: input.usage ?? attempt.usage ?? null,
  }

  const updatedTask: TaskRecord = {
    ...task,
    state: 'passed',
    acceptedAttemptId: attempt.id,
    acceptedCommitId: input.commitId,
    merge: { state: 'pending', commitId: null },
    feedback: null,
    finishedAt,
  }

  return {
    ...record,
    revision: record.revision + 1,
    tasks: replaceTaskRecord(tasks, updatedTask),
    taskAttempts: replaceTaskAttempt(record.taskAttempts ?? [], updatedAttempt),
    events: appendEvents(record, input.now, [
      {
        type: 'task.passed',
        taskId: task.id,
        attemptId: attempt.id,
        commitId: input.commitId,
      },
    ]),
  }
}

/**
 * Fail a task attempt. A retry returns the task to pending with feedback for a
 * fresh subagent; the attempt cap (or an immediate producer block) blocks the
 * run as needs-human.
 */
export function failTaskAttempt(
  record: RunRecord,
  input: FailTaskAttemptInput,
): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError('illegal-state', `failTaskAttempt requires a running run, found "${record.state}".`)
  }

  const attempt = taskAttemptById(record, input.attemptId)

  if (attempt === null) {
    return new TransitionError('missing-task-attempt', `Task attempt "${input.attemptId}" does not exist.`)
  }

  if (attempt.state !== 'running' && attempt.state !== 'queued') {
    return new TransitionError(
      'illegal-state',
      `Task attempt "${attempt.id}" is ${attempt.state}, not queued or running.`,
    )
  }

  const tasks = record.tasks ?? []
  const task = tasks.find(candidate => candidate.id === attempt.taskId)

  if (task === undefined) {
    return new TransitionError('missing-task', `Task "${attempt.taskId}" does not exist.`)
  }

  const code = input.failure.code
  const message = truncateFeedback(input.failure.message, code)
  const startedAt = attempt.startedAt ?? attempt.createdAt

  const updatedAttempt: TaskAttempt = {
    ...attempt,
    state: 'failed',
    finishedAt: input.now,
    failure: { code, message },
    durationMs: Math.max(0, input.now - startedAt),
    usage: input.usage ?? attempt.usage ?? null,
  }

  const taskAttempts = replaceTaskAttempt(record.taskAttempts ?? [], updatedAttempt)

  const failedEvent: JournalEventBody = {
    type: 'task.failed',
    taskId: task.id,
    attemptId: attempt.id,
    code,
    message,
  }

  const immediateBlock = code === 'producer-needs-input' || code === 'producer-blocked'
  const exhausted = task.attempts >= taskAttemptLimit(record, task.id)

  if (immediateBlock || exhausted) {
    const blockedTask: TaskRecord = {
      ...task,
      state: immediateBlock ? 'blocked' : 'failed',
      worktree: null,
      branch: null,
      feedback: message,
      finishedAt: input.now,
    }

    return blockTaskRun(
      record,
      replaceTaskRecord(tasks, blockedTask),
      taskAttempts,
      immediateBlock ? code : 'task-attempt-limit',
      immediateBlock ? message : taskCapMessage(record, task.id),
      input.now,
      [failedEvent],
    )
  }

  const retryTask: TaskRecord = {
    ...task,
    state: 'pending',
    worktree: null,
    branch: null,
    feedback: message,
  }

  return {
    ...record,
    revision: record.revision + 1,
    tasks: replaceTaskRecord(tasks, retryTask),
    taskAttempts,
    events: appendEvents(record, input.now, [failedEvent]),
  }
}

/** Start integrating one passed task into the run's integration branch. */
export function startTaskMerge(
  record: RunRecord,
  input: StartTaskMergeInput,
): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError('illegal-state', `startTaskMerge requires a running run, found "${record.state}".`)
  }

  const tasks = record.tasks ?? []
  const task = tasks.find(candidate => candidate.id === input.taskId)

  if (task === undefined) {
    return new TransitionError('missing-task', `Task "${input.taskId}" does not exist.`)
  }

  if (task.state !== 'passed' || task.merge.state !== 'pending') {
    return new TransitionError(
      'illegal-state',
      `Task "${input.taskId}" is not awaiting integration (state ${task.state}, merge ${task.merge.state}).`,
    )
  }

  if (tasks.some(candidate => candidate.merge.state === 'merging')) {
    return new TransitionError('illegal-state', 'An integration merge is already in progress.')
  }

  return {
    ...record,
    revision: record.revision + 1,
    tasks: replaceTaskRecord(tasks, { ...task, merge: { state: 'merging', commitId: null } }),
  }
}

/** Finish integrating a task: advance the run's integration head. */
export function completeTaskMerge(
  record: RunRecord,
  input: CompleteTaskMergeInput,
): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError('illegal-state', `completeTaskMerge requires a running run, found "${record.state}".`)
  }

  const tasks = record.tasks ?? []
  const task = tasks.find(candidate => candidate.id === input.taskId)

  if (task === undefined) {
    return new TransitionError('missing-task', `Task "${input.taskId}" does not exist.`)
  }

  if (task.merge.state !== 'merging') {
    return new TransitionError('illegal-state', `Task "${input.taskId}" is not merging.`)
  }

  return {
    ...record,
    revision: record.revision + 1,
    headCommit: input.mergedCommitId,
    tasks: replaceTaskRecord(tasks, {
      ...task,
      merge: { state: 'merged', commitId: input.mergedCommitId },
    }),
    events: appendEvents(record, input.now, [
      { type: 'task.merged', taskId: task.id, commitId: input.mergedCommitId },
    ]),
  }
}

/**
 * Integration failed (conflict or a failed combined retest). Repair inside the
 * approved scope with a fresh attempt, or block when the task's attempt cap is
 * reached. Dependents never started because the task is not merged yet.
 */
export function failTaskMerge(
  record: RunRecord,
  input: FailTaskMergeInput,
): TransitionResult {
  if (record.state !== 'running') {
    return new TransitionError('illegal-state', `failTaskMerge requires a running run, found "${record.state}".`)
  }

  const tasks = record.tasks ?? []
  const task = tasks.find(candidate => candidate.id === input.taskId)

  if (task === undefined) {
    return new TransitionError('missing-task', `Task "${input.taskId}" does not exist.`)
  }

  if (task.merge.state !== 'merging') {
    return new TransitionError('illegal-state', `Task "${input.taskId}" is not merging.`)
  }

  const message = truncateFeedback(input.message, 'gate-failed')
  const exhausted = task.attempts >= taskAttemptLimit(record, task.id)

  if (exhausted) {
    const blockedTask: TaskRecord = {
      ...task,
      state: 'failed',
      merge: { state: 'none', commitId: null },
      feedback: message,
      worktree: null,
      branch: null,
      finishedAt: input.now,
    }

    return blockTaskRun(
      record,
      replaceTaskRecord(tasks, blockedTask),
      record.taskAttempts ?? [],
      input.code,
      `Task "${task.id}" integration failed and its attempt limit is reached: ${message}`,
      input.now,
      [],
    )
  }

  const retryTask: TaskRecord = {
    ...task,
    state: 'pending',
    acceptedAttemptId: null,
    acceptedCommitId: null,
    merge: { state: 'none', commitId: null },
    feedback: message,
    worktree: null,
    branch: null,
    repairRounds: task.repairRounds + 1,
    startedAt: null,
    finishedAt: null,
  }

  return {
    ...record,
    revision: record.revision + 1,
    tasks: replaceTaskRecord(tasks, retryTask),
    events: appendEvents(record, input.now, [
      { type: 'task.invalidated', taskId: task.id, reason: message },
    ]),
  }
}

/**
 * Recovery: interrupt every queued/running task attempt and re-arm the task for
 * a fresh attempt. A merge in progress returns to pending. Exhausted tasks
 * block the run instead of spinning.
 */
export function interruptTaskAttempts(
  record: RunRecord,
  input: InterruptTaskAttemptsInput,
): TransitionResult {
  if (record.state !== 'running') return record

  const tasks = record.tasks ?? []
  const attempts = record.taskAttempts ?? []

  if (tasks.length === 0 && attempts.length === 0) return record

  const events: JournalEventBody[] = []
  let changed = false

  const nextAttempts = attempts.map(attempt => {
    if (attempt.state !== 'running' && attempt.state !== 'queued') return attempt

    changed = true
    events.push({
      type: 'task.failed',
      taskId: attempt.taskId,
      attemptId: attempt.id,
      code: 'interrupted',
      message: 'Task attempt was interrupted by a host or plugin restart.',
    })

    const startedAt = attempt.startedAt ?? attempt.createdAt

    return {
      ...attempt,
      state: 'failed' as const,
      finishedAt: input.now,
      failure: {
        code: 'interrupted' as const,
        message: 'Task attempt was interrupted by a host or plugin restart.',
      },
      durationMs: Math.max(0, input.now - startedAt),
    }
  })

  let exhaustedTask: string | null = null

  let nextTasks = tasks.map(task => {
    if (task.state === 'running') {
      changed = true

      if (task.attempts >= taskAttemptLimit(record, task.id)) {
        exhaustedTask = task.id

        return { ...task, state: 'failed' as const, worktree: null, branch: null, finishedAt: input.now }
      }

      return { ...task, state: 'pending' as const, worktree: null, branch: null }
    }

    if (task.merge.state === 'merging') {
      changed = true

      return { ...task, merge: { state: 'pending' as const, commitId: null } }
    }

    return task
  })

  if (!changed) return record

  if (exhaustedTask !== null) {
    return blockTaskRun(
      record,
      nextTasks,
      nextAttempts,
      'task-attempt-limit',
      taskCapMessage(record, exhaustedTask),
      input.now,
      events,
    )
  }

  return {
    ...record,
    revision: record.revision + 1,
    tasks: nextTasks,
    taskAttempts: nextAttempts,
    events: appendEvents(record, input.now, events),
  }
}
