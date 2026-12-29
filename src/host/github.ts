/**
 * Host GitHub adapter: `gh` CLI and git remote detection.
 *
 * The adapter is single-user and argv-only (no shell). It never stores or logs
 * tokens, never force-pushes, never deletes remote branches, and never merges
 * or closes pull requests. Availability reads may fail gracefully;
 * delivery failures are returned as a typed outcome so the completed code run
 * stays completed and can be retried.
 */
import { execFile } from 'node:child_process'
import { z } from 'zod'
import type {
  GitHubAvailability,
  GitHubDeliverInput,
  GitHubDeliveryOutcome,
  GitHubPort,
} from '../factory/execution/ports.ts'
import type { GitHubPullRequestRef } from '../factory/execution/records.ts'

/** One command result; exitCode 0 means success. */
export interface GitHubCommandResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/** Injectable command runner (argv only, no shell). */
export type GitHubRunner = (
  program: 'git' | 'gh',
  args: readonly string[],
  cwd: string,
) => Promise<GitHubCommandResult>

/** Buffers are generous but bounded; diagnostic text is further shortened. */
const MAX_COMMAND_BUFFER_BYTES = 16 * 1024 * 1024
const MAX_DIAGNOSTIC_CHARS = 4_000
const MAX_PR_TITLE_CHARS = 256
const MAX_PR_BODY_CHARS = 60_000
const MAX_REF_CHARS = 255
const SAFE_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/
const SAFE_REMOTE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const SAFE_REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

const ghPullRequestSchema = z.object({
  number: z.number(),
  url: z.string(),
  state: z.string(),
  baseRefName: z.string(),
  headRefName: z.string(),
})

const INHERITED_GIT_KEYS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
] as const

function sanitizedEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }

  for (const key of INHERITED_GIT_KEYS) delete env[key]

  return env
}

/** Redact URL credentials and bound a diagnostic string. */
export function redactGitHubDiagnostic(text: string): string {
  return text
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, '$1[redacted]@')
    .slice(0, MAX_DIAGNOSTIC_CHARS)
}

/** Default runner using `execFile` directly (no shell), with a sanitized env. */
export function createGitHubRunner(): GitHubRunner {
  return (program, args, cwd) =>
    new Promise((resolvePromise) => {
      execFile(
        program,
        [...args],
        {
          cwd,
          encoding: 'utf8',
          maxBuffer: MAX_COMMAND_BUFFER_BYTES,
          windowsHide: true,
          env: sanitizedEnv(),
        },
        (error, stdout, stderr) => {
          if (error === null) {
            resolvePromise({ exitCode: 0, stdout, stderr })

            return
          }

          const numeric = error.code === undefined ? 1 : Number(error.code)
          const exitCode = Number.isFinite(numeric) && numeric !== 0 ? numeric : 1

          resolvePromise({ exitCode, stdout: stdout ?? '', stderr: stderr ?? '' })
        },
      )
    })
}

function bounded(text: string, maxChars: number): string {
  const chars = [...text]

  return chars.length <= maxChars ? text : chars.slice(0, maxChars).join('')
}

function diagnostic(result: GitHubCommandResult): string {
  return redactGitHubDiagnostic(result.stderr.trim() || result.stdout.trim())
}

