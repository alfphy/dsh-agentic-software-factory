import type { ArtifactName, StageId, StageKind, VerificationCommand } from '../workflow/contracts.ts'
import type { PlanSupport } from '../workflow/plan.ts'
import type {
  ArtifactRef,
  PlanState,
  RunDelivery,
  RunGitHub,
  RunBlockCode,
  RunRecord,
  RunState,
  StageAttempt,
  StageAttemptState,
  TaskAttempt,
  TaskRecord,
} from './records.ts'

/**
 * Read model for runs (section 4.8 of the plan).
 *
 * Pure projections over a `RunRecord`: the summary list omits prompt, session,
 * stages, attempts, artifacts, and journal events. `unreviewed` is true for
 * every completed M1 run because M1 has no independent review.
 */

export type StageViewState = 'queued' | 'running' | 'passed' | 'failed' | 'blocked' | 'cancelled'

export interface StageView {
  readonly id: StageId
  readonly name: string
  readonly description: string
  readonly output: ArtifactName
  readonly kind: StageKind
  readonly state: StageViewState
  readonly attemptCount: number
}

/** The independent-review outcome a template's review stage currently shows. */
export type ReviewOutcome = 'pass' | 'needs_revision' | 'failed' | 'pending'

/** Whether the template requires independent review and its current outcome. */
export interface ReviewStatus {
  readonly reviewRequired: boolean
  readonly reviewOutcome: ReviewOutcome | null
}

export interface RunSummaryView {
  readonly id: string
  readonly number: number
  readonly workItemId: string
  readonly templateId: string
  readonly templateVersion: number
  readonly state: RunState
  readonly activeStageId: StageId | null
  readonly createdAt: number
  readonly finishedAt: number | null
  readonly revision: number
  readonly blocked: { readonly code: RunBlockCode; readonly message: string } | null
  readonly stageCount: number
  readonly passedStageCount: number
  /** Retained run branch (v3 runs only). */
  readonly branch: string | null
  readonly baseCommit: string | null
  readonly headCommit: string | null
  readonly repairRounds: number
  /** True when the template declares an independent review stage (Full). */
  readonly reviewRequired: boolean
  readonly reviewOutcome: ReviewOutcome | null
}

export interface RunDetailView extends RunSummaryView {
  readonly prompt: string
  readonly approvalMode: 'auto' | 'human'
  readonly session: { readonly mode: 'new'; readonly mainSessionId: string | null }
  readonly stages: readonly StageView[]
  readonly attempts: readonly StageAttempt[]
  readonly artifacts: readonly ArtifactRef[]
  /** Snapshotted verification commands (v3 runs; empty for legacy v2 runs). */
  readonly verification: readonly VerificationCommand[]
  /** Host plan-role support (presets, model catalog, default model) for v4 runs. */
  readonly planSupport?: PlanSupport | null | undefined
  /** Current plan revision and approval state (v4 task-graph runs). */
  readonly plan: PlanState | null
  /** Task execution records for the Implement stage. */
  readonly tasks: readonly TaskRecord[]
  /** Task attempt records (one fresh subagent each). */
  readonly taskAttempts: readonly TaskAttempt[]
  /** Delivery choice, current PR/delivery facts, and legacy issue data (v3+). */
  readonly delivery?: RunDelivery | null | undefined
  readonly github?: RunGitHub | null | undefined
  /** Workflow-role model keys chosen at start (planner/implementer/reviewer). */
  readonly agentModels?: Readonly<Record<string, string>> | undefined
}

function attemptsForStage(record: RunRecord, stageId: string): readonly StageAttempt[] {
  return record.attempts.filter(attempt => attempt.stageId === stageId)
}

function mapAttemptState(state: StageAttemptState): StageViewState {
  switch (state) {
    case 'queued':
      return 'queued'

    case 'running':
      return 'running'

    case 'passed':
      return 'passed'

    case 'failed':
    case 'needs_revision':
      return 'failed'

    case 'blocked':
      return 'blocked'

    case 'cancelled':
      return 'cancelled'
  }
}

/**
 * A stage shows `passed` once it has a passed attempt. Otherwise a cancelled
 * run shows `cancelled` for every non-passed stage, and an active stage shows
 * its active attempt's state. Otherwise a blocking run shows `blocked`, a
 * failed last attempt shows `failed`, and the rest are `queued`.
 */
