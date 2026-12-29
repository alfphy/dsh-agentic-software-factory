import type { ArtifactFormat, ArtifactName, CompletionSpec, RoleId, RoleProfile, StageId, StageSpec, TemplateId, VerificationCommand } from '../workflow/contracts.ts';
import type { PlanDecision, PlanDecisionOutcome, PlanSpecArtifact, TaskGraph, TaskId, TaskState } from '../workflow/plan.ts';
/**
 * Execution records for the Software Factory run pipeline.
 *
 * Pure data: a run is one record that is always replaced, never mutated. The
 * engine alone writes it; transitions in `transitions.ts` produce the next
 * revision or a typed `TransitionError`.
 */
export type { ProducerStatus } from '../artifacts/result-schema.ts';
export type RunState = 'queued' | 'running' | 'awaiting_approval' | 'awaiting_decision' | 'blocked' | 'completed' | 'failed' | 'cancelled';
export type StageAttemptState = 'queued' | 'running' | 'passed' | 'failed' | 'needs_revision' | 'blocked' | 'cancelled';
export type AttemptFailureCode = 'invalid-result' | 'gate-failed' | 'execution-failed' | 'execution-timeout' | 'producer-failed' | 'producer-needs-input' | 'producer-blocked' | 'needs-revision' | 'interrupted' | 'cancelled';
export type RunBlockCode = AttemptFailureCode | 'attempt-limit' | 'stage-time-limit' | 'capability-unavailable' | 'root-unavailable' | 'repair-limit' | 'invalid-state' | 'plan-invalid' | 'plan-revision-limit' | 'task-attempt-limit' | 'task-failed' | 'merge-failed';
export interface AttemptFailure {
    readonly code: AttemptFailureCode;
    readonly message: string;
}
export interface ArtifactRef {
    /** 'art-' + first 32 hex of sha256(stageId + '\n' + name + '\n' + contentSha256). */
    readonly id: string;
    readonly name: ArtifactName;
    readonly format: ArtifactFormat;
    /** 64 lowercase hex characters. */
    readonly sha256: string;
    readonly bytes: number;
    /** 'sha256:' + sha256. */
    readonly attachmentId: string;
    readonly stageId: StageId;
    readonly attemptId: string;
    readonly acceptedAt: number;
    /** Implementation commit this evidence was produced for or checked (v3). */
    readonly commitId?: string | undefined;
    /** True once a later repair round made this evidence unusable. */
    readonly superseded?: boolean | undefined;
}
/** The worktree and branch a v3 run executes on. */
export interface WorktreeBinding {
    /** Linked worktree directory the stage children run in. */
    readonly path: string;
    /** Directory inside the worktree matching the linked workspace root (v3). */
    readonly workspaceRoot?: string | undefined;
    /** Retained run branch. */
    readonly branch: string;
    /** Base commit the run branch starts from. */
    readonly baseCommit: string;
    /** Main repository the worktree belongs to. */
    readonly repositoryRoot: string;
    /**
     * Branch the workspace had checked out when the run started. A completed run
     * only publishes back to this branch; `null` means the workspace was detached
     * and `undefined` is a pre-publish record whose branch is inferred at publish
     * time.
     */
    readonly targetBranch?: string | null | undefined;
    /**
     * True when the run's base commit is a snapshot of a dirty or non-git
     * workspace rather than the branch head. Publish reports this accurately
     * instead of claiming the branch moved.
     */
    readonly startedFromSnapshot?: boolean | undefined;
}
/** How a completed run delivers its work (v3+ runs). */
export type DeliveryMode = 'local' | 'github-pr';
/** Legacy read-only issue context still found in older run records; ignored now. */
export interface GitHubIssueSnapshot {
    readonly reference: string;
    /** `owner/repo` of the configured repository. */
    readonly repository: string;
    readonly number: number;
    readonly title: string;
    readonly body: string;
    readonly url: string;
    readonly state: string;
    readonly fetchedAt: number;
}
export interface GitHubPullRequestRef {
    readonly number: number;
    readonly url: string;
    readonly state: string;
    readonly baseBranch: string;
    readonly headBranch: string;
    readonly updatedAt: number;
}
export type GitHubDeliveryStatus = 'pending' | 'succeeded' | 'failed' | 'skipped';
export interface GitHubDeliveryState {
    readonly status: GitHubDeliveryStatus;
    readonly message: string | null;
    readonly at: number;
}
export interface RunDelivery {
    readonly mode: DeliveryMode;
    readonly draft?: boolean | undefined;
    readonly baseBranch?: string | null | undefined;
    readonly remote?: string | null | undefined;
    /** Optional PR title supplied by the caller (usually the Work Item title). */
    readonly title?: string | undefined;
}
export interface RunGitHub {
    /** Legacy optional field; still parsed from old records, never produced. */
    readonly issue?: GitHubIssueSnapshot | null | undefined;
    readonly pullRequest?: GitHubPullRequestRef | null | undefined;
    readonly delivery?: GitHubDeliveryState | null | undefined;
}
/** True for an accepted artifact that is still current evidence. */
export declare function isActiveArtifact(ref: ArtifactRef): boolean;
export interface AcceptedResult {
    readonly attemptId: string;
    readonly producerStatus: 'completed';
    readonly summary: string;
    readonly outputs: readonly ArtifactRef[];
    readonly acceptedAt: number;
}
export interface GateEvidence {
    readonly kind: 'artifact' | 'command';
    /** Bounded; command evidence includes argv, cwd, exitCode, signal, timedOut, truncated excerpt. */
    readonly detail: string;
}
export interface GateResult {
    readonly gateId: string;
    readonly type: 'artifact' | 'command';
    readonly status: 'pass' | 'fail';
    readonly reasons: readonly string[];
    readonly evidence: readonly GateEvidence[];
    readonly evaluatedAt: number;
}
export interface StageAttempt {
    readonly id: string;
    readonly stageId: StageId;
    /** 1-based for this stage. */
    readonly number: number;
    /** Per-run monotonic, starts at 1. */
    readonly fencingToken: number;
    readonly state: StageAttemptState;
    readonly inputRefs: readonly ArtifactRef[];
    /** Bounded retry/repair evidence, at most MAX_FEEDBACK_CHARS characters. */
    readonly feedback: string | null;
    readonly notBefore: number;
    readonly createdAt: number;
    readonly startedAt: number | null;
    readonly deadlineAt: number | null;
    readonly finishedAt: number | null;
    readonly result: AcceptedResult | null;
    readonly gateResults: readonly GateResult[];
    readonly failure: AttemptFailure | null;
    /** Implementation commit the attempt produced or verified (v3). */
    readonly commitId?: string | null | undefined;
    /** Start of this stage's current attempt cycle (reset when a repair re-enters). */
    readonly stageCycleStartedAt?: number | null | undefined;
    /** Last observed child-session activity in the current stage cycle (epoch ms). */
    readonly stageActivityAt?: number | null | undefined;
}
/** Feedback stored on a retry/repair attempt is bounded to this many characters. */
export declare const MAX_FEEDBACK_CHARS = 8000;
export interface JournalEventEnvelope {
    /** 1-based, contiguous. */
    readonly seq: number;
    readonly at: number;
    readonly runId: string;
}
/** Event bodies without the envelope; each carries the ids it concerns. */
export type JournalEventBody = {
    readonly type: 'run.created';
} | {
    readonly type: 'run.started';
    readonly rootSessionId: string;
    readonly stageId: StageId;
    readonly attemptId: string;
} | {
    readonly type: 'run.recovered';
    readonly stageId: StageId | null;
    readonly attemptId: string | null;
} | {
    readonly type: 'run.blocked';
    readonly code: RunBlockCode;
    readonly message: string;
} | {
    readonly type: 'run.completed';
    readonly artifactId: string;
} | {
    readonly type: 'run.delivery';
    readonly status: GitHubDeliveryStatus;
    readonly message: string | null;
} | {
    readonly type: 'run.cancelled';
} | {
    readonly type: 'attempt.queued';
    readonly stageId: StageId;
    readonly attemptId: string;
} | {
    readonly type: 'attempt.started';
    readonly stageId: StageId;
    readonly attemptId: string;
} | {
    readonly type: 'attempt.passed';
    readonly stageId: StageId;
    readonly attemptId: string;
} | {
    readonly type: 'attempt.failed';
    readonly stageId: StageId;
    readonly attemptId: string;
    readonly code: AttemptFailureCode;
    readonly message: string;
} | {
    readonly type: 'attempt.blocked';
    readonly stageId: StageId;
    readonly attemptId: string;
    readonly code: AttemptFailureCode;
    readonly message: string;
} | {
    readonly type: 'attempt.cancelled';
    readonly stageId: StageId;
    readonly attemptId: string;
} | {
    readonly type: 'attempt.needs_revision';
    readonly stageId: StageId;
    readonly attemptId: string;
    readonly targetStageId: StageId;
} | {
    readonly type: 'gate.evaluated';
    readonly stageId: StageId;
    readonly attemptId: string;
    readonly gateId: string;
    readonly status: 'pass' | 'fail';
} | {
    readonly type: 'artifact.accepted';
    readonly stageId: StageId;
    readonly attemptId: string;
    readonly artifactId: string;
    readonly name: ArtifactName;
    readonly sha256: string;
    readonly bytes: number;
} | {
    readonly type: 'plan.submitted';
    readonly planRevision: number;
    readonly planHash: string;
} | {
    readonly type: 'plan.approval_requested';
    readonly requestId: string;
    readonly planRevision: number;
    readonly planHash: string;
} | {
    readonly type: 'plan.decided';
    readonly requestId: string;
    readonly planRevision: number;
    readonly planHash: string;
    readonly outcome: PlanDecisionOutcome;
    readonly actor: 'human' | 'auto';
} | {
    readonly type: 'plan.models_changed';
    readonly planRevision: number;
    readonly planHash: string;
} | {
    readonly type: 'task.dispatched';
    readonly taskId: TaskId;
    readonly attemptId: string;
    readonly roleId: RoleId;
    readonly model: string;
} | {
    readonly type: 'task.started';
    readonly taskId: TaskId;
    readonly attemptId: string;
} | {
    readonly type: 'task.passed';
    readonly taskId: TaskId;
    readonly attemptId: string;
    readonly commitId: string;
} | {
    readonly type: 'task.failed';
    readonly taskId: TaskId;
    readonly attemptId: string;
    readonly code: AttemptFailureCode;
    readonly message: string;
} | {
    readonly type: 'task.merged';
    readonly taskId: TaskId;
    readonly commitId: string;
} | {
    readonly type: 'task.invalidated';
    readonly taskId: TaskId;
    readonly reason: string;
};
/** Journal events are a discriminated union with a contiguous `seq` and `at`. */
export type JournalEvent = JournalEventBody & JournalEventEnvelope;
/** Durable state of the current plan revision and its approval gate. */
export interface PlanState {
    /** 1-based planner revision (bounded by MAX_PLAN_REVISIONS). */
    readonly revision: number;
    readonly graph: TaskGraph;
    readonly roleModels: Readonly<Record<RoleId, string>>;
    readonly planHash: string;
    /** Open human approval request id, or null (auto-approved or not yet requested). */
    readonly requestId: string | null;
    readonly requestedAt: number | null;
    readonly approvedAt: number | null;
    readonly approvalSource: 'human' | 'auto' | null;
    readonly decisions: readonly PlanDecision[];
    /** Accepted planning artifacts that define the specification. */
    readonly spec: readonly PlanSpecArtifact[];
}
/** Task-level execution record (section 5.3). */
export interface TaskRecord {
    readonly id: TaskId;
    readonly state: TaskState;
    readonly attemptIds: readonly string[];
    readonly acceptedAttemptId: string | null;
    readonly acceptedCommitId: string | null;
    readonly branch: string | null;
    readonly worktree: WorktreeBinding | null;
    readonly baseCommit: string | null;
    /** Accepted commits of the dependencies this task was built on. */
    readonly dependsOnCommits: Readonly<Record<TaskId, string>>;
    readonly merge: {
        readonly state: 'none' | 'pending' | 'merging' | 'merged';
        readonly commitId: string | null;
    };
    /** Bounded failure/repair feedback carried to the next fresh attempt. */
    readonly feedback: string | null;
    readonly attempts: number;
    readonly repairRounds: number;
    readonly startedAt: number | null;
    readonly finishedAt: number | null;
}
/** One fresh-subagent task attempt (never a reused role session). */
export interface TaskAttempt {
    readonly id: string;
    readonly taskId: TaskId;
    readonly number: number;
    readonly fencingToken: number;
    readonly state: StageAttemptState;
    readonly roleId: RoleId;
    readonly model: string;
    readonly baseCommit: string | null;
    readonly worktree: WorktreeBinding | null;
    readonly feedback: string | null;
    readonly createdAt: number;
    readonly startedAt: number | null;
    readonly deadlineAt: number | null;
    readonly finishedAt: number | null;
    readonly summary: string | null;
    readonly failure: AttemptFailure | null;
    readonly gateResults: readonly GateResult[];
    readonly commitId: string | null;
    readonly childSessionId: string | null;
    readonly durationMs: number;
    /** Token accounting summed over this attempt's model steps, when reported. */
    readonly usage: {
        readonly inputTokens: number;
        readonly outputTokens: number;
        readonly totalTokens: number | null;
    } | null;
}
export interface RunRecord {
    readonly workspaceId: string;
    readonly workspacePath: string;
    readonly id: string;
    readonly number: number;
    readonly workItemId: string;
    readonly prompt: string;
    readonly templateId: TemplateId;
    readonly templateVersion: 2 | 3 | 4;
    readonly approvalMode: 'auto' | 'human';
    readonly session: {
        readonly mode: 'new';
        readonly mainSessionId: string | null;
    };
    readonly stages: readonly StageSpec[];
    readonly roles: readonly RoleProfile[];
    readonly completion: CompletionSpec;
    readonly createdAt: number;
    readonly state: RunState;
    /** Starts at 1; every committed transition adds 1. */
    readonly revision: number;
    readonly startedAt: number | null;
    readonly finishedAt: number | null;
    readonly activeStageId: StageId | null;
    readonly activeAttemptId: string | null;
    readonly attempts: readonly StageAttempt[];
    readonly artifacts: readonly ArtifactRef[];
    readonly events: readonly JournalEvent[];
    readonly blocked: {
        readonly code: RunBlockCode;
        readonly message: string;
    } | null;
    readonly lease: {
        readonly owner: string;
        readonly epoch: number;
    } | null;
    readonly nextFencingToken: number;
    /** v3 worktree/branch binding; absent on v2 records. */
    readonly worktree?: WorktreeBinding | null | undefined;
    /** Latest implementation commit produced on the run branch (v3). */
    readonly headCommit?: string | null | undefined;
    /** Snapshotted verification commands the run started with (v3). */
    readonly verification?: readonly VerificationCommand[] | null | undefined;
    /** True when the project opted out of host-driven git hooks (v3). */
    readonly skipHooks?: boolean | undefined;
    /** Workflow-role model selections (planner/implementer/reviewer) chosen at start. */
    readonly agentModels?: Readonly<Record<string, string>> | undefined;
    /** Repair rounds consumed by the run (v3). */
    readonly repairRounds?: number | undefined;
    /** Current plan revision and approval gate state (v4 task-graph runs). */
    readonly plan?: PlanState | null | undefined;
    /** Task execution records for the Implement stage (v4 task-graph runs). */
    readonly tasks?: readonly TaskRecord[] | undefined;
    /** Task attempt records, one fresh subagent per attempt (v4 task-graph runs). */
    readonly taskAttempts?: readonly TaskAttempt[] | undefined;
    /** Delivery choice for a completed v3+ run. */
    readonly delivery?: RunDelivery | undefined;
    /** Issue snapshot, pull request, and delivery result for a run. */
    readonly github?: RunGitHub | undefined;
}
/**
 * Active for conflict, polling, and cancellation purposes while queued,
 * running, or waiting for a human plan decision.
 */
export declare function isActiveRunState(state: RunState): boolean;
export declare function isTerminalRunState(state: RunState): boolean;
