import { type WorkItemDraft } from '../../factory/work-item/index.ts';
import type { FactoryTranslate } from '../locale.ts';
export interface NewWorkItemModalProps {
    readonly t: FactoryTranslate;
    readonly onClose: () => void;
    /** Returns false when the store rejected the draft. */
    readonly onCreate: (draft: WorkItemDraft) => boolean;
}
/**
 * Modal form for a new work item. Only title and description are collected;
 * the prompt template is an authoring aid that writes text into Description
 * and is never stored. Run setup is chosen later, in the New run dialog.
 */
export declare function NewWorkItemModal(props: NewWorkItemModalProps): import("react").DetailedReactHTMLElement<{
    className: string;
    onClick: (event: import("react").MouseEvent<HTMLElement, MouseEvent>) => void;
}, HTMLElement>;
