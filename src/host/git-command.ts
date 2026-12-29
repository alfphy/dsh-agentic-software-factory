/** Argv-only git runner with a sanitized environment. */
import { execFile } from 'node:child_process'

export interface GitCommandResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

export type GitCommandRunner = (
  args: readonly string[],
  cwd: string,
  env?: NodeJS.ProcessEnv,
) => Promise<GitCommandResult>

const INHERITED_GIT_KEYS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
] as const

const MAX_COMMAND_BUFFER_BYTES = 16 * 1024 * 1024

/** Copy the process environment without inherited repository overrides. */
export function sanitizedGitEnv(extra?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra }

  for (const key of INHERITED_GIT_KEYS) delete env[key]

  return env
}

/** Run one git command without a shell and with a bounded buffer. */
export function createGitCommandRunner(): GitCommandRunner {
  return (args, cwd, env) =>
    new Promise(resolvePromise => {
      execFile(
        'git',
        [...args],
        {
          cwd,
          encoding: 'utf8',
          maxBuffer: MAX_COMMAND_BUFFER_BYTES,
          windowsHide: true,
          env: sanitizedGitEnv(env),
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
