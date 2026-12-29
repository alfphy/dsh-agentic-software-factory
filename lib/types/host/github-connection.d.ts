import type { GitHubConnectInput, GitHubConnectionLink, GitHubConnectionView } from '../factory/app/github.ts';
import type { GitHubConnectionsTable } from './domain.ts';
import type { GitHubRepositoriesService } from './github-repositories.ts';
import type { GitCommandRunner } from './git-command.ts';
export interface GitHubConnectionStore {
    get(workspaceId: string): Promise<GitHubConnectionLink | null>;
    put(link: GitHubConnectionLink): Promise<void>;
    delete(workspaceId: string): Promise<void>;
}
export interface GitHubConnectionWorkspaces {
    resolve(workspaceId: string): Promise<{
        readonly path: string;
    } | null>;
}
export interface GitHubConnectionsService {
    view(workspaceId: string): Promise<GitHubConnectionView>;
    connect(workspaceId: string, input: GitHubConnectInput): Promise<GitHubConnectionView>;
    unlink(workspaceId: string): Promise<GitHubConnectionView>;
    store(): GitHubConnectionStore;
}
export interface CreateGitHubConnectionsOptions {
    readonly workspaces: GitHubConnectionWorkspaces;
    readonly repositories: GitHubRepositoriesService;
    readonly store: GitHubConnectionStore;
    readonly runner: GitCommandRunner;
    readonly now?: () => number;
}
/** Build the durable link store over the domain table (validated on write). */
export declare function createGitHubConnectionStoreFromTable(table: GitHubConnectionsTable): GitHubConnectionStore;
export declare function createGitHubConnectionsService(options: CreateGitHubConnectionsOptions): GitHubConnectionsService;
