import type { RunDetailView, RunSummaryView } from '../../factory/execution/projection.ts';
import type { WorkItem } from '../../factory/work-item/index.ts';
import type { FactoryTranslate } from '../locale.ts';
import type { PlanDecisionInput, PlanModelsInput } from './hostRunClient.ts';
import { type SessionCatalogInput } from './sessionCatalog.ts';
/**
 * The Runs view over host-owned runs (plan sections 4.8 and 7).
 *
 * The browser renders only what the host read model reports: the list, the
 * selected run's detail, its root session, stage steps, attempt history with
 * failures and gate outcomes, and accepted artifacts. A failed refresh keeps
 * the last known good view; no absent response turns a run into a failure or a
 * completion. Browser-local v1 runs are never listed; the notice only says
 * they are preserved.
 */
export interface RunsViewProps {
    readonly workItems: readonly WorkItem[];
    readonly runs: readonly RunSummaryView[];
    readonly selectedRunId: string | null;
    readonly detail: RunDetailView | null;
    readonly loading: boolean;
    /** True once a host list response for this workspace has been applied. */
    readonly loaded: boolean;
    readonly detailLoading: boolean;
    readonly unavailable: boolean;
    readonly retrying: boolean;
    readonly legacyRunCount: number;
    /** Live session state for resolving the selected run's root session. */
    readonly sessionCatalog: SessionCatalogInput;
    readonly onSelectRun: (runId: string) => void;
    readonly onCancelRun: (runId: string) => Promise<void>;
    /** Retry push/PR delivery for a completed GitHub-delivery run. */
    readonly onRetryDelivery: (runId: string) => Promise<void>;
    /** Record one human plan decision (approve / request changes / reject). */
    readonly onDecidePlan: (runId: string, input: Omit<PlanDecisionInput, 'expectedRevision'>) => Promise<void>;
    /** Update the pending plan's role→model mapping before approval. */
    readonly onSetPlanRoleModels: (runId: string, input: Omit<PlanModelsInput, 'expectedRevision'>) => Promise<void>;
    /** Click-only DSH navigation for the root session; never automatic. */
    readonly onOpenSession: (sessionId: string) => void;
    readonly onRetry: () => void;
    readonly t: FactoryTranslate;
}
export declare function RunsView(props: RunsViewProps): import("react").DetailedReactHTMLElement<{
    className: string;
}, HTMLElement>;
