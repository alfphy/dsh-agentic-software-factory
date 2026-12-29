import type { Context } from '@deepseek-ai/cordis';
import type { AppErrorEnvelope } from '../factory/app/errors.ts';
import type { FactoryService } from '../factory/app/index.ts';
import type { GitHubAvailability } from '../factory/execution/ports.ts';
import type { PlanSupport } from '../factory/workflow/plan.ts';
import type { RunDetailView, RunSummaryView } from '../factory/execution/projection.ts';
import type { GitHubAuthStatus, GitHubCloneJobView, GitHubConnectionView, GitHubDeviceFlowView, GitHubRepositoryPage, GitHubRepositoryView } from '../factory/app/github.ts';
/** The one prefix route; every request under it requires a live owner peer. */
export declare const HOST_ROUTE_PREFIX = "/software-factory";
/** Maximum accepted request body size (32 KiB, measured in UTF-8 bytes). */
export declare const MAX_ROUTE_BODY_BYTES: number;
/** `GET /workspaces/:workspaceId/runs` response body. */
export interface HostRunListPayload {
    readonly runs: readonly RunSummaryView[];
}
/** `GET`/`POST`/`cancel` success body; the detail route carries `RunDetailView`. */
export interface HostRunPayload {
    readonly run: RunSummaryView | RunDetailView;
}
/** `GET /workspaces/:workspaceId/github` response body. */
export interface HostGitHubPayload {
    readonly github: GitHubAvailability;
}
/** `GET /workspaces/:workspaceId/agent-support` response body. */
export interface HostAgentSupportPayload {
    readonly agentSupport: PlanSupport;
}
/** `GET /github/auth` and sign-in command success bodies. */
export interface HostGitHubAuthPayload {
    readonly auth: GitHubAuthStatus;
}
/** Device-flow start/status/cancel body. */
export interface HostGitHubDeviceFlowPayload {
    readonly flow: GitHubDeviceFlowView;
}
/** `GET /github/repos` body. */
export interface HostGitHubRepositoryPagePayload {
    readonly repositories: GitHubRepositoryPage['repositories'];
    readonly page: number;
    readonly hasMore: boolean;
}
/** `POST /github/repos` body. */
export interface HostGitHubRepositoryPayload {
    readonly repository: GitHubRepositoryView;
}
/** Connection read/connect/unlink body. */
export interface HostGitHubConnectionPayload {
    readonly connection: GitHubConnectionView;
}
/** Clone start/status body. */
export interface HostGitHubClonePayload {
    readonly job: GitHubCloneJobView;
}
/** Parsed JSON payload of a JSON route. */
export type HostRouteJson = HostRunListPayload | HostRunPayload | HostGitHubPayload | HostAgentSupportPayload | HostGitHubAuthPayload | HostGitHubDeviceFlowPayload | HostGitHubRepositoryPagePayload | HostGitHubRepositoryPayload | HostGitHubConnectionPayload | HostGitHubClonePayload | AppErrorEnvelope;
/**
 * The pure request seam. `path` is the full pathname including the prefix; a
 * query string is ignored. `body` is the raw text of a POST body, `null` when
 * the request carries none.
 */
export interface HostRouteRequest {
    readonly principalKind: string | null;
    readonly method: string;
    readonly path: string;
    readonly body: string | null;
}
/** A route result: JSON for API and error responses, text for artifacts. */
export interface HostRouteResponse {
    readonly status: number;
    readonly headers: Readonly<Record<string, string>>;
    /** Parsed JSON envelope for JSON routes; `null` for the artifact route. */
    readonly json: HostRouteJson | null;
    /** Decoded Markdown for the artifact route; `null` for JSON routes. */
    readonly text: string | null;
}
/** Registers the owner-only prefix route for `service`; returns its disposer. */
export type HostRouteRegistrar = (ctx: Context, service: FactoryService) => () => void;
/**
 * Handle one host route request. Owner admission is checked first: a missing
 * or non-owner principal gets 403 before any path, body, or service work.
 */
export declare function handleRequest(service: FactoryService, request: HostRouteRequest): Promise<HostRouteResponse>;
export declare const registerHostRoutes: HostRouteRegistrar;
