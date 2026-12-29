/**
 * Workflow contracts for the Software Factory run pipeline.
 *
 * This module is pure data: it imports nothing and names no React, DOM, DSH, or
 * Node API. Plan v2 snapshots keep their original shape (`StageSpecV2`); v3
 * Light/Full templates add engine-owned stage kinds, engine-captured artifacts,
 * a structured review decision, and a bounded repair path (`StageSpecV3`).
 */
export type TemplateId = 'plan' | 'full' | 'light';
export type StageId = string;
export type RoleId = string;
export type ArtifactName = string;
/** How an accepted artifact is stored: agent Markdown or engine-captured text. */
export type ArtifactFormat = 'markdown' | 'text';
export interface RequiredSection {
    readonly heading: string;
    readonly minChars: number;
}
export interface ArtifactChecks {
    readonly nonEmpty: true;
    readonly maxBytes: number;
    readonly minChars: number;
    readonly requiredSections: readonly RequiredSection[];
}
export type GateSpec = {
    readonly id: string;
    readonly type: 'artifact';
    /** An optional gate is enforced only when the artifact was produced. */
    readonly required: boolean;
    readonly artifact: ArtifactName;
    readonly checks: ArtifactChecks;
} | {
    readonly id: string;
    readonly type: 'command';
    readonly required: boolean;
    readonly argv: readonly string[];
    readonly timeoutMs: number;
    readonly maxOutputBytes: number;
};
export interface OutputContract {
    readonly name: ArtifactName;
    readonly format: 'markdown';
    readonly required: true;
}
/** An artifact the engine itself captures from the run worktree. */
export interface CaptureSpec {
    readonly name: ArtifactName;
    readonly kind: 'git-diff';
    readonly format: 'text';
    /** Maximum accepted UTF-8 bytes of the captured artifact. */
    readonly maxBytes: number;
}
/** Where a checks failure or a review `needs_revision` decision sends the run. */
export interface RepairPolicy {
    readonly targetStageId: StageId;
    /** Maximum repair rounds the triggering stage may request over the run. */
    readonly maxRounds: number;
}
export type ReviewDecision = 'pass' | 'needs_revision';
/** A stage whose agent returns a structured pass/needs_revision decision. */
export interface ReviewContract {
    readonly decisions: readonly ReviewDecision[];
}
/** Stage kind: a DSH child, engine-run verification checks, or an engine report. */
export type StageKind = 'agent' | 'checks' | 'report';
export type ArtifactProducer = 'agent' | 'engine';
/**
 * The widened stage shape stored in v3 run snapshots (and accepted in a v2
 * snapshot). v3 fields are optional so every preserved v2 Plan record still
 * validates; v3 templates always populate them.
 */
