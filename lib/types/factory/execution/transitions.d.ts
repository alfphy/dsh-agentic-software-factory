import type { ExecutableWorkflowTemplate, VerificationCommand } from '../workflow/contracts.ts';
import type { PlanDecisionOutcome, PlanSpecArtifact, TaskGraph, TaskId } from '../workflow/plan.ts';
import type { ArtifactRef, AttemptFailure, GateResult, GitHubDeliveryStatus, GitHubPullRequestRef, ProducerStatus, RunBlockCode, RunDelivery, RunGitHub, RunRecord, WorktreeBinding } from './records.ts';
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
export type TransitionErrorCode = 'illegal-state' | 'not-before' | 'stale-fencing-token' | 'invalid-attempt-id' | 'duplicate-attempt-id' | 'missing-stage' | 'missing-attempt' | 'invalid-input' | 'invalid-result' | 'gate-missing' | 'gate-duplicate' | 'gate-unknown' | 'gate-type-mismatch' | 'gate-failed' | 'artifact-missing' | 'artifact-duplicate' | 'artifact-unknown' | 'artifact-invalid' | 'completion-invalid' | 'completion-artifact-missing' | 'successor-missing' | 'input-missing' | 'invalid-failure' | 'stale-evidence' | 'invalid-repair' | 'stale-plan' | 'invalid-plan' | 'task-not-ready' | 'missing-task' | 'missing-task-attempt';
/** Returned (not thrown) by a transition that refuses to produce a new record. */
export declare class TransitionError extends Error {
    readonly code: TransitionErrorCode;
    constructor(code: TransitionErrorCode, message: string);
}
export type TransitionResult = RunRecord | TransitionError;
export declare function isTransitionError(result: TransitionResult): result is TransitionError;
export interface NewRunInput {
    readonly workspaceId: string;
    readonly workspacePath: string;
    readonly number: number;
    readonly workItemId: string;
    readonly prompt: string;
}
export interface NewRunIds {
    readonly runId: string;
    readonly owner: string;
}
/** v3 additions frozen into the first revision of a run record. */
export interface NewRunExtras {
    readonly worktree?: WorktreeBinding | null;
    readonly verification?: readonly VerificationCommand[] | null;
    /** v3: skip repo hooks for host-driven commits/merges (project opt-in). */
    readonly skipHooks?: boolean;
    /** v3+: workflow-role model selections chosen at start. */
    readonly agentModels?: Readonly<Record<string, string>> | undefined;
    /** v3+: delivery mode and legacy optional GitHub issue snapshot. */
    readonly delivery?: RunDelivery | undefined;
    readonly github?: RunGitHub | undefined;
    /** v4: 'human' opens the plan approval gate; defaults to automatic. */
    readonly approvalMode?: 'auto' | 'human';
}
export interface BeginExecutionInput {
    readonly rootSessionId: string;
    readonly attemptId: string;
    readonly fencingToken: number;
    readonly now: number;
}
export interface PromoteAttemptInput {
    readonly attemptId: string;
    readonly now: number;
}
/** The producer-side part of a validated result; only `completed` reaches a pass. */
export interface AttemptPassResult {
    readonly producerStatus: ProducerStatus;
    readonly summary: string;
}
export interface RecordAttemptPassInput {
    readonly attemptId: string;
    readonly result: AttemptPassResult;
    readonly artifacts: readonly ArtifactRef[];
    readonly gateResults: readonly GateResult[];
    readonly now: number;
    readonly nextAttemptId: string;
    readonly fencingToken: number;
    /** Implementation commit produced or verified by this attempt (v3). */
    readonly commitId?: string | null;
    /** v4 plan stage: the validated graph, role models, hash, and spec artifacts. */
    readonly plan?: PlanSubmissionInput | undefined;
}
/** What the engine submits when a plan stage passes. */
export interface PlanSubmissionInput {
    readonly graph: TaskGraph;
    readonly roleModels: Readonly<Record<string, string>>;
    readonly planHash: string;
    readonly spec: readonly PlanSpecArtifact[];
    /** Open human approval request id; required in Human mode. */
    readonly requestId: string | null;
}
export interface RecordPlanDecisionInput {
    readonly requestId: string;
    readonly planRevision: number;
    readonly planHash: string;
    readonly outcome: PlanDecisionOutcome;
    readonly message?: string | null | undefined;
    readonly now: number;
    readonly nextAttemptId: string;
    readonly fencingToken: number;
}
export interface UpdatePlanRoleModelsInput {
    readonly requestId: string;
    readonly planRevision: number;
    readonly planHash: string;
    readonly roleModels: Readonly<Record<string, string>>;
    readonly nextPlanHash: string;
    readonly now: number;
}
export interface ReserveTaskAttemptInput {
    readonly taskId: TaskId;
    readonly attemptId: string;
    readonly now: number;
    readonly fencingToken: number;
}
export interface StartTaskAttemptInput {
    readonly attemptId: string;
    readonly worktree: WorktreeBinding;
    readonly branch: string;
    readonly childSessionId?: string | null;
    readonly now: number;
}
export interface AttachTaskChildInput {
    readonly attemptId: string;
    readonly childSessionId: string;
    readonly now: number;
}
export interface PassTaskAttemptInput {
    readonly attemptId: string;
    readonly summary: string;
    readonly commitId: string;
    readonly gateResults: readonly GateResult[];
    readonly usage?: {
        readonly inputTokens: number;
        readonly outputTokens: number;
        readonly totalTokens: number | null;
    } | null | undefined;
    readonly now: number;
}
export interface FailTaskAttemptInput {
    readonly attemptId: string;
    readonly failure: AttemptFailure;
    readonly usage?: {
        readonly inputTokens: number;
        readonly outputTokens: number;
        readonly totalTokens: number | null;
    } | null | undefined;
    readonly now: number;
}
export interface StartTaskMergeInput {
    readonly taskId: TaskId;
    readonly now: number;
}
export interface CompleteTaskMergeInput {
    readonly taskId: TaskId;
    readonly mergedCommitId: string;
    readonly now: number;
}
export interface FailTaskMergeInput {
    readonly taskId: TaskId;
    readonly code: 'gate-failed' | 'merge-failed';
    readonly message: string;
    readonly now: number;
}
export interface InterruptTaskAttemptsInput {
    readonly now: number;
}
export interface RecordRunDeliveryInput {
    readonly status: GitHubDeliveryStatus;
    readonly message?: string | null;
    readonly pullRequest?: GitHubPullRequestRef | null;
    readonly now: number;
}
/**
 * Record a GitHub delivery outcome on a completed run. Delivery failures are
 * never code-run failures; the run stays completed and only its delivery state
 * (and optional pull request) changes. A retry is another call of this
 * transition with the same completed record.
 */
