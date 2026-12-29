import type { RunDetailView, RunSummaryView } from '../../factory/execution/projection.ts';
import { HostRunClientError, type HostRunClient, type PlanDecisionInput, type PlanModelsInput, type StartRunInput } from './hostRunClient.ts';
/**
 * Host-run view controller (plan section 7).
 *
 * The controller holds the last host-provided list and detail, loads them for
 * one workspace, and polls only while any listed run is `queued` or `running`.
 * It never derives a stage, schedules engine work, or writes run storage: run
 * state changes only when a host response says so. A failed list or detail
 * request keeps the last known good view and raises the `unavailable` banner;
 * no request failure ever marks a run failed, blocked, or complete.
 */
/** Poll cadence while at least one listed run is active (about 1.5 s). */
export declare const HOST_RUNS_POLL_INTERVAL_MS = 1500;
export interface HostRunsSnapshot {
    readonly workspaceId: string | null;
    /** Last host-provided list, newest first as the host returned it. */
    readonly runs: readonly RunSummaryView[];
    readonly selectedRunId: string | null;
    /** Last host-provided detail for `selectedRunId`. */
    readonly detail: RunDetailView | null;
    /** True once a list response for this workspace has been applied. */
    readonly loaded: boolean;
    /** True while the first list response is still being awaited. */
    readonly loading: boolean;
    /** True while a detail request for the selected run is in flight. */
    readonly detailLoading: boolean;
    /** True when the most recent list or detail request failed. */
    readonly unavailable: boolean;
    /**
     * True when a failed request is followed by another poll because the last
     * known list still has an active run. The banner can then say "retrying".
     */
    readonly retrying: boolean;
    /** The failure behind `unavailable`, when there is one. */
    readonly error: HostRunClientError | null;
}
export interface HostRunsControllerOptions {
    /** Override the poll cadence (tests); defaults to `HOST_RUNS_POLL_INTERVAL_MS`. */
    readonly pollIntervalMs?: number;
}
export interface HostRunsController {
    getSnapshot(): HostRunsSnapshot;
    subscribe(listener: () => void): () => void;
    /** Begin loading (idempotent); call after creating the controller. */
    start(): void;
    /** Stop polling and abort every in-flight request. Safe to call more than once. */
    dispose(): void;
    /** Select a run and load its detail. `null` clears the selection. */
    selectRun(runId: string | null): void;
    /** Immediately reload the list and the selected detail (no state reset). */
    refresh(): Promise<void>;
    /** Start a host run, refresh the list, and select the new run. */
    startRun(input: StartRunInput): Promise<RunSummaryView>;
    /** Cancel with the newest known summary revision, then refresh. */
    cancelRun(runId: string): Promise<RunSummaryView>;
    /** Record one human plan decision with the newest known revision. */
    decidePlan(runId: string, input: Omit<PlanDecisionInput, 'expectedRevision'>): Promise<RunSummaryView>;
    /** Update the pending plan's role models with the newest known revision. */
    setPlanRoleModels(runId: string, input: Omit<PlanModelsInput, 'expectedRevision'>): Promise<RunSummaryView>;
    /** Retry push/PR delivery for a completed GitHub delivery run. */
    retryDelivery(runId: string): Promise<RunSummaryView>;
}
export declare function createHostRunsController(client: HostRunClient | null, workspaceId: string | null, options?: HostRunsControllerOptions): HostRunsController;
/** The polling-hook binding for the linked workspace's host run client. */
export interface HostRunsBinding extends HostRunsSnapshot {
    readonly selectRun: (runId: string | null) => void;
    readonly refresh: () => Promise<void>;
    readonly startRun: (input: StartRunInput) => Promise<RunSummaryView>;
    readonly cancelRun: (runId: string) => Promise<RunSummaryView>;
    readonly decidePlan: (runId: string, input: Omit<PlanDecisionInput, 'expectedRevision'>) => Promise<RunSummaryView>;
    readonly setPlanRoleModels: (runId: string, input: Omit<PlanModelsInput, 'expectedRevision'>) => Promise<RunSummaryView>;
    readonly retryDelivery: (runId: string) => Promise<RunSummaryView>;
}
/**
 * View-model binding over the host run client for the linked workspace.
 *
 * A workspace change creates a fresh controller and disposes the previous one,
 * aborting its requests; unmount disposes the current one. `null` client or
 * workspace means no requests are made. Keep `client` referentially stable for
 * a workspace (create it once); a new identity starts a new load.
 */
export declare function useHostRuns(client: HostRunClient | null, workspaceId: string | null): HostRunsBinding;
