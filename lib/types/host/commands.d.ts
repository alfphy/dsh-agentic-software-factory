/**
 * Declared-argv command-gate execution backed by the DSH subprocess service.
 *
 * Commands never pass through a shell: the declared argv array is spawned
 * verbatim. Output is collected in bounded tail mode; no spill file is
 * requested because gate evidence stores only the bounded excerpt. The
 * deadline and caller cancellation are owned here and classified in the
 * result (DSH's outcome deliberately carries no timeout/cancel classification).
 */
import type { Context } from '@deepseek-ai/cordis';
/** Termination grace after an abort signal; the gate timeout owns the deadline. */
export declare const COMMAND_GRACE_MS = 1000;
export interface CommandRunInput {
    readonly argv: readonly string[];
    readonly cwd: string;
    readonly timeoutMs: number;
    readonly maxOutputBytes: number;
    readonly signal: AbortSignal;
}
export interface CommandRunResult {
    readonly exitCode: number | null;
    readonly signal: string | null;
    readonly timedOut: boolean;
    readonly stdout: string;
    readonly stderr: string;
    readonly truncated: boolean;
    readonly spawnError?: string;
}
export interface CommandsPort {
    run(input: CommandRunInput): Promise<CommandRunResult>;
}
export declare function createCommandsAdapter(ctx: Context): CommandsPort;
