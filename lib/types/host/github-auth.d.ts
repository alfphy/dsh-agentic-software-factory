import type { Context } from '@deepseek-ai/cordis';
import { AppError } from '../factory/app/errors.ts';
import type { GitHubAccountView, GitHubAuthStatus, GitHubDeviceFlowView } from '../factory/app/github.ts';
import { GitHubApiError } from './github-api.ts';
import type { GitHubApi } from './github-api.ts';
/** Credential record key inside the host credential service. */
export declare const GITHUB_CREDENTIAL_KEY = "dsh-agentic-software-factory/github";
export interface GitHubCredential {
    readonly accessToken: string;
    readonly tokenType: string;
    readonly host: 'github.com';
    readonly account: GitHubAccountView;
    readonly scopes: readonly string[] | null;
    readonly source: 'oauth' | 'pat';
    readonly obtainedAt: number;
}
export interface GitHubCredentialStore {
    read(): Promise<GitHubCredential | null>;
    write(record: GitHubCredential): Promise<void>;
    delete(): Promise<void>;
}
/**
 * Credential-store adapter over the DSH credentials service. When the service
 * is absent every operation refuses with a clear error instead of storing the
 * token elsewhere.
 */
export declare function createGitHubCredentialStore(ctx: Context): GitHubCredentialStore;
/** Status-code mapping for GitHub API failures, with operation-specific wording. */
export declare function translateGitHubApiError(error: GitHubApiError, options?: {
    readonly notFoundMessage?: string;
    readonly field?: string | null;
}): AppError;
export interface GitHubAuthService {
    status(): Promise<GitHubAuthStatus>;
    readCredential(): Promise<GitHubCredential>;
    invalidate(): Promise<void>;
    startDeviceFlow(): Promise<GitHubDeviceFlowView>;
    deviceFlowStatus(flowId: string): Promise<GitHubDeviceFlowView>;
    cancelDeviceFlow(flowId: string): Promise<GitHubDeviceFlowView>;
    signInWithPat(token: string): Promise<GitHubAuthStatus>;
    disconnect(): Promise<GitHubAuthStatus>;
    dispose(): void;
}
export type GitHubSchedule = (run: () => void, ms: number) => () => void;
export interface CreateGitHubAuthOptions {
    readonly api: GitHubApi;
    readonly credentials: GitHubCredentialStore;
    readonly now?: () => number;
    readonly clientId?: string | null;
    readonly schedule?: GitHubSchedule;
    readonly newFlowId?: () => string;
    readonly defaultCloneParent?: string;
}
export declare function createGitHubAuthService(options: CreateGitHubAuthOptions): GitHubAuthService;
export interface GitHubTokenUseOptions {
    readonly notFoundMessage?: string;
    readonly field?: string | null;
}
/**
 * Run one GitHub API operation with the stored token. A 401 deletes the now
 * invalid credential and reports a reconnect error; every other API failure
 * maps to its typed route error.
 */
export declare function withGitHubToken<T>(auth: GitHubAuthService, work: (token: string, credential: GitHubCredential) => Promise<T>, options?: GitHubTokenUseOptions): Promise<T>;
