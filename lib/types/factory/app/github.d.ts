/**
 * Route-facing GitHub account, repository, connection, and clone views.
 *
 * These are plain data types shared by the host service and the browser
 * client. No token, device code, or filesystem secret ever appears in them.
 */
export interface GitHubAccountView {
    readonly id: number;
    readonly login: string;
    readonly name: string | null;
    readonly avatarUrl: string | null;
}
export interface GitHubAuthStatus {
    readonly signedIn: boolean;
    readonly account: GitHubAccountView | null;
    readonly source: 'oauth' | 'pat' | null;
    readonly scopes: readonly string[] | null;
    /** True when the host has a device-flow client id configured. */
    readonly deviceFlowAvailable: boolean;
    /** Host-suggested parent folder for a clone (editable in the UI). */
    readonly defaultCloneParent: string;
}
export type GitHubDeviceFlowState = 'pending' | 'authorized' | 'denied' | 'expired' | 'cancelled' | 'failed';
export interface GitHubDeviceFlowView {
    readonly flowId: string;
    readonly state: GitHubDeviceFlowState;
    readonly userCode: string | null;
    readonly verificationUri: string | null;
    readonly expiresAt: number | null;
    readonly intervalSeconds: number | null;
    readonly message: string | null;
}
export interface GitHubRepositoryView {
    readonly id: number;
    readonly owner: string;
    readonly name: string;
    readonly fullName: string;
    readonly htmlUrl: string;
    readonly defaultBranch: string;
    readonly private: boolean;
    readonly archived: boolean;
    readonly canPush: boolean;
}
export interface GitHubRepositoryPage {
    readonly repositories: readonly GitHubRepositoryView[];
    readonly page: number;
    readonly hasMore: boolean;
}
export interface GitHubCreateRepositoryInput {
    readonly name: string;
    readonly description?: string | undefined;
    readonly private: boolean;
}
export interface GitHubLinkedRepository {
    readonly id: number;
    readonly owner: string;
    readonly repo: string;
    readonly fullName: string;
    readonly htmlUrl: string;
    readonly defaultBranch: string;
    readonly private: boolean;
}
export interface GitHubConnectionLink {
    readonly workspaceId: string;
    readonly repository: GitHubLinkedRepository;
    readonly remote: {
        readonly name: string;
        readonly url: string;
    };
    readonly createdAt: number;
    readonly updatedAt: number;
}
export interface GitHubGitState {
    readonly workspacePath: string;
    readonly isRepository: boolean;
    readonly repositoryRoot: string | null;
    /** True when the resolved repository root is above the workspace directory. */
    readonly nested: boolean;
    readonly originUrl: string | null;
    readonly remotes: readonly {
        readonly name: string;
        readonly url: string;
    }[];
    readonly baseBranch: string | null;
}
export interface GitHubConnectionView {
    readonly workspaceId: string;
    readonly link: GitHubConnectionLink | null;
    readonly git: GitHubGitState;
    /** True when connect would have to initialize a git repository first. */
    readonly requiresInit: boolean;
    /** True when origin points at a different URL than the linked repository. */
    readonly requiresReplaceRemote: boolean;
}
export interface GitHubConnectInput {
    readonly owner: string;
    readonly repo: string;
    readonly replaceRemote?: boolean | undefined;
    readonly initGit?: boolean | undefined;
}
export interface GitHubCloneInput {
    readonly owner: string;
    readonly repo: string;
    readonly parentDirectory: string;
    readonly directoryName?: string | undefined;
}
export type GitHubCloneState = 'running' | 'succeeded' | 'failed' | 'interrupted';
export interface GitHubCloneJobView {
    readonly jobId: string;
    readonly state: GitHubCloneState;
    readonly repository: {
        readonly owner: string;
        readonly repo: string;
        readonly fullName: string;
    };
    readonly directory: string;
    readonly workspaceId: string | null;
    readonly workspaceTitle: string;
    readonly error: string | null;
    readonly startedAt: number;
    readonly finishedAt: number | null;
}
/** The GitHub account/repository surface the app service delegates to. */
export interface GitHubService {
    authStatus(): Promise<GitHubAuthStatus>;
    startDeviceFlow(): Promise<GitHubDeviceFlowView>;
    deviceFlowStatus(flowId: string): Promise<GitHubDeviceFlowView>;
    cancelDeviceFlow(flowId: string): Promise<GitHubDeviceFlowView>;
    signInWithPat(token: string): Promise<GitHubAuthStatus>;
    disconnect(): Promise<GitHubAuthStatus>;
    listRepositories(page: number): Promise<GitHubRepositoryPage>;
    createRepository(input: GitHubCreateRepositoryInput): Promise<GitHubRepositoryView>;
    connection(workspaceId: string): Promise<GitHubConnectionView>;
    connect(workspaceId: string, input: GitHubConnectInput): Promise<GitHubConnectionView>;
    unlink(workspaceId: string): Promise<GitHubConnectionView>;
    startClone(input: GitHubCloneInput): Promise<GitHubCloneJobView>;
    cloneJob(jobId: string): Promise<GitHubCloneJobView>;
}
