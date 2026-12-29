import type { VerificationCommand } from '../workflow/contracts.ts';
import type { PlanSupport } from '../workflow/plan.ts';
import type { ArtifactRef, GitHubPullRequestRef, RunRecord, WorktreeBinding } from './records.ts';
/**
 * Ports the execution engine depends on (plan section 5).
 *
 * Pure interfaces: no DSH, Node, DOM, or timer implementation is imported here.
 * The host supplies DSH-backed adapters; tests supply fakes. Every port is
 * structurally compatible with the adapters in `src/host/`.
 */
export interface ClockPort {
    now(): number;
    /** Schedule `run` after `ms`; the returned function cancels the timer. */
    setTimeout(run: () => void, ms: number): () => void;
}
export interface IdsPort {
    nextRunId(): string;
    nextAttemptId(): string;
    nextRootSessionId(): string;
    /** Stable id of the engine instance that owns run leases. */
    owner(): string;
}
export interface HashPort {
    /** Lowercase hex SHA-256 of the bytes, or of a string's UTF-8 encoding. */
    sha256Hex(bytes: Uint8Array | string): Promise<string>;
}
/** Persisted run records. `update` is a compare-and-set on `current.revision`. */
export interface RecordsPort {
    loadAll(): Promise<readonly RunRecord[]>;
    create(record: RunRecord): Promise<void>;
    update(current: RunRecord, next: RunRecord): Promise<void>;
}
export interface ArtifactPutInput {
    readonly name: string;
    readonly content: string;
}
export interface ArtifactPutResult {
    readonly sha256: string;
    readonly bytes: number;
    readonly attachmentId: string;
}
/** Content-addressed blob storage; `get` returns the exact stored bytes. */
export interface ArtifactsPort {
    put(input: ArtifactPutInput): Promise<ArtifactPutResult>;
    get(ref: ArtifactRef): Promise<Uint8Array>;
}
export interface RootInput {
    readonly sessionId: string;
    readonly workspaceId: string;
    readonly cwd: string;
}
export interface StageStartInput {
    readonly rootSessionId: string;
    readonly attemptId: string;
    readonly stageId: string;
    readonly cwd: string;
    readonly rolePreset: string;
    /**
     * Selected `provider/model` key for this child attempt. Absent follows the
     * host default route. A per-task attempt never silently falls back.
     */
    readonly model?: string | undefined;
    readonly prompt: string;
    /**
     * Engine-built result schema. The engine revalidates the child's final
     * output against it; DSH 0.4 no longer enforces a subagent output schema.
     */
    readonly outputSchema: unknown;
    /** When true, the final assistant text is returned as the task summary. */
    readonly summaryText?: boolean | undefined;
    readonly signal: AbortSignal;
}
/** The engine-facing result envelope; nothing is read from a transcript. */
/** Token accounting a task attempt consumed (summed over its model steps). */
export interface StageTokenUsage {
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly totalTokens: number | null;
}
export interface StageResult {
    readonly stopReason: string;
    readonly structured?: unknown;
    readonly diagnostic?: string;
    /** Final assistant text, when the child produced one (task summaries). */
    readonly text?: string | undefined;
    /** Token accounting for a task attempt, when the host reported it. */
    readonly usage?: StageTokenUsage | null | undefined;
}
export interface StageActivation {
    readonly childSessionId: string;
    readonly result: Promise<StageResult>;
    dispose(): Promise<void>;
}
export interface CaptainWakeInput {
    /** The run's main (Captain) session. */
    readonly rootSessionId: string;
    /** Coordination text delivered as one user message. */
    readonly message: string;
}
export type CapabilityCheck = {
    readonly ok: true;
} | {
    readonly ok: false;
    readonly message: string;
};
/**
 * The engine's `agent` port. `createRoot` rejects on failure so the engine
 * blocks the run with `root-unavailable`; `resumeRoot` reports the same
 * condition as `'unavailable'` and must never create a replacement root.
 */
