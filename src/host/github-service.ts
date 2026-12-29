/** Live implementation of the app service's GitHub account/repository surface. */
import type { GitHubService } from '../factory/app/github.ts'
import type { GitHubAuthService } from './github-auth.ts'
import type { GitHubConnectionsService } from './github-connection.ts'
import type { GitHubCloneJobsService } from './github-clone.ts'
import type { GitHubRepositoriesService } from './github-repositories.ts'

export interface CreateGitHubServiceOptions {
  readonly auth: GitHubAuthService
  readonly repositories: GitHubRepositoriesService
  readonly connections: GitHubConnectionsService
  readonly clones: GitHubCloneJobsService
}

export function createGitHubService(options: CreateGitHubServiceOptions): GitHubService {
  return {
    authStatus: () => options.auth.status(),
    startDeviceFlow: () => options.auth.startDeviceFlow(),
    deviceFlowStatus: flowId => options.auth.deviceFlowStatus(flowId),
    cancelDeviceFlow: flowId => options.auth.cancelDeviceFlow(flowId),
    signInWithPat: token => options.auth.signInWithPat(token),
    disconnect: () => options.auth.disconnect(),
    listRepositories: page => options.repositories.list(page),
    createRepository: input => options.repositories.create(input),
    connection: workspaceId => options.connections.view(workspaceId),
    connect: (workspaceId, input) => options.connections.connect(workspaceId, input),
    unlink: workspaceId => options.connections.unlink(workspaceId),
    startClone: input => options.clones.start(input),
    cloneJob: jobId => options.clones.get(jobId),
  }
}
