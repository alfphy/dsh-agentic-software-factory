/**
 * Project↔GitHub-repository connection: git inspection, origin management,
 * durable link storage, and unlink.
 *
 * Connect only ever sets the `origin` remote; it never pushes, pulls, fetches,
 * or changes branches. Unlink forgets the stored link and leaves git alone.
 */
import { resolve as resolvePath } from 'node:path'
import { AppError } from '../factory/app/errors.ts'
import type {
  GitHubConnectInput,
  GitHubConnectionLink,
  GitHubConnectionView,
  GitHubGitState,
  GitHubLinkedRepository,
} from '../factory/app/github.ts'
import { githubConnectionSchema } from './domain.ts'
import type { GitHubConnectionsTable } from './domain.ts'
import type { GitHubRepositoriesService } from './github-repositories.ts'
import { validateRepositoryIdentifier } from './github-repositories.ts'
import type { GitCommandRunner } from './git-command.ts'
import { redactGitHubDiagnostic } from './github.ts'

export interface GitHubConnectionStore {
  get(workspaceId: string): Promise<GitHubConnectionLink | null>
  put(link: GitHubConnectionLink): Promise<void>
  delete(workspaceId: string): Promise<void>
}

export interface GitHubConnectionWorkspaces {
  resolve(workspaceId: string): Promise<{ readonly path: string } | null>
}

export interface GitHubConnectionsService {
  view(workspaceId: string): Promise<GitHubConnectionView>
  connect(workspaceId: string, input: GitHubConnectInput): Promise<GitHubConnectionView>
  unlink(workspaceId: string): Promise<GitHubConnectionView>
  store(): GitHubConnectionStore
}

export interface CreateGitHubConnectionsOptions {
  readonly workspaces: GitHubConnectionWorkspaces
  readonly repositories: GitHubRepositoriesService
  readonly store: GitHubConnectionStore
  readonly runner: GitCommandRunner
  readonly now?: () => number
}

/** Build the durable link store over the domain table (validated on write). */
export function createGitHubConnectionStoreFromTable(
  table: GitHubConnectionsTable,
): GitHubConnectionStore {
  return {
    async get(workspaceId) {
      const raw = table.get(workspaceId)

      if (raw === undefined) return null

      const parsed = githubConnectionSchema.safeParse(raw)

      return parsed.success ? parsed.data : null
    },
    async put(link) {
      const parsed = githubConnectionSchema.parse(link)

      await table.put(parsed.workspaceId, parsed)
    },
    async delete(workspaceId) {
      await table.delete(workspaceId)
    },
  }
}

function diagnostic(stderr: string, stdout: string, exitCode: number): string {
  const text = stderr.trim() || stdout.trim()

  return redactGitHubDiagnostic(text.length > 0 ? text : `exit ${String(exitCode)}`)
}

function canonicalRemoteUrl(repository: GitHubLinkedRepository): string {
  return `https://github.com/${repository.owner}/${repository.repo}.git`
}

function linkedRepository(repository: {
  readonly id: number
  readonly owner: string
  readonly name: string
  readonly fullName: string
  readonly htmlUrl: string
  readonly defaultBranch: string
  readonly private: boolean
}): GitHubLinkedRepository {
  return {
    id: repository.id,
    owner: repository.owner,
    repo: repository.name,
    fullName: repository.fullName,
    htmlUrl: repository.htmlUrl,
    defaultBranch: repository.defaultBranch,
    private: repository.private,
  }
}

