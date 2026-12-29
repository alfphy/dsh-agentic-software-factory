/**
 * Pure project-record model for the `.factory/` workspace export.
 *
 * `.factory` is a derived, human-readable project record beside the DSH
 * authoritative run history. `project.json` is the only non-rebuildable piece
 * (the project id); each `runs/<runId>/manifest.json` is a deterministic
 * snapshot of one run plus copies of its accepted artifact bodies. This module
 * owns the formats and path rules only: no Node, DSH, DOM, or timer imports.
 */
import { z } from 'zod';
import type { RunRecord, RunState } from '../execution/records.ts';
/** Version of the `.factory/project.json` format. */
export declare const PROJECT_RECORD_SCHEMA_VERSION = 1;
/** Version of the `.factory/runs/<runId>/manifest.json` format. */
export declare const RUN_MANIFEST_SCHEMA_VERSION = 1;
/** Plugin identifier recorded in every `.factory` document. */
export declare const FACTORY_PLUGIN = "dsh-agentic-software-factory";
/** Directory name at the workspace root. */
export declare const FACTORY_DIRECTORY = ".factory";
/** Project identity file, relative to the workspace root. */
export declare const PROJECT_RECORD_FILE = ".factory/project.json";
/** Per-run directory name prefix. */
export declare const RUNS_DIRECTORY = "runs";
/** Manifest file name inside one run directory. */
export declare const RUN_MANIFEST_FILE = "manifest.json";
/** Accepted artifact directory name inside one run directory. */
export declare const ARTIFACTS_DIRECTORY = "artifacts";
/** Generated project ids are `prj_` plus a UUID. */
export declare const FACTORY_PROJECT_ID_PATTERN: RegExp;
export type ProjectRecordErrorCode = 'invalid-project-record' | 'unsafe-export-path';
/** Typed pure-module failure; the host turns it into a diagnostic. */
export declare class ProjectRecordError extends Error {
    readonly code: ProjectRecordErrorCode;
    readonly value: string | null;
    constructor(code: ProjectRecordErrorCode, message: string, value?: string | null);
}
/** True when `value` has the generated `prj_<uuid>` shape. */
export declare function isFactoryProjectId(value: string): boolean;
/**
 * Mint a project id from a host-provided UUID (`crypto.randomUUID()`). Kept
 * here so the id format has one definition; the UUID itself is passed in
 * because the pure module imports no Node API.
 */
export declare function factoryProjectIdFromUuid(uuid: string): string;
export declare const projectRecordSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    factoryProjectId: z.ZodString;
    plugin: z.ZodLiteral<"dsh-agentic-software-factory">;
    pluginVersion: z.ZodString;
    createdAt: z.ZodISODateTime;
}, z.core.$strict>;
export type ProjectRecord = z.infer<typeof projectRecordSchema>;
export interface BuildProjectRecordInput {
    readonly factoryProjectId: string;
    readonly pluginVersion: string;
    /** The moment the record is created; serialized as ISO-8601 UTC. */
    readonly now: Date | string | number;
}
/** Build and validate one new project identity document. */
export declare function buildProjectRecord(input: BuildProjectRecordInput): ProjectRecord;
/** Parse `.factory/project.json` text; malformed or foreign content is rejected. */
export declare function parseProjectRecordJson(text: string): ProjectRecord;
export declare const runManifestSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    factoryProjectId: z.ZodString;
    plugin: z.ZodLiteral<"dsh-agentic-software-factory">;
    pluginVersion: z.ZodString;
    run: z.ZodObject<{
        id: z.ZodString;
        workspaceId: z.ZodString;
        workItemId: z.ZodString;
        templateId: z.ZodEnum<{
            full: "full";
            light: "light";
            plan: "plan";
        }>;
        templateVersion: z.ZodUnion<readonly [z.ZodLiteral<2>, z.ZodLiteral<3>, z.ZodLiteral<4>]>;
        approvalMode: z.ZodEnum<{
            auto: "auto";
            human: "human";
        }>;
        state: z.ZodEnum<{
            queued: "queued";
            running: "running";
            awaiting_approval: "awaiting_approval";
            completed: "completed";
            failed: "failed";
            cancelled: "cancelled";
            blocked: "blocked";
            awaiting_decision: "awaiting_decision";
        }>;
        revision: z.ZodNumber;
        createdAt: z.ZodISODateTime;
        finishedAt: z.ZodNullable<z.ZodISODateTime>;
        branch: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        baseCommit: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        headCommit: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        repairRounds: z.ZodOptional<z.ZodNumber>;
        reviewRequired: z.ZodOptional<z.ZodBoolean>;
        reviewOutcome: z.ZodOptional<z.ZodNullable<z.ZodEnum<{
            pending: "pending";
            failed: "failed";
            pass: "pass";
            needs_revision: "needs_revision";
        }>>>;
        verification: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            argv: z.ZodArray<z.ZodString>;
            timeoutMs: z.ZodNumber;
            maxOutputBytes: z.ZodNumber;
        }, z.core.$strict>>>;
    }, z.core.$strict>;
    stages: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        state: z.ZodEnum<{
            queued: "queued";
            running: "running";
            failed: "failed";
            cancelled: "cancelled";
            passed: "passed";
            blocked: "blocked";
        }>;
    }, z.core.$strict>>;
    gates: z.ZodArray<z.ZodObject<{
        stageId: z.ZodString;
        attemptId: z.ZodString;
        gateId: z.ZodString;
        type: z.ZodEnum<{
            artifact: "artifact";
            command: "command";
        }>;
        status: z.ZodEnum<{
            pass: "pass";
            fail: "fail";
        }>;
    }, z.core.$strict>>;
    artifacts: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        format: z.ZodEnum<{
            markdown: "markdown";
            text: "text";
        }>;
        stageId: z.ZodString;
        attemptId: z.ZodString;
        sha256: z.ZodString;
        bytes: z.ZodNumber;
        path: z.ZodString;
        acceptedAt: z.ZodISODateTime;
        commitId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type RunManifest = z.infer<typeof runManifestSchema>;
