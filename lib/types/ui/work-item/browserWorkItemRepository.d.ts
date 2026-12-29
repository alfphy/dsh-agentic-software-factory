import type { WorkItemRepository } from '../../factory/work-item/index.ts';
export declare const FACTORY_WORK_ITEM_STORAGE_PREFIX = "dsh-agentic-software-factory.work-items";
export declare const FACTORY_LEGACY_ISSUE_STORAGE_PREFIX = "dsh-agentic-software-factory.issues";
/** Work items are stored per linked DSH workspace. */
export declare function workItemStorageKey(workspaceId: string): string;
/** Pre-rename storage location, read once when the work-item key is absent. */
export declare function legacyIssueStorageKey(workspaceId: string): string;
/**
 * Browser-local adapter for a workspace's work items.
 *
 * Reads the work-item key first. Only when that key has never been written does
 * it fall back to the legacy issues key, translating ids to the Work Item
 * vocabulary. Saving writes the new key and removes the legacy one.
 */
export declare function createBrowserWorkItemRepository(workspaceId: string): WorkItemRepository;
