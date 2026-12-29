import type { RunDetailView, RunSummaryView } from '../../factory/execution/projection.ts';
import type { GitHubAvailability } from '../../factory/execution/ports.ts';
import type { GitHubAuthStatus, GitHubCloneInput, GitHubCloneJobView, GitHubConnectInput, GitHubConnectionView, GitHubCreateRepositoryInput, GitHubDeviceFlowView, GitHubRepositoryPage, GitHubRepositoryView } from '../../factory/app/github.ts';
import type { TemplateId } from '../../factory/workflow/contracts.ts';
import type { PlanSupport } from '../../factory/workflow/plan.ts';
/**
 * Fetch client for the host-owned run routes (plan sections 6.3 and 7).
 *
 * The browser only reads and commands host runs; it never writes run storage
 * and never schedules or computes a stage. Every request is same-origin and
 * bypasses the HTTP cache. Failures are mapped to one typed error so the UI can
 * distinguish a typed route refusal (for example a stale revision) from an
 * unreachable host.
 */
/** Prefix of the owner-only host route registered by the plugin. */
export declare const HOST_RUNS_ROUTE_PREFIX = "/software-factory";
/** Error codes the host route's `{ error: { code, message, field? } }` envelope carries. */
export declare const HOST_ROUTE_ERROR_CODES: readonly ["invalid-input", "invalid-json", "unsupported-template", "unsupported-session", "unsupported-approval", "capability-unavailable", "workspace-not-git", "workspace-dirty", "verification-config-missing", "verification-config-invalid", "worktree-unavailable", "github-preflight", "github-unavailable", "github-auth-required", "github-insufficient-permission", "github-repo-not-found", "github-remote-conflict", "github-not-git-repo", "github-clone-destination-exists", "github-clone-failed", "github-rate-limited", "github-flow-expired", "github-flow-denied", "github-device-flow-unavailable", "github-credential-store-unavailable", "github-flow-not-found", "active-run-conflict", "stale-revision", "stale-plan", "workspace-not-found", "run-not-found", "artifact-not-found", "forbidden", "not-found", "internal"];
export type HostRouteErrorCode = (typeof HOST_ROUTE_ERROR_CODES)[number];
/**
 * A typed route refusal, plus the client-side failures that are not envelopes:
 * `network` (fetch or body read failed), `invalid-response` (the host answered
 * with something other than the documented envelope or view), and `aborted`
 * (the caller's AbortSignal cancelled the request).
 */
