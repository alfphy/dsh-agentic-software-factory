/**
 * Direct git worktree adapter for Light/Full runs (Phase 0 spike, section 2).
 *
 * Each run gets one branch `factory/<runId>` and one linked worktree under
 * `<repository>/.agents/worktrees/<runId>`. The pool directory carries a
 * self-ignoring `.gitignore` (`*`), so the main working tree stays clean
 * during implementation. A completed run may publish by fast-forwarding the
 * branch it started on (the main tree is only updated when that is safe). The
 * adapter keeps a run branch on normal completion/cleanup, and only deletes a
 * branch while discarding a start that created no run.
 */
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import type { WorktreePort } from '../factory/execution/ports.ts'
import type { WorktreeBinding } from '../factory/execution/records.ts'

/** The pool directory (inside the repository) that holds run worktrees. */
export const WORKTREE_POOL_RELATIVE = join('.agents', 'worktrees')

/** Branch name prefix for every run branch. */
export const RUN_BRANCH_PREFIX = 'factory/'

/** Maximum captured diff size the adapter returns to the engine. */
const DIFF_MAX_BUFFER_BYTES = 16 * 1024 * 1024

/** Generous buffer for status/name-only output so a large change set is not a failure. */
const GIT_OUTPUT_MAX_BUFFER_BYTES = 16 * 1024 * 1024

/** Bound the diagnostic text carried by a git error. */
const MAX_GIT_ERROR_DETAIL_CHARS = 4_000

/** Redact credentials embedded in URLs before a git diagnostic leaves the adapter. */
function redactCredentials(text: string): string {
  return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, '$1[redacted]@')
}

/** Typed failure of one host-driven git command. */
export class GitCommandError extends Error {
  readonly operation: string
  readonly exitCode: number

  constructor(operation: string, exitCode: number, detail: string) {
    const bounded = redactCredentials(detail).slice(0, MAX_GIT_ERROR_DETAIL_CHARS)
    super(`git ${operation} failed (exit ${exitCode})${bounded.length > 0 ? `: ${bounded}` : ''}.`)
    this.name = 'GitCommandError'
    this.operation = operation
    this.exitCode = exitCode
  }
}

const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

const TASK_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/**
 * A safe branch/path segment for a planner-provided task id. A short digest of
 * the exact id keeps ids that clean to the same text (for example `api/v1` and
 * `api-v1`) on different branches and paths.
 */
function taskSlug(taskId: string): string {
  const cleaned = taskId.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^[^A-Za-z0-9]+/, '')

  const readable = TASK_SEGMENT_PATTERN.test(cleaned)
    ? cleaned
    : cleaned.length === 0
      ? 'task'
      : cleaned.slice(0, 64)

  const digest = createHash('sha256').update(taskId).digest('hex').slice(0, 8)

  return `${readable.slice(0, 48)}-${digest}`
}

/** Inherited `GIT_*` variables would point git at the wrong repository. */
const GIT_ENV_KEYS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
] as const

function sanitizedGitEnv(extra?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }

  for (const key of GIT_ENV_KEYS) delete env[key]

  return extra === undefined ? env : { ...env, ...extra }
}

interface GitResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

function runGit(
  args: readonly string[],
  cwd: string,
  maxBuffer = 1024 * 1024,
  env?: NodeJS.ProcessEnv,
  signal?: AbortSignal,
): Promise<GitResult> {
  return new Promise((resolvePromise) => {
    const baseOptions = {
      cwd,
      encoding: 'utf8',
      maxBuffer,
      windowsHide: true,
      env: sanitizedGitEnv(env),
    } satisfies {
      cwd: string
      encoding: 'utf8'
      maxBuffer: number
      windowsHide: boolean
      env: NodeJS.ProcessEnv
    }

    const options = signal === undefined ? baseOptions : { ...baseOptions, signal }

    execFile(
      'git',
      [...args],
      options,
      (error, stdout, stderr) => {
        if (error === null) {
          resolvePromise({ exitCode: 0, stdout, stderr })

          return
        }

        const codeNumber = error.code === undefined ? 1 : Number(error.code)
        const exitCode = Number.isFinite(codeNumber) && codeNumber !== 0 ? codeNumber : 1

        resolvePromise({ exitCode, stdout: stdout ?? '', stderr: stderr ?? '' })
      },
    )
  })
}

