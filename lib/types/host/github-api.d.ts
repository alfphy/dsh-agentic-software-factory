/** JSON value as decoded from a GitHub response body. */
export type GitHubJson = string | number | boolean | null | readonly GitHubJson[] | {
    readonly [key: string]: GitHubJson;
};
export type GitHubApiErrorCode = 'network' | 'timeout' | 'invalid-response' | 'http';
export interface GitHubApiErrorOptions {
    readonly status?: number | null;
    readonly rateLimited?: boolean;
    readonly retryAfterSeconds?: number | null;
    readonly detail?: string;
    readonly cause?: unknown;
}
export declare class GitHubApiError extends Error {
    readonly code: GitHubApiErrorCode;
    readonly status: number | null;
    readonly rateLimited: boolean;
    readonly retryAfterSeconds: number | null;
    readonly detail: string;
    constructor(code: GitHubApiErrorCode, message: string, options?: GitHubApiErrorOptions);
}
export interface GitHubApiRequest {
    readonly method: 'GET' | 'POST';
    readonly url: string;
    readonly token?: string | null;
    readonly body?: unknown;
    readonly form?: Record<string, string>;
    readonly headers?: Record<string, string>;
}
export interface GitHubApiResponse {
    readonly status: number;
    readonly data: GitHubJson;
    readonly headers: Readonly<Record<string, string>>;
    readonly linkNext: string | null;
}
export interface GitHubApi {
    request(request: GitHubApiRequest): Promise<GitHubApiResponse>;
}
export type GitHubFetch = (input: string, init: RequestInit) => Promise<Response>;
export interface CreateGitHubApiOptions {
    readonly fetch?: GitHubFetch;
    readonly timeoutMs?: number;
    readonly maxBodyBytes?: number;
}
/** Build the live HTTP client. The default fetch is resolved per request. */
export declare function createGitHubApi(options?: CreateGitHubApiOptions): GitHubApi;
export declare const GITHUB_API_BASE = "https://api.github.com";
export declare const GITHUB_LOGIN_BASE = "https://github.com";
