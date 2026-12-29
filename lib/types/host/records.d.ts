/**
 * Run-record storage adapter for the engine's `records` port.
 *
 * The DSH domain validates stored records only at open (S2), so every write is
 * parsed with `runRecordSchema` here before any table call. Reads go through
 * the domain table's in-memory state; `create` is create-only via an absence
 * check before `put`, and `update` is one CAS `table.update` on the stored
 * revision. `loadAll` parses every present record rather than skipping one, so
 * an invalid value is loud, never silently dropped.
 */
import type { RunRecord } from '../factory/execution/records.ts';
import type { RunsTable } from './domain.ts';
export interface RecordsPort {
    loadAll(): Promise<readonly RunRecord[]>;
    create(record: RunRecord): Promise<void>;
    update(current: RunRecord, next: RunRecord): Promise<void>;
}
export declare class RunRecordExistsError extends Error {
    readonly code = "run-already-exists";
    readonly key: string;
    constructor(key: string);
}
export declare class StaleRunRecordError extends Error {
    readonly code = "stale-revision";
    readonly key: string;
    readonly expectedRevision: number;
    readonly storedRevision: number;
    constructor(key: string, expectedRevision: number, storedRevision: number);
}
export declare class RunRecordIdentityError extends Error {
    readonly code = "run-identity-mismatch";
    constructor();
}
export declare function createRecordsAdapter(table: RunsTable): RecordsPort;
/** The only exporter capability the records wrapper needs. */
export interface RunExportScheduler {
    exportRun(record: RunRecord): Promise<void>;
}
/**
 * Wrap a records port so every committed update can schedule a best-effort
 * `.factory` export. `loadAll`/`create` delegate unchanged; `update` delegates
 * first and only schedules after the CAS write succeeded, when the accepted
 * artifact set grew or the run reached a stopped state. Export failures are
 * swallowed here (the exporter logs its own diagnostics), so an export problem
 * can never reject the run commit or change run state.
 */
export declare function createExportingRecordsAdapter(base: RecordsPort, exports: RunExportScheduler): RecordsPort;