export declare function recordRunDelivery(record: RunRecord, input: RecordRunDeliveryInput): TransitionResult;
export interface RecordAttemptNeedsRevisionInput {
    readonly attemptId: string;
    readonly result: AttemptPassResult;
    readonly artifacts: readonly ArtifactRef[];
    readonly gateResults: readonly GateResult[];
    /** Bounded review findings forwarded to the repair target. */
    readonly feedback: string;
    readonly now: number;
    readonly nextAttemptId: string;
    readonly fencingToken: number;
    readonly commitId?: string | null;
}
export interface RecordAttemptFailureInput {
    readonly attemptId: string;
    readonly failure: AttemptFailure;
    readonly now: number;
    readonly nextAttemptId: string;
    readonly fencingToken: number;
    /**
     * Newest child-session activity observed by the engine when it is ahead of
     * the persisted `stageActivityAt` (for example inside the persistence
     * throttle). It anchors the stage idle budget for this failure.
     */
    readonly stageActivityAt?: number | null;
}
export interface RecordAttemptActivityInput {
    readonly attemptId: string;
    readonly now: number;
}
export interface InterruptRunningAttemptInput {
    readonly now: number;
    readonly nextAttemptId: string;
    readonly fencingToken: number;
}
export interface BlockRunInput {
    readonly code: RunBlockCode;
    readonly message: string;
    readonly now: number;
}
export interface CancelRunInput {
    readonly now: number;
}
export interface TakeLeaseInput {
    readonly owner: string;
}
export type NextScheduledAction = {
    readonly type: 'start-run';
} | {
    readonly type: 'promote-attempt';
    readonly attemptId: string;
} | {
    readonly type: 'wait-until';
    readonly at: number;
} | {
    readonly type: 'none';
};
/**
 * Create a queued run record: revision 1, no attempts, `run.created`, lease
 * `{ owner, epoch: 1 }`, and the template's stages/roles/completion copied in.
 */
export declare function newRunRecord(input: NewRunInput, template: ExecutableWorkflowTemplate, ids: NewRunIds, now: number, extras?: NewRunExtras): RunRecord;
/** queued → running: set the root session, activate the first stage, queue attempt 1. */
export declare function beginExecution(record: RunRecord, input: BeginExecutionInput): TransitionResult;
/** queued → running for the active attempt; sets `deadlineAt` from both limits. */
export declare function promoteAttempt(record: RunRecord, input: PromoteAttemptInput): TransitionResult;
/**
 * Record observable child-session activity for the active running attempt.
 * Activity extends the attempt deadline and anchors the stage inactivity
 * budget. It is not a stage outcome: no journal event is appended, and late
 * activity for a settled or superseded attempt returns the record unchanged.
 */
export declare function recordAttemptActivity(record: RunRecord, input: RecordAttemptActivityInput): TransitionResult;
/**
 * Record a passing attempt. Refuses unless the attempt is the active running
 * attempt, every required gate has exactly one passing result, and exactly the
 * declared outputs were accepted. Then queues the successor attempt or, at the
 * final stage, verifies the completion artifact and completes the run.
 */
