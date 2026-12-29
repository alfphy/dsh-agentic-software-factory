export type RunState = 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
/** Stages use the same lifecycle vocabulary as the run that owns them. */
export type StageState = RunState;
export type ApprovalMode = 'auto' | 'human';
/** How a run is bound to a DSH session: created fresh, or attached to one that exists. */
export type RunSessionMode = 'new' | 'existing';
/**
 * The session a run is bound to.
 *
 * A `new` run starts without a session id; the engine may later materialize one
 * without changing the mode. An `existing` run always carries a session id.
 */
export interface RunSessionBinding {
    readonly mode: RunSessionMode;
    readonly mainSessionId: string | null;
}
/** What the caller chooses when starting a run, before the binding is normalized. */
export type RunSessionChoice = {
    readonly mode: 'new';
} | {
    readonly mode: 'existing';
    readonly sessionId: string;
};
export type RunTemplateId = 'full' | 'light' | 'plan';
/** One stage of a built-in workflow template. */
export interface RunTemplateStage {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly output: string;
}
export interface RunTemplate {
    readonly id: RunTemplateId;
    readonly name: string;
    readonly stages: readonly RunTemplateStage[];
}
/** A template stage as frozen into one run; later template edits never reach it. */
export interface RunStage extends RunTemplateStage {
    readonly state: StageState;
}
/**
 * One configured attempt to execute a work item.
 *
 * The prompt, template stages, approval mode, and session binding are snapshotted
 * when the run starts. The Work Item is never modified by starting, cancelling, or rerunning.
 */
export interface Run {
    readonly id: string;
    readonly number: number;
    readonly workItemId: string;
    readonly prompt: string;
    readonly templateId: string;
    readonly approvalMode: ApprovalMode;
    readonly session: RunSessionBinding;
    readonly stages: readonly RunStage[];
    readonly state: RunState;
    readonly activeStageId: string | null;
    readonly createdAt: number;
}
/** Input to a new run; fields are validated before the run is created. */
export interface RunStartInput {
    readonly workItemId: string;
    readonly prompt: string;
    readonly templateId: string;
    readonly approvalMode: string;
    readonly session: RunSessionChoice;
}
export type RunConfigField = 'workItemId' | 'prompt' | 'templateId' | 'approvalMode' | 'session';
export declare class RunValidationError extends RangeError {
    readonly field: RunConfigField;
    constructor(field: RunConfigField, message: string);
}
/** Raised when a work item already has a queued, running, or awaiting run. */
export declare class ActiveRunConflictError extends Error {
    readonly workItemId: string;
    readonly activeRunId: string;
    constructor(workItemId: string, activeRunId: string);
}
/** Raised when the existing session a run wants is already held by an active run. */
export declare class SessionBusyConflictError extends Error {
    readonly sessionId: string;
    readonly blockingRunId: string;
    constructor(sessionId: string, blockingRunId: string);
}
export declare function isRunState(value: string): value is RunState;
export declare function isApprovalMode(value: string): value is ApprovalMode;
/** Active means queued, running, or awaiting approval. */
export declare function isActiveRunState(state: RunState): boolean;
export declare function isActiveRun(run: Run): boolean;
export declare function activeRunForWorkItem(runs: readonly Run[], workItemId: string): Run | null;
/**
 * The active run holding a session, if any.
 *
 * A materialized `new` run holds its session like an `existing` run; terminal
 * runs hold nothing, so cancelling or completing a run releases the session.
 */
export declare function activeRunForSession(runs: readonly Run[], sessionId: string): Run | null;
/** Per-work-item numbering: the next number follows the highest existing one. */
export declare function nextRunNumber(runs: readonly Run[], workItemId: string): number;
export declare function workItemHasRuns(runs: readonly Run[], workItemId: string): boolean;
/** Cancel an active run; terminal runs are returned unchanged. */
export declare function cancelRun(run: Run): Run;
/** Normalize a stored run, returning null when its snapshot is unusable. */
export declare function normalizeStoredRun(run: Run): Run | null;
