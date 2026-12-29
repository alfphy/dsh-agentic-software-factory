import type { WorkItem, WorkItemStore } from '../../factory/work-item/index.ts';
/** View-model binding: the linked workspace's work items, or an empty list. */
export declare function useWorkItems(store: WorkItemStore | null): readonly WorkItem[];
