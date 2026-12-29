import type { ExecutableWorkflowTemplate } from '../workflow/contracts.ts';
import type { StartUnsupportedCode } from '../workflow/contracts.ts';
import type { PlanSupport } from '../workflow/plan.ts';
import type { StructuredValue } from '../artifacts/index.ts';
import type { ArtifactRef, RunRecord } from './records.ts';
import type { EnginePorts, GitHubAvailability } from './ports.ts';
/** Typed engine errors; `src/factory/app` maps these to route errors. */
export type EngineErrorCode = StartUnsupportedCode | 'invalid-input' | 'workspace-not-found' | 'active-run-conflict' | 'run-not-found' | 'stale-revision' | 'stale-plan' | 'engine-disposed' | 'storage-failed' | 'workspace-not-git' | 'workspace-dirty' | 'verification-config-missing' | 'verification-config-invalid' | 'worktree-unavailable' | 'github-preflight' | 'github-unavailable' | 'capability-unavailable' | 'root-unavailable';
export declare class EngineError extends Error {
    readonly code: EngineErrorCode;
    /** Set for field-specific `invalid-input` errors. */
    readonly field: string | null;
    constructor(code: EngineErrorCode, message: string, field?: string | null);
}
export interface StartRunInput {
    readonly workspaceId: string;
    readonly workItemId: string;
    readonly prompt: string;
    readonly templateId: string;
    readonly approvalMode: string;
    readonly sessionMode: string;
    /** v3+: delivery choice. Absent means local publish. */
    readonly delivery?: StartDeliveryInput | undefined;
    /** Optional Work Item title used as the pull request title. */
    readonly title?: string | undefined;
    /** v3+: workflow-role model keys (planner/implementer/reviewer). */
    readonly roleModels?: Readonly<Record<string, string>> | undefined;
}
export interface StartDeliveryInput {
    readonly mode: string;
    readonly draft?: boolean | undefined;
    readonly baseBranch?: string | null | undefined;
    readonly remote?: string | null | undefined;
}
export interface CancelRunRequest {
    readonly runId: string;
    readonly expectedRevision: number;
    /** When set, the run must belong to this workspace. */
    readonly workspaceId?: string;
}
export interface DecidePlanInput {
    readonly runId: string;
    readonly expectedRevision: number;
    readonly requestId: string;
    readonly planRevision: number;
    readonly planHash: string;
    readonly outcome: 'approve' | 'request_changes' | 'reject';
    readonly message?: string | null | undefined;
    /** When set, the run must belong to this workspace. */
    readonly workspaceId?: string;
}
export interface SetPlanRoleModelsInput {
    readonly runId: string;
    readonly expectedRevision: number;
    readonly requestId: string;
    readonly planRevision: number;
    readonly planHash: string;
    readonly roleModels: Readonly<Record<string, string>>;
    readonly workspaceId?: string;
}
/**
 * A result envelope for one attempt. Activation results carry `stopReason`,
 * `structured`, and `diagnostic`; the engine itself supplies `timedOut` when a
 * deadline fires, and `error` when an activation cannot start or rejects.
 */
