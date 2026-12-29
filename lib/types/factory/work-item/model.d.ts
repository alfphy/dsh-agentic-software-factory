/**
 * A work item is the work to do: its title and description.
 *
 * Execution configuration (prompt, workflow template, approval mode) belongs to
 * the Run, never to the Work Item.
 */
export interface WorkItem {
    readonly id: string;
    readonly number: number;
    readonly title: string;
    readonly description: string;
    readonly createdAt: number;
    /** Legacy optional field still readable from stored records; no longer produced. */
    readonly githubIssue?: string | undefined;
}
/** User-entered work item fields before trimming and validation. */
export interface WorkItemDraft {
    readonly title: string;
    readonly description: string;
}
export type WorkItemField = 'title' | 'description';
export declare class WorkItemValidationError extends RangeError {
    readonly field: WorkItemField;
    constructor(field: WorkItemField, message: string);
}
/** Which required work item fields are still blank after trimming. */
export interface WorkItemDraftErrors {
    readonly title: boolean;
    readonly description: boolean;
}
export declare function workItemDraftErrors(draft: WorkItemDraft): WorkItemDraftErrors;
/** Trim and validate the two user-entered Work Item fields. */
export declare function workItemInputFromDraft(draft: WorkItemDraft): WorkItemDraft;
export declare function workItemIdForNumber(number: number): string;
/** Build a new Work Item with a workspace-local number from a validated draft. */
export declare function createWorkItem(number: number, createdAt: number, draft: WorkItemDraft): WorkItem;
/** Normalize a stored Work Item, returning null when its fields are unusable. */
export declare function normalizeStoredWorkItem(workItem: WorkItem): WorkItem | null;
