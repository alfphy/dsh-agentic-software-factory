import type { CancelRunRequest, DecidePlanInput, SetPlanRoleModelsInput, StartRunInput } from '../execution/engine.ts';
import type { RunDetailView, RunSummaryView } from '../execution/projection.ts';
import type { ArtifactRef, RunRecord } from '../execution/records.ts';
import type { GitHubAvailability } from '../execution/ports.ts';
import type { PlanSupport } from '../workflow/plan.ts';
import type { GitHubAuthStatus, GitHubCloneInput, GitHubCloneJobView, GitHubConnectInput, GitHubConnectionView, GitHubCreateRepositoryInput, GitHubDeviceFlowView, GitHubRepositoryPage, GitHubRepositoryView, GitHubService } from './github.ts';
/** The route-shaped start body; `session` is `{ mode: 'new' }` in M1. */
export interface StartRunRequest {
    readonly workItemId: string;
    readonly prompt: string;
    readonly templateId: string;
    readonly approvalMode: string;
    readonly session: {
        readonly mode: string;
    };
    readonly delivery?: {
        readonly mode: string;
        readonly draft?: boolean | undefined;
        readonly baseBranch?: string | null | undefined;
        readonly remote?: string | null | undefined;
    } | undefined;
    readonly title?: string | undefined;
    readonly roleModels?: Readonly<Record<string, string>> | undefined;
}
export interface ArtifactReadResult {
    readonly ref: ArtifactRef;
    readonly data: Uint8Array;
}
/** The engine surface the app service consumes; `ExecutionEngine` satisfies it. */
export interface FactoryRunEngine {
    start(input: StartRunInput): Promise<RunRecord>;
    cancel(input: CancelRunRequest): Promise<RunRecord>;
    get(runId: string): Promise<RunRecord | null>;
    list(workspaceId?: string): Promise<readonly RunRecord[]>;
    readArtifact(ref: ArtifactRef): Promise<Uint8Array>;
    resolveWorkspace(workspaceId: string): Promise<{
        readonly path: string;
    } | null>;
    decidePlan(input: DecidePlanInput): Promise<RunRecord>;
    setPlanRoleModels(input: SetPlanRoleModelsInput): Promise<RunRecord>;
    planSupport(): Promise<PlanSupport>;
    githubAvailability(workspaceId: string): Promise<GitHubAvailability>;
    retryDelivery(runId: string): Promise<RunRecord>;
}
export declare class FactoryService {
    private readonly engine;
    private readonly github;
    constructor(engine: FactoryRunEngine, github?: GitHubService | null);
    private requireGitHub;
    /**
     * Validate the start request (support matrix, workspace), map its session
     * `{ mode }` to the engine's `sessionMode`, and return the new run summary.
     */
    startRun(workspaceId: string, request: StartRunRequest): Promise<RunSummaryView>;
    /** Runs for one workspace, newest first; an unknown workspace is a 404. */
    listRuns(workspaceId: string): Promise<readonly RunSummaryView[]>;
    /** Run detail for one workspace; an unknown or wrong-workspace run is a 404. */
    getRun(workspaceId: string, runId: string): Promise<RunDetailView>;
    /** Record one human plan decision bound to the open plan request. */
    decidePlan(workspaceId: string, runId: string, input: Omit<DecidePlanInput, 'runId' | 'workspaceId'>): Promise<RunSummaryView>;
    /** Update the pending plan's role→model mapping before approval. */
    setPlanRoleModels(workspaceId: string, runId: string, input: Omit<SetPlanRoleModelsInput, 'runId' | 'workspaceId'>): Promise<RunSummaryView>;
    /** Cancel one run with an expected-revision check scoped to its workspace. */
    cancelRun(workspaceId: string, runId: string, expectedRevision: number): Promise<RunSummaryView>;
    /** GitHub availability (gh/auth/remote/branches) for one workspace. */
    githubAvailability(workspaceId: string): Promise<GitHubAvailability>;
    /** Signed-in GitHub account status (never the token). */
    githubAuthStatus(): Promise<GitHubAuthStatus>;
    /** Start a GitHub device-flow sign-in. */
    startGitHubDeviceFlow(): Promise<GitHubDeviceFlowView>;
    /** Poll one sign-in flow's host-side state. */
    githubDeviceFlowStatus(flowId: string): Promise<GitHubDeviceFlowView>;
    /** Stop polling one sign-in flow. */
    cancelGitHubDeviceFlow(flowId: string): Promise<GitHubDeviceFlowView>;
    /** Validate and store a personal access token, never echoing it. */
    signInGitHubPat(token: string): Promise<GitHubAuthStatus>;
    /** Delete the stored GitHub credential. */
    disconnectGitHub(): Promise<GitHubAuthStatus>;
    /** One page of accessible GitHub repositories. */
    listGitHubRepositories(page: number): Promise<GitHubRepositoryPage>;
    /** Create one personal GitHub repository. */
    createGitHubRepository(input: GitHubCreateRepositoryInput): Promise<GitHubRepositoryView>;
    /** Current link + git state for one workspace. */
    githubConnection(workspaceId: string): Promise<GitHubConnectionView>;
    /** Connect (or re-connect) the workspace to a repository. */
    connectGitHub(workspaceId: string, input: GitHubConnectInput): Promise<GitHubConnectionView>;
    /** Forget a workspace's repository link; git state is untouched. */
    unlinkGitHub(workspaceId: string): Promise<GitHubConnectionView>;
    /** Start cloning a repository into a new workspace. */
    startGitHubClone(input: GitHubCloneInput): Promise<GitHubCloneJobView>;
    /** Read one clone job's state. */
    githubCloneJob(jobId: string): Promise<GitHubCloneJobView>;
    /** Host model/preset catalog for New Run role selection. */
    agentSupport(workspaceId: string): Promise<PlanSupport>;
    /** Retry push/PR delivery for a completed GitHub-delivery run. */
    retryDelivery(workspaceId: string, runId: string): Promise<RunSummaryView>;
    /**
     * Read one artifact only if its ref belongs to the run in this workspace.
     * Missing blobs map to `artifact-not-found`; other read faults are internal.
     */
    readArtifact(workspaceId: string, runId: string, artifactId: string): Promise<ArtifactReadResult>;
}
export declare function createFactoryService(engine: FactoryRunEngine, github?: GitHubService | null): FactoryService;