/** A document this module serializes into `.factory`. */
export type FactoryDocument = ProjectRecord | RunManifest;
export interface BuildRunManifestOptions {
    readonly factoryProjectId: string;
    readonly pluginVersion: string;
}
/**
 * Build the deterministic manifest snapshot for one run.
 *
 * Only accepted artifacts (`record.artifacts`) are listed, and only gate
 * outcomes appear; the prompt, session, workspace path, attempt results,
 * journal, gate reasons, and gate evidence are never included. Stage order is
 * the run's declared stage order, artifact order is acceptance order, and gate
 * order is attempt order.
 */
export declare function buildRunManifest(record: RunRecord, options: BuildRunManifestOptions): RunManifest;
export interface ExportArtifactPath {
    /** Accepted artifact name. */
    readonly name: string;
    /** Manifest `path`: relative to the run directory (`artifacts/<name>`). */
    readonly path: string;
    /** Workspace-relative file path (`.factory/runs/<runId>/artifacts/<name>`). */
    readonly filePath: string;
}
export interface ExportPaths {
    readonly runId: string;
    /** Workspace-relative `.factory` directory. */
    readonly projectDirectory: string;
    /** Workspace-relative `.factory/project.json`. */
    readonly projectFile: string;
    /** Workspace-relative `.factory/runs/<runId>`. */
    readonly runDirectory: string;
    /** Workspace-relative `.factory/runs/<runId>/manifest.json`. */
    readonly manifestPath: string;
    /** Workspace-relative `.factory/runs/<runId>/artifacts`. */
    readonly artifactDirectory: string;
    readonly artifacts: readonly ExportArtifactPath[];
}
/**
 * Validate the run id and accepted artifact names and return the safe relative
 * paths for the export. Separators, traversal, absolute paths, hidden segments,
 * duplicate names, and unsafe ids are rejected.
 */
export declare function validateExportPaths(runId: string, artifactNames: readonly string[]): ExportPaths;
/** Stable, human-readable JSON with a trailing newline. */
export declare function serializeFactoryJson(value: FactoryDocument): string;
/** True for the `blocked`/`completed`/`failed`/`cancelled` run states. */
export declare function isStoppedRunState(state: RunState): boolean;
/**
 * Trigger rule for a committed run-record update: export when the accepted
 * artifact set grew or the run reached a stopped state. Artifact acceptance
 * during a running/blocked run is exported immediately so a live `.factory`
 * record tracks accepted outputs.
 */
export declare function shouldExportRunUpdate(previous: RunRecord, next: RunRecord): boolean;
/**
 * Startup backfill rule: every stopped run (even one with no accepted
 * artifacts yet) and every live run that already has accepted artifacts gets
 * its `.factory` snapshot repaired.
 */
export declare function shouldBackfillRun(record: RunRecord): boolean;
