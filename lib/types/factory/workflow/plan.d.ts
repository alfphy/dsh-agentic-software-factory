/**
 * Task DAG plan contract (task-dag plan sections 5.1 and 5.5).
 *
 * Pure data and rules: task nodes, plan-level role profiles, the canonical
 * plan hash payload, validation (structure, roles, capability, model
 * selection), write-scope overlap, and the deterministic ready-set scheduler.
 * Nothing here performs IO, calls a model, or touches DSH.
 */
import type { RoleId } from './contracts.ts';
export type TaskId = string;
/** Task execution states (section 5.3). `ready` is derived, never stored. */
export type TaskState = 'pending' | 'ready' | 'running' | 'passed' | 'failed' | 'blocked' | 'cancelled';
/** One task node of the plan graph. */
export interface TaskNode {
    readonly id: TaskId;
    readonly title: string;
    readonly description: string;
    readonly dependsOn: readonly TaskId[];
    /** Repo-relative POSIX globs the task may write. */
    readonly writeScope: readonly string[];
    readonly acceptance: readonly string[];
    /** Ids from the run's snapshotted verification commands. */
    readonly checks: readonly string[];
    readonly role: RoleId;
    readonly limits?: {
        readonly maxAttempts: number;
        readonly maxAttemptMs: number;
    } | undefined;
}
/** A plan-level role profile, not an agent or session. */
export interface PlanRoleProfile {
    readonly id: RoleId;
    readonly name: string;
    readonly description: string;
    /** Registered host preset the role runs under. */
    readonly preset: string;
    readonly instructions: string;
    readonly capability: RoleCapability;
    readonly defaultModel?: string | undefined;
}
export type RoleCapability = 'workspace' | 'readOnly';
export interface TaskGraph {
    readonly tasks: readonly TaskNode[];
    readonly roles: readonly PlanRoleProfile[];
}
/** One plan revision: graph + approved model mapping + content hash. */
export interface PlanRevision {
    readonly revision: number;
    readonly graph: TaskGraph;
    readonly roleModels: Readonly<Record<RoleId, string>>;
    readonly planHash: string;
}
export type PlanDecisionOutcome = 'approve' | 'request_changes' | 'reject';
/** A durable human decision bound to one plan revision and hash. */
export interface PlanDecision {
    readonly requestId: string;
    readonly runId: string;
    readonly planRevision: number;
    readonly planHash: string;
    readonly outcome: PlanDecisionOutcome;
    readonly message?: string | undefined;
    readonly actor: 'human';
    readonly decidedAt: number;
}
/** A planning artifact whose content defines the specification. */
export interface PlanSpecArtifact {
    readonly name: string;
    readonly sha256: string;
}
/** Host facts a plan revision validates against. */
export interface PlanPresetSupport {
    readonly preset: string;
    readonly capability: RoleCapability;
}
export interface PlanModelSupport {
    readonly provider: string;
    readonly model: string;
    readonly name?: string;
}
export interface PlanSupport {
    readonly presets: readonly PlanPresetSupport[];
    readonly models: readonly PlanModelSupport[];
    /** Host default route, as a `provider/model` key. */
    readonly defaultModel: string;
}
/** Maximum planner revisions before a request-changes loop blocks. */
export declare const MAX_PLAN_REVISIONS = 3;
/** Default per-run task concurrency (section 4 defaults). */
export declare const DEFAULT_TASK_CONCURRENCY = 2;
/** Default task attempt cap when a node declares no limit. */
export declare const DEFAULT_TASK_MAX_ATTEMPTS = 3;
/** Default per-task attempt wall clock. */
export declare const DEFAULT_TASK_MAX_ATTEMPT_MS = 900000;
/**
 * Paths task workers may never write. Test files are allowed only when the
 * approved task scope explicitly includes them (enforced by writeScope).
 */
