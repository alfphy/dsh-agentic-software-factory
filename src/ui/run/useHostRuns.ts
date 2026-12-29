import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { isActiveRunState } from '../../factory/execution/records.ts'
import type { RunDetailView, RunSummaryView } from '../../factory/execution/projection.ts'
import {
  HostRunClientError,
  type HostRunClient,
  type PlanDecisionInput,
  type PlanModelsInput,
  type StartRunInput,
} from './hostRunClient.ts'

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
export const HOST_RUNS_POLL_INTERVAL_MS = 1500

export interface HostRunsSnapshot {
  readonly workspaceId: string | null
  /** Last host-provided list, newest first as the host returned it. */
  readonly runs: readonly RunSummaryView[]
  readonly selectedRunId: string | null
  /** Last host-provided detail for `selectedRunId`. */
  readonly detail: RunDetailView | null
  /** True once a list response for this workspace has been applied. */
  readonly loaded: boolean
  /** True while the first list response is still being awaited. */
  readonly loading: boolean
  /** True while a detail request for the selected run is in flight. */
  readonly detailLoading: boolean
  /** True when the most recent list or detail request failed. */
  readonly unavailable: boolean
  /**
   * True when a failed request is followed by another poll because the last
   * known list still has an active run. The banner can then say "retrying".
   */
  readonly retrying: boolean
  /** The failure behind `unavailable`, when there is one. */
  readonly error: HostRunClientError | null
}

export interface HostRunsControllerOptions {
  /** Override the poll cadence (tests); defaults to `HOST_RUNS_POLL_INTERVAL_MS`. */
  readonly pollIntervalMs?: number
}

export interface HostRunsController {
  getSnapshot(): HostRunsSnapshot
  subscribe(listener: () => void): () => void
  /** Begin loading (idempotent); call after creating the controller. */
  start(): void
  /** Stop polling and abort every in-flight request. Safe to call more than once. */
  dispose(): void
  /** Select a run and load its detail. `null` clears the selection. */
  selectRun(runId: string | null): void
  /** Immediately reload the list and the selected detail (no state reset). */
  refresh(): Promise<void>
  /** Start a host run, refresh the list, and select the new run. */
  startRun(input: StartRunInput): Promise<RunSummaryView>
  /** Cancel with the newest known summary revision, then refresh. */
  cancelRun(runId: string): Promise<RunSummaryView>
  /** Record one human plan decision with the newest known revision. */
  decidePlan(runId: string, input: Omit<PlanDecisionInput, 'expectedRevision'>): Promise<RunSummaryView>
  /** Update the pending plan's role models with the newest known revision. */
  setPlanRoleModels(
    runId: string,
    input: Omit<PlanModelsInput, 'expectedRevision'>,
  ): Promise<RunSummaryView>
  /** Retry push/PR delivery for a completed GitHub delivery run. */
  retryDelivery(runId: string): Promise<RunSummaryView>
}

/** Report any thrown command/request failure as the client's typed error. */
function asHostRunClientError(cause: unknown): HostRunClientError {
  if (cause instanceof HostRunClientError) return cause

  return new HostRunClientError('network', 'The factory host could not be reached.', { cause })
}

interface HostBacking {
  readonly client: HostRunClient
  readonly workspace: string
}