export declare function recordAttemptPass(record: RunRecord, input: RecordAttemptPassInput): TransitionResult;
/**
 * Record a review attempt whose structured decision is `needs_revision`.
 *
 * The review artifact and its gates must be valid and are accepted first, then
 * every current artifact is superseded and the run returns to the stage's
 * repair target with the bounded findings as feedback. The attempt is kept in
 * the `needs_revision` state for the read model.
 */
export declare function recordAttemptNeedsRevision(record: RunRecord, input: RecordAttemptNeedsRevisionInput): TransitionResult;
/**
 * Record a failed running attempt: marks it failed, applies the retry policy
 * (repair, transient backoff, attempt cap, or stage wall clock), and queues the
 * next attempt or blocks the run. `producer-needs-input` and `producer-blocked`
 * block immediately.
 */
export declare function recordAttemptFailure(record: RunRecord, input: RecordAttemptFailureInput): TransitionResult;
/**
 * Recovery-only: a persisted running attempt becomes failed with `interrupted`
 * and follows the normal retry policy. A queued attempt, or a run without a
 * running active attempt, is returned unchanged for the scheduler.
 */
export declare function interruptRunningAttempt(record: RunRecord, input: InterruptRunningAttemptInput): TransitionResult;
/**
 * Block a queued or running run for a pre-attempt capability/root or invariant
 * failure. Clears the active attempt pointer, keeps the active stage id, records
 * `run.blocked`, and clears the lease. An active queued attempt is cancelled; an
 * active running attempt fails as `interrupted`.
 */
export declare function blockRun(record: RunRecord, input: BlockRunInput): TransitionResult;
/**
 * Cancel a queued, running, or blocked run. A queued/running active attempt
 * becomes cancelled; active pointers, the blocked reason, and the lease are
 * cleared. Terminal runs are returned unchanged.
 */
export declare function cancelRun(record: RunRecord, input: CancelRunInput): RunRecord;
/**
 * Recovery lease takeover: replace an active (queued or running) run's lease
 * with the next epoch for `owner` (`previous + 1`). Terminal and blocked runs
 * keep their lease (`null`) and are returned unchanged. The revision and
 * journal are untouched; callers that persist the lease alongside a recovery
 * event add their own revision bump.
 */
export declare function takeLease(record: RunRecord, input: TakeLeaseInput): RunRecord;
/**
 * Pure classification of what the engine should do next. A queued run should be
 * started; a running run with a queued active attempt either waits for
 * `notBefore` or promotes it; anything else has no scheduled action.
 */
export declare function nextScheduledAction(record: RunRecord, now: number): NextScheduledAction;
/**
 * Record one human plan decision bound to the open request. Approve queues the
 * Implement stage, request_changes re-runs the planner (bounded), reject
 * cancels the run. A stale/duplicate/older-plan decision is refused.
 */
export declare function recordPlanDecision(record: RunRecord, input: RecordPlanDecisionInput): TransitionResult;
/**
 * Update the pending plan's role→model mapping before approval. Only legal while
 * awaiting approval and only for the open request, revision, and hash.
 */
export declare function updatePlanRoleModels(record: RunRecord, input: UpdatePlanRoleModelsInput): TransitionResult;
/** Reserve one ready task attempt: pending → running, with a fresh attempt id. */
export declare function reserveTaskAttempt(record: RunRecord, input: ReserveTaskAttemptInput): TransitionResult;
/** Mark a reserved task attempt running once its own worktree exists. */
export declare function startTaskAttempt(record: RunRecord, input: StartTaskAttemptInput): TransitionResult;
/** Record the fresh child session that executes one running task attempt. */
export declare function attachTaskChild(record: RunRecord, input: AttachTaskChildInput): TransitionResult;
/** Accept a task attempt: the task commit is ready for the integration queue. */
export declare function passTaskAttempt(record: RunRecord, input: PassTaskAttemptInput): TransitionResult;
/**
 * Fail a task attempt. A retry returns the task to pending with feedback for a
 * fresh subagent; the attempt cap (or an immediate producer block) blocks the
 * run as needs-human.
 */
export declare function failTaskAttempt(record: RunRecord, input: FailTaskAttemptInput): TransitionResult;
/** Start integrating one passed task into the run's integration branch. */
export declare function startTaskMerge(record: RunRecord, input: StartTaskMergeInput): TransitionResult;
/** Finish integrating a task: advance the run's integration head. */
export declare function completeTaskMerge(record: RunRecord, input: CompleteTaskMergeInput): TransitionResult;
/**
 * Integration failed (conflict or a failed combined retest). Repair inside the
 * approved scope with a fresh attempt, or block when the task's attempt cap is
 * reached. Dependents never started because the task is not merged yet.
 */
export declare function failTaskMerge(record: RunRecord, input: FailTaskMergeInput): TransitionResult;
/**
 * Recovery: interrupt every queued/running task attempt and re-arm the task for
 * a fresh attempt. A merge in progress returns to pending. Exhausted tasks
 * block the run instead of spinning.
 */
export declare function interruptTaskAttempts(record: RunRecord, input: InterruptTaskAttemptsInput): TransitionResult;