export interface ExecutionResultEnvelope {
    readonly stopReason?: string;
    readonly structured?: StructuredValue;
    readonly diagnostic?: string;
    readonly error?: string;
    readonly timedOut?: boolean;
}
/** `accepted` means this call consumed the outcome; the other two never write. */
export type ResultClassification = 'accepted' | 'duplicate' | 'stale';
/** Diagnostic events for a host logger; the engine never throws from its sink. */
export interface EngineDiagnostic {
    readonly message: string;
    readonly runId: string | null;
    readonly attemptId: string | null;
    readonly detail: string | null;
}
export type DiagnosticSink = (diagnostic: EngineDiagnostic) => void;
export interface EngineOptions {
    readonly ports: EnginePorts;
    /** Executable templates; defaults to Light and Full v4. */
    readonly templates?: readonly ExecutableWorkflowTemplate[] | undefined;
    readonly onDiagnostic?: DiagnosticSink | undefined;
}
/** Options for {@link createEngine}, which already carries the ports. */
export interface EngineExtras {
    readonly templates?: readonly ExecutableWorkflowTemplate[] | undefined;
    readonly onDiagnostic?: DiagnosticSink | undefined;
}
export declare class ExecutionEngine {
    private readonly ports;
    private readonly templates;
    private readonly diagnose;
    private readonly cache;
    private readonly contexts;
    private readonly activity;
    private readonly controllers;
    private readonly taskControllers;
    private readonly runTaskControllers;
    private readonly stageDeadlineCancels;
    private readonly accepting;
    private readonly liveRoots;
    private readonly ownedRunIds;
    private readonly recoveredRunIds;
    private readonly finalizedRunIds;
    private readonly inFlight;
    private idleWaiters;
    private pendingTimers;
    private disposed;
    private disposePromise;
    private loaded;
    private loading;
    private startTail;
    constructor(options: EngineOptions);
    /** Validate and create a queued run, then drive it. Never creates a record on failure. */
    start(input: StartRunInput): Promise<RunRecord>;
    /**
     * Cancel a queued, running, or blocked run. `expectedRevision` is checked
     * against the current record before any write; terminal runs are returned
     * unchanged only when the revision still matches.
     */
    cancel(input: CancelRunRequest): Promise<RunRecord>;
    /**
     * Record one human plan decision (approve / request changes / reject) bound
     * to the open request, revision, plan hash, and run revision.
     */
    decidePlan(input: DecidePlanInput): Promise<RunRecord>;
    /** Update the pending plan's role→model mapping while awaiting approval. */
    setPlanRoleModels(input: SetPlanRoleModelsInput): Promise<RunRecord>;
    /** Host plan-role support (presets, model catalog, default route). */
    planSupport(): Promise<PlanSupport>;
    /** Validate requested workflow-role model keys against the live host catalog. */
    private validateStartRoleModels;
    /** Load persisted runs and recover every non-terminal queued/running run. */
    recover(): Promise<void>;
    /**
     * The single entry point for an attempt result. It returns `accepted` only
     * for the first acceptance that commits; duplicate and stale envelopes never
     * write, never bump the revision, and never change the cached record object.
     */
    acceptExecutionResult(attemptId: string, envelope: ExecutionResultEnvelope): Promise<ResultClassification>;
    /** Resolve when no tracked engine work and no scheduled engine timer remain. */
    whenIdle(): Promise<void>;
    /**
     * Stop timers and activations and release live roots without writing terminal
     * state, so the next load recovers the same interruption.
     */
    dispose(): Promise<void>;
    get(runId: string): Promise<RunRecord | null>;
    list(workspaceId?: string): Promise<readonly RunRecord[]>;
    /** Read one accepted artifact's exact bytes through the artifact port. */
    readArtifact(ref: ArtifactRef): Promise<Uint8Array>;
    /** Resolve a workspace through the workspace port (used by read routes). */
    resolveWorkspace(workspaceId: string): Promise<{
        readonly path: string;
    } | null>;
    /** GitHub availability (gh/auth/remote/branches) for one linked workspace. */
    githubAvailability(workspaceId: string): Promise<GitHubAvailability>;
    /** Retry push/PR delivery for an already completed GitHub delivery run. */
    retryDelivery(runId: string): Promise<RunRecord>;
    private startInternal;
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
    private preflightGitHubStart;
    private prepareV3Start;
    /** Remove a start-only worktree and its unused branch; failures are ignored. */
    private discardStartWorktree;
    private requireNonEmpty;
    private withStartGate;
    private cancelInternal;
    private decidePlanInternal;
    /**
     * Make the run root live before a transition starts a stage child. A root
     * that cannot resume refuses the action with a typed error and leaves the
     * record untouched, so the human decision stays open.
     */
    private ensureRootResumed;
    private setPlanRoleModelsInternal;
    private recoverInternal;
    private recoverRun;
    private buildRecoveredRecord;
    private acceptInternal;
    private findAttempt;
    /**
     * Classify an envelope against the record without writing. Only an active
     * running attempt that is not already being accepted can proceed. An attempt
     * cancelled or interrupted (by recovery) is stale; an attempt settled by a
     * result, and any concurrent duplicate while it is being accepted, is a
     * duplicate; an unknown or never-started attempt is stale.
     */
    private classifyResult;
    private effectiveEnvelope;
    private computeOutcome;
    /** Default role models: role profile default, else the host default route. */
    private defaultRoleModels;
    /** Accepted planning artifacts that define the specification for this plan. */
    private planSpecArtifacts;
    /**
     * v3 capture: commit the worktree onto the run branch and capture its diff
     * against the run's base commit. A stage that produced no change fails its
     * capture gate. A diff over the declared evidence budget is bounded with a
     * notice instead of failing the stage.
     */
    private captureGitDiff;
    /**
     * v3 engine-owned stages: checks run the snapshotted verification command
     * gates and write test-report.md; report writes delivery.md from the accepted
     * record. Neither spawns a role.
     */
    private computeEngineOutcome;
    private computeChecksOutcome;
    private computeReportOutcome;
    private evaluateArtifactGate;
    private evaluateCommandGate;
    private storeArtifacts;
    private failure;
    private commitOutcome;
    private envelopeFromResult;
    private kick;
    private driveOnce;
    private startRunDrive;
    private stageCwd;
    private ensureWorktreeFor;
    /** Execute an engine-owned checks/report attempt without spawning a child. */
    private startEngineStage;
    private runAttemptStart;
    private armDeadline;
    /**
     * Subscribe to child-session activity for one running attempt and switch it
     * to an activity-aware deadline. `attempt.deadlineAt` seeds the deadline, so
     * an inherited stage anchor still applies before the first activity. Returns
     * false when the port has no watcher (or it cannot be attached), leaving the
     * preparation wall-clock timer in place.
     */
    private attachActivity;
    private armActivityTimer;
    /** Extend the in-memory deadline and persist the anchor at a bounded rate. */
    private handleAttemptActivity;
    /**
     * Persist one activity observation through the normal CAS path. A committed
     * write may carry a newer deadline than the in-memory estimate, so re-arm
     * from it. No journal event is appended by the transition.
     */
    private persistActivity;
    /**
     * Activity-aware deadline timer. Activity that raced the timer re-arms it;
     * otherwise the attempt times out through the existing result path.
     */
    private onActivityDeadline;
    /** Detach the watcher, cancel its timer, and forget the attempt's state. */
    private releaseActivity;
    private raceActivation;
    private readPromptArtifact;
    private readInputs;
    private retryAttemptContext;
    private latestSupersededArtifact;
    private retryDiffMetadata;
    /**
     * Build the retry handoff from the existing record, accepted artifacts, and
     * the worktree HEAD. The run record is never extended and no previous child
     * transcript is read. Missing worktree/artifact data becomes a prompt note,
     * never a stage failure.
     */
    private readAttemptContext;
    private disposeActivation;
    private taskControllerFor;
    private abortTaskAttempt;
    private abortRunTaskAttempts;
    private startGraphStage;
    /**
     * One deterministic scheduler turn: merge accepted tasks one at a time,
     * dispatch ready tasks within the concurrency/write-scope budget, or finish
     * the Implement stage when every task is merged. Returns true when it made a
     * state change that the drive loop should re-evaluate.
     */
    private driveGraphStage;
    private launchTaskAttempt;
    private runTaskAttempt;
    private taskDependencyCommits;
    private computeTaskAttemptOutcome;
    private failTaskAttemptNow;
    private launchTaskMerge;
    private runTaskMerge;
    private runTaskControllerFor;
    private runTaskMergeInner;
    private failTaskMergeNow;
    private finishGraphStage;
    private discardTaskWorktree;
    private applyTransition;
    private commitWithCas;
    private withRunQueue;
    private contextFor;
    private currentRecord;
    private reloadRecord;
    private ensureLoaded;
    private controllerFor;
    private abortAttempt;
    private afterCommit;
    private abortSettledTaskControllers;
    private cancelSettledStageDeadlines;
    /**
     * Send the Captain its final coordination notice. The Captain session stays
     * live (and therefore inspectable in DSH) until the engine/plugin is
     * disposed; releasing the root at run end would remove the live session from
     * the UI as soon as the user tried to read it.
     */
    private finalizeRun;
    /**
     * Land a completed run's files in the main working tree when the run branch
     * is a safe fast-forward of the branch the workspace started on. The branch
     * is retained either way; refusals and failures are diagnostics only.
     */
    private publishCompletedRun;
    /** Build a bounded, plain-text pull request body from the accepted record. */
    private buildPullRequestBody;
    private applyRunDelivery;
    /**
     * Push the retained run branch and open/update its pull request. Delivery is
     * best-effort after the code run completes: failures are recorded on the
     * completed record and never change the code-run outcome.
     */
    private deliverGitHubRun;
    /**
     * A completed v3 run retains its branch but removes its worktree after the
     * publish attempt. A failed cleanup is a diagnostic only; the run result is
     * already committed.
     */
    private removeRunWorktree;
    /** The accepted completion artifact, shown to the Captain for its sign-off. */
    private captainFinalArtifact;
    /** A settled attempt that did not end the run is reported to the Captain. */
    private notifyAttemptOutcome;
    /** Read accepted artifacts as Markdown for the Captain's coordination messages. */
    private captainArtifacts;
    /** Best-effort delivery; Captain availability never gates the run. */
    private notifyCaptain;
    private releaseRootSession;
    private releaseRootHandle;
    private armTimer;
    private scheduleWaitTimer;
    private clearRunTimer;
    private disposeInternal;
    private track;
    private checkIdle;
    private report;
}
/** Convenience factory for the engine with its ports. */
export declare function createEngine(ports: EnginePorts, options?: EngineExtras): ExecutionEngine;