/** `..` or `../x`, but not a legitimate name such as `..cache`. */
function isParentRelative(linked: string): boolean {
  return linked === '..' || linked.startsWith(`..${sep}`) || linked.startsWith('../')
}

function gitFailure(action: string, result: GitResult): GitCommandError {
  const detail = result.stderr.trim() || result.stdout.trim()

  return new GitCommandError(action, result.exitCode, detail)
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path)

    return true
  } catch {
    return false
  }
}

async function ensurePool(repositoryRoot: string): Promise<void> {
  const pool = join(resolve(repositoryRoot), WORKTREE_POOL_RELATIVE)
  const ignorePath = join(pool, '.gitignore')

  await mkdir(pool, { recursive: true })

  let existing: string | null = null

  try {
    existing = await readFile(ignorePath, 'utf8')
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
  }

  if (existing === null) {
    try {
      await writeFile(ignorePath, '*\n', { flag: 'wx' })
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') throw error
    }

    return
  }

  if (existing.split(/\r?\n/).some(line => line.trim() === '*')) return

  // The pool must ignore its worktrees; keep any existing extra patterns.
  await writeFile(ignorePath, `${existing.trimEnd()}\n*\n`)
}

async function repositoryRootOf(workspacePath: string): Promise<string> {
  const result = await runGit(['rev-parse', '--show-toplevel'], workspacePath)

  if (result.exitCode !== 0 || result.stdout.trim().length === 0) {
    throw new Error(`Workspace "${workspacePath}" is not inside a git work tree.`)
  }

  return resolve(result.stdout.trim())
}

/** The branch checked out in `repositoryRoot`, or null for a detached HEAD. */
async function currentBranch(repositoryRoot: string): Promise<string | null> {
  const branch = await runGit(['symbolic-ref', '--quiet', '--short', 'HEAD'], repositoryRoot)

  if (branch.exitCode !== 0 || branch.stdout.trim().length === 0) return null

  return branch.stdout.trim()
}

function branchFor(runId: string): string {
  if (!RUN_ID_PATTERN.test(runId)) {
    throw new Error(`Run id "${runId}" is not a safe branch/path segment.`)
  }

  return `${RUN_BRANCH_PREFIX}${runId}`
}

async function commitIdentityArgs(worktreePath: string): Promise<readonly string[]> {
  const args: string[] = []
  const name = await runGit(['config', '--get', 'user.name'], worktreePath)
  const email = await runGit(['config', '--get', 'user.email'], worktreePath)

  if (name.exitCode !== 0 || name.stdout.trim().length === 0) {
    args.push('-c', 'user.name=Software Factory')
  }

  if (email.exitCode !== 0 || email.stdout.trim().length === 0) {
    args.push('-c', 'user.email=factory@localhost')
  }

  return args
}

/** True when `path` is the linked worktree at `binding.branch` itself. */
async function isExpectedWorktree(binding: WorktreeBinding): Promise<boolean> {
  const top = await runGit(['rev-parse', '--show-toplevel'], binding.path)

  if (top.exitCode !== 0 || resolve(top.stdout.trim()) !== resolve(binding.path)) return false

  const branch = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], binding.path)

  return branch.exitCode === 0 && branch.stdout.trim() === binding.branch
}

export interface WorktreeAdapterOptions {
  /** Clock/run-id seam is intentionally absent: the engine owns both. */
  readonly diffMaxBufferBytes?: number
}

