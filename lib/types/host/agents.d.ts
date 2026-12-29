import type { Context } from '@deepseek-ai/cordis';
import type { StructuredRecord } from '../factory/artifacts/index.ts';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { PlanSupport } from '../factory/workflow/plan.ts';
export interface AgentAdapterOptions {
    /**
     * Preset the run's main session is composed under. The run root is the
     * Captain session; when this is omitted no preset is selected (tests and
     * callers that only exercise the stage path).
     */
    readonly captainPresetId?: string;
}
export interface RootInput {
    readonly sessionId: string;
    readonly workspaceId: string;
    readonly cwd: string;
}
export interface StageStartInput {
    readonly rootSessionId: string;
    readonly attemptId: string;
    readonly stageId: string;
    readonly cwd: string;
    readonly rolePreset: string;
    /** Selected `provider/model` route for this attempt; absent follows the host default. */
    readonly model?: string | undefined;
    readonly prompt: string;
    /**
     * Engine-built result schema. It is carried on the port for result-building
     * fakes; DSH 0.4 no longer accepts it as a subagent start option, and the
     * engine revalidates the child's final-output result itself.
     */
    readonly outputSchema: unknown;
    /** When true, the final assistant text is returned as the task summary. */
    readonly summaryText?: boolean | undefined;
    readonly signal: AbortSignal;
}
/** The engine-facing result envelope; nothing is read from a transcript. */
export interface StageResult {
    stopReason: string;
    structured?: unknown;
    diagnostic?: string;
    /** Final assistant text, used as the task-attempt summary. */
    text?: string | undefined;
    /** Summed token accounting of this child's model steps. */
    usage?: {
        readonly inputTokens: number;
        readonly outputTokens: number;
        readonly totalTokens: number | null;
    } | null | undefined;
}
export interface StageActivation {
    readonly childSessionId: string;
    readonly result: Promise<StageResult>;
    dispose(): Promise<void>;
}
export type CapabilityCheck = {
    readonly ok: true;
} | {
    readonly ok: false;
    readonly message: string;
};
/**
 * Read the engine result from a child's final assistant output.
 *
 * DSH 0.4 removed the structured-output tool and `SubagentResult.structured`;
 * a child returns its result as its final assistant output. The engine keeps
 * the same strict draft validation, so only a complete JSON object in the
 * final message is a candidate result. A single surrounding `json`/plain code
 * fence is tolerated (models commonly add one); prose around the object, a
 * partial object, or any other non-JSON text yields no structured result and
 * becomes an invalid-result attempt.
 */
export declare function extractStructuredOutput(output: readonly ContentBlock[] | undefined): StructuredRecord | undefined;
/**
 * The engine's `agent` port (plan section 5). `createRoot` rejects on failure so
 * the engine blocks the run with `root-unavailable`; `resumeRoot` reports the
 * same condition as `'unavailable'` after checking the archive set first.
 */
export interface AgentPort {
    createRoot(input: RootInput): Promise<void>;
    resumeRoot(sessionId: string): Promise<'resumed' | 'unavailable'>;
    releaseRoot(sessionId: string): Promise<void>;
    startStage(input: StageStartInput): Promise<StageActivation>;
    /**
     * Subscribe to observable progress for one stage child. Returns an
     * unsubscribe function. Absent ports keep wall-clock deadlines.
     */
    watchActivity?(childSessionId: string, listener: () => void): () => void;
    wakeCaptain(input: {
        readonly rootSessionId: string;
        readonly message: string;
    }): void;
    checkCapabilities(): CapabilityCheck;
    checkWriteCapabilities?(): CapabilityCheck;
    /** Capability to pin a provider/model route; required by v4 task attempts. */
    checkModelCapabilities?(): CapabilityCheck;
    listPlanSupport(): Promise<PlanSupport>;
}
/**
 * Build the DSH-backed agent port from the host context. The adapter owns live
 * root handles in memory (keyed by root session id); it never hard-codes a
 * provider or model and never passes per-run model overrides.
 */
export declare function createAgentAdapter(ctx: Context, options?: AgentAdapterOptions): AgentPort;
