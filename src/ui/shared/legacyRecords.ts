import type { Run } from '../../factory/run/index.ts'
import type { WorkItem } from '../../factory/work-item/index.ts'

/**
 * Translations for browser-local records written before the Work Item rename.
 *
 * These helpers are the only place the old "issue" vocabulary may appear. The
 * domain model stays canonical; adapters translate raw legacy records on read
 * and write the canonical shape back on save.
 */

/** A stored work-item record, possibly written under the legacy issues key. */
export type LegacyWorkItemRecord = WorkItem

/** A stored run record that may still link through the legacy `issueId` field. */
export interface LegacyRunRecord extends Omit<Run, 'workItemId'> {
  readonly workItemId?: string
  readonly issueId?: string
}

/** `issue-<n>` ids become `work-item-<n>`; any other legacy prefix is renamed too. */
export function legacyWorkItemId(id: string): string {
  return id.startsWith('issue-') ? `work-item-${id.slice('issue-'.length)}` : id
}

/**
 * Translate a reference to a work item from a legacy run.
 *
 * Uses the same `issue-*` translation as a migrated Work Item record so numeric
 * and non-numeric legacy ids both resolve; an unrelated id is kept as-is and
 * the UI can show it as an unavailable Work Item.
 */
export function legacyWorkItemReference(id: string): string {
  return legacyWorkItemId(id)
}

/** `run-issue-<itemNumber>-<runNumber>` ids become `run-work-item-...` ids. */
export function legacyRunId(id: string): string {
  const match = /^run-issue-(\d+)-(\d+)$/.exec(id)

  return match === null ? id : `run-work-item-${match[1]}-${match[2]}`
}

/** Translate one stored work-item record from the legacy issues array. */
export function legacyWorkItemRecord(record: LegacyWorkItemRecord): LegacyWorkItemRecord {
  try {
    const id = record.id.trim()

    if (id.length === 0 || !id.startsWith('issue-')) return record

    return { ...record, id: legacyWorkItemId(id) }
  } catch {
    // Unusable records are left as-is for the store's normalizer to skip.
    return record
  }
}

/**
 * Translate one stored run record from the legacy issue link to the work-item
 * link. Unknown or malformed fields are preserved so the store can decide.
 */
export function legacyRunRecord(record: LegacyRunRecord): LegacyRunRecord {
  try {
    const source = record.workItemId ?? record.issueId

    const translated: LegacyRunRecord = {
      id: legacyRunId(record.id.trim()),
      number: record.number,
      prompt: record.prompt,
      templateId: record.templateId,
      approvalMode: record.approvalMode,
      session: record.session,
      stages: record.stages,
      state: record.state,
      activeStageId: record.activeStageId,
      createdAt: record.createdAt,
    }

    if (source === undefined) return translated

    const workItemId = legacyWorkItemReference(source.trim())

    return { ...translated, workItemId }
  } catch {
    // Unusable records are left as-is for the store's normalizer to skip.
    return record
  }
}
