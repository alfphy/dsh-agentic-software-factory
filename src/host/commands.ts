/**
 * Declared-argv command-gate execution backed by the DSH subprocess service.
 *
 * Commands never pass through a shell: the declared argv array is spawned
 * verbatim. Output is collected in bounded tail mode; no spill file is
 * requested because gate evidence stores only the bounded excerpt. The
 * deadline and caller cancellation are owned here and classified in the
 * result (DSH's outcome deliberately carries no timeout/cancel classification).
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SubprocessHandle } from '@deepseek-ai/dsh-subprocess'
import { MAX_TIMER_MS } from '../factory/workflow/verification.ts'

/** Termination grace after an abort signal; the gate timeout owns the deadline. */
export const COMMAND_GRACE_MS = 1000

export interface CommandRunInput {
  readonly argv: readonly string[]
  readonly cwd: string
  readonly timeoutMs: number
  readonly maxOutputBytes: number
  readonly signal: AbortSignal
}

export interface CommandRunResult {
  readonly exitCode: number | null
  readonly signal: string | null
  readonly timedOut: boolean
  readonly stdout: string
  readonly stderr: string
  readonly truncated: boolean
  readonly spawnError?: string
}

export interface CommandsPort {
  run(input: CommandRunInput): Promise<CommandRunResult>
}

interface CollectedStreams {
  readonly stdout: string
  readonly stderr: string
  readonly truncated: boolean
}

function collectedStreams(handle: SubprocessHandle): CollectedStreams {
  const stdout = handle.collected.stdout?.readFrom(0)
  const stderr = handle.collected.stderr?.readFrom(0)

  return {
    stdout: stdout?.text ?? '',
    stderr: stderr?.text ?? '',
    truncated: (stdout?.lossy ?? false) || (stderr?.lossy ?? false),
  }
}

function failedResult(spawnError: string, timedOut: boolean, streams: CollectedStreams): CommandRunResult {
  return {
    exitCode: null,
    signal: null,
    timedOut,
    stdout: streams.stdout,
    stderr: streams.stderr,
    truncated: streams.truncated,
    spawnError,
  }
}

const EMPTY_STREAMS: CollectedStreams = { stdout: '', stderr: '', truncated: false }

export function createCommandsAdapter(ctx: Context): CommandsPort {
  return {
    async run(input: CommandRunInput): Promise<CommandRunResult> {
      if (input.argv.length === 0) {
        return failedResult('Command argv must not be empty.', false, EMPTY_STREAMS)
      }

      if (!Number.isFinite(input.timeoutMs) || input.timeoutMs <= 0) {
        return failedResult('Command timeout must be a positive finite number.', false, EMPTY_STREAMS)
      }

      if (input.timeoutMs > MAX_TIMER_MS) {
        return failedResult(
          `Command timeout ${input.timeoutMs} ms exceeds the ${MAX_TIMER_MS} ms timer bound.`,
          false,
          EMPTY_STREAMS,
        )
      }

      if (!Number.isFinite(input.maxOutputBytes) || input.maxOutputBytes <= 0) {
        return failedResult('Command output limit must be a positive finite number.', false, EMPTY_STREAMS)
      }

      const timeout = new AbortController()
      let timedOut = false

      const timer = setTimeout(() => {
        timedOut = true
        timeout.abort()
      }, input.timeoutMs)

      let handle: SubprocessHandle | undefined

      try {
        handle = ctx.subprocess.spawn({
          argv: [...input.argv],
          cwd: input.cwd,
          stdio: {
            stdin: 'ignore',
            stdout: { maxBytes: input.maxOutputBytes },
            stderr: { maxBytes: input.maxOutputBytes },
          },
          graceMs: COMMAND_GRACE_MS,
          signal: AbortSignal.any([input.signal, timeout.signal]),
        })
        const outcome = await handle.done

        clearTimeout(timer)
        const streams = collectedStreams(handle)

        return {
          exitCode: outcome.exitCode,
          signal: outcome.signal,
          timedOut,
          stdout: streams.stdout,
          stderr: streams.stderr,
          truncated: streams.truncated,
        }
      } catch (error) {
        clearTimeout(timer)
        const streams = handle === undefined ? EMPTY_STREAMS : collectedStreams(handle)
        const message = error instanceof Error ? error.message : String(error)

        return failedResult(message, timedOut, streams)
      }
    },
  }
}
