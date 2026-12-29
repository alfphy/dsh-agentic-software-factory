import {
  ActiveRunConflictError,
  activeRunForWorkItem,
  activeRunForSession,
  cancelRun,
  isActiveRun,
  nextRunNumber,
  normalizeStoredRun,
  SessionBusyConflictError,
  type Run,
  type RunStartInput,
} from './model.ts'
import type { RunRepository } from './repository.ts'
import { createQueuedRun } from './templates.ts'

/** Immutable view of one workspace's runs, newest first. */
export interface RunStoreSnapshot {
  readonly runs: readonly Run[]
}

/**
 * Observable owner of a workspace's runs.
 *
 * Enforces one active run per work item and one active holder per session at the
 * domain boundary, regardless of what the UI disables. A session is reserved
 * only while a run is active; there is no separate reservation record.
 */
export interface RunStore {
  getSnapshot(): RunStoreSnapshot
  subscribe(listener: () => void): () => void
  /** Create and persist a queued run, or throw when the work item or its session is busy. */
  start(input: RunStartInput): Run
  /** Cancel an active run; returns false when nothing changed. */
  cancel(runId: string): boolean
}

export interface RunStoreOptions {
  readonly now?: () => number
}

export function createRunStore(repository: RunRepository, options: RunStoreOptions = {}): RunStore {
  const now = options.now ?? Date.now
  let loaded: readonly Run[] = []

  try {
    loaded = repository.load()
  } catch {
    loaded = []
  }

  const initial: Run[] = []
  const seenIds = new Set<string>()

  for (const entry of loaded) {
    const run = normalizeStoredRun(entry)

    if (run === null || seenIds.has(run.id)) continue

    seenIds.add(run.id)
    initial.push(run)
  }

  initial.sort(
    (left, right) =>
      right.createdAt - left.createdAt ||
      right.number - left.number ||
      left.id.localeCompare(right.id),
  )

  let current: readonly Run[] = initial
  let snapshot: RunStoreSnapshot = { runs: current }
  const listeners = new Set<() => void>()

  const publish = (next: readonly Run[]): void => {
    current = next
    snapshot = { runs: current }

    try {
      repository.save(current)
    } catch {
      // Persistence is best-effort; the in-memory list still works.
    }

    for (const listener of Array.from(listeners)) listener()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    start: (input) => {
      const workItemId = input.workItemId.trim()
      const active = activeRunForWorkItem(current, workItemId)

      if (active !== null) throw new ActiveRunConflictError(workItemId, active.id)

      const run = createQueuedRun(nextRunNumber(current, workItemId), now(), input)
      const sessionId = run.session.mainSessionId

      if (sessionId !== null) {
        const holder = activeRunForSession(current, sessionId)

        if (holder !== null) throw new SessionBusyConflictError(sessionId, holder.id)
      }

      publish([run, ...current])

      return run
    },
    cancel: (runId) => {
      const index = current.findIndex(run => run.id === runId)
      const run = index < 0 ? undefined : current[index]

      if (run === undefined || !isActiveRun(run)) return false

      const next = current.slice()

      next[index] = cancelRun(run)
      publish(next)

      return true
    },
  }
}
