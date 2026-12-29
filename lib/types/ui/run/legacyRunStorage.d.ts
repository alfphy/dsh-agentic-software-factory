/**
 * Read-only view of the preserved browser-local v1 runs.
 *
 * The live page no longer composes the v1 run store. Earlier runs stay in
 * browser storage; the Runs view only shows a notice when this workspace has
 * any. Nothing here imports, writes, or starts a legacy record.
 */
/** Browser-local storage key prefix of the v1 run records. */
export declare const LEGACY_RUN_STORAGE_PREFIX = "dsh-agentic-software-factory.runs";
/** Browser-local storage key of a workspace's preserved v1 runs. */
export declare function legacyRunStorageKey(workspaceId: string): string;
/** Count records in a raw v1 run storage value; missing or unusable data counts as none. */
export declare function legacyRunCountFromRaw(raw: string | null | undefined): number;
/**
 * Count the linked workspace's preserved browser-local v1 runs without
 * modifying them. A storage denial counts as none.
 */
export declare function readLegacyRunCount(workspaceId: string, storage?: Storage | null): number;
