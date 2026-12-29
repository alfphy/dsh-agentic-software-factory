import type {
  ArtifactFormat,
  CaptureSpec,
  ExecutableWorkflowTemplate,
  StageSpec,
  StageSpecV3,
  StageSpecV4,
  VerificationCommand,
  WorkflowTemplateV3,
  WorkflowTemplateV4,
} from '../workflow/contracts.ts'
import type { StartUnsupportedCode } from '../workflow/contracts.ts'
import { FULL_TEMPLATE_V4, LIGHT_TEMPLATE_V4 } from '../workflow/templates.ts'
import {
  canonicalPlanPayload,
  DEFAULT_TASK_MAX_ATTEMPT_MS,
  isProtectedTaskPath,
  parseTaskGraph,
  protectedScopeCoverage,
  PROTECTED_TASK_PATHS,
  readyTaskIds,
  validatePlanForSupport,
  writeScopeAllows,
} from '../workflow/plan.ts'
import type { PlanSpecArtifact, PlanSupport, TaskGraph, TaskNode } from '../workflow/plan.ts'
import { checkStartSupport } from '../workflow/catalog.ts'
import { resolveRunStages } from '../workflow/verification.ts'
import {
  artifactIdFromIdentityHash,
  artifactIdentityPayload,
  buildResultSchema,
  checkArtifactContent,
  countNonWhitespaceChars,
  findMarkdownSection,
  scanMarkdownSections,
  utf8ByteLength,
  validateResultDraft,
} from '../artifacts/index.ts'
import type { ResultSchema, StructuredValue } from '../artifacts/index.ts'
import type { GateSpec } from '../workflow/contracts.ts'
import type {
  ArtifactRef,
  AttemptFailureCode,
  GateResult,
  GitHubPullRequestRef,
  JournalEvent,
  PlanState,
  RunDelivery,
  RunRecord,
  StageAttempt,
  TaskAttempt,
  WorktreeBinding,
} from './records.ts'
import { MAX_FEEDBACK_CHARS, isActiveArtifact, isActiveRunState, isTerminalRunState } from './records.ts'
import { buildStagePrompt, buildTaskPrompt } from './prompt.ts'
import type {
  PromptInputArtifact,
  RetryAttemptContext,
  RetryContext,
} from './prompt.ts'
import {
  buildCaptainFinal,
  buildCaptainKickoff,
  buildCaptainStageFailed,
  buildCaptainStagePassed,
} from './captain.ts'
import type { CaptainArtifact } from './captain.ts'
import type {
  CommandRunResult,
  EnginePorts,
  GitHubAvailability,
  GitHubDeliveryOutcome,
  StageActivation,
  StageResult,
  StageTokenUsage,
} from './ports.ts'
import type { PlanSubmissionInput } from './transitions.ts'
import {
  TransitionError,
  attachTaskChild,
  beginExecution,
  blockRun,
  cancelRun,
  completeTaskMerge,
  failTaskAttempt,
  failTaskMerge,
  interruptRunningAttempt,
  interruptTaskAttempts,
  isTransitionError,
  newRunRecord,
  nextScheduledAction,
  passTaskAttempt,
  promoteAttempt,
  recordAttemptActivity,
  recordAttemptFailure,
  recordAttemptNeedsRevision,
  recordAttemptPass,
  recordPlanDecision,
  recordRunDelivery,
  reserveTaskAttempt,
  startTaskAttempt,
  startTaskMerge,
  takeLease,
  updatePlanRoleModels,
} from './transitions.ts'
import type { TransitionResult } from './transitions.ts'

/**
 * The execution engine (plan section 5).
 *
 * The engine is the only writer of run records. Every mutation of one run is
 * serialized through that run's queue and committed with the revision the
 * engine read; no queue is held while awaiting a model, a command, or a root
 * creation. Result validation, gates, hashing, and blob storage run outside
 * the run queue; only the final transition and its CAS write are serialized.
 * Gates are always re-evaluated by the engine, a `completed` producer status
 * never skips a gate, and no record field is ever mutated in place.
 */

const MAX_CAS_ATTEMPTS = 5
const MAX_GATE_REASON_CHARS = 2000
const MAX_COMMAND_EXCERPT_CHARS = 1000
const MAX_GATE_EVIDENCE_CHARS = 8000

/** Prior evidence attached to retries, in the order the next attempt should read it. */
const RETRY_EVIDENCE_NAMES = ['review.md', 'implementation.md', 'test-report.md', 'implement.diff']

/**
 * The bound workspace's subdirectory relative to the repository root, in POSIX
 * form. Host path separators are normalized only to compute this prefix; file
 * identities from git are never rewritten.
 */
function worktreeSubdirectory(binding: WorktreeBinding): string {
  const normalize = (value: string): string => value.replace(/\\/g, '/').replace(/\/+$/, '')
  const path = normalize(binding.path)
  const root = normalize(binding.workspaceRoot ?? binding.path)

  if (root === path) return ''

  if (root.startsWith(`${path}/`)) return root.slice(path.length + 1)

  return ''
}

/**
 * Protected paths are workspace-relative; changed-file paths are repo-relative.
 * Prefix them with the workspace subdirectory so a nested workspace still
 * protects its `.factory` and CI paths.
 */
function workspaceProtectedPaths(
  binding: WorktreeBinding | null | undefined,
  protectedPaths: readonly string[],
): readonly string[] {
  if (binding === null || binding === undefined) return protectedPaths

  const prefix = worktreeSubdirectory(binding)

  if (prefix.length === 0) return protectedPaths

  return protectedPaths.map(protectedPath => `${prefix}/${protectedPath}`)
}

/** Typed engine errors; `src/factory/app` maps these to route errors. */
export type EngineErrorCode =
  | StartUnsupportedCode
  | 'invalid-input'
  | 'workspace-not-found'
  | 'active-run-conflict'
  | 'run-not-found'
  | 'stale-revision'
  | 'stale-plan'
  | 'engine-disposed'
  | 'storage-failed'
  | 'workspace-not-git'
  | 'workspace-dirty'
  | 'verification-config-missing'
  | 'verification-config-invalid'
  | 'worktree-unavailable'
  | 'github-preflight'
  | 'github-unavailable'
  | 'capability-unavailable'
  | 'root-unavailable'

export class EngineError extends Error {
  readonly code: EngineErrorCode
  /** Set for field-specific `invalid-input` errors. */
  readonly field: string | null

  constructor(code: EngineErrorCode, message: string, field: string | null = null) {
    super(message)
    this.name = 'EngineError'
    this.code = code
    this.field = field
  }
}

export interface StartRunInput {
  readonly workspaceId: string
  readonly workItemId: string
  readonly prompt: string
  readonly templateId: string
  readonly approvalMode: string
  readonly sessionMode: string
  /** v3+: delivery choice. Absent means local publish. */
  readonly delivery?: StartDeliveryInput | undefined
  /** Optional Work Item title used as the pull request title. */
  readonly title?: string | undefined
  /** v3+: workflow-role model keys (planner/implementer/reviewer). */
  readonly roleModels?: Readonly<Record<string, string>> | undefined
}

export interface StartDeliveryInput {
  readonly mode: string
  readonly draft?: boolean | undefined
  readonly baseBranch?: string | null | undefined
  readonly remote?: string | null | undefined
}

export interface CancelRunRequest {
  readonly runId: string
  readonly expectedRevision: number
  /** When set, the run must belong to this workspace. */
  readonly workspaceId?: string
}

export interface DecidePlanInput {
  readonly runId: string
  readonly expectedRevision: number
  readonly requestId: string
  readonly planRevision: number
  readonly planHash: string
  readonly outcome: 'approve' | 'request_changes' | 'reject'
  readonly message?: string | null | undefined
  /** When set, the run must belong to this workspace. */
  readonly workspaceId?: string
}

export interface SetPlanRoleModelsInput {
  readonly runId: string
  readonly expectedRevision: number
  readonly requestId: string
  readonly planRevision: number
  readonly planHash: string
  readonly roleModels: Readonly<Record<string, string>>
  readonly workspaceId?: string
}

/**
 * A result envelope for one attempt. Activation results carry `stopReason`,
 * `structured`, and `diagnostic`; the engine itself supplies `timedOut` when a
 * deadline fires, and `error` when an activation cannot start or rejects.
 */
export interface ExecutionResultEnvelope {
  readonly stopReason?: string
  readonly structured?: StructuredValue
  readonly diagnostic?: string
  readonly error?: string
  readonly timedOut?: boolean
}

/** `accepted` means this call consumed the outcome; the other two never write. */
export type ResultClassification = 'accepted' | 'duplicate' | 'stale'

/** Diagnostic events for a host logger; the engine never throws from its sink. */
export interface EngineDiagnostic {
  readonly message: string
  readonly runId: string | null
  readonly attemptId: string | null
  readonly detail: string | null
}

export type DiagnosticSink = (diagnostic: EngineDiagnostic) => void

export interface EngineOptions {
  readonly ports: EnginePorts
  /** Executable templates; defaults to Light and Full v4. */
  readonly templates?: readonly ExecutableWorkflowTemplate[] | undefined
  readonly onDiagnostic?: DiagnosticSink | undefined
}

/** Options for {@link createEngine}, which already carries the ports. */
export interface EngineExtras {
  readonly templates?: readonly ExecutableWorkflowTemplate[] | undefined
  readonly onDiagnostic?: DiagnosticSink | undefined
}

interface RunContext {
  tail: Promise<void>
  driving: boolean
  driveRequested: boolean
  timerCancel: (() => void) | null
  timerAt: number | null
}

type CasBuild =
  | { readonly kind: 'write'; readonly record: RunRecord }
  | { readonly kind: 'noop'; readonly record: RunRecord }
  | { readonly kind: 'rejected'; readonly error: TransitionError }
  | { readonly kind: 'nothing'; readonly classification: ResultClassification }

type MutationOutcome =
  | { readonly kind: 'committed'; readonly record: RunRecord }
  | { readonly kind: 'noop'; readonly record: RunRecord }
  | { readonly kind: 'rejected'; readonly error: TransitionError }
  | { readonly kind: 'stale' }

interface AttemptFailureOutcome {
  readonly kind: 'failure'
  readonly code: AttemptFailureCode
  readonly message: string
}

interface AttemptPassOutcome {
  readonly kind: 'pass'
  readonly summary: string
  readonly artifacts: readonly ArtifactRef[]
  readonly gateResults: readonly GateResult[]
  /** Implementation commit produced or verified by this pass (v3). */
  readonly commitId: string | null
  /** Accepted content, already in memory, for the Captain's stage notice. */
  readonly outputContents: readonly CaptainArtifact[]
  /** v4 plan stage: validated graph, role models, hash, and spec artifacts. */
  readonly plan?: PlanSubmissionInput | undefined
}

interface AttemptRevisionOutcome {
  readonly kind: 'needs_revision'
  readonly summary: string
  /** Bounded review findings forwarded to the repair target. */
  readonly feedback: string
  readonly artifacts: readonly ArtifactRef[]
  readonly gateResults: readonly GateResult[]
  readonly commitId: string | null
  readonly outputContents: readonly CaptainArtifact[]
}

type AttemptOutcome = AttemptFailureOutcome | AttemptPassOutcome | AttemptRevisionOutcome

type TaskAttemptOutcome =
  | {
      readonly kind: 'pass'
      readonly summary: string
      readonly commitId: string
      readonly gateResults: readonly GateResult[]
    }
  | { readonly kind: 'failure'; readonly code: AttemptFailureCode; readonly message: string }

type EffectiveEnvelope =
  | { readonly kind: 'timeout' }
  | { readonly kind: 'error'; readonly message: string }
  | {
      readonly kind: 'result'
      readonly stopReason: string
      readonly structured: StructuredValue | undefined
      readonly diagnostic: string | undefined
    }

type ActivationSettlement =
  | { readonly kind: 'result'; readonly result: StageResult }
  | { readonly kind: 'rejected'; readonly message: string }
  | { readonly kind: 'aborted' }

interface OutputHash {
  readonly sha256: string
  readonly bytes: number
}

interface FailedGate {
  readonly gateId: string
  readonly reasons: readonly string[]
}

interface StagedContent {
  readonly content: string
  readonly format: ArtifactFormat
}

interface AttemptLocation {
  readonly record: RunRecord
  readonly attempt: StageAttempt
}

/** Per-attempt activity-aware deadline state, owned by the engine. */
interface AttemptActivity {
  readonly attemptId: string
  readonly runId: string
  readonly maxAttemptMs: number
  effectiveDeadline: number | null
  /** Latest activity callback time, even when its persistence is throttled. */
  lastActivityAt: number | null
  lastPersistedAt: number
  readonly unsubscribe: () => void
  timerCancel: (() => void) | null
}

interface EnvelopeBuilder {
  stopReason: string
  structured?: StructuredValue
  diagnostic?: string
}

function truncateCodePoints(text: string, maxChars: number): string {
  const chars = [...text]

  if (chars.length <= maxChars) return text

  return chars.slice(0, maxChars).join('')
}

function truncateUtf8Bytes(text: string, maxBytes: number): string {
  if (utf8ByteLength(text) <= maxBytes) return text

  const parts: string[] = []
  let bytes = 0

  for (const char of text) {
    const charBytes = utf8ByteLength(char)

    if (bytes + charBytes > maxBytes) break

    parts.push(char)
    bytes += charBytes
  }

  return parts.join('')
}

/**
 * A capture's byte budget bounds the evidence stored for later stages, not
 * whether the stage itself succeeded. Oversized captured content is truncated
 * with a visible notice so readers know to inspect the commit/worktree for the
 * complete change.
 */
function boundCapturedContent(
  name: string,
  content: string,
  commitId: string,
  maxBytes: number,
): string {
  const bytes = utf8ByteLength(content)

  if (bytes <= maxBytes) return content

  const notice = `[${name} truncated: the full change is ${bytes} bytes; the ${maxBytes}-byte evidence budget keeps the excerpt below. The complete change is in commit ${commitId}; inspect the worktree files for the rest.]\n\n`
  const noticeBytes = utf8ByteLength(notice)

  if (noticeBytes >= maxBytes) return truncateUtf8Bytes(notice, maxBytes)

  return `${notice}${truncateUtf8Bytes(content, maxBytes - noticeBytes)}`
}

/** Generated reports must fit the same artifact gate the stage has to pass. */
function reportByteBudget(stage: StageSpec, name: string): number {
  for (const gate of stage.gates) {
    if (gate.type === 'artifact' && gate.artifact === name) return gate.checks.maxBytes
  }

  return 65_536
}

function boundReport(content: string, name: string, maxBytes: number): string {
  const bytes = utf8ByteLength(content)

  if (bytes <= maxBytes) return content

  const notice = `\n\n[${name} truncated: the generated report is ${bytes} bytes; the ${maxBytes}-byte artifact gate keeps only this excerpt. Reduce the number of tasks or commands, or shorten their titles or output.]`
  const noticeBytes = utf8ByteLength(notice)

  if (noticeBytes >= maxBytes) return truncateUtf8Bytes(`[${name} truncated]\n`, maxBytes)

  return `${truncateUtf8Bytes(content, maxBytes - noticeBytes)}${notice}`
}

const MAX_PR_TITLE_CHARS = 120
const MAX_PR_BODY_CHARS = 60_000

function pullRequestTitle(record: RunRecord): string {
  const fromDelivery = record.delivery?.title?.trim()

  const firstPromptLine = record.prompt
    .split('\n')
    .map(line => line.trim())
    .find(line => line.length > 0)

  const source =
    fromDelivery !== undefined && fromDelivery.length > 0
      ? fromDelivery
      : firstPromptLine ?? `Software Factory run ${record.number}`

  return truncateCodePoints(source.replace(/\s+/g, ' '), MAX_PR_TITLE_CHARS)
}

function gateFailureMessage(failedGates: readonly FailedGate[]): string {
  const parts: string[] = []

  for (const failed of failedGates) {
    const reasons = failed.reasons.length > 0 ? failed.reasons.join('; ') : 'no reason given'
    parts.push(`Gate "${failed.gateId}" failed: ${reasons}`)
  }

  return truncateCodePoints(parts.join(' | '), MAX_FEEDBACK_CHARS)
}

function commandOutputExcerpt(result: CommandRunResult): string {
  const stderr = result.stderr.trim()
  const stdout = result.stdout.trim()
  const source = stderr.length > 0 ? stderr : stdout

  if (source.length === 0) return ''

  return ` Output: ${truncateCodePoints(source, MAX_COMMAND_EXCERPT_CHARS)}`
}

function commandGateReasons(gate: Extract<GateSpec, { type: 'command' }>, result: CommandRunResult): string[] {
  const prefix = `Command gate "${gate.id}"`
  const excerpt = commandOutputExcerpt(result)
  let reason: string | null = null

  if (result.spawnError !== undefined) {
    reason = `${prefix} could not start: ${result.spawnError}.`
  } else if (result.timedOut) {
    reason = `${prefix} timed out after ${gate.timeoutMs} ms.`
  } else if (result.signal !== null) {
    reason = `${prefix} was terminated by signal ${result.signal}.`
  } else if (result.exitCode === null) {
    reason = `${prefix} exited without a status.`
  } else if (result.exitCode !== 0) {
    reason = `${prefix} exited with code ${result.exitCode}.`
  }

  if (reason === null) return []

  return [truncateCodePoints(`${reason}${excerpt}`, MAX_GATE_REASON_CHARS)]
}

function commandEvidence(
  gate: Extract<GateSpec, { type: 'command' }>,
  cwd: string,
  result: CommandRunResult,
): string {
  const parts: string[] = [
    `argv ${JSON.stringify(gate.argv)}`,
    `cwd ${cwd}`,
    `exitCode ${result.exitCode === null ? 'null' : String(result.exitCode)}`,
    `signal ${result.signal === null ? 'null' : result.signal}`,
    `timedOut ${result.timedOut ? 'true' : 'false'}`,
    `truncated ${result.truncated ? 'true' : 'false'}`,
  ]

  if (result.spawnError !== undefined) parts.push(`spawnError ${result.spawnError}`)

  parts.push(`stdout ${JSON.stringify(result.stdout)}`, `stderr ${JSON.stringify(result.stderr)}`)

  return truncateUtf8Bytes(parts.join('; '), gate.maxOutputBytes)
}

const REPORT_OUTPUT_EXCERPT_CHARS = 2000

function buildTestReport(
  record: RunRecord,
  stage: StageSpec,
  gates: readonly Extract<GateSpec, { type: 'command' }>[],
  results: ReadonlyMap<
    string,
    {
      readonly gate: Extract<GateSpec, { type: 'command' }>
      readonly result: CommandRunResult
      readonly gateResult: GateResult
    }
  >,
  passed: number,
): string {
  const lines: string[] = [
    '# Test report',
    '',
    '## Summary',
    '',
    `- Run: ${record.id}`,
    `- Stage: ${stage.id}`,
    `- Implementation commit: ${record.headCommit ?? 'none'}`,
    `- Commands: ${gates.length} (passed ${passed}, failed ${gates.length - passed})`,
    '',
    '## Commands',
  ]

  for (const gate of gates) {
    const entry = results.get(gate.id)
    const result = entry?.result
    const gateResult = entry?.gateResult
    const output = result === undefined ? '' : result.stderr.trim() || result.stdout.trim()

    lines.push(
      '',
      `### ${gate.id}`,
      '',
      `- argv: ${JSON.stringify(gate.argv)}`,
      `- exitCode: ${result?.exitCode === null || result?.exitCode === undefined ? 'null' : String(result.exitCode)}`,
      `- signal: ${result?.signal ?? 'null'}`,
      `- timedOut: ${result?.timedOut === true ? 'true' : 'false'}`,
      `- truncated: ${result?.truncated === true ? 'true' : 'false'}`,
      `- status: ${gateResult?.status ?? 'fail'}`,
      '',
      '~~~~text',
      truncateCodePoints(output, REPORT_OUTPUT_EXCERPT_CHARS),
      '~~~~',
    )
  }

  return boundReport(`${lines.join('\n')}\n`, 'test-report.md', reportByteBudget(stage, 'test-report.md'))
}

