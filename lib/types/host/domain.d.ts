/**
 * The `software_factory` storage domain declaration and its run-record schema.
 *
 * The zod schema mirrors the pure `RunRecord` shape from
 * `src/factory/execution/records.ts`; a compile-time equality check keeps the
 * two from drifting. `defineDomain`/`domainTable` from DSH are identity helpers
 * that validate at module load, so the plain spec below is equivalent (the host
 * bundle must keep DSH imports type-only).
 *
 * Write-time validation lives in `records.ts`: the DSH domain validates stored
 * records only at open (S2), so `create`/`update` parse the complete record
 * before any table call. `invalidRecords` is deliberately not set: well-formed
 * documents that fail this schema reject at open rather than being skipped.
 *
 * Accepted M1 limit (S2): the `storage-json` per-record backend reads malformed
 * JSON and documents with an unaccepted version as absent records; open
 * succeeds, the files remain on disk, and there is no separate integrity layer.
 */
import { z } from 'zod';
import type { Context } from '@deepseek-ai/cordis';
import type { Domain, KvTable } from '@deepseek-ai/dsh-storage-domain';
import type { RunRecord } from '../factory/execution/records.ts';
export declare const SOFTWARE_FACTORY_DOMAIN_NAME = "software_factory";
export declare const SOFTWARE_FACTORY_DOMAIN_VERSION = 2;
export declare const SOFTWARE_FACTORY_RUNS_TABLE = "runs";
export declare const SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE = "github_connections";
/** Per-record keys must match this backend rule; the adapter validates before any table call. */
export declare const RUNS_KEY_PATTERN: RegExp;
export declare class InvalidRunKeyError extends Error {
    readonly code = "invalid-run-key";
    readonly key: string;
    constructor(key: string);
}
/** Compose the safe `<workspaceId>_<runId>` per-record key. */
export declare function runsKey(workspaceId: string, runId: string): string;
export declare function isSafeRunsKey(key: string): boolean;
/** One project↔repository link; no token, account, or filesystem path. */
export declare const githubConnectionSchema: z.ZodObject<{
    workspaceId: z.ZodString;
    repository: z.ZodObject<{
        id: z.ZodNumber;
        owner: z.ZodString;
        repo: z.ZodString;
        fullName: z.ZodString;
        htmlUrl: z.ZodString;
        defaultBranch: z.ZodString;
        private: z.ZodBoolean;
    }, z.core.$strict>;
    remote: z.ZodObject<{
        name: z.ZodLiteral<"origin">;
        url: z.ZodString;
    }, z.core.$strict>;
    createdAt: z.ZodNumber;
    updatedAt: z.ZodNumber;
}, z.core.$strict>;
export type GitHubConnectionRecord = z.infer<typeof githubConnectionSchema>;
/**
 * Compile-time alignment check: the schema output and the TS `RunRecord` must
 * be mutually assignable after dropping `readonly` modifiers. A field added to
 * one side without the other fails `tsc` here.
 */
export declare const RUN_RECORD_SCHEMA_ALIGNED = true;
/** Boundary schema mirroring `RunRecord` (strict: unknown fields reject). */
export declare const runRecordSchema: z.ZodType<RunRecord>;
/**
 * Domain spec: version 2 adds the `github_connections` table; version 1 data
 * keeps loading because the runs schema is unchanged.
 */
export declare const SOFTWARE_FACTORY_DOMAIN_SPEC: {
    name: string;
    version: number;
    compatibleVersions: number[];
    layout: "per-record";
    tables: {
        runs: {
            valueSchema: z.ZodType<RunRecord, unknown, z.core.$ZodTypeInternals<RunRecord, unknown>>;
        };
        github_connections: {
            valueSchema: z.ZodObject<{
                workspaceId: z.ZodString;
                repository: z.ZodObject<{
                    id: z.ZodNumber;
                    owner: z.ZodString;
                    repo: z.ZodString;
                    fullName: z.ZodString;
                    htmlUrl: z.ZodString;
                    defaultBranch: z.ZodString;
                    private: z.ZodBoolean;
                }, z.core.$strict>;
                remote: z.ZodObject<{
                    name: z.ZodLiteral<"origin">;
                    url: z.ZodString;
                }, z.core.$strict>;
                createdAt: z.ZodNumber;
                updatedAt: z.ZodNumber;
            }, z.core.$strict>;
        };
    };
};
export type SoftwareFactoryDomain = Domain<typeof SOFTWARE_FACTORY_DOMAIN_SPEC>;
export type RunsTable = Pick<KvTable<string, RunRecord>, 'get' | 'entries' | 'put' | 'update'>;
export type GitHubConnectionsTable = Pick<KvTable<string, GitHubConnectionRecord>, 'get' | 'entries' | 'put' | 'delete'>;
/**
 * Open the run domain. The caller owns the returned handle and closes it on
 * unload; a failed open disables the host runs service (T2.5/T2.8).
 */
export declare function openSoftwareFactoryDomain(ctx: Context): Promise<SoftwareFactoryDomain>;
