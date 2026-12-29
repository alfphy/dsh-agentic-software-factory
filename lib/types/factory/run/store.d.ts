import { type Run, type RunStartInput } from './model.ts';
import type { RunRepository } from './repository.ts';
/** Immutable view of one workspace's runs, newest first. */
export interface RunStoreSnapshot {
    readonly runs: readonly Run[];
}
/**
 * Observable owner of a workspace's runs.
 *
 * Enforces one active run per work item and one active holder per session at the
 * domain boundary, regardless of what the UI disables. A session is reserved
 * only while a run is active; there is no separate reservation record.
 */
export interface RunStore {
    getSnapshot(): RunStoreSnapshot;
    subscribe(listener: () => void): () => void;
    /** Create and persist a queued run, or throw when the work item or its session is busy. */
    start(input: RunStartInput): Run;
    /** Cancel an active run; returns false when nothing changed. */
    cancel(runId: string): boolean;
}
export interface RunStoreOptions {
    readonly now?: () => number;
}
export declare function createRunStore(repository: RunRepository, options?: RunStoreOptions): RunStore;
