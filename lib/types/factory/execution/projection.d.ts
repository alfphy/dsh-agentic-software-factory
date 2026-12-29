import type { ArtifactName, StageId, StageKind, VerificationCommand } from '../workflow/contracts.ts';
import type { PlanSupport } from '../workflow/plan.ts';
import type { ArtifactRef, PlanState, RunDelivery, RunGitHub, RunBlockCode, RunRecord, RunState, StageAttempt, TaskAttempt, TaskRecord } from './records.ts';
/**
 * Read model for runs (section 4.8 of the plan).
 *
 * Pure projections over a `RunRecord`: the summary list omits prompt, session,
 * stages, attempts, artifacts, and journal events. `unreviewed` is true for
 * every completed M1 run because M1 has no independent review.
 */
export type StageViewState = 'queued' | 'running' | 'passed' | 'failed' | 'blocked' | 'cancelled';
export interface StageView {
    readonly id: StageId;
    readonly name: string;
    readonly description: string;
    readonly output: ArtifactName;
    readonly kind: StageKind;
    readonly state: StageViewState;
    readonly attemptCount: number;
}
/** The independent-review outcome a template's review stage currently shows. */
export type ReviewOutcome = 'pass' | 'needs_revision' | 'failed' | 'pending';
/** Whether the template requires independent review and its current outcome. */
export interface ReviewStatus {
    readonly reviewRequired: boolean;
    readonly reviewOutcome: ReviewOutcome | null;
}
export interface RunSummaryView {
    readonly id: string;
    readonly number: number;
    readonly workItemId: string;
    readonly templateId: string;
    readonly templateVersion: number;
    readonly state: RunState;
    readonly activeStageId: StageId | null;
    readonly createdAt: number;
    readonly finishedAt: number | null;
    readonly revision: number;
    readonly blocked: {
        readonly code: RunBlockCode;
        readonly message: string;
    } | null;
    readonly stageCount: number;
    readonly passedStageCount: number;
    /** Retained run branch (v3 runs only). */
    readonly branch: string | null;
    readonly baseCommit: string | null;
    readonly headCommit: string | null;
    readonly repairRounds: number;
    /** True when the template declares an independent review stage (Full). */
    readonly reviewRequired: boolean;
    readonly reviewOutcome: ReviewOutcome | null;
}
export interface RunDetailView extends RunSummaryView {
    readonly prompt: string;
    readonly approvalMode: 'auto' | 'human';
    readonly session: {
        readonly mode: 'new';
        readonly mainSessionId: string | null;
    };
    readonly stages: readonly StageView[];
    readonly attempts: readonly StageAttempt[];
    readonly artifacts: readonly ArtifactRef[];
    /** Snapshotted verification commands (v3 runs; empty for legacy v2 runs). */
    readonly verification: readonly VerificationCommand[];
    /** Host plan-role support (presets, model catalog, default model) for v4 runs. */
    readonly planSupport?: PlanSupport | null | undefined;
    /** Current plan revision and approval state (v4 task-graph runs). */
    readonly plan: PlanState | null;
    /** Task execution records for the Implement stage. */
    readonly tasks: readonly TaskRecord[];
    /** Task attempt records (one fresh subagent each). */
    readonly taskAttempts: readonly TaskAttempt[];
    /** Delivery choice, current PR/delivery facts, and legacy issue data (v3+). */
    readonly delivery?: RunDelivery | null | undefined;
    readonly github?: RunGitHub | null | undefined;
    /** Workflow-role model keys chosen at start (planner/implementer/reviewer). */
    readonly agentModels?: Readonly<Record<string, string>> | undefined;
}
/** Stage steps for the detail view; one per frozen stage, in template order. */
export declare function projectStageViews(record: RunRecord): readonly StageView[];
/** The list row for one run; never includes prompt, session, attempts, or artifacts. */
export declare function projectRunSummary(record: RunRecord): RunSummaryView;
/** The detail view: summary fields plus prompt, session, stages, attempts, and artifacts. */
export declare function projectRunDetail(record: RunRecord): RunDetailView;
/**
 * Newest-first list helper. Orders by `createdAt` descending, then run `number`
 * descending, then `id` descending so equal timestamps are deterministic. The
 * input array is not mutated.
 */
export declare function projectRunSummaryList(records: readonly RunRecord[]): readonly RunSummaryView[];
