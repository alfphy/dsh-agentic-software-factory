import type { GitHubPort } from '../factory/execution/ports.ts';
/** One command result; exitCode 0 means success. */
export interface GitHubCommandResult {
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
}
/** Injectable command runner (argv only, no shell). */
export type GitHubRunner = (program: 'git' | 'gh', args: readonly string[], cwd: string) => Promise<GitHubCommandResult>;
/** Redact URL credentials and bound a diagnostic string. */
export declare function redactGitHubDiagnostic(text: string): string;
/** Default runner using `execFile` directly (no shell), with a sanitized env. */
export declare function createGitHubRunner(): GitHubRunner;
/** Parse one remote URL into its host/owner/repo identity. */
export declare function parseGitHubRemote(url: string): {
    readonly host: string;
    readonly owner: string;
    readonly repo: string;
    readonly url: string;
} | null;
export interface CreateGitHubAdapterOptions {
    readonly runner?: GitHubRunner;
    readonly now?: () => number;
}
/** Build the live GitHub port over `gh` and git. */
export declare function createGitHubAdapter(options?: CreateGitHubAdapterOptions): GitHubPort;
