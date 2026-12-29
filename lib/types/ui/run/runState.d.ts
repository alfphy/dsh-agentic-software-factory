import type { AttemptFailureCode, GateResult, PlanState, RunBlockCode, RunState, StageAttemptState } from '../../factory/execution/records.ts';
import type { StageViewState } from '../../factory/execution/projection.ts';
import type { PlanRoleProfile, PlanSupport, TaskState } from '../../factory/workflow/plan.ts';
import type { FactoryLocaleKey } from '../locale.ts';
/** Status colours are carried by these tones, repeated by labels and marks. */
export type StateTone = 'queued' | 'running' | 'awaiting' | 'done' | 'failed' | 'blocked' | 'cancelled';
export declare function stateTone(state: RunState): StateTone;
export declare function stateLabelKey(state: RunState): FactoryLocaleKey;
/**
 * M1 offers Cancel for queued, running, and blocked runs. A blocked run never
 * auto-retries, so cancelling is its only way out; terminal and waiting states
 * do not offer the action.
 */
export declare function isCancellableRunState(state: RunState): boolean;
export declare function stageStateTone(state: StageViewState): StateTone;
export declare function stageStateLabelKey(state: StageViewState): FactoryLocaleKey;
export declare function attemptStateTone(state: StageAttemptState): StateTone;
export declare function attemptStateLabelKey(state: StageAttemptState): FactoryLocaleKey;
export type GateStatus = GateResult['status'];
export type GateType = GateResult['type'];
export declare function gateStatusTone(status: GateStatus): StateTone;
export declare function gateStatusLabelKey(status: GateStatus): FactoryLocaleKey;
export declare function gateTypeLabelKey(type: GateType): FactoryLocaleKey;
export declare function failureLabelKey(code: AttemptFailureCode): FactoryLocaleKey;
export declare function blockLabelKey(code: RunBlockCode): FactoryLocaleKey;
export declare function taskStateLabelKey(state: TaskState): FactoryLocaleKey;
export declare function taskStateTone(state: TaskState): StateTone;
export type TaskMergeState = 'none' | 'pending' | 'merging' | 'merged';
export declare function taskMergeLabelKey(state: TaskMergeState): FactoryLocaleKey;
/**
 * Label for the plan approval fact. An open request means a human decision is
 * pending; once a request-changes or rejection decision clears `requestId`, the
 * fact must not keep claiming that a decision is still awaited.
 */
export declare function planApprovalLabelKey(plan: PlanState): FactoryLocaleKey;
export type PlanRoleViolation = 'missingModel' | 'unsupportedModel' | 'missingPreset' | 'capabilityMismatch';
/** Why a task role blocks approval, or null when it is valid. */
export declare function planRoleViolation(role: PlanRoleProfile, selectedModel: string | undefined, support: PlanSupport | null | undefined, modelKeys: ReadonlySet<string>): PlanRoleViolation | null;
export declare function planRoleViolationLabelKey(violation: PlanRoleViolation): FactoryLocaleKey;
/** Short display form of a content hash: the first 8 hex characters. */
export declare function shortDigest(sha256: string): string;
