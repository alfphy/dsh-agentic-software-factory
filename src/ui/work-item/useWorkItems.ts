import { useSyncExternalStore } from 'react'
import type {
  WorkItem,
  WorkItemStore,
  WorkItemStoreSnapshot,
} from '../../factory/work-item/index.ts'

const EMPTY_SNAPSHOT: WorkItemStoreSnapshot = { workItems: [] }

function subscribeNothing(): () => void {
  return () => {}
}

function emptyWorkItemSnapshot(): WorkItemStoreSnapshot {
  return EMPTY_SNAPSHOT
}

/** View-model binding: the linked workspace's work items, or an empty list. */
export function useWorkItems(store: WorkItemStore | null): readonly WorkItem[] {
  const snapshot = useSyncExternalStore(
    store?.subscribe ?? subscribeNothing,
    store?.getSnapshot ?? emptyWorkItemSnapshot,
    store?.getSnapshot ?? emptyWorkItemSnapshot,
  )

  return snapshot.workItems
}
