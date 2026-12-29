import type { WorktreePort } from '../factory/execution/ports.ts';
/** The pool directory (inside the repository) that holds run worktrees. */
export declare const WORKTREE_POOL_RELATIVE: string;
/** Branch name prefix for every run branch. */
export declare const RUN_BRANCH_PREFIX = "factory/";
/** Typed failure of one host-driven git command. */
export declare class GitCommandError extends Error {
    readonly operation: string;
    readonly exitCode: number;
    constructor(operation: string, exitCode: number, detail: string);
}
export interface WorktreeAdapterOptions {
    /** Clock/run-id seam is intentionally absent: the engine owns both. */
    readonly diffMaxBufferBytes?: number;
}
/** Build the direct git worktree port used by the host engine. */
export declare function createWorktreeAdapter(options?: WorktreeAdapterOptions): WorktreePort;
