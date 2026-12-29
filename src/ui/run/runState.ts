import type {
  AttemptFailureCode,
  GateResult,
  PlanState,
  RunBlockCode,
  RunState,
  StageAttemptState,
} from '../../factory/execution/records.ts'
import type { StageViewState } from '../../factory/execution/projection.ts'
import type { PlanRoleProfile, PlanSupport, TaskState } from '../../factory/workflow/plan.ts'
import type { FactoryLocaleKey } from '../locale.ts'

/** Status colours are carried by these tones, repeated by labels and marks. */
export type StateTone = 'queued' | 'running' | 'awaiting' | 'done' | 'failed' | 'blocked' | 'cancelled'

const STATE_TONES: Record<RunState, StateTone> = {
  queued: 'queued',
  running: 'running',
  awaiting_approval: 'awaiting',
  awaiting_decision: 'awaiting',
  blocked: 'blocked',
  completed: 'done',
  failed: 'failed',
  cancelled: 'cancelled',
}

const STATE_LABEL_KEYS: Record<RunState, FactoryLocaleKey> = {
  queued: 'run.state.queued',
  running: 'run.state.running',
  awaiting_approval: 'run.state.awaiting_approval',
  awaiting_decision: 'run.state.awaiting_decision',
  blocked: 'run.state.blocked',
  completed: 'run.state.completed',
  failed: 'run.state.failed',
  cancelled: 'run.state.cancelled',
}

export function stateTone(state: RunState): StateTone {
  return STATE_TONES[state]
}

export function stateLabelKey(state: RunState): FactoryLocaleKey {
  return STATE_LABEL_KEYS[state]
}

/**
 * M1 offers Cancel for queued, running, and blocked runs. A blocked run never
 * auto-retries, so cancelling is its only way out; terminal and waiting states
 * do not offer the action.
 */
export function isCancellableRunState(state: RunState): boolean {
  return (
    state === 'queued' ||
    state === 'running' ||
    state === 'blocked' ||
    state === 'awaiting_approval'
  )
}

const STAGE_STATE_TONES: Record<StageViewState, StateTone> = {
  queued: 'queued',
  running: 'running',
  passed: 'done',
  failed: 'failed',
  blocked: 'blocked',
  cancelled: 'cancelled',
}

const STAGE_LABEL_KEYS: Record<StageViewState, FactoryLocaleKey> = {
  queued: 'run.stageState.queued',
  running: 'run.stageState.running',
  passed: 'run.stageState.passed',
  failed: 'run.stageState.failed',
  blocked: 'run.stageState.blocked',
  cancelled: 'run.stageState.cancelled',
}

export function stageStateTone(state: StageViewState): StateTone {
  return STAGE_STATE_TONES[state]
}

export function stageStateLabelKey(state: StageViewState): FactoryLocaleKey {
  return STAGE_LABEL_KEYS[state]
}

const ATTEMPT_STATE_TONES: Record<StageAttemptState, StateTone> = {
  queued: 'queued',
  running: 'running',
  passed: 'done',
  failed: 'failed',
  needs_revision: 'failed',
  blocked: 'blocked',
  cancelled: 'cancelled',
}

const ATTEMPT_LABEL_KEYS: Record<StageAttemptState, FactoryLocaleKey> = {
  queued: 'run.attemptState.queued',
  running: 'run.attemptState.running',
  passed: 'run.attemptState.passed',
  failed: 'run.attemptState.failed',
  needs_revision: 'run.attemptState.needs_revision',
  blocked: 'run.attemptState.blocked',
  cancelled: 'run.attemptState.cancelled',
}

export function attemptStateTone(state: StageAttemptState): StateTone {
  return ATTEMPT_STATE_TONES[state]
}

export function attemptStateLabelKey(state: StageAttemptState): FactoryLocaleKey {
  return ATTEMPT_LABEL_KEYS[state]
}

export type GateStatus = GateResult['status']

export type GateType = GateResult['type']

const GATE_STATUS_TONES: Record<GateStatus, StateTone> = {
  pass: 'done',
  fail: 'failed',
}

const GATE_STATUS_LABEL_KEYS: Record<GateStatus, FactoryLocaleKey> = {
  pass: 'run.gatePass',
  fail: 'run.gateFail',
}

export function gateStatusTone(status: GateStatus): StateTone {
  return GATE_STATUS_TONES[status]
}

export function gateStatusLabelKey(status: GateStatus): FactoryLocaleKey {
  return GATE_STATUS_LABEL_KEYS[status]
}

const GATE_TYPE_LABEL_KEYS: Record<GateType, FactoryLocaleKey> = {
  artifact: 'run.gateType.artifact',
  command: 'run.gateType.command',
}

export function gateTypeLabelKey(type: GateType): FactoryLocaleKey {
  return GATE_TYPE_LABEL_KEYS[type]
}

const FAILURE_LABEL_KEYS: Record<AttemptFailureCode, FactoryLocaleKey> = {
  'invalid-result': 'run.failure.invalidResult',
  'gate-failed': 'run.failure.gateFailed',
  'execution-failed': 'run.failure.executionFailed',
  'execution-timeout': 'run.failure.executionTimeout',
  'producer-failed': 'run.failure.producerFailed',
  'producer-needs-input': 'run.failure.producerNeedsInput',
  'producer-blocked': 'run.failure.producerBlocked',
  'needs-revision': 'run.failure.needsRevision',
  interrupted: 'run.failure.interrupted',
  cancelled: 'run.failure.cancelled',
}

