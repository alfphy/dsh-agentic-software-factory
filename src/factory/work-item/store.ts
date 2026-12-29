import {
  createWorkItem,
  normalizeStoredWorkItem,
  type WorkItem,
  type WorkItemDraft,
} from './model.ts'
import type { WorkItemRepository } from './repository.ts'

/** Immutable view of one workspace's work items, newest first. */
export interface WorkItemStoreSnapshot {
  readonly workItems: readonly WorkItem[]
}

/**
 * Observable owner of a workspace's work items.
 *
 * Framework-free: the UI subscribes through `useSyncExternalStore`, and the
 * store never knows where the repository keeps its data.
 */
export interface WorkItemStore {
  getSnapshot(): WorkItemStoreSnapshot
  subscribe(listener: () => void): () => void
  /** Validate, trim, number, and persist a new work item. */
  add(draft: WorkItemDraft): WorkItem
}

export interface WorkItemStoreOptions {
  readonly now?: () => number
}

function nextWorkItemNumber(workItems: readonly WorkItem[]): number {
  let highest = 0

  for (const workItem of workItems) {
    if (workItem.number > highest) highest = workItem.number
  }

  return highest + 1
}

export function createWorkItemStore(
  repository: WorkItemRepository,
  options: WorkItemStoreOptions = {},
): WorkItemStore {
  const now = options.now ?? Date.now
  let loaded: readonly WorkItem[] = []

  try {
    loaded = repository.load()
  } catch {
    loaded = []
  }

  const initial: WorkItem[] = []
  const seenIds = new Set<string>()

  for (const entry of loaded) {
    const workItem = normalizeStoredWorkItem(entry)

    if (workItem === null || seenIds.has(workItem.id)) continue

    seenIds.add(workItem.id)
    initial.push(workItem)
  }

  initial.sort((left, right) => right.number - left.number)

  let current: readonly WorkItem[] = initial
  let snapshot: WorkItemStoreSnapshot = { workItems: current }
  const listeners = new Set<() => void>()

  const publish = (next: readonly WorkItem[]): void => {
    current = next
    snapshot = { workItems: current }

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
    add: (draft) => {
      const workItem = createWorkItem(nextWorkItemNumber(current), now(), draft)

      publish([workItem, ...current])

      return workItem
    },
  }
}
