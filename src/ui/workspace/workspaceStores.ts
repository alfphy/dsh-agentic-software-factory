import type { ProjectStore } from '../../factory/project/index.ts'
import {
  createWorkItemStore,
  type WorkItemRepository,
  type WorkItemStore,
} from '../../factory/work-item/index.ts'
import type { HostRunClient } from '../run/hostRunClient.ts'

/** Repository/client factories the client composes for one workspace. */
export interface WorkspaceStoreFactories {
  readonly workItems: (workspaceId: string) => WorkItemRepository
  /** Host run client for the linked workspace; the browser never stores runs. */
  readonly hostRunClient: () => HostRunClient
}

/**
 * The work-item store and host run client connected to the currently linked
 * workspace. Runs are host-owned; the page no longer composes a browser-local
 * v1 run store.
 */
export interface WorkspaceStoresSnapshot {
  readonly workspaceId: string | null
  readonly workItemStore: WorkItemStore | null
  readonly hostRunClient: HostRunClient | null
}

/**
 * Keeps the workspace-scoped pieces in step with the factory project link.
 *
 * A new workspace gets a fresh Work Item store over its own repository and the
 * configured host run client; disconnecting drops both. The UI subscribes
 * through `useSyncExternalStore`.
 */
export interface WorkspaceStores {
  getSnapshot(): WorkspaceStoresSnapshot
  subscribe(listener: () => void): () => void
  dispose(): void
}

const DISCONNECTED: WorkspaceStoresSnapshot = {
  workspaceId: null,
  workItemStore: null,
  hostRunClient: null,
}

export function createWorkspaceStores(
  projectStore: ProjectStore,
  factories: WorkspaceStoreFactories,
): WorkspaceStores {
  const listeners = new Set<() => void>()

  const connect = (workspaceId: string | null): WorkspaceStoresSnapshot => {
    if (workspaceId === null) return DISCONNECTED

    return {
      workspaceId,
      workItemStore: createWorkItemStore(factories.workItems(workspaceId)),
      hostRunClient: factories.hostRunClient(),
    }
  }

  let snapshot = connect(projectStore.getSnapshot().project?.workspaceId ?? null)

  const publish = (next: WorkspaceStoresSnapshot): void => {
    snapshot = next

    for (const listener of Array.from(listeners)) listener()
  }

  const unsubscribeProject = projectStore.subscribe(() => {
    const workspaceId = projectStore.getSnapshot().project?.workspaceId ?? null

    if (workspaceId === snapshot.workspaceId) return

    publish(connect(workspaceId))
  })

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    dispose: () => {
      unsubscribeProject()

      if (snapshot.workspaceId !== null) publish(DISCONNECTED)

      listeners.clear()
    },
  }
}