export function createGitHubConnectionsService(
  options: CreateGitHubConnectionsOptions,
): GitHubConnectionsService {
  const now = options.now ?? Date.now
  const { runner } = options
  const busyWorkspaces = new Set<string>()

  const beginConnectionOperation = (workspaceId: string): (() => void) => {
    if (busyWorkspaces.has(workspaceId)) {
      throw new AppError(
        'github-unavailable',
        'A GitHub connection operation is already running for this workspace. Wait for it to finish.',
      )
    }

    busyWorkspaces.add(workspaceId)

    return () => {
      busyWorkspaces.delete(workspaceId)
    }
  }

  const resolveWorkspacePath = async (workspaceId: string): Promise<string> => {
    const workspace = await options.workspaces.resolve(workspaceId)

    if (workspace === null) {
      throw new AppError('workspace-not-found', `Workspace "${workspaceId}" was not found.`)
    }

    return workspace.path
  }

  const git = async (args: readonly string[], cwd: string) => runner(args, cwd)

  const inspectGit = async (workspacePath: string): Promise<GitHubGitState> => {
    const resolvedWorkspace = resolvePath(workspacePath)
    const rootResult = await git(['rev-parse', '--show-toplevel'], resolvedWorkspace)

    if (rootResult.exitCode !== 0) {
      return {
        workspacePath: resolvedWorkspace,
        isRepository: false,
        repositoryRoot: null,
        nested: false,
        originUrl: null,
        remotes: [],
        baseBranch: null,
      }
    }

    const repositoryRoot = rootResult.stdout.trim()
    const remotesResult = await git(['remote'], repositoryRoot)

    const names =
      remotesResult.exitCode === 0
        ? remotesResult.stdout
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(line => line.length > 0)
        : []

    const remotes: { name: string; url: string }[] = []

    for (const name of names) {
      const urlResult = await git(['remote', 'get-url', name], repositoryRoot)

      if (urlResult.exitCode !== 0) continue

      remotes.push({ name, url: urlResult.stdout.trim() })
    }

    const origin = remotes.find(remote => remote.name === 'origin') ?? null
    const branchResult = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], repositoryRoot)
    const branch = branchResult.exitCode === 0 ? branchResult.stdout.trim() || null : null

    return {
      workspacePath: resolvedWorkspace,
      isRepository: true,
      repositoryRoot,
      nested: resolvePath(repositoryRoot) !== resolvedWorkspace,
      originUrl: origin?.url ?? null,
      remotes,
      baseBranch: branch,
    }
  }

  const buildView = async (
    workspaceId: string,
    link: GitHubConnectionLink | null,
    gitState: GitHubGitState,
  ): Promise<GitHubConnectionView> => {
    const expectedUrl = link === null ? null : canonicalRemoteUrl(link.repository)

    return {
      workspaceId,
      link,
      git: {
        ...gitState,
        baseBranch:
          link === null ? gitState.baseBranch : link.repository.defaultBranch ?? gitState.baseBranch,
      },
      requiresInit: !gitState.isRepository,
      requiresReplaceRemote:
        expectedUrl !== null &&
        gitState.isRepository &&
        gitState.originUrl !== null &&
        gitState.originUrl !== expectedUrl,
    }
  }

  const service: GitHubConnectionsService = {
    store: () => options.store,

    async view(workspaceId) {
      let workspacePath: string

      try {
        workspacePath = await resolveWorkspacePath(workspaceId)
      } catch (error) {
        if (error instanceof AppError && error.code === 'workspace-not-found') {
          await options.store.delete(workspaceId)
        }

        throw error
      }

      const link = await options.store.get(workspaceId)
      const gitState = await inspectGit(workspacePath)

      return buildView(workspaceId, link, gitState)
    },

    async connect(workspaceId, input) {
      const done = beginConnectionOperation(workspaceId)

      try {
        const owner = validateRepositoryIdentifier(input.owner, 'owner')
        const repo = validateRepositoryIdentifier(input.repo, 'repo')
        const workspacePath = await resolveWorkspacePath(workspaceId)
        const repository = await options.repositories.get(owner, repo)
        const target = canonicalRemoteUrl(linkedRepository(repository))
        let gitState = await inspectGit(workspacePath)

        if (!gitState.isRepository) {
          if (input.initGit !== true) {
            throw new AppError(
              'github-not-git-repo',
              'The workspace is not a git repository. Initialize one first, or clone the repository instead.',
            )
          }

          const init = await git(['init', '-b', 'main'], workspacePath)

          if (init.exitCode !== 0) {
            throw new AppError(
              'github-unavailable',
              `The git repository could not be initialized: ${diagnostic(init.stderr, init.stdout, init.exitCode)}`,
            )
          }

          gitState = await inspectGit(workspacePath)

          if (!gitState.isRepository || gitState.repositoryRoot === null) {
            throw new AppError(
              'github-unavailable',
              'The git repository could not be initialized.',
            )
          }
        }

        const repositoryRoot = gitState.repositoryRoot

        if (repositoryRoot === null) {
          throw new AppError('github-not-git-repo', 'The workspace is not a git repository.')
        }

        if (gitState.originUrl === null) {
          const added = await git(['remote', 'add', 'origin', target], repositoryRoot)

          if (added.exitCode !== 0) {
            throw new AppError(
              'github-unavailable',
              `The origin remote could not be added: ${diagnostic(added.stderr, added.stdout, added.exitCode)}`,
            )
          }
        } else if (gitState.originUrl !== target) {
          if (input.replaceRemote !== true) {
            throw new AppError(
              'github-remote-conflict',
              `The workspace origin is "${gitState.originUrl}"; connecting ${repository.fullName} would replace it with "${target}". Confirm replacing origin.`,
            )
          }

          const replaced = await git(['remote', 'set-url', 'origin', target], repositoryRoot)

          if (replaced.exitCode !== 0) {
            throw new AppError(
              'github-unavailable',
              `The origin remote could not be replaced: ${diagnostic(replaced.stderr, replaced.stdout, replaced.exitCode)}`,
            )
          }
        }

        const previous = await options.store.get(workspaceId)
        const timestamp = now()

        const link: GitHubConnectionLink = {
          workspaceId,
          repository: linkedRepository(repository),
          remote: { name: 'origin', url: target },
          createdAt: previous?.createdAt ?? timestamp,
          updatedAt: timestamp,
        }

        try {
          await options.store.put(link)
        } catch (error) {
          throw new AppError(
            'internal',
            'The remote was updated, but the repository link could not be saved. Retry connecting to finish.',
            null,
            { cause: error },
          )
        }

        const updatedGit = await inspectGit(workspacePath)

        return buildView(workspaceId, link, updatedGit)
      } finally {
        done()
      }
    },

    async unlink(workspaceId) {
      const done = beginConnectionOperation(workspaceId)

      try {
        let workspacePath: string

        try {
          workspacePath = await resolveWorkspacePath(workspaceId)
        } catch (error) {
          if (error instanceof AppError && error.code === 'workspace-not-found') {
            await options.store.delete(workspaceId)
          }

          throw error
        }

        await options.store.delete(workspaceId)

        const gitState = await inspectGit(workspacePath)

        return buildView(workspaceId, null, gitState)
      } finally {
        done()
      }
    },
  }

  return service
}
