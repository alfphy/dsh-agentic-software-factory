import type { StartUnsupportedCode } from '../../factory/workflow/contracts.ts'
import type { FactoryLocaleKey } from '../locale.ts'
import { HostRunClientError } from './hostRunClient.ts'

/**
 * Pure start-outcome vocabulary for the New run dialog.
 *
 * The dialog only submits combinations that `checkStartSupport` accepts; the
 * host still rechecks and refuses with typed errors. Those errors are folded
 * into the reasons the dialog can show: stale, conflict, precondition,
 * unavailable, or generic.
 */
export type RunStartFailure = 'stale' | 'conflict' | 'precondition' | 'unavailable' | 'generic'

/** Light/Full preflight refusals that a workspace/config edit must resolve. */
const PRECONDITION_CODES: ReadonlySet<string> = new Set([
  'capability-unavailable',
  'workspace-not-git',
  'workspace-dirty',
  'verification-config-missing',
  'verification-config-invalid',
  'worktree-unavailable',
  'github-preflight',
  'github-unavailable',
])

export function startFailureOf(cause: unknown): RunStartFailure {
  if (!(cause instanceof HostRunClientError)) return 'unavailable'

  if (cause.code === 'stale-revision') return 'stale'

  if (cause.code === 'active-run-conflict') return 'conflict'

  if (cause.code === 'invalid-input' || cause.code === 'invalid-json') return 'generic'

  if (PRECONDITION_CODES.has(cause.code)) return 'precondition'

  return 'unavailable'
}

const SUPPORT_REASON_KEYS: Record<StartUnsupportedCode, FactoryLocaleKey> = {
  'unsupported-template': 'run.unsupportedTemplate',
  'unsupported-approval': 'run.unsupportedApproval',
  'unsupported-session': 'run.unsupportedSession',
}

/** Locale key for the inline reason behind an unsupported start combination. */
export function startSupportReasonKey(code: StartUnsupportedCode): FactoryLocaleKey {
  return SUPPORT_REASON_KEYS[code]
}