export function failureLabelKey(code: AttemptFailureCode): FactoryLocaleKey {
  return FAILURE_LABEL_KEYS[code]
}

/**
 * Block reasons reuse the attempt-failure label when the code is shared, and
 * add labels for the block-only codes (limits, capability, root, state).
 */
const BLOCK_LABEL_KEYS: Record<RunBlockCode, FactoryLocaleKey> = {
  'invalid-result': FAILURE_LABEL_KEYS['invalid-result'],
  'gate-failed': FAILURE_LABEL_KEYS['gate-failed'],
  'execution-failed': FAILURE_LABEL_KEYS['execution-failed'],
  'execution-timeout': FAILURE_LABEL_KEYS['execution-timeout'],
  'producer-failed': FAILURE_LABEL_KEYS['producer-failed'],
  'producer-needs-input': FAILURE_LABEL_KEYS['producer-needs-input'],
  'producer-blocked': FAILURE_LABEL_KEYS['producer-blocked'],
  'needs-revision': FAILURE_LABEL_KEYS['needs-revision'],
  interrupted: FAILURE_LABEL_KEYS.interrupted,
  cancelled: FAILURE_LABEL_KEYS.cancelled,
  'attempt-limit': 'run.block.attemptLimit',
  'stage-time-limit': 'run.block.stageTimeLimit',
  'capability-unavailable': 'run.block.capabilityUnavailable',
  'root-unavailable': 'run.block.rootUnavailable',
  'repair-limit': 'run.block.repairLimit',
  'invalid-state': 'run.block.invalidState',
  'plan-invalid': 'run.block.planInvalid',
  'plan-revision-limit': 'run.block.planRevisionLimit',
  'task-attempt-limit': 'run.block.taskAttemptLimit',
  'task-failed': 'run.block.taskFailed',
  'merge-failed': 'run.block.mergeFailed',
}

export function blockLabelKey(code: RunBlockCode): FactoryLocaleKey {
  return BLOCK_LABEL_KEYS[code]
}

const TASK_STATE_KEYS: Record<TaskState, FactoryLocaleKey> = {
  pending: 'run.taskState.pending',
  ready: 'run.taskState.ready',
  running: 'run.taskState.running',
  passed: 'run.taskState.passed',
  failed: 'run.taskState.failed',
  blocked: 'run.taskState.blocked',
  cancelled: 'run.taskState.cancelled',
}

export function taskStateLabelKey(state: TaskState): FactoryLocaleKey {
  return TASK_STATE_KEYS[state]
}

export function taskStateTone(state: TaskState): StateTone {
  switch (state) {
    case 'running':
    case 'ready':
      return 'running'

    case 'passed':
      return 'done'

    case 'failed':
      return 'failed'

    case 'blocked':
      return 'blocked'

    case 'cancelled':
      return 'cancelled'

    default:
      return 'queued'
  }
}

export type TaskMergeState = 'none' | 'pending' | 'merging' | 'merged'

const TASK_MERGE_LABEL_KEYS: Record<TaskMergeState, FactoryLocaleKey> = {
  none: 'run.plan.merge.none',
  pending: 'run.plan.merge.pending',
  merging: 'run.plan.merge.merging',
  merged: 'run.plan.merge.merged',
}

export function taskMergeLabelKey(state: TaskMergeState): FactoryLocaleKey {
  return TASK_MERGE_LABEL_KEYS[state]
}

/**
 * Label for the plan approval fact. An open request means a human decision is
 * pending; once a request-changes or rejection decision clears `requestId`, the
 * fact must not keep claiming that a decision is still awaited.
 */
export function planApprovalLabelKey(plan: PlanState): FactoryLocaleKey {
  if (plan.requestId !== null) return 'run.plan.pending'

  if (plan.approvedAt !== null) {
    return plan.approvalSource === 'auto' ? 'run.plan.approvedAuto' : 'run.plan.approved'
  }

  const last = plan.decisions.at(-1)

  if (last?.outcome === 'request_changes') return 'run.plan.changesRequested'

  if (last?.outcome === 'reject') return 'run.plan.rejected'

  return 'run.plan.notApproved'
}

export type PlanRoleViolation =
  | 'missingModel'
  | 'unsupportedModel'
  | 'missingPreset'
  | 'capabilityMismatch'

/** Why a task role blocks approval, or null when it is valid. */
export function planRoleViolation(
  role: PlanRoleProfile,
  selectedModel: string | undefined,
  support: PlanSupport | null | undefined,
  modelKeys: ReadonlySet<string>,
): PlanRoleViolation | null {
  if (selectedModel === undefined) return 'missingModel'

  if (!modelKeys.has(selectedModel)) return 'unsupportedModel'

  const preset = support?.presets.find(candidate => candidate.preset === role.preset)

  if (preset === undefined) return 'missingPreset'

  if (preset.capability !== role.capability) return 'capabilityMismatch'

  return null
}

export function planRoleViolationLabelKey(violation: PlanRoleViolation): FactoryLocaleKey {
  switch (violation) {
    case 'missingModel':
      return 'run.plan.roleReason.missingModel'
    case 'unsupportedModel':
      return 'run.plan.roleReason.unsupportedModel'
    case 'missingPreset':
      return 'run.plan.roleReason.missingPreset'
    case 'capabilityMismatch':
      return 'run.plan.roleReason.capabilityMismatch'
  }
}

/** Short display form of a content hash: the first 8 hex characters. */
export function shortDigest(sha256: string): string {
  return sha256.slice(0, 8)
}
