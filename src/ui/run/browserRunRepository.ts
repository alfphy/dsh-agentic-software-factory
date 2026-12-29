import type { Run, RunRepository } from '../../factory/run/index.ts'
import { browserLocalStorage } from '../shared/browserStorage.ts'
import { legacyRunRecord, type LegacyRunRecord } from '../shared/legacyRecords.ts'
import { LEGACY_RUN_STORAGE_PREFIX, legacyRunStorageKey } from './legacyRunStorage.ts'

/** Runs are stored per linked DSH workspace. */
export const FACTORY_RUN_STORAGE_PREFIX = LEGACY_RUN_STORAGE_PREFIX

/** Runs are stored per linked DSH workspace. */
export function runStorageKey(workspaceId: string): string {
  return legacyRunStorageKey(workspaceId)
}

function parseRecords(raw: string): readonly LegacyRunRecord[] {
  try {
    const parsed: LegacyRunRecord[] = JSON.parse(raw)

    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Browser-local adapter for a workspace's runs.
 *
 * Each run carries its own stage snapshot, so stored runs stay self-contained.
 * Legacy records that still say `issueId` or carry `run-issue-...` ids are
 * translated on read; saving writes the canonical Work Item shape.
 */
export function createBrowserRunRepository(workspaceId: string): RunRepository {
  const id = workspaceId.trim()

  if (id.length === 0) throw new RangeError('A run repository requires a non-empty workspaceId')

  const storageKey = runStorageKey(id)

  return {
    load() {
      try {
        const raw = browserLocalStorage()?.getItem(storageKey) ?? ''

        if (raw.length === 0) return []

        // SAFETY: records come from this repository's own browser-local storage;
        // createRunStore validates every field with normalizeStoredRun and skips
        // unusable entries.
        return parseRecords(raw).map(legacyRunRecord) as Run[]
      } catch {
        return []
      }
    },
    save(runs) {
      try {
        const storage = browserLocalStorage()

        if (storage === null) return

        if (runs.length === 0) {
          storage.removeItem(storageKey)
        } else {
          storage.setItem(storageKey, JSON.stringify(runs.map(legacyRunRecord)))
        }
      } catch {
        // A storage denial must not break the in-memory list.
      }
    },
  }
}