function buildDeliveryReport(record: RunRecord, stage: StageSpec): string {
  const active = record.artifacts.filter(isActiveArtifact)

  const attemptsFor = (stageId: string): readonly StageAttempt[] =>
    record.attempts.filter(attempt => attempt.stageId === stageId)

  const latestReview = attemptsFor('review').at(-1)

  const reviewOutcome =
    latestReview === undefined
      ? 'No independent review (Light has none by design).'
      : latestReview.state === 'passed'
        ? 'pass'
        : latestReview.state === 'needs_revision'
          ? 'needs_revision'
          : latestReview.state

  const lines: string[] = [
    '# Delivery',
    '',
    '## Summary',
    '',
    `- Run: ${record.id}`,
    `- Template: ${record.templateId} (version ${record.templateVersion})`,
    `- Branch: ${record.worktree?.branch ?? 'not recorded'}`,
    `- Base commit: ${record.worktree?.baseCommit ?? record.headCommit ?? 'not recorded'}`,
    `- Implementation commit: ${record.headCommit ?? 'not recorded'}`,
    `- Repair rounds: ${record.repairRounds ?? 0}`,
    `- Stage: ${stage.id}`,
    '',
    '## Verification',
    '',
    `- Review outcome: ${reviewOutcome}`,
  ]

  if (record.verification !== null && record.verification !== undefined) {
    for (const command of record.verification) {
      lines.push(`- Verification command ${command.id}: ${JSON.stringify(command.argv)}`)
    }
  }

  lines.push('', '## Artifacts', '')

  for (const artifact of active) {
    lines.push(`- ${artifact.name}: sha256 ${artifact.sha256}, ${artifact.bytes} bytes`)
  }

  return `${lines.join('\n')}\n`
}

function buildTaskImplementationReport(record: RunRecord, plan: PlanState, stage: StageSpec): string {
  const lines: string[] = [
    '# Implementation',
    '',
    '## Summary',
    '',
    `- Run: ${record.id}`,
    `- Stage: ${stage.id}`,
    `- Plan revision: ${plan.revision}`,
    `- Plan hash: ${plan.planHash}`,
    `- Integration head: ${record.headCommit ?? 'not recorded'}`,
    `- Tasks: ${plan.graph.tasks.length}`,
    '',
    '## Tasks',
  ]

  const tasks = record.tasks ?? []

  for (const node of plan.graph.tasks) {
    const task = tasks.find(candidate => candidate.id === node.id)
    const role = plan.graph.roles.find(candidate => candidate.id === node.role)
    const model = plan.roleModels[node.role] ?? 'not recorded'
    const attempts = (record.taskAttempts ?? []).filter(attempt => attempt.taskId === node.id)

    lines.push(
      '',
      `### ${node.id} — ${node.title}`,
      '',
      `- Role: ${role?.name ?? node.role} (${node.role})`,
      `- Selected model: ${model}`,
      `- Attempts: ${attempts.length}`,
      `- Accepted attempt: ${task?.acceptedAttemptId ?? 'none'}`,
      `- Accepted commit: ${task?.acceptedCommitId ?? 'none'}`,
      `- Merged commit: ${task?.merge.commitId ?? 'none'}`,
      `- Title: ${node.title}`,
    )

    if (task?.feedback != null && task.feedback.length > 0) {
      lines.push(`- Last failure feedback: ${truncateCodePoints(task.feedback, 500)}`)
    }
  }

  return boundReport(`${lines.join('\n')}\n`, 'implementation.md', reportByteBudget(stage, 'implementation.md'))
}

/** A recovered record that takes a new lease epoch and appends `run.recovered`. */
function recoveredRecord(record: RunRecord, owner: string, now: number): RunRecord {
  const leased = takeLease(record, { owner })

  const event: JournalEvent = {
    type: 'run.recovered',
    stageId: record.activeStageId,
    attemptId: null,
    seq: record.events.length + 1,
    at: now,
    runId: record.id,
  }

  return {
    ...leased,
    revision: record.revision + 1,
    events: [...record.events, event],
  }
}

export class ExecutionEngine {
  private readonly ports: EnginePorts
  private readonly templates: readonly ExecutableWorkflowTemplate[]
  private readonly diagnose: DiagnosticSink
  private readonly cache = new Map<string, RunRecord>()
  private readonly contexts = new Map<string, RunContext>()
  private readonly activity = new Map<string, AttemptActivity>()
  private readonly controllers = new Map<string, AbortController>()
  private readonly taskControllers = new Map<string, AbortController>()
  private readonly runTaskControllers = new Map<string, AbortController>()
  private readonly stageDeadlineCancels = new Map<string, () => void>()
  private readonly accepting = new Set<string>()
  private readonly liveRoots = new Set<string>()
  private readonly ownedRunIds = new Set<string>()
  private readonly recoveredRunIds = new Set<string>()
  private readonly finalizedRunIds = new Set<string>()
  private readonly inFlight = new Set<Promise<void>>()
  private idleWaiters: (() => void)[] = []
  private pendingTimers = 0
  private disposed = false
  private disposePromise: Promise<void> | null = null
  private loaded = false
  private loading: Promise<void> | null = null
  private startTail: Promise<void> = Promise.resolve()

  constructor(options: EngineOptions) {
    this.ports = options.ports
    this.templates = options.templates ?? [LIGHT_TEMPLATE_V4, FULL_TEMPLATE_V4]
    this.diagnose = options.onDiagnostic ?? (() => undefined)
  }

  /** Validate and create a queued run, then drive it. Never creates a record on failure. */
  start(input: StartRunInput): Promise<RunRecord> {
    return this.track(this.startInternal(input))
  }

  /**
   * Cancel a queued, running, or blocked run. `expectedRevision` is checked
   * against the current record before any write; terminal runs are returned
   * unchanged only when the revision still matches.
   */
  cancel(input: CancelRunRequest): Promise<RunRecord> {
    return this.track(this.cancelInternal(input))
  }

  /**
   * Record one human plan decision (approve / request changes / reject) bound
   * to the open request, revision, plan hash, and run revision.
   */
  decidePlan(input: DecidePlanInput): Promise<RunRecord> {
    return this.track(this.decidePlanInternal(input))
  }

  /** Update the pending plan's role→model mapping while awaiting approval. */
  setPlanRoleModels(input: SetPlanRoleModelsInput): Promise<RunRecord> {
    return this.track(this.setPlanRoleModelsInternal(input))
  }

  /** Host plan-role support (presets, model catalog, default route). */
  async planSupport(): Promise<PlanSupport> {
    const support = this.ports.agent.listPlanSupport

    if (support === undefined) {
      throw new EngineError('capability-unavailable', 'The host does not expose plan-role support.')
    }

    return support.call(this.ports.agent)
  }

  /** Validate requested workflow-role model keys against the live host catalog. */
  private async validateStartRoleModels(
    roleModels: Readonly<Record<string, string>> | undefined,
  ): Promise<void> {
    if (roleModels === undefined) return

    const entries = Object.entries(roleModels)

    if (entries.length === 0) return

    const supportFunction = this.ports.agent.listPlanSupport

    if (supportFunction === undefined) {
      throw new EngineError(
        'capability-unavailable',
        'Workflow role model selection needs the host model catalog.',
      )
    }

    let support: PlanSupport

    try {
      support = await supportFunction.call(this.ports.agent)
    } catch (error) {
      throw new EngineError(
        'capability-unavailable',
        `The host model catalog could not be read: ${error instanceof Error ? error.message : String(error)}`,
      )
    }

    const modelKeys = new Set(support.models.map(model => `${model.provider}/${model.model}`))
    const allowedRoles = new Set(['planner', 'implementer', 'reviewer'])

    for (const [role, key] of entries) {
      if (!allowedRoles.has(role)) {
        throw new EngineError(
          'invalid-input',
          `Unknown workflow role "${role}".`,
          `roleModels.${role}`,
        )
      }

      if (!modelKeys.has(key)) {
        throw new EngineError(
          'invalid-input',
          `Model "${key}" for workflow role "${role}" is not in the host catalog.`,
          `roleModels.${role}`,
        )
      }
    }
  }

  /** Load persisted runs and recover every non-terminal queued/running run. */
  recover(): Promise<void> {
    return this.track(this.recoverInternal())
  }

  /**
   * The single entry point for an attempt result. It returns `accepted` only
   * for the first acceptance that commits; duplicate and stale envelopes never
   * write, never bump the revision, and never change the cached record object.
   */
  acceptExecutionResult(
    attemptId: string,
    envelope: ExecutionResultEnvelope,
  ): Promise<ResultClassification> {
    return this.track(this.acceptInternal(attemptId, envelope))
  }

  /** Resolve when no tracked engine work and no scheduled engine timer remain. */
  whenIdle(): Promise<void> {
    if (this.inFlight.size === 0 && this.pendingTimers === 0) return Promise.resolve()

    return new Promise(resolve => {
      this.idleWaiters.push(resolve)
    })
  }

  /**
   * Stop timers and activations and release live roots without writing terminal
   * state, so the next load recovers the same interruption.
   */
  dispose(): Promise<void> {
    if (this.disposePromise === null) this.disposePromise = this.disposeInternal()

    return this.disposePromise
  }

  async get(runId: string): Promise<RunRecord | null> {
    await this.ensureLoaded()

    return this.cache.get(runId) ?? null
  }

  async list(workspaceId?: string): Promise<readonly RunRecord[]> {
    await this.ensureLoaded()

    const all = [...this.cache.values()]

    return workspaceId === undefined ? all : all.filter(record => record.workspaceId === workspaceId)
  }

  /** Read one accepted artifact's exact bytes through the artifact port. */
  async readArtifact(ref: ArtifactRef): Promise<Uint8Array> {
    return this.ports.artifacts.get(ref)
  }

  /** Resolve a workspace through the workspace port (used by read routes). */
  async resolveWorkspace(workspaceId: string): Promise<{ readonly path: string } | null> {
    return this.ports.workspaces.resolve(workspaceId)
  }

  /** GitHub availability (gh/auth/remote/branches) for one linked workspace. */
  async githubAvailability(workspaceId: string): Promise<GitHubAvailability> {
    this.requireNonEmpty(workspaceId, 'workspaceId')

    const github = this.ports.github

    if (github === undefined) {
      throw new EngineError('github-unavailable', 'The host does not expose GitHub integration.')
    }

    const workspace = await this.ports.workspaces.resolve(workspaceId)

    if (workspace === null) {
      throw new EngineError('workspace-not-found', `Workspace "${workspaceId}" was not found.`)
    }

    return github.availability(workspace.path)
  }

  /** Retry push/PR delivery for an already completed GitHub delivery run. */
  async retryDelivery(runId: string): Promise<RunRecord> {
    if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')

    this.requireNonEmpty(runId, 'runId')
    await this.ensureLoaded()

    const record = this.cache.get(runId)

    if (record === undefined) {
      throw new EngineError('run-not-found', `Run "${runId}" was not found.`)
    }

    if (record.state !== 'completed' || record.delivery?.mode !== 'github-pr') {
      throw new EngineError(
        'invalid-input',
        'Only a completed GitHub pull request run can retry delivery.',
      )
    }

    if (this.ports.github === undefined) {
      throw new EngineError('github-unavailable', 'The host does not expose GitHub integration.')
    }

    await this.deliverGitHubRun(record)

    return this.cache.get(runId) ?? record
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  private async startInternal(input: StartRunInput): Promise<RunRecord> {
    if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')
    this.requireNonEmpty(input.workspaceId, 'workspaceId')
    this.requireNonEmpty(input.workItemId, 'workItemId')

    if (input.prompt.trim().length === 0) {
      throw new EngineError('invalid-input', 'prompt must be a non-empty string.', 'prompt')
    }

    const support = checkStartSupport({
      templateId: input.templateId,
      approvalMode: input.approvalMode,
      sessionMode: input.sessionMode,
    })

    if (!support.ok) throw new EngineError(support.code, support.message)

    const template = this.templates.find(candidate => candidate.id === input.templateId)

    if (template === undefined) {
      throw new EngineError(
        'unsupported-template',
        `Workflow template "${input.templateId}" is not configured in this engine.`,
      )
    }

    if (template.version === 2 && input.roleModels !== undefined) {
      throw new EngineError(
        'invalid-input',
        'Legacy Plan runs do not accept workflow role model selections.',
        'roleModels',
      )
    }

    await this.validateStartRoleModels(input.roleModels)

    const record = await this.withStartGate(async () => {
      if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')

      const workspace = await this.ports.workspaces.resolve(input.workspaceId)

      if (workspace === null) {
        throw new EngineError('workspace-not-found', `Workspace "${input.workspaceId}" was not found.`)
      }

      await this.ensureLoaded()

      if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')

      let highestNumber = 0
      let activeConflict = false

      for (const existing of this.cache.values()) {
        if (existing.workspaceId !== input.workspaceId) continue

        if (existing.workItemId !== input.workItemId) continue

        if (isActiveRunState(existing.state)) activeConflict = true

        if (existing.number > highestNumber) highestNumber = existing.number
      }

      if (activeConflict) {
        throw new EngineError(
          'active-run-conflict',
          `Work item "${input.workItemId}" already has an active run in workspace "${input.workspaceId}".`,
        )
      }

      const preparedGitHub =
        template.version === 2
          ? { delivery: undefined, github: undefined }
          : await this.preflightGitHubStart(input, workspace.path)

      const runId = this.ports.ids.nextRunId()
      let worktree: WorktreeBinding | null = null
      let verification: readonly VerificationCommand[] | null = null
      let skipHooks = false
      let createdTemplate: ExecutableWorkflowTemplate = template

      if (template.version !== 2) {
        const prepared = await this.prepareV3Start(template, workspace.path, runId)
        worktree = prepared.worktree
        verification = prepared.verification
        skipHooks = prepared.skipHooks === true

        if (template.version === 4) {
          // SAFETY: prepareV3Start resolves the v4 template's own stages in order.
          createdTemplate = { ...template, stages: prepared.stages as readonly StageSpecV4[] }
        } else {
          // SAFETY: prepareV3Start resolves the v3 template's own stages in order.
          createdTemplate = { ...template, stages: prepared.stages as readonly StageSpecV3[] }
        }
      }

      const created = newRunRecord(
        {
          workspaceId: input.workspaceId,
          workspacePath: workspace.path,
          number: highestNumber + 1,
          workItemId: input.workItemId,
          prompt: input.prompt,
        },
        createdTemplate,
        { runId, owner: this.ports.ids.owner() },
        this.ports.clock.now(),
        {
          worktree,
          verification,
          skipHooks,
          agentModels: input.roleModels,
          delivery: preparedGitHub.delivery,
          approvalMode: input.approvalMode === 'human' ? 'human' : 'auto',
        },
      )

      try {
        await this.ports.records.create(created)
      } catch (error) {
        if (worktree !== null) await this.discardStartWorktree(worktree, workspace.path)

        throw new EngineError(
          'storage-failed',
          `Run record "${created.id}" could not be created: ${error instanceof Error ? error.message : String(error)}`,
        )
      }

      this.cache.set(created.id, created)
      this.ownedRunIds.add(created.id)

      return created
    })

    if (!this.disposed) this.kick(record.id)

    return record
  }

  /**
   * v3 start preflight: available write-capable child, a clean git repository,
   * a valid committed verification config, then one branch + worktree for the
   * run. Any failure throws a typed EngineError and leaves no new worktree.
   */
  /**
   * Validate GitHub pull-request delivery before any worktree or snapshot is
   * created. Pull-request mode requires a clean, checked-out branch with a
   * detected remote.
   */
  private async preflightGitHubStart(
    input: StartRunInput,
    workspacePath: string,
  ): Promise<{
    readonly delivery: RunDelivery | undefined
  }> {
    const requestedMode = input.delivery?.mode

    if (requestedMode !== undefined && requestedMode !== 'local' && requestedMode !== 'github-pr') {
      throw new EngineError(
        'invalid-input',
        `Delivery mode must be "local" or "github-pr", found "${requestedMode}".`,
        'delivery.mode',
      )
    }

    const mode = requestedMode === 'github-pr' ? 'github-pr' : 'local'
    const needsGitHub = mode === 'github-pr'
    const rawTitle = input.title?.trim()
    const title = rawTitle !== undefined && rawTitle.length > 0 ? rawTitle : undefined

    if (!needsGitHub) {
      if (requestedMode !== 'local') return { delivery: undefined }

      const local: RunDelivery =
        title === undefined ? { mode: 'local' } : { mode: 'local', title }

      return { delivery: local }
    }

    const github = this.ports.github

    if (github === undefined) {
      throw new EngineError(
        'github-unavailable',
        'The host does not expose GitHub integration.',
      )
    }

    const worktreePort = this.ports.worktree

    if (mode === 'github-pr') {
      if (worktreePort === undefined) {
        throw new EngineError('github-unavailable', 'Pull request delivery needs git worktree support.')
      }

      const git = await worktreePort.inspect(workspacePath)

      if (!git.isRepository || !git.clean || git.headCommit === null) {
        throw new EngineError(
          'github-preflight',
          'Pull request delivery requires a clean git workspace with a commit; commit or clean the working tree and try again.',
        )
      }
    }

    let availability: GitHubAvailability

    try {
      availability = await github.availability(workspacePath)
    } catch (error) {
      throw new EngineError(
        'github-unavailable',
        `GitHub availability could not be read: ${error instanceof Error ? error.message : String(error)}`,
      )
    }

    if (availability.repository === null) {
      throw new EngineError(
        'github-preflight',
        'No GitHub remote was detected for this workspace.',
      )
    }

    if (!availability.gh.installed) {
      throw new EngineError(
        'github-unavailable',
        availability.gh.message ?? 'The gh CLI is not installed.',
      )
    }

    if (!availability.gh.authenticated) {
      throw new EngineError(
        'github-unavailable',
        availability.gh.message ??
          'The gh CLI is not authenticated; run "gh auth login" and check again.',
      )
    }

    if (availability.branch === null) {
      throw new EngineError(
        'github-preflight',
        'Pull request delivery requires a checked-out branch, not a detached HEAD.',
      )
    }

    const baseBranch = input.delivery?.baseBranch?.trim() || availability.branch

    if (
      baseBranch === null ||
      baseBranch === undefined ||
      baseBranch.length === 0 ||
      !availability.branches.includes(baseBranch)
    ) {
      throw new EngineError(
        'github-preflight',
        `The pull request base branch "${baseBranch ?? ''}" is not available in this repository.`,
      )
    }

    const requestedRemote = input.delivery?.remote?.trim()

    if (
      requestedRemote !== undefined &&
      requestedRemote.length > 0 &&
      requestedRemote !== availability.repository.remote
    ) {
      throw new EngineError(
        'github-preflight',
        `Remote "${requestedRemote}" was not detected; the configured remote is "${availability.repository.remote}".`,
      )
    }

    const deliveryBase: RunDelivery = {
      mode: 'github-pr',
      draft: input.delivery?.draft === true,
      baseBranch,
      remote: availability.repository.remote,
    }

    const delivery: RunDelivery =
      title === undefined ? deliveryBase : { ...deliveryBase, title }

    return { delivery }
  }

  private async prepareV3Start(
    template: WorkflowTemplateV3 | WorkflowTemplateV4,
    workspacePath: string,
    runId: string,
  ): Promise<{
    readonly stages: readonly StageSpecV3[]
    readonly worktree: WorktreeBinding
    readonly verification: readonly VerificationCommand[]
    readonly skipHooks?: boolean
  }> {
    const worktreePort = this.ports.worktree
    const configPort = this.ports.config

    if (worktreePort === undefined || configPort === undefined) {
      throw new EngineError(
        'capability-unavailable',
        'Light and Full runs need git worktree and verification-config support from the host.',
      )
    }

    const capabilities = this.ports.agent.checkCapabilities()

    if (!capabilities.ok) throw new EngineError('capability-unavailable', capabilities.message)

    const writeCapabilities = this.ports.agent.checkWriteCapabilities?.()

    if (writeCapabilities !== undefined && !writeCapabilities.ok) {
      throw new EngineError('capability-unavailable', writeCapabilities.message)
    }

    if (template.version === 4) {
      // Every graph task attempt pins a model route, so refuse a host that
      // cannot do it now instead of failing each task later.
      const modelCapabilities = this.ports.agent.checkModelCapabilities?.()

      if (modelCapabilities !== undefined && !modelCapabilities.ok) {
        throw new EngineError('capability-unavailable', modelCapabilities.message)
      }

      const support = this.ports.agent.listPlanSupport

      if (support === undefined) {
        throw new EngineError(
          'capability-unavailable',
          'Light and Full v4 runs need host plan-role support (role presets and a model catalog).',
        )
      }

      const planSupport = await support.call(this.ports.agent)
      const modelKeys = new Set(planSupport.models.map(model => `${model.provider}/${model.model}`))

      if (planSupport.presets.length === 0) {
        throw new EngineError(
          'capability-unavailable',
          'Light and Full v4 runs need at least one supported role preset on the host.',
        )
      }

      if (!modelKeys.has(planSupport.defaultModel)) {
        throw new EngineError(
          'capability-unavailable',
          'The host default model is not in the advertised model catalog for Light and Full v4 runs.',
        )
      }
    }

    const git = await worktreePort.inspect(workspacePath)
    let baseCommit = git.isRepository && git.clean ? git.headCommit : null
    let startedFromSnapshot = false

    if (baseCommit === null) {
      const snapshot = worktreePort.snapshot

      if (snapshot === undefined) {
        if (!git.isRepository) {
          throw new EngineError(
            'workspace-not-git',
            `Workspace "${workspacePath}" is not a git repository; Light and Full runs need a git worktree.`,
          )
        }

        if (git.headCommit === null) {
          throw new EngineError(
            'workspace-not-git',
            `Workspace "${workspacePath}" has no commit to start a run from.`,
          )
        }

        throw new EngineError(
          'workspace-dirty',
          `Workspace "${workspacePath}" has uncommitted changes; commit or ignore them before starting a run.`,
        )
      }

      try {
        baseCommit = await snapshot.call(worktreePort, workspacePath)
      } catch (error) {
        throw new EngineError(
          'worktree-unavailable',
          `The workspace could not be prepared for a run: ${error instanceof Error ? error.message : String(error)}`,
        )
      }

      if (baseCommit.length === 0) {
        throw new EngineError(
          'worktree-unavailable',
          `Workspace "${workspacePath}" produced no snapshot commit to start a run from.`,
        )
      }

      startedFromSnapshot = true
    }

    let worktree: WorktreeBinding

    try {
      worktree = await worktreePort.create({
        workspacePath,
        runId,
        baseCommit,
        snapshot: startedFromSnapshot,
      })
    } catch (error) {
      throw new EngineError(
        'worktree-unavailable',
        `A run worktree could not be created: ${error instanceof Error ? error.message : String(error)}`,
      )
    }

    // The verification contract is read from the run's snapshot, not the main
    // checkout. A fresh project may have no config: the run then has no
    // verification commands, and Test records that instead of refusing to start.
    const read = await configPort.readVerificationConfig(
      worktree.workspaceRoot ?? worktree.path,
    )

    if (read.kind === 'invalid') {
      await this.discardStartWorktree(worktree, workspacePath)
      throw new EngineError('verification-config-invalid', read.message)
    }

    const commands = read.kind === 'ok' ? read.commands : []
    const skipHooks = read.kind === 'ok' && read.skipHooks === true
    const worstCaseMs = commands.reduce((total, command) => total + command.timeoutMs, 0)

    for (const stage of template.stages) {
      if (stage.kind !== 'checks') continue

      if (worstCaseMs > stage.limits.maxAttemptMs) {
        await this.discardStartWorktree(worktree, workspacePath)

        throw new EngineError(
          'verification-config-invalid',
          `The verification commands can take up to ${worstCaseMs} ms in the worst case, which exceeds the "${stage.name}" stage attempt limit of ${stage.limits.maxAttemptMs} ms. Reduce command timeouts or the number of commands.`,
        )
      }
    }

    const resolved = {
      stages: resolveRunStages(template.stages, commands),
      worktree,
      verification: commands,
    }

    return skipHooks ? { ...resolved, skipHooks: true } : resolved
  }

  /** Remove a start-only worktree and its unused branch; failures are ignored. */
  private async discardStartWorktree(binding: WorktreeBinding, workspacePath: string): Promise<void> {
    const port = this.ports.worktree

    if (port === undefined) return

    await port
      .remove(binding, workspacePath, { force: true, deleteBranch: true })
      .catch(() => undefined)
  }

  private requireNonEmpty(value: string, field: string): void {
    if (value.length === 0) {
      throw new EngineError('invalid-input', `${field} must be a non-empty string.`, field)
    }
  }

  private async withStartGate<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.startTail
    let release: () => void = () => undefined
    this.startTail = new Promise<void>(resolve => {
      release = () => resolve()
    })
    await previous

    try {
      return await work()
    } finally {
      release()
    }
  }