export interface StageSpec {
    readonly id: StageId;
    readonly name: string;
    readonly description: string;
    readonly kind: StageKind;
    readonly pattern: 'single';
    readonly role: RoleId | null;
    readonly inputs: readonly ArtifactName[];
    readonly outputs: readonly OutputContract[];
    readonly gates: readonly GateSpec[];
    readonly onPass: StageId | null;
    readonly retry: {
        readonly maxAttempts: number;
        readonly backoffMs: readonly number[];
    };
    readonly limits: {
        readonly maxAttemptMs: number;
        readonly maxStageMs: number;
    };
    readonly isolation: {
        readonly mode: 'readOnly' | 'workspace';
    };
    /** Present on v3 snapshots: who executes the stage. */
    readonly producer?: ArtifactProducer | undefined;
    /** Engine-captured artifacts accepted alongside the agent outputs. */
    readonly captures?: readonly CaptureSpec[] | undefined;
    /** Structured review decision contract; null for non-review stages. */
    readonly review?: ReviewContract | null | undefined;
    /** Repair route for checks failures / review needs_revision; null when none. */
    readonly repair?: RepairPolicy | null | undefined;
    /** Present on v4 plan stages: this stage's structured result carries the task graph. */
    readonly plan?: PlanContract | null | undefined;
    /** Present on a v4 Implement stage: engine-driven task-DAG execution contract. */
    readonly graph?: GraphContract | null | undefined;
}
/** The exact Plan v2 stage shape; kept so preserved v2 snapshots stay typed. */
export interface StageSpecV2 {
    readonly id: StageId;
    readonly name: string;
    readonly description: string;
    readonly kind: 'agent';
    readonly pattern: 'single';
    readonly role: RoleId;
    readonly inputs: readonly ArtifactName[];
    readonly outputs: readonly OutputContract[];
    readonly gates: readonly GateSpec[];
    readonly onPass: StageId | null;
    readonly retry: {
        readonly maxAttempts: number;
        readonly backoffMs: readonly number[];
    };
    readonly limits: {
        readonly maxAttemptMs: number;
        readonly maxStageMs: number;
    };
    readonly isolation: {
        readonly mode: 'readOnly';
    };
}
/** A plan stage's structured result must carry a validated task graph. */
export interface PlanContract {
    readonly producesGraph: true;
}
/** Engine-driven task-DAG execution limits and protected paths. */
export interface GraphContract {
    readonly maxConcurrency: number;
    readonly maxAttempts: number;
    readonly maxAttemptMs: number;
    readonly protectedPaths: readonly string[];
}
/** The v3 stage shape: engine-owned kinds and bounded repair are required. */
export interface StageSpecV3 {
    readonly id: StageId;
    readonly name: string;
    readonly description: string;
    readonly kind: StageKind;
    readonly pattern: 'single';
    readonly role: RoleId | null;
    readonly inputs: readonly ArtifactName[];
    readonly outputs: readonly OutputContract[];
    readonly gates: readonly GateSpec[];
    readonly onPass: StageId | null;
    readonly retry: {
        readonly maxAttempts: number;
        readonly backoffMs: readonly number[];
    };
    readonly limits: {
        readonly maxAttemptMs: number;
        readonly maxStageMs: number;
    };
    readonly isolation: {
        readonly mode: 'readOnly' | 'workspace';
    };
    readonly producer: ArtifactProducer;
    readonly captures: readonly CaptureSpec[];
    readonly review: ReviewContract | null;
    readonly repair: RepairPolicy | null;
}
export interface RoleProfile {
    readonly id: RoleId;
    readonly preset: string;
    readonly instructions: string;
}
export interface CompletionSpec {
    readonly stageId: StageId;
    readonly artifact: ArtifactName;
}
/** One verification command from `.factory/config.json`, snapshotted into a run. */
export interface VerificationCommand {
    readonly id: string;
    readonly argv: readonly string[];
    readonly timeoutMs: number;
    readonly maxOutputBytes: number;
}
/** The frozen Plan v2 template contract. */
export interface WorkflowTemplate {
    readonly id: TemplateId;
    readonly version: 2;
    readonly name: string;
    readonly description: string;
    readonly executable: true;
    readonly entryStageId: StageId;
    readonly completion: CompletionSpec;
    readonly roles: readonly RoleProfile[];
    readonly stages: readonly StageSpecV2[];
}
export interface StageSpecV4 extends StageSpecV3 {
    /** Set on the planning stage that returns the task graph. */
    readonly plan: PlanContract | null;
    /** Set on the Implement stage, which executes the approved task graph. */
    readonly graph: GraphContract | null;
}
/** The v3 Light/Full template contract. */
export interface WorkflowTemplateV3 {
    readonly id: 'full' | 'light';
    readonly version: 3;
    readonly name: string;
    readonly description: string;
    readonly executable: true;
    readonly entryStageId: StageId;
    readonly completion: CompletionSpec;
    readonly roles: readonly RoleProfile[];
    readonly stages: readonly StageSpecV3[];
}
/** The v4 Light/Full template: planning, plan gate, graph Implement, test, deliver. */
export interface WorkflowTemplateV4 {
    readonly id: 'full' | 'light';
    readonly version: 4;
    readonly name: string;
    readonly description: string;
    readonly executable: true;
    readonly entryStageId: StageId;
    readonly completion: CompletionSpec;
    readonly roles: readonly RoleProfile[];
    readonly stages: readonly StageSpecV4[];
}
/** Legacy template that is preserved for recovery but cannot start a new run. */
export interface LegacyWorkflowTemplate {
    readonly id: TemplateId;
    readonly version: 2 | 3;
    readonly name: string;
    readonly description: string;
    readonly executable: false;
    readonly reasonCode: 'legacy-runs-only';
    readonly reason: string;
}
export type WorkflowCatalogEntry = WorkflowTemplateV3 | WorkflowTemplateV4 | LegacyWorkflowTemplate;
/** Every template the engine can execute or recover from. */
export type ExecutableWorkflowTemplate = WorkflowTemplate | WorkflowTemplateV3 | WorkflowTemplateV4;
/** Why a start request is refused. */
export type StartUnsupportedCode = 'unsupported-template' | 'unsupported-approval' | 'unsupported-session';
/**
 * The start request fields the start gate decides support from.
 *
 * Fields are plain strings because the host checks the same function against
 * untrusted request bodies; unknown values are rejected, not trusted by type.
 */
export interface StartSupportInput {
    readonly templateId: string;
    readonly approvalMode: string;
    readonly sessionMode: string;
}
/** Result of {@link checkStartSupport}: allowed, or refused with a typed code. */
export type StartSupport = {
    readonly ok: true;
} | {
    readonly ok: false;
    readonly code: StartUnsupportedCode;
    readonly message: string;
};
