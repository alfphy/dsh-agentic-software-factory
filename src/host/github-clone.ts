/**
 * Explicit, destination-owning repository clone with workspace registration
 * and automatic project↔repository linking.
 *
 * The stored token reaches git only through an ephemeral `GIT_ASKPASS` helper
 * in the child environment; it never appears in argv, the remote URL, or
 * `.git/config`. The helper is removed in a `finally`.
 */
import { randomUUID } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve as resolvePath } from 'node:path'
import { AppError } from '../factory/app/errors.ts'
import type {
  GitHubCloneInput,
  GitHubCloneJobView,
  GitHubCloneState,
  GitHubConnectionLink,
} from '../factory/app/github.ts'
import type { GitHubConnectionStore } from './github-connection.ts'
import type { GitHubRepositoriesService } from './github-repositories.ts'
import { validateRepositoryIdentifier } from './github-repositories.ts'
import type { GitHubAuthService } from './github-auth.ts'
import type { GitCommandRunner } from './git-command.ts'
import { redactGitHubDiagnostic } from './github.ts'

export const GIT_ASKPASS_TOKEN_ENV = 'DSH_GITHUB_ASKPASS_TOKEN'

/**
 * Source of the ephemeral askpass helper for one platform. POSIX shells read
 * the token from the environment; the Windows batch helper does the same.
 */
export function askpassScript(platform: NodeJS.Platform): string {
  if (platform === 'win32') {
    return [
      '@echo off',
      `echo %${GIT_ASKPASS_TOKEN_ENV}%`,
      '',
    ].join('\r\n')
  }

  return `#!/bin/sh\nprintf '%s\\n' "$${GIT_ASKPASS_TOKEN_ENV}"\n`
}

export function askpassFilename(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'github-askpass.cmd' : 'github-askpass.sh'
}

export interface GitHubCloneWorkspaces {
  register(path: string, title?: string): Promise<{ readonly workspaceId: string; readonly title: string }>
  list(): Promise<readonly { readonly path: string }[]>
}

export interface GitHubCloneJobsService {
  start(input: GitHubCloneInput): Promise<GitHubCloneJobView>
  get(jobId: string): Promise<GitHubCloneJobView>
  dispose(): void
}

export interface CreateGitHubCloneOptions {
  readonly auth: GitHubAuthService
  readonly repositories: GitHubRepositoriesService
  readonly workspaces: GitHubCloneWorkspaces
  readonly connections: GitHubConnectionStore
  readonly runner: GitCommandRunner
  readonly now?: () => number
  readonly newJobId?: () => string
  readonly platform?: NodeJS.Platform
  readonly tempRoot?: () => Promise<string>
}

interface CloneJobInternal {
  readonly jobId: string
  state: GitHubCloneState
  readonly repository: { readonly owner: string; readonly repo: string; readonly fullName: string }
  readonly directory: string
  readonly workspaceTitle: string
  workspaceId: string | null
  error: string | null
  readonly startedAt: number
  finishedAt: number | null
}

function jobView(job: CloneJobInternal): GitHubCloneJobView {
  return {
    jobId: job.jobId,
    state: job.state,
    repository: job.repository,
    directory: job.directory,
    workspaceId: job.workspaceId,
    workspaceTitle: job.workspaceTitle,
    error: job.error,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
  }
}

function within(parent: string, candidate: string): boolean {
  const rel = relative(resolvePath(parent), resolvePath(candidate))

  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function safeDirectoryName(value: string): string | null {
  const trimmed = value.trim()

  if (
    trimmed.length === 0 ||
    trimmed.length > 120 ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0')
  ) {
    return null
  }

  return trimmed
}

function canonicalRemoteUrl(repository: { readonly owner: string; readonly name: string }): string {
  return `https://github.com/${repository.owner}/${repository.name}.git`
}

async function destinationState(destination: string): Promise<'absent' | 'empty-directory' | 'occupied'> {
  try {
    const info = await stat(destination)

    if (!info.isDirectory()) return 'occupied'

    const entries = await readdir(destination)

    return entries.length === 0 ? 'empty-directory' : 'occupied'
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return 'absent'
    }

    throw error
  }
}

