import type { Run } from '../../factory/run/index.ts';
import type { WorkItem } from '../../factory/work-item/index.ts';
/**
 * Translations for browser-local records written before the Work Item rename.
 *
 * These helpers are the only place the old "issue" vocabulary may appear. The
 * domain model stays canonical; adapters translate raw legacy records on read
 * and write the canonical shape back on save.
 */
/** A stored work-item record, possibly written under the legacy issues key. */
export type LegacyWorkItemRecord = WorkItem;
/** A stored run record that may still link through the legacy `issueId` field. */
export interface LegacyRunRecord extends Omit<Run, 'workItemId'> {
    readonly workItemId?: string;
    readonly issueId?: string;
}
/** `issue-<n>` ids become `work-item-<n>`; any other legacy prefix is renamed too. */
export declare function legacyWorkItemId(id: string): string;
/**
 * Translate a reference to a work item from a legacy run.
 *
 * Uses the same `issue-*` translation as a migrated Work Item record so numeric
 * and non-numeric legacy ids both resolve; an unrelated id is kept as-is and
 * the UI can show it as an unavailable Work Item.
 */
export declare function legacyWorkItemReference(id: string): string;
/** `run-issue-<itemNumber>-<runNumber>` ids become `run-work-item-...` ids. */
export declare function legacyRunId(id: string): string;
/** Translate one stored work-item record from the legacy issues array. */
export declare function legacyWorkItemRecord(record: LegacyWorkItemRecord): LegacyWorkItemRecord;
/**
 * Translate one stored run record from the legacy issue link to the work-item
 * link. Unknown or malformed fields are preserved so the store can decide.
 */
export declare function legacyRunRecord(record: LegacyRunRecord): LegacyRunRecord;
