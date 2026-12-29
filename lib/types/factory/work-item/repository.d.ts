import type { WorkItem } from './model.ts';
/**
 * Persistence port for a workspace's work items.
 *
 * Each connected workspace gets its own repository; the browser adapter lives
 * in `src/ui/work-item/` and a host-owned adapter can replace it later.
 */
export interface WorkItemRepository {
    load(): readonly WorkItem[];
    save(workItems: readonly WorkItem[]): void;
}