/** Parse one remote URL into its host/owner/repo identity. */
export function parseGitHubRemote(
  url: string,
): { readonly host: string; readonly owner: string; readonly repo: string; readonly url: string } | null {
  const trimmed = url.trim()

  const patterns: readonly RegExp[] = [
    /^(?:https?:\/\/)([^/]+)\/([^/]+)\/([^/#]+?)(?:\.git)?\/?$/i,
    /^ssh:\/\/(?:[^@/]+@)?([^/]+)\/([^/]+)\/([^/#]+?)(?:\.git)?\/?$/i,
    /^(?:[^@/]+@)?([^:/]+):([^/]+)\/([^/#]+?)(?:\.git)?\/?$/i,
  ]

  for (const pattern of patterns) {
    const match = pattern.exec(trimmed)

    if (match === null) continue

    const host = match[1] ?? ''
    const owner = match[2] ?? ''
    const repo = (match[3] ?? '').replace(/\.git$/i, '')

    if (host.length === 0 || owner.length === 0 || repo.length === 0) continue

    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) continue

    return { host, owner, repo, url: trimmed }
  }

  return null
}

function validRef(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= MAX_REF_CHARS &&
    SAFE_REF_PATTERN.test(value) &&
    !value.startsWith('-') &&
    !value.includes('..') &&
    !value.includes('//') &&
    !value.endsWith('/') &&
    !value.endsWith('.')
  )
}

function parsePullRequestJson(text: string): GitHubPullRequestRef | null {
  let raw: unknown

  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }

  const parsed = z.array(ghPullRequestSchema).safeParse(raw)
  const first = parsed.success ? parsed.data[0] : undefined

  if (first === undefined) return null

  return {
    number: first.number,
    url: first.url,
    state: first.state,
    baseBranch: first.baseRefName,
    headBranch: first.headRefName,
    updatedAt: Date.now(),
  }
}

export interface CreateGitHubAdapterOptions {
  readonly runner?: GitHubRunner
  readonly now?: () => number
}

/** Build the live GitHub port over `gh` and git. */
export function createGitHubAdapter(options: CreateGitHubAdapterOptions = {}): GitHubPort {
  const run = options.runner ?? createGitHubRunner()
  const now = options.now ?? Date.now

  const git = (args: readonly string[], cwd: string): Promise<GitHubCommandResult> =>
    run('git', args, cwd)

  const gh = (args: readonly string[], cwd: string): Promise<GitHubCommandResult> =>
    run('gh', args, cwd)

  const remoteIdentity = async (
    workspacePath: string,
  ): Promise<{
    readonly repositoryRoot: string
    readonly remote: string
    readonly identity: { readonly host: string; readonly owner: string; readonly repo: string; readonly url: string }
  } | null> => {
    const rootResult = await git(['rev-parse', '--show-toplevel'], workspacePath)

    if (rootResult.exitCode !== 0) return null

    const repositoryRoot = rootResult.stdout.trim()

    if (repositoryRoot.length === 0) return null

    const remotesResult = await git(['remote'], repositoryRoot)

    const remotes = remotesResult.stdout
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line.length > 0)

    if (remotes.length === 0) return null

    const remote = remotes.includes('origin') ? 'origin' : remotes[0]

    if (remote === undefined) return null

    const urlResult = await git(['remote', 'get-url', remote], repositoryRoot)

    if (urlResult.exitCode !== 0) return null

    const identity = parseGitHubRemote(urlResult.stdout)

    if (identity === null) return null

    return { repositoryRoot, remote, identity }
  }

  const readGh = async (cwd: string): Promise<GitHubAvailability['gh']> => {
    const version = await gh(['--version'], cwd)

    if (version.exitCode !== 0) {
      return {
        installed: false,
        authenticated: false,
        version: null,
        account: null,
        host: null,
        message: 'The gh CLI is not installed. Install GitHub CLI, then run gh auth login.',
      }
    }

    const versionText = version.stdout.trim().split(/\r?\n/)[0] ?? ''
    const status = await gh(['auth', 'status'], cwd)

    if (status.exitCode !== 0) {
      return {
        installed: true,
        authenticated: false,
        version: versionText || null,
        account: null,
        host: null,
        message: 'The gh CLI is not authenticated. Run gh auth login and gh auth setup-git, then check again.',
      }
    }

    const statusText = `${status.stdout}\n${status.stderr}`
    const account = /account\s+([^\s(]+)/i.exec(statusText)?.[1] ?? null
    const host = /Logged in to\s+([^\s]+)/i.exec(statusText)?.[1] ?? null

    return {
      installed: true,
      authenticated: true,
      version: versionText || null,
      account,
      host,
      message: null,
    }
  }

  return {
    async availability(workspacePath: string): Promise<GitHubAvailability> {
      const rootResult = await git(['rev-parse', '--show-toplevel'], workspacePath)
      const repositoryRoot = rootResult.exitCode === 0 ? rootResult.stdout.trim() : ''
      const cwd = repositoryRoot.length > 0 ? repositoryRoot : workspacePath
      const ghState = await readGh(cwd)
      const remote = await remoteIdentity(workspacePath)

      if (remote === null) {
        return {
          gh: ghState,
          repository: null,
          branch: null,
          branches: [],
          message:
            repositoryRoot.length === 0
              ? 'The workspace is not a git repository.'
              : 'No GitHub remote was detected; add an origin remote.',
        }
      }

      const branchResult = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], repositoryRoot)
      const branch = branchResult.exitCode === 0 ? branchResult.stdout.trim() || null : null

      const localBranches = await git([
        'for-each-ref',
        '--format=%(refname:short)',
        'refs/heads',
      ], repositoryRoot)

      const remoteBranches = await git([
        'for-each-ref',
        '--format=%(refname:short)',
        `refs/remotes/${remote.remote}`,
      ], repositoryRoot)

      const branches = new Set<string>()

      for (const line of localBranches.stdout.split(/\r?\n/)) {
        if (line.trim().length > 0) branches.add(line.trim())
      }

      for (const line of remoteBranches.stdout.split(/\r?\n/)) {
        const name = line.trim()

        if (name.startsWith(`${remote.remote}/`)) branches.add(name.slice(remote.remote.length + 1))
      }

      return {
        gh: ghState,
        repository: {
          remote: remote.remote,
          owner: remote.identity.owner,
          repo: remote.identity.repo,
          url: remote.identity.url,
        },
        branch,
        branches: [...branches].sort(),
        message: ghState.message,
      }
    },

    async deliver(input: GitHubDeliverInput): Promise<GitHubDeliveryOutcome> {
      if (!validRef(input.branch) || !validRef(input.baseBranch)) {
        return {
          status: 'failed',
          message: 'The run branch or base branch is not a safe git ref.',
          pullRequest: input.pullRequest,
        }
      }

      if (!SAFE_REMOTE_PATTERN.test(input.remote)) {
        return {
          status: 'failed',
          message: `The remote name "${input.remote}" is not safe.`,
          pullRequest: input.pullRequest,
        }
      }

      const title = bounded(input.title.trim() || 'Software Factory run', MAX_PR_TITLE_CHARS)
      const body = bounded(input.body, MAX_PR_BODY_CHARS)
      const remote = await remoteIdentity(input.workspacePath)

      if (remote === null) {
        return {
          status: 'failed',
          message: 'No GitHub remote was detected for this workspace.',
          pullRequest: input.pullRequest,
        }
      }

      const repository = `${remote.identity.owner}/${remote.identity.repo}`

      if (!SAFE_REPOSITORY_PATTERN.test(repository)) {
        return {
          status: 'failed',
          message: 'The detected repository identity is not valid.',
          pullRequest: input.pullRequest,
        }
      }

      const pushed = await git(
        ['push', input.remote, `refs/heads/${input.branch}:refs/heads/${input.branch}`],
        input.repositoryRoot,
      )

      if (pushed.exitCode !== 0) {
        return {
          status: 'failed',
          message: `The run branch could not be pushed: ${diagnostic(pushed) || `exit ${pushed.exitCode}`}`,
          pullRequest: input.pullRequest,
        }
      }

      const existing = await gh(
        [
          'pr',
          'list',
          '--repo',
          repository,
          '--head',
          input.branch,
          '--json',
          'number,url,state,baseRefName,headRefName',
          '--limit',
          '1',
        ],
        input.workspacePath,
      )

      if (existing.exitCode !== 0) {
        return {
          status: 'failed',
          message: `Existing pull requests could not be listed: ${diagnostic(existing) || `exit ${existing.exitCode}`}`,
          pullRequest: input.pullRequest,
        }
      }

      const current = parsePullRequestJson(existing.stdout)

      if (current !== null) {
        const edited = await gh(
          [
            'pr',
            'edit',
            String(current.number),
            '--repo',
            repository,
            '--title',
            title,
            '--body',
            body,
          ],
          input.workspacePath,
        )

        if (edited.exitCode !== 0) {
          return {
            status: 'failed',
            message: `The pull request could not be updated: ${diagnostic(edited) || `exit ${edited.exitCode}`}`,
            pullRequest: current,
          }
        }

        return { status: 'succeeded', message: null, pullRequest: current }
      }

      const created = await gh(
        [
          'pr',
          'create',
          '--repo',
          repository,
          '--base',
          input.baseBranch,
          '--head',
          input.branch,
          '--title',
          title,
          '--body',
          body,
          ...(input.draft ? ['--draft'] : []),
        ],
        input.workspacePath,
      )

      if (created.exitCode !== 0) {
        return {
          status: 'failed',
          message: `The pull request could not be created: ${diagnostic(created) || `exit ${created.exitCode}`}`,
          pullRequest: input.pullRequest,
        }
      }

      const url = created.stdout.trim().split(/\r?\n/).at(-1) ?? ''
      const numberMatch = /\/pull\/(\d+)(?:[/?#].*)?$/.exec(url)
      const number = numberMatch === null ? -1 : Number(numberMatch[1])

      return {
        status: 'succeeded',
        message: null,
        pullRequest: {
          number,
          url,
          state: 'OPEN',
          baseBranch: input.baseBranch,
          headBranch: input.branch,
          updatedAt: now(),
        },
      }
    },
  }
}