export interface AgentPort {
    createRoot(input: RootInput): Promise<void>;
    resumeRoot(sessionId: string): Promise<'resumed' | 'unavailable'>;
    releaseRoot(sessionId: string): Promise<void>;
    startStage(input: StageStartInput): Promise<StageActivation>;
    /**
     * Subscribe to observable progress for one running stage child. Returns an
     * unsubscribe function. Absent ports keep wall-clock deadlines.
     */
    watchActivity?(childSessionId: string, listener: () => void): () => void;
    /**
     * Additional capabilities for write-capable v3 children (permission/sandbox
     * services). Absent on legacy-only agent ports, where it is treated as ok.
     */
    checkWriteCapabilities?(): CapabilityCheck;
    /**
     * Capability to pin a provider/model route. Every v4 task attempt pins one,
     * so a v4 run must be refused up front when the host cannot do it.
     */
    checkModelCapabilities?(): CapabilityCheck;
    /**
     * Deliver one coordination message to the run's Captain session. This is a
     * user-role message in that session's conversation, never control state:
     * the engine does not wait for the Captain's reply and does not read it.
     */
    wakeCaptain(input: CaptainWakeInput): void;
    checkCapabilities(): CapabilityCheck;
    /**
     * Host facts a v4 plan is validated against: supported role presets with
     * their capability class, the model catalog, and the default route.
     */
    listPlanSupport?(): Promise<PlanSupport>;
}
export interface CommandRunInput {
    readonly argv: readonly string[];
    readonly cwd: string;
    readonly timeoutMs: number;
    readonly maxOutputBytes: number;
    readonly signal: AbortSignal;
}
export interface CommandRunResult {
    readonly exitCode: number | null;
    readonly signal: string | null;
    readonly timedOut: boolean;
    readonly stdout: string;
    readonly stderr: string;
    readonly truncated: boolean;
    readonly spawnError?: string;
}
/** Declared-argv command execution; the engine never invokes a shell itself. */
export interface CommandsPort {
    run(input: CommandRunInput): Promise<CommandRunResult>;
}
/** Whether a workspace path is a clean git repository, plus its HEAD. */
export interface WorktreeInspectResult {
    readonly isRepository: boolean;
    readonly clean: boolean;
    readonly headCommit: string | null;
    readonly repositoryRoot: string | null;
}
export interface WorktreeCreateInput {
    readonly workspacePath: string;
    readonly runId: string;
    readonly baseCommit: string;
    /** True when `baseCommit` is a snapshot of a dirty or non-git workspace. */
    readonly snapshot?: boolean | undefined;
}
export interface WorktreeCommitInput {
    readonly binding: WorktreeBinding;
    readonly message: string;
    /** Skip repo hooks for this host-driven commit (project config opt-in). */
    readonly skipHooks?: boolean | undefined;
}
export interface WorktreeCommitResult {
    /** The new commit id, or null when the worktree had nothing to commit. */
    readonly commitId: string | null;
    /** Current worktree HEAD after the commit attempt (adopted if already ahead). */
    readonly headCommit: string;
}
export interface WorktreeTaskCreateInput {
    readonly workspacePath: string;
    readonly runId: string;
    readonly taskId: string;
    readonly attemptId: string;
    readonly attemptNumber: number;
    readonly baseCommit: string;
}
export type WorktreeMergeResult = {
    readonly status: 'merged' | 'up-to-date';
    readonly commitId: string;
} | {
    readonly status: 'conflict';
    readonly message: string;
};
export interface WorktreeMergeInput {
    readonly binding: WorktreeBinding;
    readonly branch: string;
    readonly message: string;
    /** Aborted when the run is cancelled or disposed. */
    readonly signal?: AbortSignal | undefined;
    /** Skip repo hooks for this host-driven merge (project config opt-in). */
    readonly skipHooks?: boolean | undefined;
}
export interface WorktreeResetInput {
    readonly binding: WorktreeBinding;
    readonly commitId: string;
}
export interface WorktreeChangedFilesInput {
    readonly binding: WorktreeBinding;
    readonly fromCommit: string;
    readonly toCommit: string;
}
export interface WorktreeDiffInput {
    readonly binding: WorktreeBinding;
    readonly fromCommit: string;
    readonly toCommit: string;
}
export interface WorktreePublishInput {
    readonly binding: WorktreeBinding;
    readonly workspacePath: string;
    /** Exact implementation commit the completed run produced. */
    readonly commitId: string;
}
/**
 * Outcome of publishing a completed run into the main working tree. `skipped`
 * is a safety refusal (detached/changed branch, uncommitted tracked files, or
 * a non-fast-forward target), not a run failure.
 */
export type WorktreePublishResult = {
    readonly status: 'published';
    readonly branch: string;
    readonly commitId: string;
} | {
    readonly status: 'up-to-date';
    readonly branch: string;
    readonly commitId: string;
} | {
    readonly status: 'skipped';
    readonly reason: string;
};
/**
 * Git isolation for v3 runs: one real worktree and retained branch per run.
 * Implementation happens only in the worktree; publishing a completed run is
 * the one operation allowed to advance the main worktree, and only as a safe
 * fast-forward. The adapter owns the branch naming and worktree location fixed
 * by the Phase 0 spike.
 */