/** Build the direct git worktree port used by the host engine. */
export function createWorktreeAdapter(options: WorktreeAdapterOptions = {}): WorktreePort {
  const diffMaxBuffer = options.diffMaxBufferBytes ?? DIFF_MAX_BUFFER_BYTES

  return {
    async inspect(workspacePath: string) {
      let root: string

      try {
        root = await repositoryRootOf(workspacePath)
      } catch {
        return { isRepository: false, clean: false, headCommit: null, repositoryRoot: null }
      }

      const head = await runGit(['rev-parse', '--verify', 'HEAD'], root)

      // The whole repository must be clean, not only the linked workspace
      // subdirectory.
      const status = await runGit(
        ['status', '--porcelain=v1', '--untracked-files=normal'],
        root,
        GIT_OUTPUT_MAX_BUFFER_BYTES,
      )

      return {
        isRepository: true,
        clean: status.exitCode === 0 && status.stdout.trim().length === 0,
        headCommit: head.exitCode === 0 ? head.stdout.trim() : null,
        repositoryRoot: root,
      }
    },

    async head(binding) {
      const result = await runGit(['rev-parse', '--verify', 'HEAD'], binding.path)

      if (result.exitCode !== 0 || result.stdout.trim().length === 0) return null

      return result.stdout.trim()
    },

    async snapshot(workspacePath) {
      let root = await runGit(['rev-parse', '--show-toplevel'], workspacePath)

      if (root.exitCode !== 0 || root.stdout.trim().length === 0) {
        const initialized = await runGit(['init'], workspacePath)

        if (initialized.exitCode !== 0) throw gitFailure('init', initialized)

        root = await runGit(['rev-parse', '--show-toplevel'], workspacePath)

        if (root.exitCode !== 0 || root.stdout.trim().length === 0) {
          throw new Error(`Workspace "${workspacePath}" could not be prepared as a git repository.`)
        }
      }

      const repositoryRoot = resolve(root.stdout.trim())
      const head = await runGit(['rev-parse', '--verify', 'HEAD'], repositoryRoot)
      const parent = head.exitCode === 0 ? head.stdout.trim() : null
      const indexFile = join(tmpdir(), `factory-snapshot-index-${randomUUID()}`)
      const env = { ...process.env, GIT_INDEX_FILE: indexFile }

      try {
        const indexed = await runGit(['read-tree', '--empty'], repositoryRoot, 1024 * 1024, env)

        if (indexed.exitCode !== 0) throw gitFailure('read-tree', indexed)

        const added = await runGit(
          [
            'add',
            '-A',
            '--',
            '.',
            // Plugin runtime data must never become part of the user's
            // snapshot: sibling run worktrees and derived run exports.
            ':(exclude).agents/worktrees',
            ':(exclude).factory/runs',
          ],
          repositoryRoot,
          GIT_OUTPUT_MAX_BUFFER_BYTES,
          env,
        )

        if (added.exitCode !== 0) throw gitFailure('add', added)

        const written = await runGit(['write-tree'], repositoryRoot, 1024 * 1024, env)

        if (written.exitCode !== 0) throw gitFailure('write-tree', written)

        const identity = await commitIdentityArgs(repositoryRoot)
        const commitArgs = [...identity, 'commit-tree', written.stdout.trim()]

        if (parent !== null) commitArgs.push('-p', parent)

        commitArgs.push('-m', 'factory: snapshot of workspace for run')

        const committed = await runGit(commitArgs, repositoryRoot)

        if (committed.exitCode !== 0) throw gitFailure('commit-tree', committed)

        return committed.stdout.trim()
      } finally {
        await rm(indexFile, { force: true }).catch(() => undefined)
      }
    },

    async create(input) {
      const repositoryRoot = await repositoryRootOf(input.workspacePath)
      const branch = branchFor(input.runId)
      const path = resolve(repositoryRoot, WORKTREE_POOL_RELATIVE, input.runId)
      const linked = relative(repositoryRoot, resolve(input.workspacePath))
      const targetBranch = await currentBranch(repositoryRoot)

      if (isParentRelative(linked)) {
        throw new Error(`Workspace "${input.workspacePath}" is outside its repository root.`)
      }

      const workspaceRoot = linked.length === 0 ? path : resolve(path, linked)

      await ensurePool(repositoryRoot)

      const added = await runGit(
        ['worktree', 'add', '-b', branch, path, input.baseCommit],
        repositoryRoot,
      )

      if (added.exitCode !== 0) throw gitFailure('worktree add', added)

      const binding: WorktreeBinding = {
        path,
        workspaceRoot,
        branch,
        baseCommit: input.baseCommit,
        repositoryRoot,
        targetBranch,
      }

      return input.snapshot === true ? { ...binding, startedFromSnapshot: true } : binding
    },

    async ensure(binding: WorktreeBinding) {
      // Verify the retained branch before touching anything on disk: a missing
      // branch must fail without deleting a directory that git cannot restore.
      const branch = await runGit(
        ['rev-parse', '--verify', `refs/heads/${binding.branch}`],
        binding.repositoryRoot,
      )

      if (branch.exitCode !== 0) {
        throw new Error(
          `Run branch "${binding.branch}" no longer exists; the worktree cannot be reattached.`,
        )
      }

      if (await pathExists(binding.path)) {
        if (await isExpectedWorktree(binding)) return

        // A stale plain directory (or a worktree checked out on the wrong
        // branch) inside the pool is removed before reattaching the recorded
        // branch. Nothing outside the pool is ever removed.
        const pool = resolve(binding.repositoryRoot, WORKTREE_POOL_RELATIVE)
        const target = resolve(binding.path)

        if (target === pool || !target.startsWith(`${pool}${sep}`)) {
          throw new Error(
            `Refusing to remove stale path "${binding.path}" outside the worktree pool.`,
          )
        }

        await rm(target, { recursive: true, force: true })
      }

      await runGit(['worktree', 'prune'], binding.repositoryRoot)
      await ensurePool(binding.repositoryRoot)

      const added = await runGit(
        ['worktree', 'add', binding.path, binding.branch],
        binding.repositoryRoot,
      )

      if (added.exitCode !== 0) throw gitFailure('worktree add (reattach)', added)
    },

    async remove(binding: WorktreeBinding, _workspacePath: string, removeOptions = {}) {
      if (await pathExists(binding.path)) {
        if (await isExpectedWorktree(binding)) {
          const args = ['worktree', 'remove']

          if (removeOptions.force === true) args.push('--force')

          args.push(binding.path)

          const removed = await runGit(args, binding.repositoryRoot)

          if (removed.exitCode !== 0) throw gitFailure('worktree remove', removed)
        } else {
          // Never delete a directory that is not the recorded worktree unless a
          // caller explicitly forces cleanup of the plugin-owned pool.
          const pool = resolve(binding.repositoryRoot, WORKTREE_POOL_RELATIVE)
          const target = resolve(binding.path)

          if (
            removeOptions.force !== true ||
            target === pool ||
            !target.startsWith(`${pool}${sep}`)
          ) {
            throw new Error(
              `Refusing to remove "${binding.path}": it is not the worktree for branch "${binding.branch}".`,
            )
          }

          await rm(target, { recursive: true, force: true })
        }
      }

      // Prune stale administrative entries; the branch is kept unless this is
      // a start-only cleanup that explicitly discards it.
      await runGit(['worktree', 'prune'], binding.repositoryRoot)

      if (removeOptions.deleteBranch === true) {
        const deleted = await runGit(['branch', '-D', binding.branch], binding.repositoryRoot)

        if (deleted.exitCode !== 0) throw gitFailure('branch -D', deleted)
      }
    },

    async commit(input) {
      if (!(await isExpectedWorktree(input.binding))) {
        const current = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], input.binding.path)

        throw new Error(
          `Refusing to commit: the run worktree "${input.binding.path}" is not on branch "${input.binding.branch}" (found "${current.stdout.trim() || 'unknown'}").`,
        )
      }

      const added = await runGit(['add', '-A'], input.binding.path)

      if (added.exitCode !== 0) throw gitFailure('add', added)

      const head = await runGit(['rev-parse', 'HEAD'], input.binding.path)

      if (head.exitCode !== 0) throw gitFailure('rev-parse HEAD', head)

      const currentHead = head.stdout.trim()

      const status = await runGit(
        ['status', '--porcelain=v1'],
        input.binding.path,
        GIT_OUTPUT_MAX_BUFFER_BYTES,
      )

      if (status.exitCode !== 0) throw gitFailure('status', status)

      if (status.stdout.trim().length === 0) return { commitId: null, headCommit: currentHead }

      const identity = await commitIdentityArgs(input.binding.path)

      const committed = await runGit(
        [...identity, 'commit', ...(input.skipHooks === true ? ['--no-verify'] : []), '-m', input.message],
        input.binding.path,
      )

      if (committed.exitCode !== 0) throw gitFailure('commit', committed)

      const updated = await runGit(['rev-parse', 'HEAD'], input.binding.path)

      if (updated.exitCode !== 0) throw gitFailure('rev-parse HEAD', updated)

      return { commitId: updated.stdout.trim(), headCommit: updated.stdout.trim() }
    },

    async diff(input) {
      const result = await runGit(
        ['diff', '--no-ext-diff', '--no-textconv', '--no-color', input.fromCommit, input.toCommit, '--'],
        input.binding.path,
        diffMaxBuffer,
      )

      if (result.exitCode !== 0) throw gitFailure('diff', result)

      return result.stdout
    },

    async createTask(input) {
      if (!RUN_ID_PATTERN.test(input.runId)) {
        throw new Error(`Run id "${input.runId}" is not a safe branch/path segment.`)
      }

      const repositoryRoot = await repositoryRootOf(input.workspacePath)
      const slug = taskSlug(input.taskId)
      // Task branches stay siblings of the run branch: a ref under
      // refs/heads/factory/<runId>/ cannot coexist with refs/heads/factory/<runId>.
      const branch = `${RUN_BRANCH_PREFIX}${input.runId}-task-${slug}-a${input.attemptNumber}`
      const directory = `${input.runId}-task-${slug}-a${input.attemptNumber}`
      const path = resolve(repositoryRoot, WORKTREE_POOL_RELATIVE, directory)
      const linked = relative(repositoryRoot, resolve(input.workspacePath))

      if (isParentRelative(linked)) {
        throw new Error(`Workspace "${input.workspacePath}" is outside its repository root.`)
      }

      const workspaceRoot = linked.length === 0 ? path : resolve(path, linked)

      await ensurePool(repositoryRoot)

      const added = await runGit(['worktree', 'add', '-b', branch, path, input.baseCommit], repositoryRoot)

      if (added.exitCode !== 0) throw gitFailure('task worktree add', added)

      return {
        path,
        workspaceRoot,
        branch,
        baseCommit: input.baseCommit,
        repositoryRoot,
        targetBranch: null,
      }
    },

    async changedFiles(input) {
      const result = await runGit(
        ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--name-only', '-z', input.fromCommit, input.toCommit, '--'],
        input.binding.path,
        GIT_OUTPUT_MAX_BUFFER_BYTES,
      )

      if (result.exitCode !== 0) throw gitFailure('diff --name-only', result)

      // Paths are compared exactly as git reports them: no trimming, because a
      // file name may begin with whitespace or be whitespace only.
      return result.stdout.split('\0').filter(path => path.length > 0)
    },

    async merge(input) {
      if (!(await isExpectedWorktree(input.binding))) {
        throw new Error(
          `Refusing to merge: the run worktree "${input.binding.path}" is not on branch "${input.binding.branch}".`,
        )
      }

      const status = await runGit(
        ['status', '--porcelain=v1', '--untracked-files=no'],
        input.binding.path,
        GIT_OUTPUT_MAX_BUFFER_BYTES,
      )

      if (status.exitCode !== 0) throw gitFailure('status', status)

      if (status.stdout.trim().length > 0) {
        throw new Error(
          `The integration worktree has uncommitted tracked changes before merging "${input.branch}".`,
        )
      }

      const before = await runGit(['rev-parse', 'HEAD'], input.binding.path)

      if (before.exitCode !== 0) throw gitFailure('rev-parse HEAD', before)

      const previous = before.stdout.trim()
      const identity = await commitIdentityArgs(input.binding.path)

      const merged = await runGit(
        [
          ...identity,
          'merge',
          '--no-ff',
          '--no-edit',
          ...(input.skipHooks === true ? ['--no-verify'] : []),
          '-m',
          input.message,
          input.branch,
        ],
        input.binding.path,
        GIT_OUTPUT_MAX_BUFFER_BYTES,
        undefined,
        input.signal,
      )

      if (merged.exitCode !== 0) {
        const detail =
          merged.stderr.trim() || merged.stdout.trim() || `git merge exited ${merged.exitCode}`

        const unmerged = await runGit(
          ['diff', '--name-only', '--diff-filter=U'],
          input.binding.path,
          GIT_OUTPUT_MAX_BUFFER_BYTES,
        )

        const conflicted = unmerged.exitCode === 0 && unmerged.stdout.trim().length > 0

        const mergeHead = await runGit(
          ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD'],
          input.binding.path,
        )

        if (mergeHead.exitCode === 0) {
          const aborted = await runGit(['merge', '--abort'], input.binding.path)

          if (aborted.exitCode !== 0) {
            const abortDetail = aborted.stderr.trim() || aborted.stdout.trim()
            throw new Error(
              `Merging task branch "${input.branch}" failed (${detail}) and git merge --abort also failed (${abortDetail || `exit ${aborted.exitCode}`}); the integration worktree needs manual recovery.`,
            )
          }
        }

        if (!conflicted) {
          // Missing identity, index locks, untracked overwrites, or a cancelled
          // merge are not conflicts. Surface them as a typed git failure.
          throw new GitCommandError('merge', merged.exitCode, detail)
        }

        return {
          status: 'conflict',
          message: `Merging task branch "${input.branch}" conflicted: ${detail}.`,
        }
      }

      const after = await runGit(['rev-parse', 'HEAD'], input.binding.path)

      if (after.exitCode !== 0) throw gitFailure('rev-parse HEAD', after)

      const commitId = after.stdout.trim()

      return { status: commitId === previous ? 'up-to-date' : 'merged', commitId }
    },

    async reset(input) {
      if (!(await isExpectedWorktree(input.binding))) {
        throw new Error(
          `Refusing to reset: the worktree "${input.binding.path}" is not the expected worktree on branch "${input.binding.branch}".`,
        )
      }

      const reset = await runGit(['reset', '--hard', input.commitId], input.binding.path)

      if (reset.exitCode !== 0) throw gitFailure('reset --hard', reset)
    },

    async publish(input) {
      const { binding, workspacePath, commitId } = input

      let workspaceRepository: string

      try {
        workspaceRepository = await repositoryRootOf(workspacePath)
      } catch {
        return { status: 'skipped', reason: `Workspace "${workspacePath}" is no longer a git work tree.` }
      }

      if (resolve(workspaceRepository) !== resolve(binding.repositoryRoot)) {
        return {
          status: 'skipped',
          reason: 'The workspace now belongs to a different repository than the run.',
        }
      }

      if (binding.targetBranch === null) {
        return {
          status: 'skipped',
          reason: 'The workspace was on a detached HEAD when the run started.',
        }
      }

      const branch = await currentBranch(binding.repositoryRoot)

      if (branch === null) {
        return { status: 'skipped', reason: 'The workspace is not on a branch.' }
      }

      const startingBranch = binding.targetBranch

      if (startingBranch !== undefined && startingBranch !== branch) {
        return {
          status: 'skipped',
          reason: `The workspace is on "${branch}", not the run's starting branch "${startingBranch}".`,
        }
      }

      const runBranch = await runGit(
        ['rev-parse', '--verify', `refs/heads/${binding.branch}`],
        binding.repositoryRoot,
      )

      if (runBranch.exitCode !== 0 || runBranch.stdout.trim() !== commitId) {
        return {
          status: 'skipped',
          reason: 'The run branch no longer points at the completed run commit.',
        }
      }

      // Refuse to fast-forward over staged or unstaged changes to tracked
      // files. Untracked files are allowed through: git itself refuses an
      // update that would overwrite one.
      const dirty = await runGit(
        ['status', '--porcelain=v1', '--untracked-files=no'],
        binding.repositoryRoot,
        GIT_OUTPUT_MAX_BUFFER_BYTES,
      )

      if (dirty.exitCode !== 0 || dirty.stdout.trim().length > 0) {
        return {
          status: 'skipped',
          reason: 'The workspace has uncommitted changes to tracked files.',
        }
      }

      const head = await runGit(['rev-parse', '--verify', 'HEAD'], binding.repositoryRoot)

      if (head.exitCode !== 0) {
        // The run started on an unborn branch (a repository with no commits).
        // The snapshot commit captured those files without moving the branch,
        // so verify the main tree still matches it and that no new run path
        // would overwrite an existing untracked file before forcing checkout.
        const staged = await runGit(['ls-files', '--cached'], binding.repositoryRoot)

        if (staged.exitCode !== 0 || staged.stdout.trim().length > 0) {
          return { status: 'skipped', reason: 'The workspace has staged changes.' }
        }

        const indexFile = join(tmpdir(), `factory-publish-index-${randomUUID()}`)
        const env = { ...process.env, GIT_INDEX_FILE: indexFile }

        try {
          const readTree = await runGit(
            ['read-tree', binding.baseCommit],
            binding.repositoryRoot,
            1024 * 1024,
            env,
          )

          if (readTree.exitCode !== 0) {
            return {
              status: 'skipped',
              reason: `The run base could not be compared with the workspace: ${gitFailure('read-tree', readTree).message}`,
            }
          }

          const differences = await runGit(
            ['diff', '--name-only', '--'],
            binding.repositoryRoot,
            1024 * 1024,
            env,
          )

          if (differences.exitCode !== 0) {
            return {
              status: 'skipped',
              reason: `Workspace files could not be compared with the run base: ${gitFailure('diff', differences).message}`,
            }
          }

          if (differences.stdout.trim().length > 0) {
            return {
              status: 'skipped',
              reason: 'The workspace has file changes that differ from the run base.',
            }
          }
        } finally {
          await rm(indexFile, { force: true }).catch(() => undefined)
        }

        const added = await runGit(
          ['diff', '--name-only', '-z', '--diff-filter=A', binding.baseCommit, commitId],
          binding.repositoryRoot,
          1024 * 1024,
        )

        if (added.exitCode !== 0) {
          return {
            status: 'skipped',
            reason: `The completed run's new files could not be checked: ${gitFailure('diff', added).message}`,
          }
        }

        for (const relativePath of added.stdout.split('\0').filter(path => path.length > 0)) {
          if (await pathExists(join(binding.repositoryRoot, relativePath))) {
            return {
              status: 'skipped',
              reason: `The completed run would overwrite untracked file "${relativePath}".`,
            }
          }
        }

        const checkout = await runGit(
          ['checkout', '-f', '-B', branch, commitId],
          binding.repositoryRoot,
        )

        if (checkout.exitCode !== 0) {
          return {
            status: 'skipped',
            reason: `The completed run could not be checked out: ${gitFailure('checkout', checkout).message}`,
          }
        }

        return { status: 'published', branch, commitId }
      }

      const headCommit = head.stdout.trim()

      if (headCommit === commitId) return { status: 'up-to-date', branch, commitId }

      if (binding.startedFromSnapshot === true) {
        const parent = await runGit(
          ['rev-parse', '--verify', `${binding.baseCommit}^`],
          binding.repositoryRoot,
        )

        if (parent.exitCode === 0 && parent.stdout.trim() === headCommit) {
          return {
            status: 'skipped',
            reason:
              'The run started from a workspace snapshot commit; snapshot-based changes stay on the run branch and are not fast-forward published.',
          }
        }
      }

      if (headCommit !== binding.baseCommit) {
        return {
          status: 'skipped',
          reason: 'The workspace branch has moved since the run started; merge the run branch manually.',
        }
      }

      const merged = await runGit(['merge', '--ff-only', commitId], binding.repositoryRoot)

      if (merged.exitCode !== 0) {
        return {
          status: 'skipped',
          reason: `Fast-forward was refused: ${gitFailure('merge', merged).message}`,
        }
      }

      return { status: 'published', branch, commitId }
    },
  }
}
