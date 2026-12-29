import type { TemplateId } from '../../factory/workflow/contracts.ts';
import type { PlanSupport } from '../../factory/workflow/plan.ts';
import type { GitHubAvailability } from '../../factory/execution/ports.ts';
import type { WorkItem } from '../../factory/work-item/index.ts';
import type { FactoryTranslate } from '../locale.ts';
import { type RunStartFailure } from './runStart.ts';
import { type SessionDialogInput } from './sessionCatalog.ts';
/** Approval choices the dialog exposes; M1 starts only automatic approval. */
export type RunApprovalMode = 'auto' | 'human';
/** Session choices the dialog exposes; M1 starts only a new session. */
export type RunSessionChoice = {
    readonly mode: 'new';
} | {
    readonly mode: 'existing';
    readonly sessionId: string;
};
/** The execution choices collected by the New run dialog for one run. */
export interface RunSetup {
    readonly prompt: string;
    readonly templateId: TemplateId;
    readonly approvalMode: RunApprovalMode;
    readonly session: RunSessionChoice;
    readonly roleModels: Readonly<Record<string, string>>;
    readonly delivery: {
        readonly mode: 'local' | 'github-pr';
        readonly draft?: boolean;
        readonly baseBranch?: string;
    };
}
/** Outcome of FactoryShell's Start-time recheck and host start call. */
export type RunStartOutcome = {
    readonly ok: true;
} | {
    readonly ok: false;
    readonly failure: RunStartFailure;
};
export interface NewRunModalProps {
    readonly workItem: WorkItem;
    readonly t: FactoryTranslate;
    readonly onClose: () => void;
    /** Live linked-workspace session state: options and validation. */
    readonly sessionCatalog: SessionDialogInput;
    /** Host model/preset catalog loader for Roles & models. */
    readonly loadAgentSupport?: (() => Promise<PlanSupport>) | undefined;
    /** Host GitHub availability loader for the delivery selector. */
    readonly loadGitHub?: (() => Promise<GitHubAvailability>) | undefined;
    /** Resolves true when the host accepted the run and the dialog may close. */
    readonly onStart: (setup: RunSetup) => RunStartOutcome | Promise<RunStartOutcome>;
}
/**
 * New run dialog, opened from a work item's Run action.
 *
 * The prompt pre-fills from the work item description. The template choices
 * are the startable workflow catalog (Light is the default; Full is
 * available; legacy Plan/Light v3/Full v3 runs are not offered), approval is
 * Auto or Human (Auto is the default; Human waits at the plan gate), and the session
 * choice starts as a new session for this run (not remembered across openings).
 * `checkStartSupport` decides whether the current combination can start: an
 * unsupported choice shows its reason inline and disables Start, and the host
 * still rechecks it. Closing the dialog never touches the work item or any
 * DSH session.
 */
export declare function NewRunModal(props: NewRunModalProps): import("react").DetailedReactHTMLElement<{
    className: string;
    onClick: (event: import("react").MouseEvent<HTMLElement, MouseEvent>) => void;
}, HTMLElement>;
