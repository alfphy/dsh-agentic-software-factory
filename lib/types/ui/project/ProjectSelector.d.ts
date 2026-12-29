import type { FactoryProject } from '../../factory/project/index.ts';
import type { RenderFactorySlot, WorkspacesHook } from '../contracts.ts';
import type { FactoryTranslate } from '../locale.ts';
export interface ProjectSelectorProps {
    readonly useWorkspaces: WorkspacesHook;
    readonly renderFactorySlot: RenderFactorySlot;
    readonly project: FactoryProject | null;
    readonly t: FactoryTranslate;
    readonly onConnect: (workspaceId: string) => void;
}
/**
 * The project dropdown.
 *
 * The trigger is ours; the menu is DSH's own `workspace.picker` Factory, so
 * the list, "Add workspace…", directory flow, portal and dismissal stay in
 * sync with the rest of the UI. Picking a workspace only changes the factory's
 * project link; it does not open a session or move the host's navigation.
 */
export declare function ProjectSelector(props: ProjectSelectorProps): import("react").DetailedReactHTMLElement<{
    className: string;
}, HTMLElement>;
