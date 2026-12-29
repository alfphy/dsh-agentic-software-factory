import type { RunRecord } from '../factory/execution/records.ts';
import type { ArtifactsPort } from './artifacts.ts';
import type { WorkspacesPort } from './workspaces.ts';
/** Result of an atomic create-if-absent write. */
export type ExclusiveWriteResult = 'created' | 'exists';
/** Minimal filesystem seam for the export; all paths are absolute host paths. */
export interface ProjectFilesPort {
    /** Exact bytes, or null when the file does not exist. */
    read(path: string): Promise<Uint8Array | null>;
    /** Atomically replace `path` via a temp file in the same directory. */
    writeAtomic(path: string, bytes: Uint8Array): Promise<void>;
    /** Atomically create `path` only when absent; returns which happened. */
    writeExclusive(path: string, bytes: Uint8Array): Promise<ExclusiveWriteResult>;
    /** Canonical real path, or null when the path does not exist. */
    realpath(path: string): Promise<string | null>;
}
export interface ProjectExportDiagnostic {
    readonly runId: string | null;
    readonly message: string;
}
export interface ProjectExporterOptions {
    readonly workspaces: WorkspacesPort;
    readonly artifacts: ArtifactsPort;
    readonly files: ProjectFilesPort;
    /** Plugin version read once at activation from the package's `./package.json`. */
    readonly pluginVersion: string;
    readonly onDiagnostic?: (diagnostic: ProjectExportDiagnostic) => void;
    /** Identity UUID source; tests inject a fixed value. */
    readonly newUuid?: () => string;
    /** Clock for `project.json` `createdAt`; tests inject a fixed value. */
    readonly now?: () => Date;
}
export interface ProjectExporter {
    /** Schedule (and await) one run export; never rejects. */
    exportRun(record: RunRecord): Promise<void>;
    /** Backfill/repair every stopped run and every run with accepted artifacts. */
    reconcile(records: readonly RunRecord[]): Promise<void>;
    /** Resolve when no scheduled export is still in flight. */
    whenIdle(): Promise<void>;
    /** Stop scheduling new exports; in-flight filesystem work is not awaited. */
    dispose(): void;
}
/** Create the Node filesystem adapter used by the live host. */
export declare function createNodeProjectFiles(): ProjectFilesPort;
export declare function createProjectExporter(options: ProjectExporterOptions): ProjectExporter;