function stageViewState(
  record: RunRecord,
  stageId: string,
  attempts: readonly StageAttempt[],
): StageViewState {
  // A v3 stage can be re-entered by repair after an earlier pass, so its active
  // attempt outranks the old passed attempt.
  if (
    record.templateVersion >= 3 &&
    stageId === record.activeStageId &&
    record.activeAttemptId !== null
  ) {
    const active = attempts.find(attempt => attempt.id === record.activeAttemptId)

    if (active !== undefined) return mapAttemptState(active.state)
  }

  if (attempts.some(attempt => attempt.state === 'passed')) return 'passed'

  if (record.state === 'cancelled') return 'cancelled'

  if (stageId === record.activeStageId && record.activeAttemptId !== null) {
    const active = attempts.find(attempt => attempt.id === record.activeAttemptId)

    if (active !== undefined) return mapAttemptState(active.state)
  }

  if (record.state === 'blocked') return 'blocked'

  const last = attempts[attempts.length - 1]

  if (last !== undefined && last.state === 'failed') return 'failed'

  return 'queued'
}

/** Stage steps for the detail view; one per frozen stage, in template order. */
export function projectStageViews(record: RunRecord): readonly StageView[] {
  return record.stages.map(stage => {
    const attempts = attemptsForStage(record, stage.id)

    return {
      id: stage.id,
      name: stage.name,
      description: stage.description,
      output: stage.outputs[0]?.name ?? '',
      kind: stage.kind,
      state: stageViewState(record, stage.id, attempts),
      attemptCount: attempts.length,
    }
  })
}

function reviewOutcomeOf(record: RunRecord): ReviewStatus {
  const reviewStage = record.stages.find(stage => stage.review !== null && stage.review !== undefined)

  if (reviewStage === undefined) return { reviewRequired: false, reviewOutcome: null }

  const attempts = record.attempts.filter(attempt => attempt.stageId === reviewStage.id)
  const latest = attempts[attempts.length - 1]

  if (latest === undefined) return { reviewRequired: true, reviewOutcome: null }

  switch (latest.state) {
    case 'passed':
      return { reviewRequired: true, reviewOutcome: 'pass' }

    case 'needs_revision':
      return { reviewRequired: true, reviewOutcome: 'needs_revision' }

    case 'failed':
    case 'blocked':
      return { reviewRequired: true, reviewOutcome: 'failed' }

    case 'queued':
    case 'running':
    case 'cancelled':
      return { reviewRequired: true, reviewOutcome: 'pending' }
  }
}

function summaryFrom(record: RunRecord, stages: readonly StageView[]): RunSummaryView {
  const review = reviewOutcomeOf(record)

  return {
    id: record.id,
    number: record.number,
    workItemId: record.workItemId,
    templateId: record.templateId,
    templateVersion: record.templateVersion,
    state: record.state,
    activeStageId: record.activeStageId,
    createdAt: record.createdAt,
    finishedAt: record.finishedAt,
    revision: record.revision,
    blocked: record.blocked,
    stageCount: record.stages.length,
    passedStageCount: stages.filter(stage => stage.state === 'passed').length,
    branch: record.worktree?.branch ?? null,
    baseCommit: record.worktree?.baseCommit ?? null,
    headCommit: record.headCommit ?? null,
    repairRounds: record.repairRounds ?? 0,
    reviewRequired: review.reviewRequired,
    reviewOutcome: review.reviewOutcome,
  }
}

/** The list row for one run; never includes prompt, session, attempts, or artifacts. */
export function projectRunSummary(record: RunRecord): RunSummaryView {
  return summaryFrom(record, projectStageViews(record))
}

/** The detail view: summary fields plus prompt, session, stages, attempts, and artifacts. */
export function projectRunDetail(record: RunRecord): RunDetailView {
  const stages = projectStageViews(record)

  let detail: RunDetailView = {
    ...summaryFrom(record, stages),
    prompt: record.prompt,
    approvalMode: record.approvalMode,
    session: record.session,
    stages,
    attempts: record.attempts,
    artifacts: record.artifacts,
    verification: record.verification ?? [],
    plan: record.plan ?? null,
    tasks: record.tasks ?? [],
    taskAttempts: record.taskAttempts ?? [],
  }

  if (record.delivery !== undefined) {
    detail = { ...detail, delivery: record.delivery }
  }

  if (record.github !== undefined) {
    detail = { ...detail, github: record.github }
  }

  if (record.agentModels !== undefined) {
    detail = { ...detail, agentModels: record.agentModels }
  }

  return detail
}

/**
 * Newest-first list helper. Orders by `createdAt` descending, then run `number`
 * descending, then `id` descending so equal timestamps are deterministic. The
 * input array is not mutated.
 */
export function projectRunSummaryList(records: readonly RunRecord[]): readonly RunSummaryView[] {
  return [...records]
    .sort((left, right) => {
      if (left.createdAt !== right.createdAt) return right.createdAt - left.createdAt

      if (left.number !== right.number) return right.number - left.number

      if (left.id === right.id) return 0

      return left.id < right.id ? 1 : -1
    })
    .map(record => projectRunSummary(record))
}