export interface WorktreePort {
    inspect(workspacePath: string): Promise<WorktreeInspectResult>;
    /**
     * Current HEAD of the linked run worktree, or null when it cannot be read.
     * Unlike `inspect`, this observes the worktree itself rather than the main
     * repository.
     */
    head(binding: WorktreeBinding): Promise<string | null>;
    /**
     * Capture the current working tree as a commit usable as a run base.
     *
     * A workspace without a repository is initialized first. A clean repository
     * can simply return HEAD; a dirty repository must capture its working tree
     * without moving the checked-out branch. Hosts that cannot snapshot keep the
     * old inspect-based git preconditions.
     */
    snapshot?(workspacePath: string): Promise<string>;
    create(input: WorktreeCreateInput): Promise<WorktreeBinding>;
    /** Reattach/create the worktree for an existing binding (restart recovery). */
    ensure(binding: WorktreeBinding, workspacePath: string): Promise<void>;
    /**
     * Remove the worktree. The branch is kept unless `deleteBranch` is set
     * (only for cleaning up a start that created no run).
     */
    remove(binding: WorktreeBinding, workspacePath: string, options?: {
        readonly force?: boolean;
        readonly deleteBranch?: boolean;
    }): Promise<void>;
    /** Commit every tracked and untracked change onto the run branch. */
    commit(input: WorktreeCommitInput): Promise<WorktreeCommitResult>;
    /** Unified diff between two commits in the worktree repository. */
    diff(input: WorktreeDiffInput): Promise<string>;
    /**
     * Fast-forward the branch that was checked out when the run started to the
     * run's implementation commit, updating the main working tree so the files
     * exist in the project folder. Refuses anything that is not a clean
     * fast-forward; the run branch stays available either way.
     */
    publish?(input: WorktreePublishInput): Promise<WorktreePublishResult>;
    /** v4 task graph: create one worktree/branch for a task attempt from a base commit. */
    createTask?(input: WorktreeTaskCreateInput): Promise<WorktreeBinding>;
    /** v4 task graph: merge a task branch into the run's integration worktree. */
    merge?(input: WorktreeMergeInput): Promise<WorktreeMergeResult>;
    /** v4 task graph: reset the integration worktree/branch to a commit. */
    reset?(input: WorktreeResetInput): Promise<void>;
    /** v4 task graph: files changed between two commits in the task worktree. */
    changedFiles?(input: WorktreeChangedFilesInput): Promise<readonly string[]>;
}
/** Host-read result of the user-owned `.factory/config.json`. */
export type VerificationConfigRead = {
    readonly kind: 'ok';
    readonly commands: readonly VerificationCommand[];
    readonly skipHooks?: boolean | undefined;
} | {
    readonly kind: 'missing';
} | {
    readonly kind: 'invalid';
    readonly message: string;
};
export interface ProjectConfigPort {
    readVerificationConfig(workspacePath: string): Promise<VerificationConfigRead>;
}
export interface WorkspacesPort {
    resolve(workspaceId: string): Promise<{
        readonly path: string;
    } | null>;
}
/** GitHub availability for one workspace, as reported by the host's gh/git layer. */
export interface GitHubAvailability {
    readonly gh: {
        readonly installed: boolean;
        readonly authenticated: boolean;
        readonly version: string | null;
        readonly account: string | null;
        readonly host: string | null;
        readonly message: string | null;
    };
    readonly repository: {
        readonly remote: string;
        readonly owner: string;
        readonly repo: string;
        readonly url: string;
    } | null;
    readonly branch: string | null;
    readonly branches: readonly string[];
    readonly message: string | null;
}
export interface GitHubDeliverInput {
    readonly workspacePath: string;
    readonly repositoryRoot: string;
    readonly runId: string;
    readonly branch: string;
    readonly baseBranch: string;
    readonly remote: string;
    readonly title: string;
    readonly body: string;
    readonly draft: boolean;
    readonly pullRequest: GitHubPullRequestRef | null;
}
export interface GitHubDeliveryOutcome {
    readonly status: 'succeeded' | 'failed' | 'skipped';
    readonly message: string | null;
    readonly pullRequest: GitHubPullRequestRef | null;
}
export interface GitHubPort {
    availability(workspacePath: string): Promise<GitHubAvailability>;
    deliver(input: GitHubDeliverInput): Promise<GitHubDeliveryOutcome>;
}
/** Everything the execution engine needs from its host. */
export interface EnginePorts {
    readonly clock: ClockPort;
    readonly ids: IdsPort;
    readonly hash: HashPort;
    readonly records: RecordsPort;
    readonly artifacts: ArtifactsPort;
    readonly agent: AgentPort;
    readonly commands: CommandsPort;
    readonly workspaces: WorkspacesPort;
    /** Required to start a v3 (Light/Full) run; absent only for legacy-only hosts. */
    readonly worktree?: WorktreePort | undefined;
    /** Required to start a v3 (Light/Full) run; absent only for legacy-only hosts. */
    readonly config?: ProjectConfigPort | undefined;
    /** Present when the host can deliver pull requests through `gh`. */
    readonly github?: GitHubPort | undefined;
}
