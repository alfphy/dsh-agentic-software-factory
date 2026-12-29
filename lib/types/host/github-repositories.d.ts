import type { GitHubCreateRepositoryInput, GitHubRepositoryPage, GitHubRepositoryView } from '../factory/app/github.ts';
import type { GitHubApi } from './github-api.ts';
import type { GitHubAuthService } from './github-auth.ts';
export declare function validateRepositoryIdentifier(value: string, field: string): string;
export interface GitHubRepositoriesService {
    list(page: number): Promise<GitHubRepositoryPage>;
    get(owner: string, repo: string): Promise<GitHubRepositoryView>;
    create(input: GitHubCreateRepositoryInput): Promise<GitHubRepositoryView>;
}
export interface CreateGitHubRepositoriesOptions {
    readonly api: GitHubApi;
    readonly auth: GitHubAuthService;
}
export declare function createGitHubRepositoriesService(options: CreateGitHubRepositoriesOptions): GitHubRepositoriesService;
