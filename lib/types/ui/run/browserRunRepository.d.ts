import type { RunRepository } from '../../factory/run/index.ts';
/** Runs are stored per linked DSH workspace. */
export declare const FACTORY_RUN_STORAGE_PREFIX = "dsh-agentic-software-factory.runs";
/** Runs are stored per linked DSH workspace. */
export declare function runStorageKey(workspaceId: string): string;
/**
 * Browser-local adapter for a workspace's runs.
 *
 * Each run carries its own stage snapshot, so stored runs stay self-contained.
 * Legacy records that still say `issueId` or carry `run-issue-...` ids are
 * translated on read; saving writes the canonical Work Item shape.
 */
export declare function createBrowserRunRepository(workspaceId: string): RunRepository;