export declare const PROTECTED_TASK_PATHS: readonly string[];
/** Canonical `provider/model` role-model key. */
export declare function modelKey(provider: string, model: string): string;
/** Split a canonical key at the first slash; `null` when malformed. */
export declare function parseModelKey(key: string): {
    readonly provider: string;
    readonly model: string;
} | null;
/**
 * Validate one repo-relative POSIX glob. Rejects absolute paths, parent
 * traversal, empty patterns, and backslashes.
 */
export declare function validateWriteScopePattern(pattern: string): string | null;
/**
 * Conservative overlap test between two write scopes. Two patterns overlap
 * when every leading literal segment is equal and either continues into a
 * glob or is a prefix of the other. Unknown/empty scopes never overlap.
 */
export declare function writeScopesOverlap(left: readonly string[], right: readonly string[]): boolean;
/**
 * True when `path` matches a repo-relative write-scope glob. The path is
 * compared exactly as reported: no trimming, separator conversion, or other
 * rewriting, so a literal `src\\escape.ts` cannot slip under a `src/**` scope.
 */
export declare function writeScopeAllows(scope: readonly string[], path: string): boolean;
/** True when a path is a protected gate/CI path a task may not write. */
export declare function isProtectedTaskPath(path: string, protectedPaths?: readonly string[]): boolean;
/**
 * The write-scope patterns that cover any of `protectedPaths`. Uses the same
 * case-insensitive conservative coverage rule as plan validation so callers
 * (including workspace-remapped protected paths) share one policy.
 */
export declare function protectedScopeCoverage(scope: readonly string[], protectedPaths?: readonly string[]): readonly string[];
export interface PlanIssue {
    readonly code: string;
    /** Where the problem is, e.g. `tasks[1].dependsOn`. */
    readonly path: string;
    readonly message: string;
}
/** JSON-shaped value the planner result carries (the artifacts boundary type). */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonRecord;
export interface JsonRecord {
    readonly [key: string]: JsonValue;
}
/** Result of parsing a planner-supplied graph value. */
export interface TaskGraphParse {
    readonly ok: boolean;
    readonly graph: TaskGraph | null;
    readonly issues: readonly PlanIssue[];
}
/**
 * Validate an untrusted plan-graph value (the planner's structured result).
 * Returns the narrowed graph only when every structure/business rule passes.
 */
export declare function parseTaskGraph(value: JsonValue | undefined): TaskGraphParse;
/**
 * Validate a graph against the host: every role's preset must be supported
 * with the declared capability, every role must have a valid selected model,
 * and every task check must name a snapshotted verification command.
 */
export declare function validatePlanForSupport(graph: TaskGraph, roleModels: Readonly<Record<string, string>>, support: PlanSupport, verificationIds: readonly string[]): readonly PlanIssue[];
/** Deterministic JSON: object keys sorted recursively; array order preserved. */
export declare function stableStringify(value: JsonValue): string;
/**
 * The canonical plan-hash payload. It covers the graph, role definitions,
 * selected role models, and the planning artifacts that define the
 * specification; any semantic edit changes the payload (and so the hash).
 */
export declare function canonicalPlanPayload(input: {
    readonly graph: TaskGraph;
    readonly roleModels: Readonly<Record<string, string>>;
    readonly spec: readonly PlanSpecArtifact[];
}): string;
export interface TaskSchedulerEntry {
    readonly id: TaskId;
    readonly state: TaskState;
    readonly merged: boolean;
}
export interface ReadyTasksInput {
    readonly graph: TaskGraph;
    readonly tasks: readonly TaskSchedulerEntry[];
    readonly capacity: number;
}
/**
 * Pure deterministic ready-set: pending tasks whose dependencies are passed
 * and merged, whose write scope is disjoint from every running task, within
 * the concurrency budget, in graph order. At most one ready task means the
 * serial path; nothing fans out speculatively.
 */
export declare function readyTaskIds(input: ReadyTasksInput): readonly TaskId[];
export interface TaskLimits {
    readonly maxAttempts: number;
    readonly maxAttemptMs: number;
}
/** Default per-task attempt limit and wall clock from node/plan defaults. */
export declare function taskLimits(node: TaskNode): TaskLimits;
