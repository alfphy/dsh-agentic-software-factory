import type { RoleProfile, StageSpec } from '../workflow/contracts.ts';
import type { PlanRoleProfile, TaskNode } from '../workflow/plan.ts';
import type { ArtifactRef, AttemptFailureCode, RunRecord, StageAttempt, StageAttemptState } from './records.ts';
/**
 * Stage prompt builder (section 4.7 of the plan).
 *
 * Pure: builds the single text message an activation receives. It contains the
 * role instructions, explicit identity, the work-item prompt, the accepted input
 * artifacts (bounded), the required outputs and gate limits, the exact result
 * schema, and either a curated retry context or bare repair feedback. It never
 * includes a child transcript.
 */
/** The work-item prompt is bounded to this many Unicode code points. */
export declare const MAX_RUN_PROMPT_CHARS = 16000;
/** Each accepted input artifact is embedded up to this many UTF-8 bytes. */
export declare const MAX_PROMPT_ARTIFACT_BYTES = 65536;
/** Repair feedback is bounded to this many Unicode code points. */
export declare const MAX_PROMPT_FEEDBACK_CHARS = 8000;
/** Aggregate prior-attempt evidence is bounded to this many Unicode code points. */
export declare const MAX_PROMPT_RETRY_EVIDENCE_CHARS = 64000;
/** Each attempt summary in the retry history is bounded to this many characters. */
export declare const MAX_PROMPT_RETRY_ATTEMPT_SUMMARY_CHARS = 1200;
/** The retry history shows at most this many previous attempts. */
export declare const MAX_PROMPT_RETRY_HISTORY_ATTEMPTS = 12;
export interface PromptInputArtifact {
    readonly ref: ArtifactRef;
    readonly content: string;
}
/** One earlier attempt, reduced to the facts useful to the next attempt. */
export interface RetryAttemptContext {
    readonly stageId: string;
    readonly stageName: string;
    readonly number: number;
    readonly state: StageAttemptState;
    readonly failureCode: AttemptFailureCode | null;
    readonly summary: string | null;
    readonly failureMessage: string | null;
}
export interface RetryWorktreeContext {
    readonly branch: string;
    readonly baseCommit: string;
    readonly headCommit: string | null;
}
/**
 * Curated, non-transcript handoff for a retry. The engine derives this at
 * prompt-build time from the run record, accepted artifacts, and worktree HEAD.
 * Prior evidence is context only and never satisfies the stage's inputs or
 * gates.
 */
export interface RetryContext {
    readonly trigger: RetryAttemptContext | null;
    readonly previousAttempts: readonly RetryAttemptContext[];
    readonly worktree: RetryWorktreeContext | null;
    readonly immediateFeedback: string | null;
    readonly priorEvidence: readonly PromptInputArtifact[];
    readonly notes: readonly string[];
}
export interface StagePromptInput {
    readonly run: RunRecord;
    readonly stage: StageSpec;
    readonly attempt: StageAttempt;
    readonly role: RoleProfile;
    readonly inputs: readonly PromptInputArtifact[];
    readonly retryContext?: RetryContext | undefined;
}
/**
 * Build the complete stage prompt text. Every component is bounded:
 * run prompt ≤ 16000 code points, each input artifact ≤ 65536 UTF-8 bytes,
 * feedback ≤ 8000 code points, and retry evidence ≤ 64000 code points.
 */
export declare function buildStagePrompt(input: StagePromptInput): string;
/** Inputs for one task-attempt prompt (a fresh subagent, never a role session). */
export interface TaskPromptInput {
    readonly run: RunRecord;
    readonly stage: StageSpec;
    readonly task: TaskNode;
    readonly role: PlanRoleProfile;
    readonly model: string;
    readonly baseCommit: string;
    readonly dependsOnCommits: Readonly<Record<string, string>>;
    readonly feedback: string | null;
    /** Accepted planning artifacts (bounded) for the enclosing graph stage. */
    readonly inputs: readonly PromptInputArtifact[];
}
/**
 * Build the prompt for one task attempt. It carries the role profile, the task
 * node contract, the approved role model, the task's base and dependency
 * commits, and prior-attempt feedback. It is plain text: task children return a
 * short summary rather than the stage result schema.
 */
export declare function buildTaskPrompt(input: TaskPromptInput): string;
