import { useSyncExternalStore } from 'react'
import type { WorkspaceStores, WorkspaceStoresSnapshot } from './workspaceStores.ts'

/** View-model binding: the stores connected to the linked workspace. */
export function useWorkspaceStores(stores: WorkspaceStores): WorkspaceStoresSnapshot {
  return useSyncExternalStore(stores.subscribe, stores.getSnapshot, stores.getSnapshot)
}
