import type { StartUnsupportedCode } from '../../factory/workflow/contracts.ts';
import type { FactoryLocaleKey } from '../locale.ts';
/**
 * Pure start-outcome vocabulary for the New run dialog.
 *
 * The dialog only submits combinations that `checkStartSupport` accepts; the
 * host still rechecks and refuses with typed errors. Those errors are folded
 * into the reasons the dialog can show: stale, conflict, precondition,
 * unavailable, or generic.
 */
export type RunStartFailure = 'stale' | 'conflict' | 'precondition' | 'unavailable' | 'generic';
export declare function startFailureOf(cause: unknown): RunStartFailure;
/** Locale key for the inline reason behind an unsupported start combination. */
export declare function startSupportReasonKey(code: StartUnsupportedCode): FactoryLocaleKey;
