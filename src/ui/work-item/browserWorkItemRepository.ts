import type { WorkItemRepository } from '../../factory/work-item/index.ts'
import { browserLocalStorage } from '../shared/browserStorage.ts'
import {
  legacyWorkItemRecord,
  type LegacyWorkItemRecord,
} from '../shared/legacyRecords.ts'

export const FACTORY_WORK_ITEM_STORAGE_PREFIX = 'dsh-agentic-software-factory.work-items'
export const FACTORY_LEGACY_ISSUE_STORAGE_PREFIX = 'dsh-agentic-software-factory.issues'

/** Work items are stored per linked DSH workspace. */
export function workItemStorageKey(workspaceId: string): string {
  return `${FACTORY_WORK_ITEM_STORAGE_PREFIX}.${workspaceId}`
}

/** Pre-rename storage location, read once when the work-item key is absent. */
export function legacyIssueStorageKey(workspaceId: string): string {
  return `${FACTORY_LEGACY_ISSUE_STORAGE_PREFIX}.${workspaceId}`
}

function parseRecords(raw: string): readonly LegacyWorkItemRecord[] | null {
  try {
    const parsed: LegacyWorkItemRecord[] = JSON.parse(raw)

    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * Browser-local adapter for a workspace's work items.
 *
 * Reads the work-item key first. Only when that key has never been written does
 * it fall back to the legacy issues key, translating ids to the Work Item
 * vocabulary. Saving writes the new key and removes the legacy one.
 */
export function createBrowserWorkItemRepository(workspaceId: string): WorkItemRepository {
  const id = workspaceId.trim()

  if (id.length === 0) throw new RangeError('A work item repository requires a non-empty workspaceId')

  const storageKey = workItemStorageKey(id)
  const legacyKey = legacyIssueStorageKey(id)

  return {
    load() {
      try {
        const storage = browserLocalStorage()

        if (storage === null) return []

        const current = storage.getItem(storageKey)
        const legacy = storage.getItem(legacyKey)

        if (current !== null) {
          const parsed = parseRecords(current)

          // A present but empty or corrupt key must not be treated as an
          // authoritative "no work items": that would let a later save delete
          // the only surviving legacy data.
          if (parsed !== null && parsed.length > 0) return parsed
        }

        if (legacy === null) return []

        return (parseRecords(legacy) ?? []).map(legacyWorkItemRecord)
      } catch {
        return []
      }
    },
    save(workItems) {
      try {
        const storage = browserLocalStorage()

        if (storage === null) return

        storage.setItem(storageKey, JSON.stringify(workItems))
        storage.removeItem(legacyKey)
      } catch {
        // A storage denial must not break the in-memory list.
      }
    },
  }
}
