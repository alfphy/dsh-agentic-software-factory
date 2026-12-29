import { factoryProjectForWorkspace, type FactoryProject } from './model.ts'
import type { ProjectRepository } from './repository.ts'

/** Immutable view of the connected project. */
export interface ProjectStoreSnapshot {
  readonly project: FactoryProject | null
}

/**
 * Observable owner of the connected factory project.
 *
 * Framework-free: the UI subscribes through a `useSyncExternalStore` binding
 * and the host can later replace the repository with its own storage.
 */
export interface ProjectStore {
  getSnapshot(): ProjectStoreSnapshot
  subscribe(listener: () => void): () => void
  connect(workspaceId: string): void
  disconnect(): void
}

function normalizeProject(project: FactoryProject | null): FactoryProject | null {
  if (project === null) return null
  const workspaceId = project.workspaceId.trim()

  return workspaceId.length > 0 ? { workspaceId } : null
}

export function createProjectStore(repository: ProjectRepository): ProjectStore {
  let loaded: FactoryProject | null = null

  try {
    loaded = normalizeProject(repository.load())
  } catch {
    loaded = null
  }

  let current = loaded
  let snapshot: ProjectStoreSnapshot = { project: current }
  const listeners = new Set<() => void>()

  const publish = (next: FactoryProject | null): void => {
    if (next?.workspaceId === current?.workspaceId) return
    current = next
    snapshot = { project: current }

    try {
      repository.save(current)
    } catch {
      // Persistence is best-effort; the in-memory connection still works.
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
    connect: (workspaceId) => {
      const id = workspaceId.trim()

      if (id.length === 0) return
      publish(factoryProjectForWorkspace(id))
    },
    disconnect: () => publish(null),
  }
}
