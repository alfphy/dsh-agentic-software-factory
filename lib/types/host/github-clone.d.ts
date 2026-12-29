import type { GitHubCloneInput, GitHubCloneJobView } from '../factory/app/github.ts';
import type { GitHubConnectionStore } from './github-connection.ts';
import type { GitHubRepositoriesService } from './github-repositories.ts';
import type { GitHubAuthService } from './github-auth.ts';
import type { GitCommandRunner } from './git-command.ts';
export declare const GIT_ASKPASS_TOKEN_ENV = "DSH_GITHUB_ASKPASS_TOKEN";
/**
 * Source of the ephemeral askpass helper for one platform. POSIX shells read
 * the token from the environment; the Windows batch helper does the same.
 */
export declare function askpassScript(platform: NodeJS.Platform): string;
export declare function askpassFilename(platform: NodeJS.Platform): string;
export interface GitHubCloneWorkspaces {
    register(path: string, title?: string): Promise<{
        readonly workspaceId: string;
        readonly title: string;
    }>;
    list(): Promise<readonly {
        readonly path: string;
    }[]>;
}
export interface GitHubCloneJobsService {
    start(input: GitHubCloneInput): Promise<GitHubCloneJobView>;
    get(jobId: string): Promise<GitHubCloneJobView>;
    dispose(): void;
}
export interface CreateGitHubCloneOptions {
    readonly auth: GitHubAuthService;
    readonly repositories: GitHubRepositoriesService;
    readonly workspaces: GitHubCloneWorkspaces;
    readonly connections: GitHubConnectionStore;
    readonly runner: GitCommandRunner;
    readonly now?: () => number;
    readonly newJobId?: () => string;
    readonly platform?: NodeJS.Platform;
    readonly tempRoot?: () => Promise<string>;
}
export declare function createGitHubCloneService(options: CreateGitHubCloneOptions): GitHubCloneJobsService;