export type HostRunClientErrorCode = HostRouteErrorCode | 'network' | 'invalid-response' | 'aborted';
export interface HostRunClientErrorOptions {
    readonly status?: number | null;
    readonly field?: string | null;
    readonly cause?: unknown;
}
export declare class HostRunClientError extends Error {
    readonly code: HostRunClientErrorCode;
    /** HTTP status when a response arrived; null for transport failures. */
    readonly status: number | null;
    /** Request field named by an `invalid-input` envelope, when the host sent one. */
    readonly field: string | null;
    constructor(code: HostRunClientErrorCode, message: string, options?: HostRunClientErrorOptions);
}
export declare function isHostRunClientError(value: unknown): value is HostRunClientError;
/** Body of `POST /workspaces/:workspaceId/runs` (M1 starts only new sessions). */
export interface StartRunInput {
    readonly workItemId: string;
    readonly prompt: string;
    readonly templateId: TemplateId;
    readonly approvalMode: 'auto' | 'human';
    readonly session: {
        readonly mode: 'new';
    };
    readonly delivery?: {
        readonly mode: 'local' | 'github-pr';
        readonly draft?: boolean;
        readonly baseBranch?: string | null;
        readonly remote?: string | null;
    } | undefined;
    readonly title?: string | undefined;
    readonly roleModels?: Readonly<Record<string, string>> | undefined;
}
/** Body of `POST /workspaces/:workspaceId/runs/:runId/plan-decision`. */
export interface PlanDecisionInput {
    readonly expectedRevision: number;
    readonly requestId: string;
    readonly planRevision: number;
    readonly planHash: string;
    readonly outcome: 'approve' | 'request_changes' | 'reject';
    readonly message?: string | null;
}
/** Body of `POST /workspaces/:workspaceId/runs/:runId/plan-models`. */
export interface PlanModelsInput {
    readonly expectedRevision: number;
    readonly requestId: string;
    readonly planRevision: number;
    readonly planHash: string;
    readonly roleModels: Readonly<Record<string, string>>;
}
/** Body of `POST /workspaces/:workspaceId/runs/:runId/cancel`. */
export interface CancelRunInput {
    readonly expectedRevision: number;
}
export interface HostRunRequestOptions {
    readonly signal?: AbortSignal;
}
/** The five host run routes, with an injectable fetch for tests. */
export interface HostRunClient {
    listRuns(workspaceId: string, options?: HostRunRequestOptions): Promise<readonly RunSummaryView[]>;
    getRun(workspaceId: string, runId: string, options?: HostRunRequestOptions): Promise<RunDetailView>;
    startRun(workspaceId: string, input: StartRunInput, options?: HostRunRequestOptions): Promise<RunSummaryView>;
    cancelRun(workspaceId: string, runId: string, input: CancelRunInput, options?: HostRunRequestOptions): Promise<RunSummaryView>;
    decidePlan(workspaceId: string, runId: string, input: PlanDecisionInput, options?: HostRunRequestOptions): Promise<RunSummaryView>;
    setPlanRoleModels(workspaceId: string, runId: string, input: PlanModelsInput, options?: HostRunRequestOptions): Promise<RunSummaryView>;
    agentSupport(workspaceId: string, options?: HostRunRequestOptions): Promise<PlanSupport>;
    githubAvailability(workspaceId: string, options?: HostRunRequestOptions): Promise<GitHubAvailability>;
    githubAuthStatus(options?: HostRunRequestOptions): Promise<GitHubAuthStatus>;
    startGitHubDeviceFlow(options?: HostRunRequestOptions): Promise<GitHubDeviceFlowView>;
    githubDeviceFlowStatus(flowId: string, options?: HostRunRequestOptions): Promise<GitHubDeviceFlowView>;
    cancelGitHubDeviceFlow(flowId: string, options?: HostRunRequestOptions): Promise<GitHubDeviceFlowView>;
    signInGitHubPat(token: string, options?: HostRunRequestOptions): Promise<GitHubAuthStatus>;
    disconnectGitHub(options?: HostRunRequestOptions): Promise<GitHubAuthStatus>;
    listGitHubRepositories(page: number, options?: HostRunRequestOptions): Promise<GitHubRepositoryPage>;
    createGitHubRepository(input: GitHubCreateRepositoryInput, options?: HostRunRequestOptions): Promise<GitHubRepositoryView>;
    githubConnection(workspaceId: string, options?: HostRunRequestOptions): Promise<GitHubConnectionView>;
    connectGitHub(workspaceId: string, input: GitHubConnectInput, options?: HostRunRequestOptions): Promise<GitHubConnectionView>;
    unlinkGitHub(workspaceId: string, options?: HostRunRequestOptions): Promise<GitHubConnectionView>;
    startGitHubClone(input: GitHubCloneInput, options?: HostRunRequestOptions): Promise<GitHubCloneJobView>;
    githubCloneJob(jobId: string, options?: HostRunRequestOptions): Promise<GitHubCloneJobView>;
    retryDelivery(workspaceId: string, runId: string, options?: HostRunRequestOptions): Promise<RunSummaryView>;
    readArtifact(workspaceId: string, runId: string, artifactId: string, options?: HostRunRequestOptions): Promise<string>;
}
/** The subset of `fetch` the client calls; tests substitute it. */
export type HostFetch = (input: string, init: RequestInit) => Promise<Response>;
export interface HostRunClientOptions {
    readonly fetch?: HostFetch;
    /** Route prefix; defaults to `HOST_RUNS_ROUTE_PREFIX`. */
    readonly basePath?: string;
}
/** Build the client. The default fetch is resolved at request time (same origin). */
export declare function createHostRunClient(options?: HostRunClientOptions): HostRunClient;