export function createHostRunsController(
  client: HostRunClient | null,
  workspaceId: string | null,
  options: HostRunsControllerOptions = {},
): HostRunsController {
  const workspace = workspaceId !== null && workspaceId.trim().length > 0 ? workspaceId : null
  const configuredInterval = options.pollIntervalMs

  const pollIntervalMs =
    configuredInterval !== undefined && Number.isFinite(configuredInterval) && configuredInterval > 0
      ? configuredInterval
      : HOST_RUNS_POLL_INTERVAL_MS

  const listeners = new Set<() => void>()
  const commandAborts = new Set<AbortController>()

  let active = false
  let loaded = false
  let runs: readonly RunSummaryView[] = []
  let selectedRunId: string | null = null
  let detail: RunDetailView | null = null
  let detailTarget: string | null = null
  let detailLoading = false
  let detailError: HostRunClientError | null = null
  let listError: HostRunClientError | null = null
  let cycleId = 0
  let cycleAbort: AbortController | null = null
  let detailAbort: AbortController | null = null
  let pollTimer: ReturnType<typeof setTimeout> | null = null

  const buildSnapshot = (): HostRunsSnapshot => ({
    workspaceId: workspace,
    runs,
    selectedRunId,
    detail,
    loaded,
    loading: client !== null && workspace !== null && !loaded && listError === null,
    detailLoading,
    unavailable: listError !== null || detailError !== null,
    retrying:
      (listError !== null || detailError !== null) &&
      runs.some(run => isActiveRunState(run.state)),
    error: listError ?? detailError,
  })

  let snapshot = buildSnapshot()

  const publish = (): void => {
    snapshot = buildSnapshot()

    for (const listener of Array.from(listeners)) listener()
  }

  const clearPollTimer = (): void => {
    if (pollTimer === null) return

    clearTimeout(pollTimer)
    pollTimer = null
  }

  const clearDetail = (): void => {
    detailAbort?.abort()
    detailAbort = null
    detail = null
    detailTarget = null
    detailLoading = false
    detailError = null
  }

  /** Fetch one run's detail; `force` also retries a settled target (polling). */
  const fetchDetail = async (runId: string, force: boolean): Promise<void> => {
    if (client === null || workspace === null || !active) return

    if (selectedRunId !== runId) return

    let shouldFetch = force

    if (detailTarget !== runId) {
      clearDetail()
      detailTarget = runId
      shouldFetch = true
    }

    if (!shouldFetch && (detailLoading || detail !== null || detailError !== null)) return

    detailAbort?.abort()

    const abort = new AbortController()

    detailAbort = abort
    detailLoading = true
    publish()

    try {
      const view = await client.getRun(workspace, runId, { signal: abort.signal })

      if (!active || detailAbort !== abort || selectedRunId !== runId) return

      detail = view
      detailTarget = runId
      detailError = null
      detailLoading = false
      publish()
    } catch (cause) {
      if (!active || detailAbort !== abort || selectedRunId !== runId) return

      const error = asHostRunClientError(cause)

      if (error.code === 'aborted') return

      detailLoading = false
      detailError = error
      publish()
    }
  }

  /** Adopt a freshly listed set, keeping the selection when it still exists. */
  const applyList = (next: readonly RunSummaryView[]): void => {
    runs = next
    loaded = true

    let nextSelected = selectedRunId

    if (nextSelected !== null && !next.some(run => run.id === nextSelected)) nextSelected = null

    if (nextSelected === null) nextSelected = next[0]?.id ?? null

    if (nextSelected === selectedRunId) return

    selectedRunId = nextSelected
    clearDetail()
  }

  const fetchList = async (id: number, signal: AbortSignal): Promise<void> => {
    if (client === null || workspace === null) return

    try {
      const next = await client.listRuns(workspace, { signal })

      if (!active || id !== cycleId) return

      applyList(next)
      listError = null
    } catch (cause) {
      if (!active || id !== cycleId) return

      const error = asHostRunClientError(cause)

      if (error.code === 'aborted') return

      // Keep the last known good list; the banner reports the host failure.
      listError = error
    }

    publish()
  }

  const maybeSchedulePoll = (): void => {
    if (!active || client === null || workspace === null) {
      clearPollTimer()

      return
    }

    if (!runs.some(run => isActiveRunState(run.state))) {
      clearPollTimer()

      return
    }

    if (pollTimer !== null) return

    pollTimer = setTimeout(() => {
      pollTimer = null
      void runCycle()
    }, pollIntervalMs)
  }

  /** One load: list plus the selected run's detail, then schedule the next poll. */
  const runCycle = async (): Promise<void> => {
    if (!active || client === null || workspace === null) return

    const id = ++cycleId

    cycleAbort?.abort()

    const abort = new AbortController()

    cycleAbort = abort
    clearPollTimer()

    const selected = selectedRunId

    await Promise.all([
      fetchList(id, abort.signal),
      selected === null ? Promise.resolve() : fetchDetail(selected, true),
    ])

    if (!active || id !== cycleId) return

    if (selectedRunId !== null && detailTarget !== selectedRunId) {
      await fetchDetail(selectedRunId, false)
    }

    if (!active || id !== cycleId) return

    // The list and the detail were fetched concurrently. When the list already
    // reports a newer revision (for example a terminal state), refetch the
    // detail so the panel cannot stay on the older snapshot after polling stops.
    if (selectedRunId !== null) {
      const listed = runs.find(candidate => candidate.id === selectedRunId)

      if (
        listed !== undefined &&
        detail !== null &&
        detail.id === selectedRunId &&
        detail.revision < listed.revision
      ) {
        await fetchDetail(selectedRunId, true)
      }
    }

    if (!active || id !== cycleId) return

    maybeSchedulePoll()
  }

  /** Newest revision known for a run, from the list row and any loaded detail. */
  const latestRevision = (runId: string): number | null => {
    const listed = runs.find(candidate => candidate.id === runId) ?? null
    const loadedDetail = detail !== null && detail.id === runId ? detail : null
    const listedRevision = listed?.revision ?? null
    const detailRevision = loadedDetail?.revision ?? null

    if (listedRevision === null) return detailRevision

    if (detailRevision === null) return listedRevision

    return Math.max(listedRevision, detailRevision)
  }

  const requireBacking = (): HostBacking => {
    if (client === null || workspace === null) {
      throw new HostRunClientError('network', 'The factory host is not available for this workspace.')
    }

    return { client, workspace }
  }

  const selectRun = (runId: string | null): void => {
    if (runId === selectedRunId) {
      if (runId !== null && active) {
        const listed = runs.find(candidate => candidate.id === runId)

        const stale =
          detailTarget !== runId ||
          (listed !== undefined &&
            detail !== null &&
            detail.id === runId &&
            detail.revision < listed.revision) ||
          (detail === null && !detailLoading)

        if (stale) void fetchDetail(runId, true)
      }

      return
    }

    selectedRunId = runId
    clearDetail()
    publish()

    if (runId !== null && active && client !== null && workspace !== null) {
      void fetchDetail(runId, false)
    }
  }

  const start = (): void => {
    if (active) return

    active = true
    void runCycle()
  }

  const dispose = (): void => {
    if (!active && commandAborts.size === 0) return

    active = false
    cycleId += 1
    clearPollTimer()
    cycleAbort?.abort()
    cycleAbort = null
    detailAbort?.abort()
    detailAbort = null

    for (const abort of Array.from(commandAborts)) abort.abort()

    commandAborts.clear()

    if (detailLoading) {
      detailLoading = false
      publish()
    }
  }

  const refresh = async (): Promise<void> => {
    await runCycle()
  }

  const startRun = async (input: StartRunInput): Promise<RunSummaryView> => {
    const backing = requireBacking()
    const abort = new AbortController()

    commandAborts.add(abort)

    let run: RunSummaryView

    try {
      run = await backing.client.startRun(backing.workspace, input, { signal: abort.signal })
    } catch (cause) {
      throw asHostRunClientError(cause)
    } finally {
      commandAborts.delete(abort)
    }

    if (active) {
      // Show the host's own new summary when it exists, then reload the list.
      runs = [run, ...runs.filter(candidate => candidate.id !== run.id)]
      selectedRunId = run.id
      clearDetail()
      publish()
      await runCycle()
    }

    return run
  }

  const cancelRun = async (runId: string): Promise<RunSummaryView> => {
    const backing = requireBacking()
    const expectedRevision = latestRevision(runId)

    if (expectedRevision === null) {
      throw new HostRunClientError('run-not-found', 'The run is not in the current list.')
    }

    const abort = new AbortController()

    commandAborts.add(abort)

    let run: RunSummaryView

    try {
      run = await backing.client.cancelRun(
        backing.workspace,
        runId,
        { expectedRevision },
        { signal: abort.signal },
      )
    } catch (cause) {
      throw asHostRunClientError(cause)
    } finally {
      commandAborts.delete(abort)
    }

    if (active) {
      // Adopt the host's summary for this run; a refresh reloads the full list.
      const index = runs.findIndex(candidate => candidate.id === run.id)

      if (index === -1) {
        runs = [run, ...runs]
      } else {
        const next = [...runs]
        next[index] = run
        runs = next
      }

      publish()
      await runCycle()
    }

    return run
  }

  const adoptSummary = async (run: RunSummaryView): Promise<RunSummaryView> => {
    if (active) {
      const index = runs.findIndex(candidate => candidate.id === run.id)

      if (index === -1) {
        runs = [run, ...runs]
      } else {
        const next = [...runs]
        next[index] = run
        runs = next
      }

      publish()
      await runCycle()
    }

    return run
  }

  const retryDelivery = async (runId: string): Promise<RunSummaryView> => {
    const backing = requireBacking()
    const abort = new AbortController()

    commandAborts.add(abort)

    let run: RunSummaryView

    try {
      run = await backing.client.retryDelivery(backing.workspace, runId, { signal: abort.signal })
    } catch (cause) {
      throw asHostRunClientError(cause)
    } finally {
      commandAborts.delete(abort)
    }

    return adoptSummary(run)
  }

  const commandRevision = (runId: string): number => {
    const expectedRevision = latestRevision(runId)

    if (expectedRevision === null) {
      throw new HostRunClientError('run-not-found', 'The run is not in the current list.')
    }

    return expectedRevision
  }

  const decidePlan = async (
    runId: string,
    input: Omit<PlanDecisionInput, 'expectedRevision'>,
  ): Promise<RunSummaryView> => {
    const backing = requireBacking()
    const expectedRevision = commandRevision(runId)
    const abort = new AbortController()

    commandAborts.add(abort)

    let run: RunSummaryView

    try {
      run = await backing.client.decidePlan(
        backing.workspace,
        runId,
        { ...input, expectedRevision },
        { signal: abort.signal },
      )
    } catch (cause) {
      throw asHostRunClientError(cause)
    } finally {
      commandAborts.delete(abort)
    }

    return adoptSummary(run)
  }

  const setPlanRoleModels = async (
    runId: string,
    input: Omit<PlanModelsInput, 'expectedRevision'>,
  ): Promise<RunSummaryView> => {
    const backing = requireBacking()
    const expectedRevision = commandRevision(runId)
    const abort = new AbortController()

    commandAborts.add(abort)

    let run: RunSummaryView

    try {
      run = await backing.client.setPlanRoleModels(
        backing.workspace,
        runId,
        { ...input, expectedRevision },
        { signal: abort.signal },
      )
    } catch (cause) {
      throw asHostRunClientError(cause)
    } finally {
      commandAborts.delete(abort)
    }

    return adoptSummary(run)
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    start,
    dispose,
    selectRun,
    refresh,
    startRun,
    cancelRun,
    decidePlan,
    setPlanRoleModels,
    retryDelivery,
  }
}

