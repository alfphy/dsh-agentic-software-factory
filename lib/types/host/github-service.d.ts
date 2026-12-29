/** Live implementation of the app service's GitHub account/repository surface. */
import type { GitHubService } from '../factory/app/github.ts';
import type { GitHubAuthService } from './github-auth.ts';
import type { GitHubConnectionsService } from './github-connection.ts';
import type { GitHubCloneJobsService } from './github-clone.ts';
import type { GitHubRepositoriesService } from './github-repositories.ts';
export interface CreateGitHubServiceOptions {
    readonly auth: GitHubAuthService;
    readonly repositories: GitHubRepositoriesService;
    readonly connections: GitHubConnectionsService;
    readonly clones: GitHubCloneJobsService;
}
export declare function createGitHubService(options: CreateGitHubServiceOptions): GitHubService;
