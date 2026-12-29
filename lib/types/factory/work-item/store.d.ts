import { type WorkItem, type WorkItemDraft } from './model.ts';
import type { WorkItemRepository } from './repository.ts';
/** Immutable view of one workspace's work items, newest first. */
export interface WorkItemStoreSnapshot {
    readonly workItems: readonly WorkItem[];
}
/**
 * Observable owner of a workspace's work items.
 *
 * Framework-free: the UI subscribes through `useSyncExternalStore`, and the
 * store never knows where the repository keeps its data.
 */
export interface WorkItemStore {
    getSnapshot(): WorkItemStoreSnapshot;
    subscribe(listener: () => void): () => void;
    /** Validate, trim, number, and persist a new work item. */
    add(draft: WorkItemDraft): WorkItem;
}
export interface WorkItemStoreOptions {
    readonly now?: () => number;
}
export declare function createWorkItemStore(repository: WorkItemRepository, options?: WorkItemStoreOptions): WorkItemStore;