export function createGitHubCloneService(options: CreateGitHubCloneOptions): GitHubCloneJobsService {
  const now = options.now ?? Date.now
  const platform = options.platform ?? process.platform
  const newJobId = options.newJobId ?? (() => `clone-${randomUUID()}`)
  const jobs = new Map<string, CloneJobInternal>()
  const activeDestinations = new Set<string>()
  let disposed = false

  const computeDestination = (input: GitHubCloneInput) => {
    if (!isAbsolute(input.parentDirectory) || input.parentDirectory.includes('\0')) {
      throw new AppError(
        'invalid-input',
        'The clone parent directory must be an absolute path.',
        'parentDirectory',
      )
    }

    const directoryName = safeDirectoryName(input.directoryName ?? input.repo)

    if (directoryName === null) {
      throw new AppError(
        'invalid-input',
        'The clone folder name must be one non-empty path segment.',
        'directoryName',
      )
    }

    return { destination: resolvePath(input.parentDirectory, directoryName) }
  }

  const validateDestination = async (destination: string): Promise<boolean> => {
    const existingWorkspaces = await options.workspaces.list()

    for (const workspace of existingWorkspaces) {
      if (within(workspace.path, destination) || within(destination, workspace.path)) {
        throw new AppError(
          'invalid-input',
          'The clone destination overlaps an existing workspace. Choose a different folder.',
          'parentDirectory',
        )
      }
    }

    const state = await destinationState(destination)

    if (state === 'occupied') {
      throw new AppError(
        'github-clone-destination-exists',
        `The clone destination "${destination}" already exists and is not empty.`,
        'parentDirectory',
      )
    }

    return state === 'empty-directory'
  }

  const runClone = async (
    job: CloneJobInternal,
    destination: string,
    createdByOperation: boolean,
    token: string,
    repository: { readonly owner: string; readonly name: string; readonly fullName: string; readonly id: number; readonly htmlUrl: string; readonly defaultBranch: string; readonly private: boolean },
  ): Promise<void> => {
    const helperRoot = options.tempRoot === undefined ? tmpdir() : await options.tempRoot()
    const helperDirectory = await mkdtemp(join(helperRoot, 'dsh-github-askpass-'))
    const helperPath = join(helperDirectory, askpassFilename(platform))

    try {
      await writeFile(helperPath, askpassScript(platform), 'utf8')

      if (platform !== 'win32') await chmod(helperPath, 0o700)

      const result = await options.runner(
        ['clone', '--', canonicalRemoteUrl(repository), destination],
        helperDirectory,
        {
          GIT_ASKPASS: helperPath,
          [GIT_ASKPASS_TOKEN_ENV]: token,
          GIT_TERMINAL_PROMPT: '0',
        },
      )

      if (result.exitCode !== 0) {
        const detail = redactGitHubDiagnostic(
          result.stderr.trim() || result.stdout.trim() || `exit ${String(result.exitCode)}`,
        )

        if (createdByOperation) await rm(destination, { recursive: true, force: true })

        job.state = 'failed'
        job.error = `The repository could not be cloned: ${detail}`
        job.finishedAt = now()

        return
      }
    } catch (error) {
      if (createdByOperation) await rm(destination, { recursive: true, force: true }).catch(() => undefined)

      job.state = 'failed'
      job.error = `The repository could not be cloned: ${
        error instanceof Error ? redactGitHubDiagnostic(error.message) : 'unknown error'
      }`
      job.finishedAt = now()

      return
    } finally {
      await rm(helperDirectory, { recursive: true, force: true }).catch(() => undefined)
    }

    let workspace: { readonly workspaceId: string; readonly title: string }

    try {
      workspace = await options.workspaces.register(destination, repository.name)
    } catch (error) {
      job.state = 'failed'
      job.error =
        `The repository was cloned to "${destination}", but the workspace could not be registered: ` +
        `${error instanceof Error ? redactGitHubDiagnostic(error.message) : 'unknown error'}`
      job.finishedAt = now()

      return
    }

    job.workspaceId = workspace.workspaceId

    const timestamp = now()

    const link: GitHubConnectionLink = {
      workspaceId: workspace.workspaceId,
      repository: {
        id: repository.id,
        owner: repository.owner,
        repo: repository.name,
        fullName: repository.fullName,
        htmlUrl: repository.htmlUrl,
        defaultBranch: repository.defaultBranch,
        private: repository.private,
      },
      remote: { name: 'origin', url: canonicalRemoteUrl(repository) },
      createdAt: timestamp,
      updatedAt: timestamp,
    }

    try {
      await options.connections.put(link)
    } catch (error) {
      job.state = 'failed'
      job.error =
        `The repository was cloned to "${destination}" and registered as workspace "${workspace.title}", ` +
        `but the repository link could not be saved: ${
          error instanceof Error ? redactGitHubDiagnostic(error.message) : 'unknown error'
        }`
      job.finishedAt = now()

      return
    }

    job.state = 'succeeded'
    job.finishedAt = now()
  }

  return {
    async start(input) {
      const owner = validateRepositoryIdentifier(input.owner, 'owner')
      const repo = validateRepositoryIdentifier(input.repo, 'repo')
      const { destination } = computeDestination({ ...input, owner, repo })

      if (activeDestinations.has(destination)) {
        throw new AppError(
          'github-clone-destination-exists',
          'A clone to this destination is already in progress.',
        )
      }

      activeDestinations.add(destination)

      try {
        const existedEmpty = await validateDestination(destination)

        // Verifies access with the stored token and canonicalizes owner/name.
        const repository = await options.repositories.get(owner, repo)
        const credential = await options.auth.readCredential()

        const job: CloneJobInternal = {
          jobId: newJobId(),
          state: 'running',
          repository: { owner: repository.owner, repo: repository.name, fullName: repository.fullName },
          directory: destination,
          workspaceTitle: repository.name,
          workspaceId: null,
          error: null,
          startedAt: now(),
          finishedAt: null,
        }

        jobs.set(job.jobId, job)

        void (async () => {
          let createdByOperation = false

          try {
            if (disposed) throw new Error('The clone service was disposed.')

            if (existedEmpty) {
              createdByOperation = false
            } else {
              await mkdir(resolvePath(destination, '..'), { recursive: true })

              try {
                await mkdir(destination)
                createdByOperation = true
              } catch (error) {
                if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
                  throw new AppError(
                    'github-clone-destination-exists',
                    `The clone destination "${destination}" already exists and is not empty.`,
                  )
                }

                throw error
              }
            }

            await runClone(job, destination, createdByOperation, credential.accessToken, repository)
          } catch (error) {
            if (createdByOperation) await rm(destination, { recursive: true, force: true }).catch(() => undefined)

            job.state = 'failed'
            job.error = error instanceof Error ? redactGitHubDiagnostic(error.message) : 'The clone failed.'
            job.finishedAt = now()
          } finally {
            activeDestinations.delete(destination)
          }
        })()

        return jobView(job)
      } catch (error) {
        activeDestinations.delete(destination)
        throw error
      }
    },

    async get(jobId) {
      const job = jobs.get(jobId)

      if (job === undefined) {
        // In-memory jobs do not survive a host restart: a poll for an unknown id
        // is reported as interrupted rather than silently resumed or 404'd.
        const timestamp = now()

        return {
          jobId,
          state: 'interrupted',
          repository: { owner: '', repo: '', fullName: '' },
          directory: '',
          workspaceId: null,
          workspaceTitle: '',
          error: 'The host stopped before the clone finished. Start the clone again.',
          startedAt: timestamp,
          finishedAt: timestamp,
        }
      }

      return jobView(job)
    },

    dispose() {
      disposed = true

      for (const job of jobs.values()) {
        if (job.state === 'running') {
          job.state = 'interrupted'
          job.error = 'The host stopped before the clone finished. Start the clone again.'
          job.finishedAt = now()
        }
      }
    },
  }
}
