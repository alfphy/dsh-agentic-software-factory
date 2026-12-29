import type { RunSummaryView } from '../../factory/execution/projection.ts';
import type { WorkItem } from '../../factory/work-item/index.ts';
import type { FactoryTranslate } from '../locale.ts';
export interface WorkItemsViewProps {
    readonly workItems: readonly WorkItem[];
    /** Host run summaries for the linked workspace, newest first. */
    readonly runs: readonly RunSummaryView[];
    readonly hostLoading: boolean;
    readonly hostLoaded: boolean;
    readonly hostUnavailable: boolean;
    readonly selectedWorkItemId: string | null;
    readonly onSelectWorkItem: (workItemId: string) => void;
    readonly onRunWorkItem: (workItemId: string) => void;
    readonly t: FactoryTranslate;
}
/**
 * The Work Items view: the work-item list on the left and the selected work
 * item on the right. The detail shows only its title, description, and the Run
 * action; execution configuration lives in the New run dialog.
 */
export declare function WorkItemsView(props: WorkItemsViewProps): import("react").DetailedReactHTMLElement<{
    className: string;
}, HTMLElement>;