/** The polling-hook binding for the linked workspace's host run client. */
export interface HostRunsBinding extends HostRunsSnapshot {
  readonly selectRun: (runId: string | null) => void
  readonly refresh: () => Promise<void>
  readonly startRun: (input: StartRunInput) => Promise<RunSummaryView>
  readonly cancelRun: (runId: string) => Promise<RunSummaryView>
  readonly decidePlan: (
    runId: string,
    input: Omit<PlanDecisionInput, 'expectedRevision'>,
  ) => Promise<RunSummaryView>
  readonly setPlanRoleModels: (
    runId: string,
    input: Omit<PlanModelsInput, 'expectedRevision'>,
  ) => Promise<RunSummaryView>
  readonly retryDelivery: (runId: string) => Promise<RunSummaryView>
}

/**
 * View-model binding over the host run client for the linked workspace.
 *
 * A workspace change creates a fresh controller and disposes the previous one,
 * aborting its requests; unmount disposes the current one. `null` client or
 * workspace means no requests are made. Keep `client` referentially stable for
 * a workspace (create it once); a new identity starts a new load.
 */
export function useHostRuns(
  client: HostRunClient | null,
  workspaceId: string | null,
): HostRunsBinding {
  const controller = useMemo(
    () => createHostRunsController(client, workspaceId),
    [client, workspaceId],
  )

  useEffect(() => {
    controller.start()

    return () => {
      controller.dispose()
    }
  }, [controller])

  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  )

  return useMemo(
    () => ({
      ...snapshot,
      selectRun: controller.selectRun,
      refresh: controller.refresh,
      startRun: controller.startRun,
      cancelRun: controller.cancelRun,
      decidePlan: controller.decidePlan,
      setPlanRoleModels: controller.setPlanRoleModels,
      retryDelivery: controller.retryDelivery,
    }),
    [controller, snapshot],
  )
}