  // ---------------------------------------------------------------------------
  // Cancel
  // ---------------------------------------------------------------------------

  private async cancelInternal(input: CancelRunRequest): Promise<RunRecord> {
    if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')
    this.requireNonEmpty(input.runId, 'runId')

    if (!Number.isInteger(input.expectedRevision)) {
      throw new EngineError('invalid-input', 'expectedRevision must be an integer.', 'expectedRevision')
    }

    await this.ensureLoaded()

    return this.withRunQueue(input.runId, async () => {
      for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
        if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')

        const current = await this.currentRecord(input.runId)

        if (current === null || (input.workspaceId !== undefined && current.workspaceId !== input.workspaceId)) {
          throw new EngineError('run-not-found', `Run "${input.runId}" was not found.`)
        }

        if (current.revision !== input.expectedRevision) {
          throw new EngineError(
            'stale-revision',
            `Run "${input.runId}" is at revision ${current.revision}; the expected revision ${input.expectedRevision} is stale.`,
          )
        }

        const next = cancelRun(current, { now: this.ports.clock.now() })

        if (next === current) return current

        const previousActive = current.activeAttemptId

        try {
          await this.ports.records.update(current, next)
        } catch (error) {
          const reloaded = await this.reloadRecord(input.runId)

          if (reloaded === null || (input.workspaceId !== undefined && reloaded.workspaceId !== input.workspaceId)) {
            throw new EngineError('run-not-found', `Run "${input.runId}" was not found.`)
          }

          if (reloaded.revision === current.revision) {
            throw new EngineError(
              'storage-failed',
              `Run "${input.runId}" could not be updated: ${error instanceof Error ? error.message : String(error)}`,
            )
          }

          this.cache.set(reloaded.id, reloaded)
          this.afterCommit(reloaded)
          continue
        }

        this.cache.set(next.id, next)
        this.afterCommit(next)

        if (previousActive !== null) this.abortAttempt(previousActive)

        this.abortRunTaskAttempts(next)

        return next
      }

      throw new EngineError(
        'storage-failed',
        `Run "${input.runId}" could not be updated after ${MAX_CAS_ATTEMPTS} attempts.`,
      )
    })
  }

  // ---------------------------------------------------------------------------
  // Plan decisions and role models
  // ---------------------------------------------------------------------------

  private async decidePlanInternal(input: DecidePlanInput): Promise<RunRecord> {
    if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')
    this.requireNonEmpty(input.runId, 'runId')
    this.requireNonEmpty(input.requestId, 'requestId')

    if (!Number.isInteger(input.expectedRevision)) {
      throw new EngineError('invalid-input', 'expectedRevision must be an integer.', 'expectedRevision')
    }

    await this.ensureLoaded()

    return this.withRunQueue(input.runId, async () => {
      for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
        if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')

        const current = await this.currentRecord(input.runId)

        if (current === null || (input.workspaceId !== undefined && current.workspaceId !== input.workspaceId)) {
          throw new EngineError('run-not-found', `Run "${input.runId}" was not found.`)
        }

        if (current.revision !== input.expectedRevision) {
          throw new EngineError(
            'stale-revision',
            `Run "${input.runId}" is at revision ${current.revision}; the expected revision ${input.expectedRevision} is stale.`,
          )
        }

        // A decision that starts a stage needs a live root. A run that waited at
        // the plan gate across a host restart has not resumed it yet.
        if (input.outcome !== 'reject') await this.ensureRootResumed(current)

        const next = recordPlanDecision(current, {
          requestId: input.requestId,
          planRevision: input.planRevision,
          planHash: input.planHash,
          outcome: input.outcome,
          message: input.message ?? null,
          now: this.ports.clock.now(),
          nextAttemptId: this.ports.ids.nextAttemptId(),
          fencingToken: current.nextFencingToken,
        })

        if (isTransitionError(next)) {
          if (next.code === 'stale-plan' || (next.code === 'illegal-state' && current.state !== 'awaiting_approval')) {
            throw new EngineError('stale-plan', next.message)
          }

          throw new EngineError('invalid-input', next.message)
        }

        try {
          await this.ports.records.update(current, next)
        } catch (error) {
          const reloaded = await this.reloadRecord(input.runId)

          if (reloaded === null) {
            throw new EngineError('run-not-found', `Run "${input.runId}" was not found.`)
          }

          if (reloaded.revision === current.revision) {
            throw new EngineError(
              'storage-failed',
              `Run "${input.runId}" could not be updated: ${error instanceof Error ? error.message : String(error)}`,
            )
          }

          this.cache.set(reloaded.id, reloaded)
          this.afterCommit(reloaded)
          continue
        }

        this.cache.set(next.id, next)
        this.afterCommit(next)

        if (next.state === 'running') this.kick(next.id)

        return next
      }

      throw new EngineError(
        'storage-failed',
        `Run "${input.runId}" could not be updated after ${MAX_CAS_ATTEMPTS} attempts.`,
      )
    })
  }

  /**
   * Make the run root live before a transition starts a stage child. A root
   * that cannot resume refuses the action with a typed error and leaves the
   * record untouched, so the human decision stays open.
   */
  private async ensureRootResumed(record: RunRecord): Promise<void> {
    const rootId = record.session.mainSessionId

    if (rootId === null || this.liveRoots.has(rootId)) return

    let resumed: 'resumed' | 'unavailable'

    try {
      resumed = await this.ports.agent.resumeRoot(rootId)
    } catch (error) {
      this.report(
        'Run root resume failed.',
        record.id,
        null,
        error instanceof Error ? error.message : String(error),
      )
      resumed = 'unavailable'
    }

    if (resumed !== 'resumed') {
      throw new EngineError(
        'root-unavailable',
        `Run root session "${rootId}" could not be resumed; the run cannot continue until it is available.`,
      )
    }

    this.liveRoots.add(rootId)
  }

  private async setPlanRoleModelsInternal(input: SetPlanRoleModelsInput): Promise<RunRecord> {
    if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')
    this.requireNonEmpty(input.runId, 'runId')
    this.requireNonEmpty(input.requestId, 'requestId')

    if (!Number.isInteger(input.expectedRevision)) {
      throw new EngineError('invalid-input', 'expectedRevision must be an integer.', 'expectedRevision')
    }

    await this.ensureLoaded()

    const support = await this.planSupport()

    return this.withRunQueue(input.runId, async () => {
      for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
        if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')

        const current = await this.currentRecord(input.runId)

        if (current === null || (input.workspaceId !== undefined && current.workspaceId !== input.workspaceId)) {
          throw new EngineError('run-not-found', `Run "${input.runId}" was not found.`)
        }

        if (current.revision !== input.expectedRevision) {
          throw new EngineError(
            'stale-revision',
            `Run "${input.runId}" is at revision ${current.revision}; the expected revision ${input.expectedRevision} is stale.`,
          )
        }

        const plan = current.plan

        if (plan === null || plan === undefined) {
          throw new EngineError('stale-plan', 'The run has no plan.')
        }

        const verificationIds = (current.verification ?? []).map(command => command.id)
        const issues = validatePlanForSupport(plan.graph, input.roleModels, support, verificationIds)

        if (issues.length > 0) {
          throw new EngineError(
            'invalid-input',
            `Role models were rejected: ${issues.map(issue => issue.message).join('; ')}`,
            'roleModels',
          )
        }

        const nextPlanHash = await this.ports.hash.sha256Hex(
          canonicalPlanPayload({ graph: plan.graph, roleModels: input.roleModels, spec: plan.spec }),
        )

        const next = updatePlanRoleModels(current, {
          requestId: input.requestId,
          planRevision: input.planRevision,
          planHash: input.planHash,
          roleModels: input.roleModels,
          nextPlanHash,
          now: this.ports.clock.now(),
        })

        if (isTransitionError(next)) {
          if (next.code === 'stale-plan' || (next.code === 'illegal-state' && current.state !== 'awaiting_approval')) {
            throw new EngineError('stale-plan', next.message)
          }

          throw new EngineError('invalid-input', next.message)
        }

        try {
          await this.ports.records.update(current, next)
        } catch (error) {
          const reloaded = await this.reloadRecord(input.runId)

          if (reloaded === null) {
            throw new EngineError('run-not-found', `Run "${input.runId}" was not found.`)
          }

          if (reloaded.revision === current.revision) {
            throw new EngineError(
              'storage-failed',
              `Run "${input.runId}" could not be updated: ${error instanceof Error ? error.message : String(error)}`,
            )
          }

          this.cache.set(reloaded.id, reloaded)
          this.afterCommit(reloaded)
          continue
        }

        this.cache.set(next.id, next)
        this.afterCommit(next)

        return next
      }

      throw new EngineError(
        'storage-failed',
        `Run "${input.runId}" could not be updated after ${MAX_CAS_ATTEMPTS} attempts.`,
      )
    })
  }

  // ---------------------------------------------------------------------------
  // Recovery
  // ---------------------------------------------------------------------------

  private async recoverInternal(): Promise<void> {
    if (this.disposed) throw new EngineError('engine-disposed', 'The run engine has been disposed.')

    await this.ensureLoaded()

    const candidates = [...this.cache.values()]
      .filter(
        record =>
          isActiveRunState(record.state) &&
          !this.ownedRunIds.has(record.id) &&
          !this.recoveredRunIds.has(record.id),
      )
      .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))

    for (const record of candidates) {
      if (this.disposed) return
      await this.recoverRun(record.id)
      this.recoveredRunIds.add(record.id)
    }

    for (const record of candidates) {
      if (this.disposed) return
      const current = this.cache.get(record.id)

      if (current !== undefined && isActiveRunState(current.state)) this.kick(record.id)
    }

    // A run that completed before a restart may not have been published yet;
    // try the safe fast-forward and then remove the worktree.
    for (const record of this.cache.values()) {
      if (record.state === 'completed' && record.templateVersion >= 3) {
        if (record.delivery?.mode === 'github-pr') {
          const status = record.github?.delivery?.status

          if (status !== 'failed' && status !== 'succeeded') await this.deliverGitHubRun(record)
        } else {
          await this.publishCompletedRun(record)
        }

        await this.removeRunWorktree(record)
      }
    }
  }

  private async recoverRun(runId: string): Promise<void> {
    const initial = this.cache.get(runId)

    if (initial === undefined || !isActiveRunState(initial.state)) return

    // A waiting plan gate needs no root resume: the same record, revision and
    // open request survive a restart and the human can still decide it.
    if (initial.state === 'awaiting_approval') return

    const rootId = initial.session.mainSessionId
    let resumedRoot = false

    if (rootId !== null) {
      let resumed: 'resumed' | 'unavailable'

      try {
        resumed = await this.ports.agent.resumeRoot(rootId)
      } catch (error) {
        this.report(
          'Run root resume failed.',
          runId,
          null,
          error instanceof Error ? error.message : String(error),
        )
        resumed = 'unavailable'
      }

      if (resumed !== 'resumed') {
        const message = `Run root session "${rootId}" could not be resumed; the run was blocked instead of creating a replacement root.`

        const blocked = await this.applyTransition(runId, current =>
          isActiveRunState(current.state)
            ? blockRun(current, { code: 'root-unavailable', message, now: this.ports.clock.now() })
            : current,
        )

        if (blocked.kind === 'rejected') {
          this.report('Root-unavailable block was refused.', runId, null, blocked.error.message)
        }

        return
      }

      resumedRoot = true
      this.liveRoots.add(rootId)
    }

    const outcome = await this.applyTransition(runId, current => this.buildRecoveredRecord(current))

    if (outcome.kind === 'rejected') {
      const error = outcome.error
      this.report('Recovery transition was refused.', runId, null, error.message)
      await this.applyTransition(runId, current =>
        isActiveRunState(current.state)
          ? blockRun(current, {
              code: 'invalid-state',
              message: truncateCodePoints(
                `Recovery could not continue the run: ${error.message}`,
                MAX_FEEDBACK_CHARS,
              ),
              now: this.ports.clock.now(),
            })
          : current,
      )
    }

    if (resumedRoot && rootId !== null && (outcome.kind === 'noop' || outcome.kind === 'stale')) {
      const current = this.cache.get(runId)

      if (current !== undefined && !isActiveRunState(current.state)) this.releaseRootSession(rootId)
    }
  }

  private buildRecoveredRecord(current: RunRecord): TransitionResult {
    if (!isActiveRunState(current.state)) return current

    const now = this.ports.clock.now()
    const owner = this.ports.ids.owner()

    if (current.state === 'running') {
      const active = current.attempts.find(candidate => candidate.id === current.activeAttemptId)

      if (active === undefined) {
        return new TransitionError('illegal-state', 'A running run has no active attempt.')
      }

      if (active.state === 'running') {
        const activeStage = current.stages.find(stage => stage.id === active.stageId)

        if (activeStage?.graph !== null && activeStage?.graph !== undefined) {
          const interrupted = interruptTaskAttempts(current, { now })

          if (isTransitionError(interrupted)) return interrupted

          if (interrupted.state === 'blocked') return interrupted

          if (interrupted === current) return recoveredRecord(current, owner, now)

          // interruptTaskAttempts already advanced the revision once; add the
          // recovery lease and journal event without a second bump.
          const leased = takeLease(interrupted, { owner })

          const recovered: JournalEvent = {
            type: 'run.recovered',
            stageId: current.activeStageId,
            attemptId: null,
            seq: interrupted.events.length + 1,
            at: now,
            runId: current.id,
          }

          return { ...leased, events: [...interrupted.events, recovered] }
        }

        const interrupted = interruptRunningAttempt(current, {
          now,
          nextAttemptId: this.ports.ids.nextAttemptId(),
          fencingToken: current.nextFencingToken,
        })

        if (isTransitionError(interrupted)) return interrupted

        if (interrupted === current) {
          return new TransitionError('illegal-state', 'Recovery could not interrupt the active attempt.')
        }

        // A retry attempt stays running and takes the lease; a blocking result keeps lease null.
        return interrupted.state === 'running' ? takeLease(interrupted, { owner }) : interrupted
      }

      if (active.state === 'queued') return recoveredRecord(current, owner, now)

      return new TransitionError(
        'illegal-state',
        `The active attempt is "${active.state}" and cannot be recovered.`,
      )
    }

    return recoveredRecord(current, owner, now)
  }

  // ---------------------------------------------------------------------------
  // Result acceptance
  // ---------------------------------------------------------------------------

  private async acceptInternal(
    attemptId: string,
    envelope: ExecutionResultEnvelope,
  ): Promise<ResultClassification> {
    if (this.disposed) return 'stale'

    if (!this.loaded) await this.ensureLoaded()

    if (this.disposed) return 'stale'

    const found = this.findAttempt(attemptId)

    if (found === null) return 'stale'

    const initial = this.classifyResult(found.record, attemptId, this.accepting.has(attemptId))

    if (initial !== 'accept') return initial

    this.accepting.add(attemptId)

    try {
      const runId = found.record.id
      const attempt = found.attempt
      const stage = found.record.stages.find(candidate => candidate.id === attempt.stageId)

      if (stage === undefined) {
        this.report('The active attempt has no stage contract.', runId, attemptId, null)

        return 'stale'
      }

      const controller = this.controllerFor(attemptId)
      const effective = this.effectiveEnvelope(attempt, envelope)
      let outcome: AttemptOutcome

      try {
        outcome = await this.computeOutcome(found.record, stage, attempt, effective, controller.signal)
      } catch (error) {
        outcome = this.failure(
          'execution-failed',
          `Attempt result processing failed: ${error instanceof Error ? error.message : String(error)}`,
        )
      }

      if (this.disposed) return 'stale'

      const committed = await this.commitOutcome(runId, attemptId, outcome)

      if (committed === 'accepted') {
        this.releaseActivity(attemptId)
        // The attempt is settled; aborting also stops a child that is still running
        // (deadline timeout, or a result accepted out-of-band by a test).
        controller.abort()
        await this.notifyAttemptOutcome(runId, attemptId, outcome)
        this.kick(runId)
      }

      return committed
    } finally {
      this.accepting.delete(attemptId)
    }
  }

  private findAttempt(attemptId: string): AttemptLocation | null {
    let fallback: AttemptLocation | null = null

    for (const record of this.cache.values()) {
      const attempt = record.attempts.find(candidate => candidate.id === attemptId)

      if (attempt === undefined) continue

      if (record.activeAttemptId === attemptId) return { record, attempt }

      if (fallback === null) fallback = { record, attempt }
    }

    return fallback
  }

  /**
   * Classify an envelope against the record without writing. Only an active
   * running attempt that is not already being accepted can proceed. An attempt
   * cancelled or interrupted (by recovery) is stale; an attempt settled by a
   * result, and any concurrent duplicate while it is being accepted, is a
   * duplicate; an unknown or never-started attempt is stale.
   */
  private classifyResult(
    record: RunRecord,
    attemptId: string,
    accepting: boolean,
  ): 'accept' | ResultClassification {
    const attempt = record.attempts.find(candidate => candidate.id === attemptId)

    if (attempt === undefined) return 'stale'

    if (record.activeAttemptId === attemptId) {
      if (attempt.state !== 'running') return 'stale'

      return accepting ? 'duplicate' : 'accept'
    }

    if (attempt.state === 'queued') return 'stale'

    if (attempt.state === 'cancelled') return 'stale'

    if (attempt.state === 'failed' && attempt.failure !== null && attempt.failure.code === 'interrupted') {
      return 'stale'
    }

    if (
      attempt.state === 'passed' ||
      attempt.state === 'failed' ||
      attempt.state === 'blocked' ||
      attempt.state === 'needs_revision'
    ) {
      return 'duplicate'
    }

    return 'stale'
  }

  private effectiveEnvelope(attempt: StageAttempt, envelope: ExecutionResultEnvelope): EffectiveEnvelope {
    if (envelope.timedOut === true) return { kind: 'timeout' }

    // A watcher's in-memory deadline tracks activity more closely than the
    // throttled persisted `attempt.deadlineAt`; engine-owned and unwatched
    // attempts keep the persisted wall-clock deadline.
    const activity = this.activity.get(attempt.id)
    const deadline = activity === undefined ? attempt.deadlineAt : activity.effectiveDeadline

    if (deadline !== null && this.ports.clock.now() >= deadline) {
      return { kind: 'timeout' }
    }

    if (envelope.error !== undefined) {
      return {
        kind: 'error',
        message: envelope.error.length > 0 ? envelope.error : 'The stage activation failed.',
      }
    }

    return {
      kind: 'result',
      stopReason: envelope.stopReason ?? '',
      structured: envelope.structured,
      diagnostic: envelope.diagnostic,
    }
  }

  private async computeOutcome(
    record: RunRecord,
    stage: StageSpec,
    attempt: StageAttempt,
    effective: EffectiveEnvelope,
    signal: AbortSignal,
  ): Promise<AttemptOutcome> {
    if (effective.kind === 'timeout') {
      return this.failure('execution-timeout', `Attempt "${attempt.id}" exceeded its deadline.`)
    }

    if (effective.kind === 'error') return this.failure('execution-failed', effective.message)

    if (effective.stopReason !== 'completed') {
      const diagnostic =
        effective.diagnostic === undefined || effective.diagnostic.length === 0
          ? ''
          : ` Diagnostic: ${effective.diagnostic}`

      return this.failure(
        'execution-failed',
        `Stage activation stopped with reason "${effective.stopReason}".${diagnostic}`,
      )
    }

    const validation = validateResultDraft(effective.structured, {
      runId: record.id,
      stage,
      attemptId: attempt.id,
    })

    if (!validation.ok || validation.draft === null) {
      return this.failure(
        'invalid-result',
        `Structured result was rejected: ${validation.reasons.join('; ')}`,
      )
    }

    const draft = validation.draft

    if (draft.producerStatus !== 'completed') {
      const reason = draft.reason ?? draft.summary

      if (draft.producerStatus === 'needs_input') return this.failure('producer-needs-input', reason)

      if (draft.producerStatus === 'blocked') return this.failure('producer-blocked', reason)

      return this.failure('producer-failed', reason)
    }

    const contents = new Map<string, StagedContent>()

    for (const output of draft.outputs) {
      contents.set(output.name, { content: output.content, format: 'markdown' })
    }

    const outputContents: CaptainArtifact[] = []

    for (const output of stage.outputs) {
      const staged = contents.get(output.name)

      if (staged === undefined) continue

      outputContents.push({
        name: output.name,
        bytes: utf8ByteLength(staged.content),
        sha256: await this.ports.hash.sha256Hex(staged.content),
        content: staged.content,
      })
    }

    let planSubmission: PlanSubmissionInput | undefined

    if (stage.plan !== null && stage.plan !== undefined && stage.plan.producesGraph === true) {
      const parsed = parseTaskGraph(draft.plan)

      if (!parsed.ok || parsed.graph === null) {
        return this.failure(
          'invalid-result',
          `Plan graph was rejected: ${parsed.issues.map(issue => `${issue.path}: ${issue.message}`).join('; ')}`,
        )
      }

      // Re-check protected paths against the workspace's position in the
      // repository: the planner writes repo-relative scopes, while protected
      // paths (`.factory/config.json`, CI files) are workspace-relative.
      const contractProtectedPaths =
        record.stages.find(
          candidate => candidate.graph !== null && candidate.graph !== undefined,
        )?.graph?.protectedPaths ?? PROTECTED_TASK_PATHS

      const mappedProtectedPaths = workspaceProtectedPaths(
        record.worktree,
        contractProtectedPaths,
      )

      for (const taskNode of parsed.graph.tasks) {
        const covered = protectedScopeCoverage(taskNode.writeScope, mappedProtectedPaths)

        if (covered.length > 0) {
          return this.failure(
            'invalid-result',
            `Task "${taskNode.id}" write scope covers a protected path: ${covered.join(', ')}.`,
          )
        }
      }

      const support = this.ports.agent.listPlanSupport

      if (support === undefined) {
        return this.failure('execution-failed', 'The host does not expose plan-role support.')
      }

      let planSupport: PlanSupport

      try {
        planSupport = await support.call(this.ports.agent)
      } catch (error) {
        return this.failure(
          'execution-failed',
          `Plan-role support could not be read: ${error instanceof Error ? error.message : String(error)}`,
        )
      }

      const roleModels = this.defaultRoleModels(parsed.graph, planSupport)
      const verificationIds = (record.verification ?? []).map(command => command.id)
      const issues = validatePlanForSupport(parsed.graph, roleModels, planSupport, verificationIds)

      if (issues.length > 0) {
        return this.failure(
          'invalid-result',
          `Plan roles/models were rejected: ${issues.map(issue => `${issue.path}: ${issue.message}`).join('; ')}`,
        )
      }

      // Worst-case task checks must fit the task attempt budget, or the task
      // can never pass while its checks are still within their timeouts.
      const implementStage = record.stages.find(
        candidate => candidate.graph !== null && candidate.graph !== undefined,
      )

      const defaultTaskAttemptMs =
        implementStage?.graph?.maxAttemptMs ?? DEFAULT_TASK_MAX_ATTEMPT_MS

      const verificationById = new Map(
        (record.verification ?? []).map(command => [command.id, command]),
      )

      for (const taskNode of parsed.graph.tasks) {
        const worstCaseMs = taskNode.checks.reduce(
          (total, checkId) => total + (verificationById.get(checkId)?.timeoutMs ?? 0),
          0,
        )

        const budgetMs = taskNode.limits?.maxAttemptMs ?? defaultTaskAttemptMs

        if (worstCaseMs > budgetMs) {
          return this.failure(
            'invalid-result',
            `Task "${taskNode.id}" checks can take up to ${worstCaseMs} ms in the worst case, which exceeds its attempt budget of ${budgetMs} ms. Raise the task's maxAttemptMs or reduce the checks' timeouts.`,
          )
        }
      }

      const spec = this.planSpecArtifacts(record, stage.id)

      const planHash = await this.ports.hash.sha256Hex(
        canonicalPlanPayload({ graph: parsed.graph, roleModels, spec }),
      )

      const revision = (record.plan?.revision ?? 0) + 1

      planSubmission = {
        graph: parsed.graph,
        roleModels,
        planHash,
        spec,
        requestId: record.approvalMode === 'human' ? `plan-request-${record.id}-${revision}` : null,
      }
    }

    const gateResults: GateResult[] = []
    const failedGates: FailedGate[] = []
    const cwd = this.stageCwd(record)

    for (const gate of stage.gates) {
      if (gate.type !== 'artifact') continue

      const staged = contents.get(gate.artifact)

      // An optional artifact that was not produced is not enforced.
      if (gate.required === false && staged === undefined) continue

      const content = staged?.content ?? ''

      const hash = {
        sha256: await this.ports.hash.sha256Hex(content),
        bytes: utf8ByteLength(content),
      }

      const result = this.evaluateArtifactGate(gate, content, hash)
      gateResults.push(result)

      if (result.status === 'fail') failedGates.push({ gateId: gate.id, reasons: result.reasons })
    }

    for (const gate of stage.gates) {
      if (gate.type !== 'command') continue

      const result = await this.evaluateCommandGate(gate, cwd, signal)
      gateResults.push(result)

      if (result.status === 'fail') failedGates.push({ gateId: gate.id, reasons: result.reasons })
    }

    if (failedGates.length > 0) return this.failure('gate-failed', gateFailureMessage(failedGates))

    let commitId: string | null = record.headCommit ?? null
    const captures = stage.captures ?? []

    if (captures.length > 0) {
      const captured = await this.captureGitDiff(record, stage, attempt, captures)

      if ('error' in captured) return this.failure('gate-failed', captured.error)

      commitId = captured.commitId

      for (const capture of captured.contents) {
        contents.set(capture.name, { content: capture.content, format: 'text' })
      }
    }

    try {
      const artifacts = await this.storeArtifacts(stage, attempt, contents, commitId)

      if (stage.review !== null && stage.review !== undefined && draft.decision === 'needs_revision') {
        const reviewText = [...contents.values()].map(staged => staged.content).join('\n\n')

        return {
          kind: 'needs_revision',
          summary: draft.summary,
          feedback: truncateCodePoints(`${draft.summary}\n\n${reviewText}`, MAX_FEEDBACK_CHARS),
          artifacts,
          gateResults,
          commitId,
          outputContents,
        }
      }

      const passed = {
        kind: 'pass' as const,
        summary: draft.summary,
        artifacts,
        gateResults,
        commitId,
        outputContents,
      }

      return planSubmission === undefined ? passed : { ...passed, plan: planSubmission }
    } catch (error) {
      return this.failure(
        'execution-failed',
        `Accepted artifacts could not be stored: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  /** Default role models: role profile default, else the host default route. */
  private defaultRoleModels(graph: TaskGraph, support: PlanSupport) {
    const models: Record<string, string> = {}

    for (const role of graph.roles) {
      models[role.id] = role.defaultModel ?? support.defaultModel
    }

    return models
  }

  /** Accepted planning artifacts that define the specification for this plan. */
  private planSpecArtifacts(record: RunRecord, planStageId: string): readonly PlanSpecArtifact[] {
    const planIndex = record.stages.findIndex(stage => stage.id === planStageId)

    if (planIndex <= 0) return []

    const spec: PlanSpecArtifact[] = []

    for (const artifact of record.artifacts) {
      if (!isActiveArtifact(artifact)) continue

      const index = record.stages.findIndex(stage => stage.id === artifact.stageId)

      if (index < 0 || index >= planIndex) continue

      spec.push({ name: artifact.name, sha256: artifact.sha256 })
    }

    return spec
  }

  /**
   * v3 capture: commit the worktree onto the run branch and capture its diff
   * against the run's base commit. A stage that produced no change fails its
   * capture gate. A diff over the declared evidence budget is bounded with a
   * notice instead of failing the stage.
   */
  private async captureGitDiff(
    record: RunRecord,
    stage: StageSpec,
    attempt: StageAttempt,
    captures: readonly CaptureSpec[],
  ): Promise<
    | { readonly commitId: string; readonly contents: readonly { readonly name: string; readonly content: string }[] }
    | { readonly error: string }
  > {
    const binding = record.worktree
    const port = this.ports.worktree

    if (binding === null || binding === undefined || port === undefined) {
      return { error: `Stage "${stage.id}" needs a run worktree to capture its diff.` }
    }

    let commitId: string | null

    try {
      const committed = await port.commit({
        binding,
        message: `factory(${record.id}): ${stage.id} attempt ${attempt.number}`,
        skipHooks: record.skipHooks === true,
      })

      commitId = committed.commitId

      // A previous attempt may have committed and then failed before the pass
      // transition (diff bound, artifact store, host crash). A clean worktree
      // whose HEAD moved past the last recorded commit is that work, not "no
      // changes": adopt it so retries never orphan a committed change.
      if (commitId === null) {
        const previous = record.headCommit ?? binding.baseCommit

        if (committed.headCommit === previous) {
          return { error: `Stage "${stage.id}" produced no changes to commit.` }
        }

        commitId = committed.headCommit
      }
    } catch (error) {
      return {
        error: `Stage "${stage.id}" worktree could not be committed: ${error instanceof Error ? error.message : String(error)}`,
      }
    }

    let diff: string

    try {
      diff = await port.diff({ binding, fromCommit: binding.baseCommit, toCommit: commitId })
    } catch (error) {
      return {
        error: `Stage "${stage.id}" diff could not be captured: ${error instanceof Error ? error.message : String(error)}`,
      }
    }

    if (diff.trim().length === 0) {
      return { error: `Stage "${stage.id}" produced an empty diff.` }
    }

    return {
      commitId,
      contents: captures.map(capture => ({
        name: capture.name,
        content: boundCapturedContent(capture.name, diff, commitId, capture.maxBytes),
      })),
    }
  }

  /**
   * v3 engine-owned stages: checks run the snapshotted verification command
   * gates and write test-report.md; report writes delivery.md from the accepted
   * record. Neither spawns a role.
   */
  private async computeEngineOutcome(
    record: RunRecord,
    stage: StageSpec,
    attempt: StageAttempt,
    signal: AbortSignal,
  ): Promise<AttemptOutcome> {
    if (stage.kind === 'checks') return this.computeChecksOutcome(record, stage, attempt, signal)

    if (stage.kind === 'report') return this.computeReportOutcome(record, stage, attempt)

    return this.failure('execution-failed', `Stage "${stage.id}" is not engine-owned.`)
  }

  private async computeChecksOutcome(
    record: RunRecord,
    stage: StageSpec,
    attempt: StageAttempt,
    signal: AbortSignal,
  ): Promise<AttemptOutcome> {
    const cwd = this.stageCwd(record)

    const commandGates = stage.gates.filter(
      (gate): gate is Extract<GateSpec, { type: 'command' }> => gate.type === 'command',
    )

    const commandResults = new Map<
      string,
      {
        readonly gate: Extract<GateSpec, { type: 'command' }>
        readonly result: CommandRunResult
        readonly gateResult: GateResult
      }
    >()

    let passed = 0

    for (const gate of commandGates) {
      let result: CommandRunResult

      try {
        result = await this.ports.commands.run({
          argv: gate.argv,
          cwd,
          timeoutMs: gate.timeoutMs,
          maxOutputBytes: gate.maxOutputBytes,
          signal,
        })
      } catch (error) {
        const message = `Command gate "${gate.id}" could not run: ${error instanceof Error ? error.message : String(error)}`

        const gateResult: GateResult = {
          gateId: gate.id,
          type: 'command',
          status: 'fail',
          reasons: [truncateCodePoints(message, MAX_GATE_REASON_CHARS)],
          evidence: [
            {
              kind: 'command',
              detail: truncateUtf8Bytes(
                `argv ${JSON.stringify(gate.argv)}; cwd ${cwd}; error ${error instanceof Error ? error.message : String(error)}`,
                gate.maxOutputBytes,
              ),
            },
          ],
          evaluatedAt: this.ports.clock.now(),
        }

        commandResults.set(gate.id, {
          gate,
          result: {
            exitCode: null,
            signal: null,
            timedOut: false,
            stdout: '',
            stderr: '',
            truncated: false,
            spawnError: message,
          },
          gateResult,
        })
        continue
      }

      const reasons = commandGateReasons(gate, result)

      const gateResult: GateResult = {
        gateId: gate.id,
        type: 'command',
        status: reasons.length === 0 ? 'pass' : 'fail',
        reasons,
        evidence: [{ kind: 'command', detail: commandEvidence(gate, cwd, result) }],
        evaluatedAt: this.ports.clock.now(),
      }

      if (gateResult.status === 'pass') passed += 1

      commandResults.set(gate.id, { gate, result, gateResult })
    }

    const output = stage.outputs[0]
    const reportContent = buildTestReport(record, stage, commandGates, commandResults, passed)
    const contents = new Map<string, StagedContent>()

    if (output !== undefined) {
      contents.set(output.name, { content: reportContent, format: 'markdown' })
    }

    const gateResults: GateResult[] = []
    const failedGates: FailedGate[] = []

    for (const gate of stage.gates) {
      if (gate.type === 'command') {
        const entry = commandResults.get(gate.id)

        if (entry === undefined) continue

        gateResults.push(entry.gateResult)

        if (entry.gateResult.status === 'fail') {
          failedGates.push({ gateId: gate.id, reasons: entry.gateResult.reasons })
        }

        continue
      }

      const staged = contents.get(gate.artifact)

      // An optional artifact that was not produced is not enforced.
      if (gate.required === false && staged === undefined) continue

      const content = staged?.content ?? ''

      const hash = {
        sha256: await this.ports.hash.sha256Hex(content),
        bytes: utf8ByteLength(content),
      }

      const result = this.evaluateArtifactGate(gate, content, hash)
      gateResults.push(result)

      if (result.status === 'fail') failedGates.push({ gateId: gate.id, reasons: result.reasons })
    }

    if (failedGates.length > 0) return this.failure('gate-failed', gateFailureMessage(failedGates))

    const commitId = record.headCommit ?? null

    try {
      const artifacts = await this.storeArtifacts(stage, attempt, contents, commitId)
      const outputContents: CaptainArtifact[] = []

      if (output !== undefined) {
        outputContents.push({
          name: output.name,
          bytes: utf8ByteLength(reportContent),
          sha256: await this.ports.hash.sha256Hex(reportContent),
          content: reportContent,
        })
      }

      return {
        kind: 'pass',
        summary: `Verification ran ${commandGates.length} command(s); all ${passed} passed.`,
        artifacts,
        gateResults,
        commitId,
        outputContents,
      }
    } catch (error) {
      return this.failure(
        'execution-failed',
        `Accepted artifacts could not be stored: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  private async computeReportOutcome(
    record: RunRecord,
    stage: StageSpec,
    attempt: StageAttempt,
  ): Promise<AttemptOutcome> {
    const output = stage.outputs[0]

    if (output === undefined) {
      return this.failure('execution-failed', `Stage "${stage.id}" declares no report output.`)
    }

    const reportContent = buildDeliveryReport(record, stage)

    const contents = new Map<string, StagedContent>([
      [output.name, { content: reportContent, format: 'markdown' }],
    ])

    const gateResults: GateResult[] = []
    const failedGates: FailedGate[] = []

    for (const gate of stage.gates) {
      if (gate.type !== 'artifact') continue

      const content = contents.get(gate.artifact)?.content ?? ''

      const hash = {
        sha256: await this.ports.hash.sha256Hex(content),
        bytes: utf8ByteLength(content),
      }

      const result = this.evaluateArtifactGate(gate, content, hash)
      gateResults.push(result)

      if (result.status === 'fail') failedGates.push({ gateId: gate.id, reasons: result.reasons })
    }

    if (failedGates.length > 0) return this.failure('gate-failed', gateFailureMessage(failedGates))

    const commitId = record.headCommit ?? null

    try {
      const artifacts = await this.storeArtifacts(stage, attempt, contents, commitId)

      return {
        kind: 'pass',
        summary: `Delivery report written for run "${record.id}".`,
        artifacts,
        gateResults,
        commitId,
        outputContents: [
          {
            name: output.name,
            bytes: utf8ByteLength(reportContent),
            sha256: await this.ports.hash.sha256Hex(reportContent),
            content: reportContent,
          },
        ],
      }
    } catch (error) {
      return this.failure(
        'execution-failed',
        `Accepted artifacts could not be stored: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  private evaluateArtifactGate(
    gate: Extract<GateSpec, { type: 'artifact' }>,
    content: string,
    hash: OutputHash,
  ): GateResult {
    const checked = checkArtifactContent(content, gate.checks)
    const chars = countNonWhitespaceChars(content)
    const bytes = utf8ByteLength(content)
    const sections = scanMarkdownSections(content)

    const sectionsOk = gate.checks.requiredSections.every(required => {
      const found = findMarkdownSection(sections, required.heading)

      return found !== null && found.bodyChars >= required.minChars
    })

    const checks = [
      `nonEmpty=${chars > 0 ? 'pass' : 'fail'}`,
      `maxBytes=${bytes <= gate.checks.maxBytes ? 'pass' : 'fail'}`,
      `minChars=${chars >= gate.checks.minChars ? 'pass' : 'fail'}`,
      `sections=${sectionsOk ? 'pass' : 'fail'}`,
    ].join(' ')

    const base = `artifact ${gate.artifact}; sha256 ${hash.sha256}; bytes ${hash.bytes}; checks ${checks}; status ${checked.ok ? 'pass' : 'fail'}`

    const detail = checked.ok
      ? base
      : truncateCodePoints(`${base}; reasons: ${checked.reasons.join('; ')}`, MAX_GATE_EVIDENCE_CHARS)

    return {
      gateId: gate.id,
      type: 'artifact',
      status: checked.ok ? 'pass' : 'fail',
      reasons: checked.ok ? [] : [...checked.reasons],
      evidence: [{ kind: 'artifact', detail }],
      evaluatedAt: this.ports.clock.now(),
    }
  }

  private async evaluateCommandGate(
    gate: Extract<GateSpec, { type: 'command' }>,
    cwd: string,
    signal: AbortSignal,
  ): Promise<GateResult> {
    const evaluatedAt = this.ports.clock.now()
    let result: CommandRunResult

    try {
      result = await this.ports.commands.run({
        argv: gate.argv,
        cwd,
        timeoutMs: gate.timeoutMs,
        maxOutputBytes: gate.maxOutputBytes,
        signal,
      })
    } catch (error) {
      const message = `Command gate "${gate.id}" could not run: ${error instanceof Error ? error.message : String(error)}`

      return {
        gateId: gate.id,
        type: 'command',
        status: 'fail',
        reasons: [truncateCodePoints(message, MAX_GATE_REASON_CHARS)],
        evidence: [
          {
            kind: 'command',
            detail: truncateUtf8Bytes(
              `argv ${JSON.stringify(gate.argv)}; cwd ${cwd}; error ${error instanceof Error ? error.message : String(error)}`,
              gate.maxOutputBytes,
            ),
          },
        ],
        evaluatedAt,
      }
    }

    const reasons = commandGateReasons(gate, result)

    return {
      gateId: gate.id,
      type: 'command',
      status: reasons.length === 0 ? 'pass' : 'fail',
      reasons,
      evidence: [{ kind: 'command', detail: commandEvidence(gate, cwd, result) }],
      evaluatedAt,
    }
  }

  private async storeArtifacts(
    stage: StageSpec,
    attempt: StageAttempt,
    contents: ReadonlyMap<string, StagedContent>,
    commitId: string | null,
  ): Promise<readonly ArtifactRef[]> {
    const acceptedAt = this.ports.clock.now()
    const refs: ArtifactRef[] = []
    const declared: { name: string; format: ArtifactFormat }[] = []

    for (const output of stage.outputs) declared.push({ name: output.name, format: 'markdown' })

    for (const capture of stage.captures ?? []) declared.push({ name: capture.name, format: 'text' })

    for (const output of declared) {
      const staged = contents.get(output.name)

      if (staged === undefined) {
        throw new Error(`Declared output "${output.name}" has no accepted content.`)
      }

      const hash = {
        sha256: await this.ports.hash.sha256Hex(staged.content),
        bytes: utf8ByteLength(staged.content),
      }

      const stored = await this.ports.artifacts.put({ name: output.name, content: staged.content })
      const attachmentId = `sha256:${hash.sha256}`

      if (
        stored.sha256 !== hash.sha256 ||
        stored.bytes !== hash.bytes ||
        stored.attachmentId !== attachmentId
      ) {
        throw new Error(
          `Artifact store verification failed for "${output.name}": stored ${stored.sha256} (${stored.bytes} bytes, ${stored.attachmentId}), expected ${hash.sha256} (${hash.bytes} bytes, ${attachmentId}).`,
        )
      }

      const identityHash = await this.ports.hash.sha256Hex(
        artifactIdentityPayload({ stageId: stage.id, name: output.name, contentSha256: hash.sha256 }),
      )

      const ref: ArtifactRef = {
        id: artifactIdFromIdentityHash(identityHash),
        name: output.name,
        format: output.format,
        sha256: hash.sha256,
        bytes: hash.bytes,
        attachmentId,
        stageId: stage.id,
        attemptId: attempt.id,
        acceptedAt,
      }

      refs.push(commitId === null ? ref : { ...ref, commitId })
    }

    return refs
  }

  private failure(code: AttemptFailureCode, message: string): AttemptFailureOutcome {
    const text = message.length > 0 ? message : `Attempt failed with ${code}.`

    return { kind: 'failure', code, message: truncateCodePoints(text, MAX_FEEDBACK_CHARS) }
  }

  private async commitOutcome(
    runId: string,
    attemptId: string,
    outcome: AttemptOutcome,
  ): Promise<ResultClassification> {
    const built = await this.commitWithCas(runId, current => {
      const attempt = current.attempts.find(candidate => candidate.id === attemptId)

      if (attempt === undefined || current.activeAttemptId !== attemptId || attempt.state !== 'running') {
        const classification = this.classifyResult(current, attemptId, false)

        return { kind: 'nothing', classification: classification === 'accept' ? 'stale' : classification }
      }

      const now = this.ports.clock.now()
      let next: TransitionResult

      if (outcome.kind === 'failure') {
        // The write throttle can leave the persisted stage anchor behind the
        // latest observed activity. Carry that observation into the failure
        // transition so the stage idle budget reflects it atomically.
        const activity = this.activity.get(attemptId)
        const lastActivityAt = activity?.lastActivityAt ?? null

        const failureInput = {
          attemptId,
          failure: { code: outcome.code, message: outcome.message },
          now,
          nextAttemptId: this.ports.ids.nextAttemptId(),
          fencingToken: current.nextFencingToken,
        }

        next =
          lastActivityAt === null
            ? recordAttemptFailure(current, failureInput)
            : recordAttemptFailure(current, { ...failureInput, stageActivityAt: lastActivityAt })
      } else if (outcome.kind === 'needs_revision') {
        next = recordAttemptNeedsRevision(current, {
          attemptId,
          result: { producerStatus: 'completed', summary: outcome.summary },
          artifacts: outcome.artifacts,
          gateResults: outcome.gateResults,
          feedback: outcome.feedback,
          now,
          nextAttemptId: this.ports.ids.nextAttemptId(),
          fencingToken: current.nextFencingToken,
          commitId: outcome.commitId,
        })
      } else {
        const passInput = {
          attemptId,
          result: { producerStatus: 'completed' as const, summary: outcome.summary },
          artifacts: outcome.artifacts,
          gateResults: outcome.gateResults,
          now,
          nextAttemptId: this.ports.ids.nextAttemptId(),
          fencingToken: current.nextFencingToken,
          commitId: outcome.commitId,
        }

        next =
          outcome.plan === undefined
            ? recordAttemptPass(current, passInput)
            : recordAttemptPass(current, { ...passInput, plan: outcome.plan })
      }

      if (isTransitionError(next)) return { kind: 'rejected', error: next }

      if (next === current) {
        const classification = this.classifyResult(current, attemptId, false)

        return { kind: 'nothing', classification: classification === 'accept' ? 'stale' : classification }
      }

      return { kind: 'write', record: next }
    })

    if (built.kind === 'write') {
      this.controllers.delete(attemptId)

      return 'accepted'
    }

    if (built.kind === 'nothing') return built.classification

    if (built.kind === 'noop') return 'stale'

    const refused = built.error
    this.report('Attempt result transition was refused.', runId, attemptId, refused.message)

    const blocked = await this.applyTransition(runId, current =>
      blockRun(current, {
        code: 'invalid-state',
        message: truncateCodePoints(
          `The engine could not commit the attempt outcome: ${refused.message}`,
          MAX_FEEDBACK_CHARS,
        ),
        now: this.ports.clock.now(),
      }),
    )

    if (blocked.kind === 'committed') {
      const controller = this.controllers.get(attemptId)
      this.controllers.delete(attemptId)
      controller?.abort()

      return 'accepted'
    }

    return 'stale'
  }

  private envelopeFromResult(result: StageResult): ExecutionResultEnvelope {
    const envelope: EnvelopeBuilder = {
      stopReason: result.stopReason,
    }

    if (result.structured !== undefined) {
      // SAFETY: structured output from a provider is JSON-compatible data; validateResultDraft revalidates every field before use.
      envelope.structured = result.structured as StructuredValue
    }

    if (result.diagnostic !== undefined) envelope.diagnostic = result.diagnostic

    return envelope
  }

  // ---------------------------------------------------------------------------
  // Drive loop and activation lifecycle
  // ---------------------------------------------------------------------------

  private kick(runId: string): void {
    if (this.disposed) return

    const ctx = this.contextFor(runId)

    if (ctx.driving) {
      ctx.driveRequested = true

      return
    }

    ctx.driving = true
    ctx.driveRequested = false

    const operation = (async () => {
      try {
        for (;;) {
          if (this.disposed) return

          ctx.driveRequested = false
          await this.driveOnce(runId)

          if (this.disposed || !ctx.driveRequested) return
        }
      } finally {
        ctx.driving = false

        if (ctx.driveRequested && !this.disposed) {
          ctx.driveRequested = false
          this.kick(runId)
        }
      }
    })().catch(error => {
      this.report(
        'Run drive failed.',
        runId,
        null,
        error instanceof Error ? error.message : String(error),
      )
    })

    this.track(operation)
  }

  private async driveOnce(runId: string): Promise<void> {
    for (;;) {
      if (this.disposed) return

      const record = this.cache.get(runId)

      if (record === undefined) return

      const action = nextScheduledAction(record, this.ports.clock.now())

      if (action.type === 'start-run') {
        this.clearRunTimer(runId)

        const next = await this.startRunDrive(runId)

        if (next === 'stop') return

        continue
      }

      if (action.type === 'wait-until') {
        this.scheduleWaitTimer(runId, action.at)

        return
      }

      if (action.type === 'promote-attempt') {
        this.clearRunTimer(runId)

        const promoted = await this.applyTransition(runId, current =>
          promoteAttempt(current, { attemptId: action.attemptId, now: this.ports.clock.now() }),
        )

        if (promoted.kind === 'rejected') {
          const error = promoted.error
          const current = this.cache.get(runId)
          const attempt = current?.attempts.find(candidate => candidate.id === action.attemptId)

          if (error.code === 'not-before' && attempt !== undefined) {
            this.scheduleWaitTimer(runId, attempt.notBefore)

            return
          }

          this.report('Attempt promotion was refused.', runId, action.attemptId, error.message)
          await this.applyTransition(runId, currentRecord =>
            blockRun(currentRecord, {
              code: 'invalid-state',
              message: truncateCodePoints(
                `The engine could not promote attempt "${action.attemptId}": ${error.message}`,
                MAX_FEEDBACK_CHARS,
              ),
              now: this.ports.clock.now(),
            }),
          )

          return
        }

        if (promoted.kind === 'committed') {
          await this.runAttemptStart(runId, action.attemptId)
        }

        continue
      }

      const graphHandled = await this.driveGraphStage(runId)

      if (graphHandled) continue

      return
    }
  }

  private async startRunDrive(runId: string): Promise<'continue' | 'stop'> {
    const pre = await this.withRunQueue(runId, async (): Promise<
      | { readonly kind: 'stop' }
      | { readonly kind: 'block'; readonly code: 'capability-unavailable'; readonly message: string }
      | { readonly kind: 'create'; readonly record: RunRecord; readonly sessionId: string }
    > => {
      if (this.disposed) return { kind: 'stop' }

      const record = await this.currentRecord(runId)

      if (record === null || record.state !== 'queued') return { kind: 'stop' }

      const capabilities = this.ports.agent.checkCapabilities()

      if (!capabilities.ok) {
        return { kind: 'block', code: 'capability-unavailable', message: capabilities.message }
      }

      if (record.templateVersion >= 3) {
        const writeCapabilities = this.ports.agent.checkWriteCapabilities?.()

        if (writeCapabilities !== undefined && !writeCapabilities.ok) {
          return { kind: 'block', code: 'capability-unavailable', message: writeCapabilities.message }
        }
      }

      const workspace = await this.ports.workspaces.resolve(record.workspaceId)

      if (workspace === null) {
        return {
          kind: 'block',
          code: 'capability-unavailable',
          message: `Workspace "${record.workspaceId}" is no longer available.`,
        }
      }

      return { kind: 'create', record, sessionId: this.ports.ids.nextRootSessionId() }
    })

    if (pre.kind === 'stop') return 'stop'

    if (pre.kind === 'block') {
      const code = pre.code
      const message = pre.message
      await this.applyTransition(runId, current =>
        current.state === 'queued'
          ? blockRun(current, { code, message, now: this.ports.clock.now() })
          : current,
      )

      return 'stop'
    }

    if (this.disposed) return 'stop'

    try {
      await this.ports.agent.createRoot({
        sessionId: pre.sessionId,
        workspaceId: pre.record.workspaceId,
        cwd: pre.record.workspacePath,
      })
    } catch (error) {
      const message = truncateCodePoints(
        `Run root could not be created: ${error instanceof Error ? error.message : String(error)}`,
        MAX_FEEDBACK_CHARS,
      )

      await this.applyTransition(runId, current =>
        current.state === 'queued'
          ? blockRun(current, { code: 'root-unavailable', message, now: this.ports.clock.now() })
          : current,
      )

      return 'stop'
    }

    if (this.disposed) {
      await this.releaseRootHandle(pre.sessionId)

      return 'stop'
    }

    this.liveRoots.add(pre.sessionId)

    const outcome = await this.applyTransition(runId, current => {
      if (current.state !== 'queued') return current

      return beginExecution(current, {
        rootSessionId: pre.sessionId,
        attemptId: this.ports.ids.nextAttemptId(),
        fencingToken: current.nextFencingToken,
        now: this.ports.clock.now(),
      })
    })

    if (outcome.kind === 'committed') {
      this.notifyCaptain(outcome.record, buildCaptainKickoff(outcome.record))

      return 'continue'
    }

    if (outcome.kind === 'rejected') {
      const refused = outcome.error
      this.report('Run start transition was refused.', runId, null, refused.message)
      await this.applyTransition(runId, current =>
        current.state === 'queued'
          ? blockRun(current, {
              code: 'invalid-state',
              message: truncateCodePoints(
                `The engine could not begin the run: ${refused.message}`,
                MAX_FEEDBACK_CHARS,
              ),
              now: this.ports.clock.now(),
            })
          : current,
      )
    }

    await this.releaseRootHandle(pre.sessionId)

    return 'stop'
  }

  private stageCwd(record: RunRecord): string {
    return record.worktree?.workspaceRoot ?? record.worktree?.path ?? record.workspacePath
  }

  private async ensureWorktreeFor(record: RunRecord): Promise<void> {
    if (record.templateVersion < 3) return

    const binding = record.worktree

    if (binding === null || binding === undefined) {
      throw new EngineError(
        'capability-unavailable',
        'A Light/Full run has no worktree binding; refusing to fall back to the main working tree.',
      )
    }

    const port = this.ports.worktree

    if (port === undefined) {
      throw new EngineError('capability-unavailable', 'Git worktree support is not available from the host.')
    }

    await port.ensure(binding, record.workspacePath)
  }

  /** Execute an engine-owned checks/report attempt without spawning a child. */
  private startEngineStage(runId: string, attemptId: string, record: RunRecord, stage: StageSpec): void {
    const attempt = record.attempts.find(candidate => candidate.id === attemptId)

    if (attempt === undefined || attempt.state !== 'running') return

    const controller = this.controllerFor(attemptId)
    const cancelDeadline = this.armDeadline(runId, attemptId, attempt.deadlineAt)

    const operation = (async () => {
      let outcome: AttemptOutcome

      try {
        await this.ensureWorktreeFor(record)

        if (this.disposed || controller.signal.aborted) return
        outcome = await this.computeEngineOutcome(record, stage, attempt, controller.signal)
      } catch (error) {
        if (this.disposed || controller.signal.aborted) return
        outcome = this.failure(
          'execution-failed',
          `Stage execution failed: ${error instanceof Error ? error.message : String(error)}`,
        )
      } finally {
        cancelDeadline()
      }

      if (this.disposed || controller.signal.aborted) return

      const committed = await this.commitOutcome(runId, attemptId, outcome)

      if (committed === 'accepted') {
        controller.abort()
        await this.notifyAttemptOutcome(runId, attemptId, outcome)
        this.kick(runId)
      }
    })()

    this.track(operation)
  }

  private async runAttemptStart(runId: string, attemptId: string): Promise<void> {
    if (this.disposed) return

    const record = this.cache.get(runId)

    if (record === undefined) return

    const attempt = record.attempts.find(candidate => candidate.id === attemptId)

    if (attempt === undefined || attempt.state !== 'running') return

    const stage = record.stages.find(candidate => candidate.id === attempt.stageId)

    if (stage === undefined) {
      await this.acceptExecutionResult(attemptId, {
        error: `Stage "${attempt.stageId}" has no executable contract.`,
      })

      return
    }

    if (stage.graph !== null && stage.graph !== undefined) {
      // A graph stage has no single child activation, so its per-attempt wall
      // clock is armed here. The stage deadline bounds the whole task graph
      // (task attempts keep their own deadlines inside it).
      const cancelDeadline = this.armDeadline(runId, attemptId, attempt.deadlineAt)

      this.stageDeadlineCancels.set(attemptId, cancelDeadline)
      this.startGraphStage(runId, attemptId, record, stage)

      return
    }

    if (stage.kind === 'checks' || stage.kind === 'report' || stage.producer === 'engine') {
      this.startEngineStage(runId, attemptId, record, stage)

      return
    }

    const role = stage.role === null ? undefined : record.roles.find(candidate => candidate.id === stage.role)

    if (role === undefined) {
      await this.acceptExecutionResult(attemptId, {
        error: `Stage "${attempt.stageId}" has no executable role contract.`,
      })

      return
    }

    // Only a workspace-isolated stage needs the write-capable child contract.
    // The read-only planning and review stages can still run if the host loses
    // that capability mid-run; the next implement stage blocks instead.
    if (record.templateVersion >= 3 && stage.isolation.mode === 'workspace') {
      const writeCapabilities = this.ports.agent.checkWriteCapabilities?.()

      if (writeCapabilities !== undefined && !writeCapabilities.ok) {
        await this.applyTransition(runId, current =>
          current.state === 'running'
            ? blockRun(current, {
                code: 'capability-unavailable',
                message: writeCapabilities.message,
                now: this.ports.clock.now(),
              })
            : current,
        )

        return
      }
    }

    const controller = this.controllerFor(attemptId)
    const cancelDeadline = this.armDeadline(runId, attemptId, attempt.deadlineAt)
    let activation: StageActivation | null = null

    try {
      try {
        await this.ensureWorktreeFor(record)
      } catch (error) {
        cancelDeadline()

        if (this.disposed || controller.signal.aborted) return

        await this.acceptExecutionResult(attemptId, {
          error: `The run worktree is not available: ${error instanceof Error ? error.message : String(error)}`,
        })

        return
      }

      if (this.disposed || controller.signal.aborted) {
        cancelDeadline()

        return
      }

      let inputs: readonly PromptInputArtifact[]
      let retryContext: RetryContext | null
      let prompt: string
      let outputSchema: ResultSchema

      try {
        retryContext = await this.readAttemptContext(record, stage, attempt)
        inputs = await this.readInputs(attempt)
        prompt = buildStagePrompt({
          run: record,
          stage,
          attempt,
          role,
          inputs,
          retryContext: retryContext ?? undefined,
        })
        outputSchema = buildResultSchema({ runId: record.id, stage, attemptId })
      } catch (error) {
        cancelDeadline()

        if (this.disposed || controller.signal.aborted) return

        await this.acceptExecutionResult(attemptId, {
          error: `Stage preparation failed: ${error instanceof Error ? error.message : String(error)}`,
        })

        return
      }

      if (this.disposed || controller.signal.aborted) {
        cancelDeadline()

        return
      }

      try {
        activation = await this.ports.agent.startStage({
          rootSessionId: record.session.mainSessionId ?? '',
          attemptId,
          stageId: stage.id,
          cwd: this.stageCwd(record),
          rolePreset: role.preset,
          model: record.agentModels?.[role.id],
          prompt,
          outputSchema,
          signal: controller.signal,
        })
      } catch (error) {
        cancelDeadline()

        if (this.disposed || controller.signal.aborted) return

        await this.acceptExecutionResult(attemptId, {
          error: `Stage activation could not start: ${error instanceof Error ? error.message : String(error)}`,
        })

        return
      }

      if (this.disposed || controller.signal.aborted) {
        cancelDeadline()
        await this.disposeActivation(activation)

        return
      }

      const started = activation

      // The child is live now: replace the preparation wall-clock deadline with
      // an activity-aware one. Ports without a watcher keep the wall-clock path.
      if (this.attachActivity(runId, attempt, started.childSessionId, stage.limits.maxAttemptMs)) {
        cancelDeadline()
      }

      const completion = (async () => {
        const settled = await this.raceActivation(started, controller.signal)
        cancelDeadline()

        try {
          if (settled.kind === 'result') {
            await this.acceptExecutionResult(attemptId, this.envelopeFromResult(settled.result))
          } else if (settled.kind === 'rejected') {
            await this.acceptExecutionResult(attemptId, {
              error: `Stage activation failed: ${settled.message}`,
            })
          }
        } catch (error) {
          this.report(
            'Attempt result processing failed.',
            runId,
            attemptId,
            error instanceof Error ? error.message : String(error),
          )
        } finally {
          this.releaseActivity(attemptId)
          await this.disposeActivation(started)
        }
      })()

      this.track(completion)
    } finally {
      if (activation === null) cancelDeadline()
    }
  }

  private armDeadline(runId: string, attemptId: string, deadlineAt: number | null): () => void {
    if (deadlineAt === null) return () => undefined

    const delay = Math.max(0, deadlineAt - this.ports.clock.now())

    return this.armTimer(delay, async () => {
      const record = this.cache.get(runId)

      if (record === undefined || record.activeAttemptId !== attemptId) return

      const attempt = record.attempts.find(candidate => candidate.id === attemptId)

      if (attempt === undefined || attempt.state !== 'running') return

      await this.acceptExecutionResult(attemptId, { timedOut: true })
    })
  }

  /**
   * Subscribe to child-session activity for one running attempt and switch it
   * to an activity-aware deadline. `attempt.deadlineAt` seeds the deadline, so
   * an inherited stage anchor still applies before the first activity. Returns
   * false when the port has no watcher (or it cannot be attached), leaving the
   * preparation wall-clock timer in place.
   */
  private attachActivity(
    runId: string,
    attempt: StageAttempt,
    childSessionId: string,
    maxAttemptMs: number,
  ): boolean {
    const agent = this.ports.agent

    if (agent.watchActivity === undefined) return false

    let unsubscribe: () => void

    try {
      unsubscribe = agent.watchActivity(childSessionId, () => {
        this.handleAttemptActivity(attempt.id)
      })
    } catch (error) {
      this.report(
        'Stage activity watcher could not be attached.',
        runId,
        attempt.id,
        error instanceof Error ? error.message : String(error),
      )

      return false
    }

    const state: AttemptActivity = {
      attemptId: attempt.id,
      runId,
      maxAttemptMs,
      effectiveDeadline: attempt.deadlineAt,
      lastActivityAt: null,
      lastPersistedAt: this.ports.clock.now(),
      unsubscribe,
      timerCancel: null,
    }

    this.activity.set(attempt.id, state)
    this.armActivityTimer(state)

    return true
  }

  private armActivityTimer(state: AttemptActivity): void {
    const previous = state.timerCancel
    state.timerCancel = null
    previous?.()

    const deadline = state.effectiveDeadline

    if (deadline === null) return

    state.timerCancel = this.armTimer(
      Math.max(0, deadline - this.ports.clock.now()),
      () => this.onActivityDeadline(state.attemptId),
    )
  }

  /** Extend the in-memory deadline and persist the anchor at a bounded rate. */
  private handleAttemptActivity(attemptId: string): void {
    const state = this.activity.get(attemptId)

    if (state === undefined) return

    const record = this.cache.get(state.runId)

    if (record === undefined || record.activeAttemptId !== attemptId) return

    const attempt = record.attempts.find(candidate => candidate.id === attemptId)

    if (attempt === undefined || attempt.state !== 'running') return

    const now = this.ports.clock.now()
    const previousDeadline = state.effectiveDeadline
    const nextDeadline = now + state.maxAttemptMs

    state.effectiveDeadline = nextDeadline
    state.lastActivityAt = now

    if (previousDeadline === null || nextDeadline > previousDeadline) this.armActivityTimer(state)

    const throttleMs = Math.min(30_000, state.maxAttemptMs / 4)

    if (now - state.lastPersistedAt < throttleMs) return

    state.lastPersistedAt = now
    this.track(this.persistActivity(attemptId, now))
  }

  /**
   * Persist one activity observation through the normal CAS path. A committed
   * write may carry a newer deadline than the in-memory estimate, so re-arm
   * from it. No journal event is appended by the transition.
   */
  private async persistActivity(attemptId: string, now: number): Promise<void> {
    const state = this.activity.get(attemptId)

    if (state === undefined) return

    const runId = state.runId

    try {
      const outcome = await this.applyTransition(runId, current =>
        recordAttemptActivity(current, { attemptId, now }),
      )

      if (outcome.kind !== 'committed') return

      const live = this.activity.get(attemptId)

      if (live === undefined) return

      const attempt = outcome.record.attempts.find(candidate => candidate.id === attemptId)
      const deadline = attempt?.deadlineAt ?? null

      if (deadline !== null && (live.effectiveDeadline === null || deadline > live.effectiveDeadline)) {
        live.effectiveDeadline = deadline
        this.armActivityTimer(live)
      }
    } catch (error) {
      this.report(
        'Attempt activity could not be persisted.',
        runId,
        attemptId,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  /**
   * Activity-aware deadline timer. Activity that raced the timer re-arms it;
   * otherwise the attempt times out through the existing result path.
   */
  private async onActivityDeadline(attemptId: string): Promise<void> {
    const state = this.activity.get(attemptId)

    if (state === undefined) return

    const record = this.cache.get(state.runId)

    if (record === undefined || record.activeAttemptId !== attemptId) return

    const attempt = record.attempts.find(candidate => candidate.id === attemptId)

    if (attempt === undefined || attempt.state !== 'running') return

    if (state.effectiveDeadline !== null && state.effectiveDeadline > this.ports.clock.now()) {
      this.armActivityTimer(state)

      return
    }

    await this.acceptExecutionResult(attemptId, { timedOut: true })
  }

  /** Detach the watcher, cancel its timer, and forget the attempt's state. */
  private releaseActivity(attemptId: string): void {
    const state = this.activity.get(attemptId)

    if (state === undefined) return

    this.activity.delete(attemptId)

    const cancel = state.timerCancel
    state.timerCancel = null
    cancel?.()

    try {
      state.unsubscribe()
    } catch (error) {
      this.report(
        'Stage activity watcher could not be released.',
        state.runId,
        attemptId,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  private raceActivation(activation: StageActivation, signal: AbortSignal): Promise<ActivationSettlement> {
    return new Promise(resolve => {
      let settled = false
      let onAbort: (() => void) | null = null

      const finish = (value: ActivationSettlement): void => {
        if (settled) return
        settled = true

        if (onAbort !== null) signal.removeEventListener('abort', onAbort)

        resolve(value)
      }

      if (signal.aborted) {
        finish({ kind: 'aborted' })

        return
      }

      onAbort = () => finish({ kind: 'aborted' })
      signal.addEventListener('abort', onAbort, { once: true })

      activation.result.then(
        result => finish({ kind: 'result', result }),
        error => finish({ kind: 'rejected', message: error instanceof Error ? error.message : String(error) }),
      )
    })
  }

  private async readPromptArtifact(ref: ArtifactRef): Promise<PromptInputArtifact> {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    const bytes = await this.ports.artifacts.get(ref)

    if (bytes.length !== ref.bytes) {
      throw new Error(
        `Input artifact "${ref.name}" has ${bytes.length} bytes; expected ${ref.bytes}.`,
      )
    }

    const digest = await this.ports.hash.sha256Hex(bytes)

    if (digest !== ref.sha256) {
      throw new Error(`Input artifact "${ref.name}" does not match its accepted SHA-256 digest.`)
    }

    return { ref, content: decoder.decode(bytes) }
  }

  private async readInputs(attempt: StageAttempt): Promise<readonly PromptInputArtifact[]> {
    const inputs: PromptInputArtifact[] = []

    for (const ref of attempt.inputRefs) {
      inputs.push(await this.readPromptArtifact(ref))
    }

    return inputs
  }

  private retryAttemptContext(
    record: RunRecord,
    attempt: StageAttempt,
  ): RetryAttemptContext {
    const stage = record.stages.find(candidate => candidate.id === attempt.stageId)

    return {
      stageId: attempt.stageId,
      stageName: stage?.name ?? attempt.stageId,
      number: attempt.number,
      state: attempt.state,
      failureCode: attempt.failure?.code ?? null,
      summary: attempt.result?.summary ?? null,
      failureMessage: attempt.failure?.message ?? null,
    }
  }

  private latestSupersededArtifact(
    record: RunRecord,
    name: string,
  ): ArtifactRef | undefined {
    let latest: ArtifactRef | undefined

    for (const artifact of record.artifacts) {
      if (artifact.name !== name || artifact.superseded !== true) continue

      if (latest === undefined || artifact.acceptedAt >= latest.acceptedAt) latest = artifact
    }

    return latest
  }

  private retryDiffMetadata(ref: ArtifactRef, baseCommit: string | null): string {
    const commit = ref.commitId ?? 'not recorded'

    const inspection =
      ref.commitId === undefined
        ? 'The producing commit was not recorded; inspect the run worktree to read the complete diff.'
        : `Inspect commit ${ref.commitId} or the worktree to read the complete diff.`

    const lines = [
      'The full diff body is omitted from this retry context. This is metadata only and cannot satisfy any gate.',
      '',
      `- Commit: ${commit}`,
    ]

    if (baseCommit !== null && ref.commitId !== undefined) {
      lines.push(`- Range: ${baseCommit}..${ref.commitId}`)
    }

    lines.push(`- Captured bytes: ${ref.bytes}`, `- SHA-256: ${ref.sha256}`, '', inspection)

    return lines.join('\n')
  }

  /**
   * Build the retry handoff from the existing record, accepted artifacts, and
   * the worktree HEAD. The run record is never extended and no previous child
   * transcript is read. Missing worktree/artifact data becomes a prompt note,
   * never a stage failure.
   */
  private async readAttemptContext(
    record: RunRecord,
    stage: StageSpec,
    attempt: StageAttempt,
  ): Promise<RetryContext | null> {
    if (attempt.number <= 1) return null

    const attemptIndex = record.attempts.findIndex(candidate => candidate.id === attempt.id)

    const prior =
      attemptIndex < 0
        ? record.attempts.filter(candidate => candidate.id !== attempt.id)
        : record.attempts.slice(0, attemptIndex)

    let trigger: StageAttempt | null = null

    for (const candidate of prior) {
      if (candidate.failure !== null) trigger = candidate
    }

    const history = prior
      .filter(candidate => candidate.stageId === stage.id || candidate.id === trigger?.id)
      .map(candidate => this.retryAttemptContext(record, candidate))

    const notes: string[] = []
    const evidence: PromptInputArtifact[] = []
    const acceptedNames = new Set(attempt.inputRefs.map(ref => ref.name))

    for (const name of RETRY_EVIDENCE_NAMES) {
      if (acceptedNames.has(name)) continue

      const ref = this.latestSupersededArtifact(record, name)

      if (ref === undefined) continue

      if (name === 'implement.diff') {
        evidence.push({
          ref,
          content: this.retryDiffMetadata(ref, record.worktree?.baseCommit ?? null),
        })

        continue
      }

      try {
        evidence.push(await this.readPromptArtifact(ref))
      } catch (error) {
        notes.push(
          `Previous artifact "${name}" could not be loaded for retry context and was omitted: ${error instanceof Error ? error.message : String(error)}`,
        )
      }
    }

    let worktree: RetryContext['worktree'] = null
    const binding = record.worktree

    if (binding !== null && binding !== undefined) {
      let headCommit: string | null = null
      const port = this.ports.worktree

      if (port === undefined) {
        notes.push('The run worktree HEAD could not be read because worktree support is unavailable.')
      } else {
        try {
          headCommit = await port.head(binding)
        } catch (error) {
          notes.push(
            `The run worktree HEAD could not be read: ${error instanceof Error ? error.message : String(error)}. Inspect the worktree before editing.`,
          )
        }

        if (headCommit === null) {
          notes.push('The run worktree HEAD was not available; its current commit is unknown.')
        }
      }

      worktree = {
        branch: binding.branch,
        baseCommit: binding.baseCommit,
        headCommit,
      }
    }

    let immediateFeedback: string | null = null

    if (trigger !== null) {
      const needsRevision =
        trigger.state === 'needs_revision' || trigger.failure?.code === 'needs-revision'

      if (needsRevision) {
        const summary = trigger.result?.summary
        const reviewAttached = evidence.some(item => item.ref.name === 'review.md')

        immediateFeedback =
          reviewAttached && summary !== undefined && summary.length > 0
            ? `${summary}\n\nSee review.md under "# Prior attempt evidence (context only)" for the full findings.`
            : trigger.failure?.message ?? summary ?? null
      } else {
        immediateFeedback = trigger.failure?.message ?? trigger.result?.summary ?? null
      }
    }

    if (immediateFeedback === null && attempt.feedback !== null && attempt.feedback.length > 0) {
      immediateFeedback = attempt.feedback
    }

    return {
      trigger: trigger === null ? null : this.retryAttemptContext(record, trigger),
      previousAttempts: history,
      worktree,
      immediateFeedback,
      priorEvidence: evidence,
      notes,
    }
  }

  private async disposeActivation(activation: StageActivation): Promise<void> {
    try {
      await activation.dispose()
    } catch (error) {
      this.report(
        'Stage activation dispose failed.',
        null,
        null,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  // ---------------------------------------------------------------------------
  // v4 task-graph execution (Implement stage graph contract)
  // ---------------------------------------------------------------------------

  private taskControllerFor(attemptId: string): AbortController {
    let controller = this.taskControllers.get(attemptId)

    if (controller === undefined) {
      controller = new AbortController()
      this.taskControllers.set(attemptId, controller)
    }

    return controller
  }

  private abortTaskAttempt(attemptId: string): void {
    const controller = this.taskControllers.get(attemptId)

    this.taskControllers.delete(attemptId)
    controller?.abort()
  }

  private abortRunTaskAttempts(record: RunRecord): void {
    for (const attempt of record.taskAttempts ?? []) {
      if (attempt.state === 'running' || attempt.state === 'queued') this.abortTaskAttempt(attempt.id)
    }
  }

  private startGraphStage(runId: string, attemptId: string, record: RunRecord, stage: StageSpec): void {
    const plan = record.plan

    if (plan === null || plan === undefined || plan.approvedAt === null || plan.requestId !== null) {
      void this.acceptExecutionResult(attemptId, {
        error: `Stage "${stage.id}" has no approved plan to execute.`,
      })

      return
    }

    if (record.tasks === undefined || record.tasks.length === 0) {
      void this.acceptExecutionResult(attemptId, {
        error: `Stage "${stage.id}" has no task records for its approved plan.`,
      })

      return
    }

    this.kick(runId)
  }

  /**
   * One deterministic scheduler turn: merge accepted tasks one at a time,
   * dispatch ready tasks within the concurrency/write-scope budget, or finish
   * the Implement stage when every task is merged. Returns true when it made a
   * state change that the drive loop should re-evaluate.
   */
  private async driveGraphStage(runId: string): Promise<boolean> {
    const record = this.cache.get(runId)

    if (record === undefined || record.state !== 'running') return false

    const stage =
      record.activeStageId === null
        ? undefined
        : record.stages.find(candidate => candidate.id === record.activeStageId)

    if (stage === undefined || stage.graph === null || stage.graph === undefined) return false

    const attempt = record.attempts.find(candidate => candidate.id === record.activeAttemptId)

    if (attempt === undefined || attempt.state !== 'running') return false

    if (attempt.deadlineAt !== null && this.ports.clock.now() >= attempt.deadlineAt) {
      // Re-check the stage wall clock before dispatching more task work.
      await this.acceptExecutionResult(attempt.id, { timedOut: true })

      return false
    }

    const plan = record.plan

    if (plan === null || plan === undefined || plan.approvedAt === null) return false

    const graph = stage.graph

    const tasks = record.tasks ?? []

    if (tasks.some(task => task.merge.state === 'merging')) return false

    if (
      tasks.length > 0 &&
      tasks.every(task => task.state === 'passed' && task.merge.state === 'merged')
    ) {
      await this.finishGraphStage(runId, attempt.id, stage, plan)

      return false
    }

    const pendingMerge = tasks.find(task => task.state === 'passed' && task.merge.state === 'pending')

    if (pendingMerge !== undefined) {
      const started = await this.applyTransition(runId, current =>
        startTaskMerge(current, { taskId: pendingMerge.id, now: this.ports.clock.now() }),
      )

      if (started.kind === 'committed') {
        this.launchTaskMerge(runId, pendingMerge.id)

        return true
      }

      if (started.kind === 'rejected') {
        this.report('Task merge could not start.', runId, null, started.error.message)
      }

      return false
    }

    const ready = readyTaskIds({
      graph: plan.graph,
      tasks: tasks.map(task => ({
        id: task.id,
        state: task.state,
        merged: task.merge.state === 'merged',
      })),
      capacity: graph.maxConcurrency,
    })

    let dispatched = false

    for (const taskId of ready) {
      if (this.disposed) return false

      const attemptId = this.ports.ids.nextAttemptId()

      const outcome = await this.applyTransition(runId, current =>
        reserveTaskAttempt(current, {
          taskId,
          attemptId,
          now: this.ports.clock.now(),
          fencingToken: current.nextFencingToken,
        }),
      )

      if (outcome.kind === 'committed') {
        this.launchTaskAttempt(runId, taskId, attemptId, outcome.record)
        dispatched = true
      } else if (outcome.kind === 'rejected') {
        this.report('Task dispatch was refused.', runId, attemptId, outcome.error.message)
      }
    }

    if (dispatched) return true

    const anyActive = tasks.some(task => task.state === 'running')

    if (!anyActive) {
      const failed = tasks.find(task => task.state === 'failed' || task.state === 'blocked')

      const message =
        failed === undefined
          ? `The task graph has no runnable task while stage "${stage.id}" is active.`
          : `Task "${failed.id}" did not complete, so no dependent task can start.`

      await this.applyTransition(runId, current =>
        current.state === 'running'
          ? blockRun(current, {
              code: failed === undefined ? 'invalid-state' : 'task-failed',
              message,
              now: this.ports.clock.now(),
            })
          : current,
      )
    }

    return false
  }

  private launchTaskAttempt(runId: string, taskId: string, attemptId: string, record: RunRecord): void {
    const operation = this.runTaskAttempt(runId, taskId, attemptId, record).catch(async (error) => {
      const detail = error instanceof Error ? error.message : String(error)

      this.report('Task attempt operation failed.', runId, attemptId, detail)

      // Last resort: the task was already reserved, so never leave it running.
      try {
        await this.failTaskAttemptNow(runId, attemptId, {
          code: 'execution-failed',
          message: `Task attempt "${attemptId}" failed unexpectedly: ${detail}`,
        })
      } catch (failureError) {
        this.report(
          'Task attempt could not be marked failed.',
          runId,
          attemptId,
          failureError instanceof Error ? failureError.message : String(failureError),
        )
      }
    })

    this.track(operation)
  }

  private async runTaskAttempt(
    runId: string,
    taskId: string,
    attemptId: string,
    record: RunRecord,
  ): Promise<void> {
    const worktreePort = this.ports.worktree
    const attempt = record.taskAttempts?.find(candidate => candidate.id === attemptId)
    const plan = record.plan

    const stage =
      record.activeStageId === null
        ? undefined
        : record.stages.find(candidate => candidate.id === record.activeStageId)

    const node = plan?.graph.tasks.find(candidate => candidate.id === taskId)
    const role = node === undefined ? undefined : plan?.graph.roles.find(candidate => candidate.id === node.role)
    const baseCommit = attempt?.baseCommit ?? null

    if (
      worktreePort?.createTask === undefined ||
      attempt === undefined ||
      plan === null ||
      plan === undefined ||
      stage === undefined ||
      node === undefined ||
      role === undefined ||
      baseCommit === null
    ) {
      await this.failTaskAttemptNow(runId, attemptId, {
        code: 'execution-failed',
        message: 'Task attempt prerequisites (role, plan, worktree port, or base commit) are unavailable.',
      })

      return
    }

    const controller = this.taskControllerFor(attemptId)
    let binding: WorktreeBinding

    try {
      binding = await worktreePort.createTask({
        workspacePath: record.workspacePath,
        runId,
        taskId,
        attemptId,
        attemptNumber: attempt.number,
        baseCommit,
      })
    } catch (error) {
      await this.failTaskAttemptNow(runId, attemptId, {
        code: 'execution-failed',
        message: `Task worktree could not be created: ${error instanceof Error ? error.message : String(error)}`,
      })

      return
    }

    const started = await this.applyTransition(runId, current =>
      startTaskAttempt(current, {
        attemptId,
        worktree: binding,
        branch: binding.branch,
        now: this.ports.clock.now(),
      }),
    )

    if (started.kind !== 'committed') {
      if (started.kind === 'rejected') {
        this.report('Task attempt could not start.', runId, attemptId, started.error.message)
      }

      await this.discardTaskWorktree(binding, record.workspacePath, true)
      this.taskControllers.delete(attemptId)

      return
    }

    const startedAttempt = started.record.taskAttempts?.find(candidate => candidate.id === attemptId)
    let timedOut = false
    let timerCancel: () => void = () => undefined

    if (startedAttempt?.deadlineAt != null) {
      timerCancel = this.armTimer(
        Math.max(0, startedAttempt.deadlineAt - this.ports.clock.now()),
        () => {
          timedOut = true
          controller.abort()
        },
      )
    }

    try {
      let prompt: string

      try {
        const stageAttempt = started.record.attempts.find(
          candidate => candidate.id === started.record.activeAttemptId,
        )

        // Task children get the same accepted planning artifacts (brief,
        // requirements, design, plan) the enclosing Implement stage was given.
        const inputs = stageAttempt === undefined ? [] : await this.readInputs(stageAttempt)

        prompt = buildTaskPrompt({
          run: started.record,
          stage,
          task: node,
          role,
          model: attempt.model,
          baseCommit,
          dependsOnCommits: attempt.number > 0 ? this.taskDependencyCommits(started.record, taskId) : {},
          feedback: attempt.feedback,
          inputs,
        })
      } catch (error) {
        await this.failTaskAttemptNow(runId, attemptId, {
          code: 'execution-failed',
          message: `Task prompt could not be built: ${error instanceof Error ? error.message : String(error)}`,
        })

        return
      }

      let activation: StageActivation

      try {
        activation = await this.ports.agent.startStage({
          rootSessionId: started.record.session.mainSessionId ?? '',
          attemptId,
          stageId: `${stage.id}-${taskId}`,
          cwd: binding.workspaceRoot ?? binding.path,
          rolePreset: role.preset,
          model: attempt.model,
          prompt,
          outputSchema: null,
          summaryText: true,
          signal: controller.signal,
        })
      } catch (error) {
        await this.failTaskAttemptNow(runId, attemptId, {
          code: 'execution-failed',
          message: `Task activation could not start: ${error instanceof Error ? error.message : String(error)}`,
        })

        return
      }

      const attached = await this.applyTransition(runId, current =>
        attachTaskChild(current, {
          attemptId,
          childSessionId: activation.childSessionId,
          now: this.ports.clock.now(),
        }),
      )

      if (attached.kind === 'rejected') {
        this.report('Task child session could not be recorded.', runId, attemptId, attached.error.message)
      }

      const settled = await this.raceActivation(activation, controller.signal)

      await this.disposeActivation(activation)

      if (this.disposed) return

      if (controller.signal.aborted && !timedOut) return

      const usage: StageTokenUsage | null =
        settled.kind === 'result' ? settled.result.usage ?? null : null

      if (timedOut) {
        await this.failTaskAttemptNow(
          runId,
          attemptId,
          {
            code: 'execution-timeout',
            message: `Task attempt "${attemptId}" exceeded its deadline.`,
          },
          usage,
        )

        return
      }

      if (settled.kind === 'rejected') {
        await this.failTaskAttemptNow(runId, attemptId, {
          code: 'execution-failed',
          message: `Task activation failed: ${settled.message}`,
        })

        return
      }

      if (settled.kind === 'aborted') return

      if (settled.result.stopReason !== 'completed') {
        const diagnostic =
          settled.result.diagnostic === undefined || settled.result.diagnostic.length === 0
            ? ''
            : ` Diagnostic: ${settled.result.diagnostic}`

        await this.failTaskAttemptNow(
          runId,
          attemptId,
          {
            code: 'execution-failed',
            message: `Task activation stopped with reason "${settled.result.stopReason}".${diagnostic}`,
          },
          usage,
        )

        return
      }

      const outcome = await this.computeTaskAttemptOutcome(
        runId,
        started.record,
        stage,
        node,
        binding,
        attempt,
        settled.result,
        controller.signal,
      )

      if (this.disposed) return

      if (outcome.kind === 'failure') {
        await this.failTaskAttemptNow(runId, attemptId, outcome, usage)
      } else if (startedAttempt?.deadlineAt != null && this.ports.clock.now() >= startedAttempt.deadlineAt) {
        // Re-check the deadline before the pass commit: work that finished after
        // its wall clock is a timeout, not a pass.
        await this.failTaskAttemptNow(
          runId,
          attemptId,
          {
            code: 'execution-timeout',
            message: `Task attempt "${attemptId}" exceeded its deadline.`,
          },
          usage,
        )
      } else {
        const committed = await this.applyTransition(runId, current =>
          passTaskAttempt(current, {
            attemptId,
            summary: outcome.summary,
            commitId: outcome.commitId,
            gateResults: outcome.gateResults,
            usage,
            now: this.ports.clock.now(),
          }),
        )

        if (committed.kind === 'rejected') {
          this.report('Task attempt pass was refused.', runId, attemptId, committed.error.message)
        }
      }
    } catch (error) {
      // Anything unexpected after reservation must fail the attempt instead of
      // leaving the task running with no timer and no child.
      const detail = error instanceof Error ? error.message : String(error)

      this.report('Task attempt failed unexpectedly.', runId, attemptId, detail)

      try {
        await this.failTaskAttemptNow(runId, attemptId, {
          code: 'execution-failed',
          message: `Task attempt "${attemptId}" failed unexpectedly: ${detail}`,
        })
      } catch (failureError) {
        this.report(
          'Task attempt could not be marked failed.',
          runId,
          attemptId,
          failureError instanceof Error ? failureError.message : String(failureError),
        )
      }
    } finally {
      timerCancel()
      this.taskControllers.delete(attemptId)

      try {
        await this.discardTaskWorktree(binding, record.workspacePath, false)
      } catch (error) {
        this.report(
          'Task worktree cleanup failed.',
          runId,
          attemptId,
          error instanceof Error ? error.message : String(error),
        )
      }
    }

    if (!this.disposed) this.kick(runId)
  }

  private taskDependencyCommits(record: RunRecord, taskId: string): Readonly<Record<string, string>> {
    const task = record.tasks?.find(candidate => candidate.id === taskId)

    return task?.dependsOnCommits ?? {}
  }

  private async computeTaskAttemptOutcome(
    runId: string,
    record: RunRecord,
    stage: StageSpec,
    node: TaskNode,
    binding: WorktreeBinding,
    attempt: TaskAttempt,
    result: StageResult,
    signal: AbortSignal,
  ): Promise<TaskAttemptOutcome> {
    const port = this.ports.worktree
    const roleProfile = record.plan?.graph.roles.find(role => role.id === node.role)
    const baseCommit = attempt.baseCommit ?? binding.baseCommit
    let commitId: string | null

    try {
      const committed = await port?.commit({
        binding,
        message: `factory(${runId}): task ${node.id} attempt ${attempt.number}`,
        skipHooks: record.skipHooks === true,
      })

      if (committed === undefined) {
        return { kind: 'failure', code: 'execution-failed', message: 'No worktree port to commit the task.' }
      }

      commitId = committed.commitId

      if (commitId === null) {
        if (committed.headCommit === baseCommit) {
          if (roleProfile?.capability === 'readOnly' && node.writeScope.length === 0) {
            // A read-only role writes nothing by design; its task is accepted
            // at the integration head so dependents can still order after it.
            commitId = baseCommit
          } else {
            return {
              kind: 'failure',
              code: 'gate-failed',
              message: `Task "${node.id}" produced no changes to commit.`,
            }
          }
        } else {
          commitId = committed.headCommit
        }
      }
    } catch (error) {
      return {
        kind: 'failure',
        code: 'execution-failed',
        message: `Task worktree could not be committed: ${error instanceof Error ? error.message : String(error)}`,
      }
    }

    if (port?.changedFiles === undefined) {
      return {
        kind: 'failure',
        code: 'execution-failed',
        message: 'The host cannot list changed files, so the task write-scope gate cannot run.',
      }
    }

    let changed: readonly string[]

    try {
      changed = await port.changedFiles({
        binding,
        fromCommit: baseCommit,
        toCommit: commitId,
      })
    } catch (error) {
      return {
        kind: 'failure',
        code: 'execution-failed',
        message: `Task changed files could not be listed: ${error instanceof Error ? error.message : String(error)}`,
      }
    }

    const protectedPaths = workspaceProtectedPaths(
      binding,
      stage.graph?.protectedPaths !== undefined && stage.graph.protectedPaths.length > 0
        ? stage.graph.protectedPaths
        : PROTECTED_TASK_PATHS,
    )

    const violations: string[] = []

    for (const file of changed) {
      if (isProtectedTaskPath(file, protectedPaths)) {
        violations.push(`Protected path "${file}" cannot be written by a task.`)
      } else if (!writeScopeAllows(node.writeScope, file)) {
        violations.push(`Changed file "${file}" is outside the approved write scope.`)
      }
    }

    const gateResults: GateResult[] = [
      {
        gateId: `task.${node.id}.scope`,
        type: 'artifact',
        status: violations.length === 0 ? 'pass' : 'fail',
        reasons: violations.map(violation => truncateCodePoints(violation, MAX_GATE_REASON_CHARS)),
        evidence: [
          {
            kind: 'artifact',
            detail: truncateUtf8Bytes(
              `changed ${JSON.stringify(changed)}; writeScope ${JSON.stringify(node.writeScope)}; commit ${commitId}`,
              MAX_GATE_EVIDENCE_CHARS,
            ),
          },
        ],
        evaluatedAt: this.ports.clock.now(),
      },
    ]

    if (violations.length > 0) {
      return {
        kind: 'failure',
        code: 'gate-failed',
        message: truncateCodePoints(
          `Task "${node.id}" write-scope gate failed: ${violations.join('; ')}`,
          MAX_FEEDBACK_CHARS,
        ),
      }
    }

    const checks = (record.verification ?? []).filter(command => node.checks.includes(command.id))
    const checkFailures: string[] = []
    const cwd = binding.workspaceRoot ?? binding.path

    for (const command of checks) {
      const gate = {
        id: `task-check.${command.id}`,
        type: 'command' as const,
        required: true as const,
        argv: command.argv,
        timeoutMs: command.timeoutMs,
        maxOutputBytes: command.maxOutputBytes,
      }

      const gateResult = await this.evaluateCommandGate(gate, cwd, signal)

      gateResults.push(gateResult)

      if (gateResult.status === 'fail') {
        checkFailures.push(
          `Task check "${command.id}" failed: ${gateResult.reasons.join('; ') || 'no reason given'}`,
        )
      }
    }

    if (checkFailures.length > 0) {
      return {
        kind: 'failure',
        code: 'gate-failed',
        message: truncateCodePoints(
          `Task "${node.id}" checks failed: ${checkFailures.join(' | ')}`,
          MAX_FEEDBACK_CHARS,
        ),
      }
    }

    const text = result.text?.trim() ?? ''

    const summary =
      text.length > 0
        ? truncateCodePoints(text, MAX_FEEDBACK_CHARS)
        : `Task "${node.id}" completed.`

    return { kind: 'pass', summary, commitId, gateResults }
  }

  private async failTaskAttemptNow(
    runId: string,
    attemptId: string,
    failure: { readonly code: AttemptFailureCode; readonly message: string },
    usage?: StageTokenUsage | null,
  ): Promise<void> {
    const failureInput =
      usage === undefined || usage === null
        ? { attemptId, failure, now: this.ports.clock.now() }
        : { attemptId, failure, usage, now: this.ports.clock.now() }

    const outcome = await this.applyTransition(runId, current =>
      failTaskAttempt(current, failureInput),
    )

    if (outcome.kind === 'rejected') {
      this.report('Task attempt failure was refused.', runId, attemptId, outcome.error.message)
    }

    if (!this.disposed) this.kick(runId)
  }

  private launchTaskMerge(runId: string, taskId: string): void {
    const operation = this.runTaskMerge(runId, taskId).catch((error) => {
      this.report(
        'Task integration failed.',
        runId,
        null,
        error instanceof Error ? error.message : String(error),
      )
    })

    this.track(operation)
  }

  private async runTaskMerge(runId: string, taskId: string): Promise<void> {
    const controller = this.runTaskControllerFor(runId)

    try {
      await this.runTaskMergeInner(runId, taskId, controller)
    } finally {
      if (this.runTaskControllers.get(runId) === controller) {
        this.runTaskControllers.delete(runId)
      }
    }
  }

  private runTaskControllerFor(runId: string): AbortController {
    const existing = this.runTaskControllers.get(runId)

    if (existing !== undefined && !existing.signal.aborted) return existing

    const controller = new AbortController()

    this.runTaskControllers.set(runId, controller)

    return controller
  }

  private async runTaskMergeInner(
    runId: string,
    taskId: string,
    controller: AbortController,
  ): Promise<void> {
    if (controller.signal.aborted || this.disposed) return

    const record = this.cache.get(runId)
    const port = this.ports.worktree
    const binding = record?.worktree ?? null
    const task = record?.tasks?.find(candidate => candidate.id === taskId)

    if (record === undefined || port?.merge === undefined || binding === null || binding === undefined || task === undefined) {
      await this.failTaskMergeNow(runId, taskId, 'merge-failed', 'Task integration prerequisites are unavailable.')

      return
    }

    if (task.branch === null) {
      await this.failTaskMergeNow(runId, taskId, 'merge-failed', `Task "${taskId}" has no task branch.`)

      return
    }

    const previousHead = record.headCommit ?? binding.baseCommit
    let merged: { readonly status: 'merged' | 'up-to-date'; readonly commitId: string }

    try {
      const result = await port.merge({
        binding,
        branch: task.branch,
        message: `factory(${runId}): merge task ${taskId}`,
        signal: controller.signal,
        skipHooks: record.skipHooks === true,
      })

      if (controller.signal.aborted || this.disposed) return

      if (result.status === 'conflict') {
        await this.failTaskMergeNow(runId, taskId, 'merge-failed', result.message)

        return
      }

      merged = result
    } catch (error) {
      if (controller.signal.aborted || this.disposed) return

      await this.failTaskMergeNow(
        runId,
        taskId,
        'merge-failed',
        `Merging task "${taskId}" failed: ${error instanceof Error ? error.message : String(error)}`,
      )

      return
    }

    // Combined verification after each merge; a failure is never silently accepted.
    const failures: string[] = []

    for (const command of record.verification ?? []) {
      const gate = {
        id: `integration.${command.id}`,
        type: 'command' as const,
        required: true as const,
        argv: command.argv,
        timeoutMs: command.timeoutMs,
        maxOutputBytes: command.maxOutputBytes,
      }

      const result = await this.evaluateCommandGate(gate, this.stageCwd(record), controller.signal)

      if (controller.signal.aborted || this.disposed) return

      if (result.status === 'fail') {
        failures.push(`Integration check "${command.id}" failed: ${result.reasons.join('; ') || 'no reason given'}`)
      }
    }

    if (failures.length > 0) {
      if (controller.signal.aborted || this.disposed) return

      if (port.reset === undefined) {
        await this.applyTransition(runId, current =>
          current.state === 'running'
            ? blockRun(current, {
                code: 'merge-failed',
                message: `Integration verification failed and the host cannot reset the integration branch: ${failures.join(' | ')}`,
                now: this.ports.clock.now(),
              })
            : current,
        )

        return
      }

      try {
        await port.reset({ binding, commitId: previousHead })
      } catch (error) {
        await this.applyTransition(runId, current =>
          current.state === 'running'
            ? blockRun(current, {
                code: 'merge-failed',
                message: `Integration verification failed and the branch could not be reset: ${error instanceof Error ? error.message : String(error)}`,
                now: this.ports.clock.now(),
              })
            : current,
        )

        return
      }

      if (controller.signal.aborted || this.disposed) return

      await this.failTaskMergeNow(
        runId,
        taskId,
        'gate-failed',
        `Integration verification failed after merging task "${taskId}": ${failures.join(' | ')}`,
      )

      return
    }

    if (controller.signal.aborted || this.disposed) return

    const completed = await this.applyTransition(runId, current =>
      completeTaskMerge(current, {
        taskId,
        mergedCommitId: merged.commitId,
        now: this.ports.clock.now(),
      }),
    )

    if (completed.kind === 'rejected') {
      this.report('Task merge completion was refused.', runId, null, completed.error.message)
    }

    if (!this.disposed) this.kick(runId)
  }

  private async failTaskMergeNow(
    runId: string,
    taskId: string,
    code: 'gate-failed' | 'merge-failed',
    message: string,
  ): Promise<void> {
    const outcome = await this.applyTransition(runId, current =>
      failTaskMerge(current, { taskId, code, message, now: this.ports.clock.now() }),
    )

    if (outcome.kind === 'rejected') {
      this.report('Task merge failure was refused.', runId, null, outcome.error.message)
    }

    if (!this.disposed) this.kick(runId)
  }

  private async finishGraphStage(
    runId: string,
    attemptId: string,
    stage: StageSpec,
    plan: PlanState,
  ): Promise<void> {
    const record = this.cache.get(runId)
    const attempt = record?.attempts.find(candidate => candidate.id === attemptId)
    const port = this.ports.worktree
    const binding = record?.worktree ?? null
    const head = record?.headCommit ?? binding?.baseCommit ?? null
    const base = binding?.baseCommit ?? null

    if (record === undefined || attempt === undefined || port?.diff === undefined || binding === null || binding === undefined || head === null || base === null) {
      if (attempt !== undefined) {
        await this.acceptExecutionResult(attemptId, {
          error: `Implement stage "${stage.id}" cannot finalize: verifiable integration state is unavailable.`,
        })
      }

      return
    }

    let diff: string

    try {
      diff = await port.diff({ binding, fromCommit: base, toCommit: head })
    } catch (error) {
      await this.acceptExecutionResult(attemptId, {
        error: `Implement stage "${stage.id}" diff could not be captured: ${error instanceof Error ? error.message : String(error)}`,
      })

      return
    }

    const reportContent = buildTaskImplementationReport(record, plan, stage)

    const contents = new Map<string, StagedContent>([
      ['implementation.md', { content: reportContent, format: 'markdown' }],
    ])

    for (const capture of stage.captures ?? []) {
      contents.set(capture.name, {
        content: boundCapturedContent(
          capture.name,
          diff.trim().length === 0 ? 'No integrated changes were captured.\n' : diff,
          head,
          capture.maxBytes,
        ),
        format: 'text',
      })
    }

    const gateResults: GateResult[] = []
    const failedGates: FailedGate[] = []

    for (const gate of stage.gates) {
      if (gate.type !== 'artifact') continue

      const content = contents.get(gate.artifact)?.content ?? ''

      const hash = {
        sha256: await this.ports.hash.sha256Hex(content),
        bytes: utf8ByteLength(content),
      }

      const result = this.evaluateArtifactGate(gate, content, hash)

      gateResults.push(result)

      if (result.status === 'fail') failedGates.push({ gateId: gate.id, reasons: result.reasons })
    }

    let outcome: AttemptOutcome

    if (attempt.deadlineAt !== null && this.ports.clock.now() >= attempt.deadlineAt) {
      // The graph finished after its stage wall clock: this is a timeout, not
      // an accepted implementation.
      outcome = this.failure('execution-timeout', `Attempt "${attemptId}" exceeded its deadline.`)
    } else if (failedGates.length > 0) {
      outcome = this.failure('gate-failed', gateFailureMessage(failedGates))
    } else {
      try {
        const artifacts = await this.storeArtifacts(stage, attempt, contents, head)

        const outputContents: CaptainArtifact[] = [
          {
            name: 'implementation.md',
            bytes: utf8ByteLength(reportContent),
            sha256: await this.ports.hash.sha256Hex(reportContent),
            content: reportContent,
          },
        ]

        outcome = {
          kind: 'pass',
          summary: `Task graph completed: ${plan.graph.tasks.length} task(s) merged and verified.`,
          artifacts,
          gateResults,
          commitId: head,
          outputContents,
        }
      } catch (error) {
        outcome = this.failure(
          'execution-failed',
          `Implement stage artifacts could not be stored: ${error instanceof Error ? error.message : String(error)}`,
        )
      }
    }

    const committed = await this.commitOutcome(runId, attemptId, outcome)

    if (committed === 'accepted') {
      const controller = this.controllerFor(attemptId)

      controller.abort()
      await this.notifyAttemptOutcome(runId, attemptId, outcome)
      this.kick(runId)
    }
  }

  private async discardTaskWorktree(
    binding: WorktreeBinding,
    workspacePath: string,
    deleteBranch: boolean,
  ): Promise<void> {
    const port = this.ports.worktree

    if (port === undefined) return

    try {
      await port.remove(binding, workspacePath, { force: true, deleteBranch })
    } catch (error) {
      this.report(
        'Task worktree cleanup failed.',
        null,
        null,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  // ---------------------------------------------------------------------------
  // Transitions, CAS, and the per-run queue
  // ---------------------------------------------------------------------------

  private async applyTransition(
    runId: string,
    build: (current: RunRecord) => TransitionResult,
  ): Promise<MutationOutcome> {
    const built = await this.commitWithCas(runId, current => {
      const next = build(current)

      if (isTransitionError(next)) return { kind: 'rejected', error: next }

      if (next === current) return { kind: 'noop', record: current }

      return { kind: 'write', record: next }
    })

    if (built.kind === 'write') return { kind: 'committed', record: built.record }

    if (built.kind === 'noop') return { kind: 'noop', record: built.record }

    if (built.kind === 'rejected') return { kind: 'rejected', error: built.error }

    return { kind: 'stale' }
  }

  private async commitWithCas(
    runId: string,
    build: (current: RunRecord) => CasBuild,
  ): Promise<CasBuild> {
    return this.withRunQueue(runId, async () => {
      for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
        if (this.disposed) return { kind: 'nothing', classification: 'stale' }

        const current = await this.currentRecord(runId)

        if (current === null) return { kind: 'nothing', classification: 'stale' }

        const built = build(current)

        if (built.kind !== 'write') return built

        const next = built.record

        if (next.id !== current.id || next.revision !== current.revision + 1) {
          this.report(
            'A transition did not advance the revision by exactly one.',
            runId,
            null,
            `current ${current.revision}, next ${next.revision}`,
          )

          return {
            kind: 'rejected',
            error: new TransitionError('invalid-input', 'A transition must advance the revision by exactly one.'),
          }
        }

        try {
          await this.ports.records.update(current, next)
        } catch (error) {
          const reloaded = await this.reloadRecord(runId)

          if (reloaded === null) {
            this.report(
              'A run record disappeared during an update.',
              runId,
              null,
              error instanceof Error ? error.message : String(error),
            )

            return { kind: 'nothing', classification: 'stale' }
          }

          if (reloaded.revision === current.revision) {
            throw new EngineError(
              'storage-failed',
              `Run "${runId}" could not be updated: ${error instanceof Error ? error.message : String(error)}`,
            )
          }

          // Another writer moved the record; re-evaluate the transition against it.
          this.cache.set(reloaded.id, reloaded)
          this.afterCommit(reloaded)
          continue
        }

        this.cache.set(next.id, next)
        this.afterCommit(next)

        return built
      }

      throw new EngineError(
        'storage-failed',
        `Run "${runId}" could not be updated after ${MAX_CAS_ATTEMPTS} attempts.`,
      )
    })
  }

  private async withRunQueue<T>(runId: string, work: () => Promise<T>): Promise<T> {
    const ctx = this.contextFor(runId)
    const previous = ctx.tail
    let release: () => void = () => undefined

    ctx.tail = new Promise<void>(resolve => {
      release = () => resolve()
    })

    await previous

    try {
      return await work()
    } finally {
      release()
    }
  }

  private contextFor(runId: string): RunContext {
    let ctx = this.contexts.get(runId)

    if (ctx === undefined) {
      ctx = { tail: Promise.resolve(), driving: false, driveRequested: false, timerCancel: null, timerAt: null }
      this.contexts.set(runId, ctx)
    }

    return ctx
  }

  private async currentRecord(runId: string): Promise<RunRecord | null> {
    const cached = this.cache.get(runId)

    if (cached !== undefined) return cached

    return this.reloadRecord(runId)
  }

  private async reloadRecord(runId: string): Promise<RunRecord | null> {
    const records = await this.ports.records.loadAll()
    const found = records.find(record => record.id === runId) ?? null

    if (found !== null) this.cache.set(found.id, found)

    return found
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return

    if (this.loading !== null) {
      await this.loading

      return
    }

    const loading = (async () => {
      const records = await this.ports.records.loadAll()

      for (const record of records) this.cache.set(record.id, record)

      this.loaded = true
    })().finally(() => {
      this.loading = null
    })

    this.loading = loading
    await loading
  }

  // ---------------------------------------------------------------------------
  // Root handles, timers, cancellation helpers, and idle tracking
  // ---------------------------------------------------------------------------

  private controllerFor(attemptId: string): AbortController {
    let controller = this.controllers.get(attemptId)

    if (controller === undefined) {
      controller = new AbortController()
      this.controllers.set(attemptId, controller)
    }

    return controller
  }

  private abortAttempt(attemptId: string): void {
    const controller = this.controllers.get(attemptId)
    this.controllers.delete(attemptId)
    this.releaseActivity(attemptId)
    controller?.abort()
  }

  private afterCommit(record: RunRecord): void {
    // A settled task attempt never keeps a live child: abort its controller on
    // the same commit that marks it terminal (block, cancel, retry, or pass).
    this.abortSettledTaskControllers(record)
    // Graph-stage deadline timers are only meaningful for the active running
    // attempt; cancel them when that attempt settles or the run stops.
    this.cancelSettledStageDeadlines(record)

    // A merge/combined-verification controller is only live while a task is
    // actually in its merging state; any other commit aborts it.
    if (!(record.tasks ?? []).some(task => task.merge.state === 'merging')) {
      const mergeController = this.runTaskControllers.get(record.id)

      if (mergeController !== undefined) {
        this.runTaskControllers.delete(record.id)
        mergeController.abort()
      }
    }

    if (record.state !== 'blocked' && !isTerminalRunState(record.state)) return

    this.clearRunTimer(record.id)
    this.track(this.finalizeRun(record))
  }

  private abortSettledTaskControllers(record: RunRecord): void {
    for (const attempt of record.taskAttempts ?? []) {
      if (attempt.state === 'running' || attempt.state === 'queued') continue

      const controller = this.taskControllers.get(attempt.id)

      if (controller === undefined) continue

      this.taskControllers.delete(attempt.id)
      controller.abort()
    }
  }

  private cancelSettledStageDeadlines(record: RunRecord): void {
    for (const [attemptId, cancel] of this.stageDeadlineCancels) {
      const attempt = record.attempts.find(candidate => candidate.id === attemptId)

      if (attempt === undefined) continue

      if (attempt.state === 'running' && record.activeAttemptId === attemptId) continue

      this.stageDeadlineCancels.delete(attemptId)
      cancel()
    }
  }

  /**
   * Send the Captain its final coordination notice. The Captain session stays
   * live (and therefore inspectable in DSH) until the engine/plugin is
   * disposed; releasing the root at run end would remove the live session from
   * the UI as soon as the user tried to read it.
   */
  private async finalizeRun(record: RunRecord): Promise<void> {
    if (this.finalizedRunIds.has(record.id)) return

    this.finalizedRunIds.add(record.id)

    const rootSessionId = record.session.mainSessionId

    try {
      if (rootSessionId !== null && this.liveRoots.has(rootSessionId)) {
        const finalArtifact = await this.captainFinalArtifact(record)

        this.notifyCaptain(record, buildCaptainFinal(record, finalArtifact))
      }
    } catch (error) {
      this.report(
        'Captain final notice could not be prepared.',
        record.id,
        null,
        error instanceof Error ? error.message : String(error),
      )
    }

    if (record.state === 'completed') {
      if (record.delivery?.mode === 'github-pr') {
        const status = record.github?.delivery?.status

        if (status !== 'failed' && status !== 'succeeded') await this.deliverGitHubRun(record)
      } else {
        await this.publishCompletedRun(record)
      }

      await this.removeRunWorktree(record)
    }
  }

  /**
   * Land a completed run's files in the main working tree when the run branch
   * is a safe fast-forward of the branch the workspace started on. The branch
   * is retained either way; refusals and failures are diagnostics only.
   */
  private async publishCompletedRun(record: RunRecord): Promise<void> {
    const binding = record.worktree
    const port = this.ports.worktree

    if (binding === null || binding === undefined || port === undefined) return

    if (port.publish === undefined) return

    const commitId = record.headCommit ?? null

    if (commitId === null) return

    try {
      const result = await port.publish({
        binding,
        workspacePath: record.workspacePath,
        commitId,
      })

      if (result.status === 'skipped') {
        this.report(
          'Completed run was not published into its workspace.',
          record.id,
          null,
          result.reason,
        )
      }
    } catch (error) {
      this.report(
        'Completed run could not be published into its workspace.',
        record.id,
        null,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  /** Build a bounded, plain-text pull request body from the accepted record. */
  private async buildPullRequestBody(record: RunRecord): Promise<string> {
    const active = record.artifacts.filter(isActiveArtifact)

    const lines: string[] = [
      '## Summary',
      '',
      truncateCodePoints(record.prompt.trim(), 2_000),
      '',
      '## Run facts',
      '',
      `- Run: ${record.id}`,
      `- Template: ${record.templateId} (v${record.templateVersion})`,
      `- Branch: ${record.worktree?.branch ?? 'not recorded'}`,
      `- Head commit: ${record.headCommit ?? 'not recorded'}`,
      '',
    ]

    const excerptNames = ['implementation.md', 'test-report.md', 'review.md', 'plan.md']
    let remaining = 40_000

    for (const name of excerptNames) {
      if (remaining <= 0) break

      const artifact = active.find(candidate => candidate.name === name)

      if (artifact === undefined) continue

      let content = ''

      try {
        content = new TextDecoder('utf-8', { fatal: false }).decode(
          await this.ports.artifacts.get(artifact),
        )
      } catch {
        content = ''
      }

      const excerpt = truncateCodePoints(content, Math.min(4_000, remaining))

      if (excerpt.length === 0) continue

      remaining -= excerpt.length
      lines.push(`## ${name}`, '', excerpt, '')
    }

    if (active.length > 0) {
      lines.push('## Accepted artifacts', '')

      for (const artifact of active) {
        lines.push(`- ${artifact.name} (${artifact.bytes} bytes)`)
      }

      lines.push('')
    }

    if ((record.verification ?? []).length > 0) {
      lines.push('## Verification executed', '')

      for (const command of record.verification ?? []) {
        lines.push(`- \`${command.argv.join(' ')}\``)
      }

      lines.push('')
    }

    return truncateCodePoints(`${lines.join('\n')}\n`, MAX_PR_BODY_CHARS)
  }

  private async applyRunDelivery(
    runId: string,
    input: {
      readonly status: 'pending' | 'succeeded' | 'failed' | 'skipped'
      readonly message?: string | null
      readonly pullRequest?: GitHubPullRequestRef | null
    },
  ): Promise<RunRecord | null> {
    const outcome = await this.applyTransition(runId, current => {
      if (current.state !== 'completed') return current

      const base = {
        status: input.status,
        message: input.message ?? null,
        now: this.ports.clock.now(),
      }

      const deliveryInput =
        input.pullRequest === undefined ? base : { ...base, pullRequest: input.pullRequest }

      return recordRunDelivery(current, deliveryInput)
    })

    return outcome.kind === 'committed' ? outcome.record : null
  }

  /**
   * Push the retained run branch and open/update its pull request. Delivery is
   * best-effort after the code run completes: failures are recorded on the
   * completed record and never change the code-run outcome.
   */
  private async deliverGitHubRun(record: RunRecord): Promise<void> {
    const github = this.ports.github
    const binding = record.worktree
    const branch = binding?.branch
    const baseBranch = record.delivery?.baseBranch ?? binding?.targetBranch ?? null
    const remote = record.delivery?.remote ?? null

    if (github === undefined) {
      await this.applyRunDelivery(record.id, {
        status: 'failed',
        message: 'The host does not expose GitHub integration.',
      })

      return
    }

    if (
      binding === null ||
      binding === undefined ||
      branch === undefined ||
      baseBranch === null ||
      baseBranch === undefined ||
      remote === null ||
      remote === undefined
    ) {
      await this.applyRunDelivery(record.id, {
        status: 'failed',
        message: 'The run cannot be delivered: its branch, base branch, or remote is not recorded.',
      })

      return
    }

    const pending = await this.applyRunDelivery(record.id, { status: 'pending', message: null })
    const current = pending ?? this.cache.get(record.id) ?? record
    const title = pullRequestTitle(current)
    const body = await this.buildPullRequestBody(current)

    let outcome: GitHubDeliveryOutcome

    try {
      outcome = await github.deliver({
        workspacePath: current.workspacePath,
        repositoryRoot: binding.repositoryRoot,
        runId: current.id,
        branch,
        baseBranch,
        remote,
        title,
        body,
        draft: current.delivery?.draft === true,
        pullRequest: current.github?.pullRequest ?? null,
      })
    } catch (error) {
      outcome = {
        status: 'failed',
        message: error instanceof Error ? error.message : String(error),
        pullRequest: current.github?.pullRequest ?? null,
      }
    }

    const pullRequest = outcome.pullRequest ?? current.github?.pullRequest ?? null

    await this.applyRunDelivery(current.id, {
      status: outcome.status,
      message: outcome.message,
      pullRequest,
    })

    if (outcome.status === 'failed') {
      this.report(
        'Completed run could not be delivered as a pull request.',
        current.id,
        null,
        outcome.message,
      )
    }
  }

  /**
   * A completed v3 run retains its branch but removes its worktree after the
   * publish attempt. A failed cleanup is a diagnostic only; the run result is
   * already committed.
   */
  private async removeRunWorktree(record: RunRecord): Promise<void> {
    const binding = record.worktree

    if (binding === null || binding === undefined) return

    const port = this.ports.worktree

    if (port === undefined) return

    try {
      // Completed runs keep the branch but may leave untracked verification
      // outputs behind; force removal is scoped to this completed cleanup.
      await port.remove(binding, record.workspacePath, { force: true })
    } catch (error) {
      this.report(
        'Completed run worktree could not be removed.',
        record.id,
        null,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  /** The accepted completion artifact, shown to the Captain for its sign-off. */
  private async captainFinalArtifact(record: RunRecord): Promise<CaptainArtifact | null> {
    if (record.state !== 'completed') return null

    const ref = record.artifacts.find(artifact => artifact.name === record.completion.artifact)

    if (ref === undefined) return null

    const [artifact] = await this.captainArtifacts([ref])

    return artifact ?? null
  }

  /** A settled attempt that did not end the run is reported to the Captain. */
  private async notifyAttemptOutcome(
    runId: string,
    attemptId: string,
    outcome: AttemptOutcome,
  ): Promise<void> {
    const record = this.cache.get(runId)

    if (record === undefined) return

    // A terminal or blocked transition is reported by finalizeRun once the
    // final notice (including its artifact content) is ready.
    if (record.state === 'blocked' || isTerminalRunState(record.state)) return

    const attempt = record.attempts.find(candidate => candidate.id === attemptId)

    if (attempt === undefined) return

    if (attempt.state === 'passed') {
      const artifacts = outcome.kind === 'pass' ? outcome.outputContents : []

      this.notifyCaptain(record, buildCaptainStagePassed(record, attempt, artifacts))
    } else if (
      attempt.state === 'failed' ||
      attempt.state === 'blocked' ||
      attempt.state === 'needs_revision'
    ) {
      this.notifyCaptain(record, buildCaptainStageFailed(record, attempt))
    }
  }

  /** Read accepted artifacts as Markdown for the Captain's coordination messages. */
  private async captainArtifacts(refs: readonly ArtifactRef[]): Promise<readonly CaptainArtifact[]> {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    const artifacts: CaptainArtifact[] = []

    for (const ref of refs) {
      let content: string

      try {
        content = decoder.decode(await this.ports.artifacts.get(ref))
      } catch (error) {
        this.report(
          'Accepted artifact content could not be read for the Captain.',
          null,
          null,
          error instanceof Error ? error.message : String(error),
        )
        content = '[The engine could not read this accepted artifact for display.]'
      }

      artifacts.push({ name: ref.name, bytes: ref.bytes, sha256: ref.sha256, content })
    }

    return artifacts
  }

  /** Best-effort delivery; Captain availability never gates the run. */
  private notifyCaptain(record: RunRecord, message: string): void {
    const rootSessionId = record.session.mainSessionId

    if (rootSessionId === null || !this.liveRoots.has(rootSessionId)) return

    try {
      this.ports.agent.wakeCaptain({ rootSessionId, message })
    } catch (error) {
      this.report(
        'Captain notification failed.',
        record.id,
        null,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  private releaseRootSession(sessionId: string): void {
    if (!this.liveRoots.has(sessionId)) return

    this.liveRoots.delete(sessionId)

    this.track(
      (async () => {
        await this.releaseRootHandle(sessionId)
      })(),
    )
  }

  private async releaseRootHandle(sessionId: string): Promise<void> {
    this.liveRoots.delete(sessionId)

    try {
      await this.ports.agent.releaseRoot(sessionId)
    } catch (error) {
      this.report(
        'Run root release failed.',
        null,
        null,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  private armTimer(delayMs: number, onFire: () => Promise<void> | void): () => void {
    this.pendingTimers += 1
    let settled = false

    const cancelClock = this.ports.clock.setTimeout(() => {
      if (settled) return
      settled = true
      this.pendingTimers -= 1

      const operation = (async () => {
        try {
          await onFire()
        } catch (error) {
          this.report(
            'Scheduled engine work failed.',
            null,
            null,
            error instanceof Error ? error.message : String(error),
          )
        }
      })()

      this.track(operation)
      this.checkIdle()
    }, Math.max(0, delayMs))

    return () => {
      if (settled) return
      settled = true
      cancelClock()
      this.pendingTimers -= 1
      this.checkIdle()
    }
  }

  private scheduleWaitTimer(runId: string, at: number): void {
    this.clearRunTimer(runId)

    const ctx = this.contextFor(runId)
    ctx.timerAt = at

    const cancel = this.armTimer(Math.max(0, at - this.ports.clock.now()), () => {
      ctx.timerCancel = null
      ctx.timerAt = null
      this.kick(runId)
    })

    ctx.timerCancel = cancel
  }

  private clearRunTimer(runId: string): void {
    const ctx = this.contexts.get(runId)

    if (ctx === undefined) return

    const cancel = ctx.timerCancel
    ctx.timerCancel = null
    ctx.timerAt = null
    cancel?.()
  }

  private async disposeInternal(): Promise<void> {
    this.disposed = true

    for (const ctx of this.contexts.values()) {
      const cancel = ctx.timerCancel
      ctx.timerCancel = null
      ctx.timerAt = null
      cancel?.()
    }

    for (const controller of this.controllers.values()) controller.abort()
    this.controllers.clear()

    for (const controller of this.taskControllers.values()) controller.abort()
    this.taskControllers.clear()

    for (const controller of this.runTaskControllers.values()) controller.abort()
    this.runTaskControllers.clear()

    for (const cancel of this.stageDeadlineCancels.values()) cancel()
    this.stageDeadlineCancels.clear()

    for (const attemptId of Array.from(this.activity.keys())) this.releaseActivity(attemptId)

    // Let in-flight transitions, activation completions, and root releases settle.
    while (this.inFlight.size > 0) {
      await Promise.allSettled(this.inFlight)
    }

    // Release every retained Captain root concurrently so unload time is
    // bounded by one grace window, not one per terminal run.
    await Promise.allSettled(
      Array.from(this.liveRoots).map(sessionId => this.releaseRootHandle(sessionId)),
    )

    this.checkIdle()
  }

  private track<T>(promise: Promise<T>): Promise<T> {
    const marker = promise.then(
      () => undefined,
      () => undefined,
    )

    this.inFlight.add(marker)
    marker.then(() => {
      this.inFlight.delete(marker)
      this.checkIdle()
    })

    return promise
  }

  private checkIdle(): void {
    if (this.inFlight.size > 0 || this.pendingTimers > 0) return

    if (this.idleWaiters.length === 0) return

    const waiters = this.idleWaiters
    this.idleWaiters = []

    for (const resolve of waiters) resolve()
  }

  private report(
    message: string,
    runId: string | null,
    attemptId: string | null,
    detail: string | null,
  ): void {
    this.diagnose({ message, runId, attemptId, detail })
  }
}

/** Convenience factory for the engine with its ports. */
export function createEngine(ports: EnginePorts, options: EngineExtras = {}): ExecutionEngine {
  return new ExecutionEngine({
    ports,
    templates: options.templates,
    onDiagnostic: options.onDiagnostic,
  })
}
