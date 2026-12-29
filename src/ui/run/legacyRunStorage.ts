import { browserLocalStorage } from '../shared/browserStorage.ts'

/**
 * Read-only view of the preserved browser-local v1 runs.
 *
 * The live page no longer composes the v1 run store. Earlier runs stay in
 * browser storage; the Runs view only shows a notice when this workspace has
 * any. Nothing here imports, writes, or starts a legacy record.
 */

/** Browser-local storage key prefix of the v1 run records. */
export const LEGACY_RUN_STORAGE_PREFIX = 'dsh-agentic-software-factory.runs'

/** Browser-local storage key of a workspace's preserved v1 runs. */
export function legacyRunStorageKey(workspaceId: string): string {
  return `${LEGACY_RUN_STORAGE_PREFIX}.${workspaceId.trim()}`
}

/** Count records in a raw v1 run storage value; missing or unusable data counts as none. */
export function legacyRunCountFromRaw(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw.length === 0) return 0

  try {
    const parsed = JSON.parse(raw)

    return Array.isArray(parsed) ? parsed.length : 0
  } catch {
    return 0
  }
}

/**
 * Count the linked workspace's preserved browser-local v1 runs without
 * modifying them. A storage denial counts as none.
 */
export function readLegacyRunCount(
  workspaceId: string,
  storage: Storage | null = browserLocalStorage(),
): number {
  if (storage === null) return 0

  try {
    return legacyRunCountFromRaw(storage.getItem(legacyRunStorageKey(workspaceId)))
  } catch {
    return 0
  }
}
