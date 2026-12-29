import type { FactoryProject } from '../../factory/project/index.ts';
import type { WorkspacesHook, WorkspaceView } from '../contracts.ts';
/** The connected workspace as the UI can currently see it. */
export interface WorkspaceLinkState {
    readonly selected: WorkspaceView | null;
    readonly loading: boolean;
    readonly missing: boolean;
    /** The linked workspace's session membership, or empty without a linked workspace. */
    readonly sessionIds: readonly string[];
    /** The registry-global archived session set from the workspace snapshot. */
    readonly archivedSessionIds: readonly string[];
}
/**
 * View-model binding between the factory's project link and DSH's workspace
 * snapshot. The link stores only an id; title and path are resolved live here.
 */
export declare function useWorkspaceLink(useWorkspaces: WorkspacesHook, project: FactoryProject | null): WorkspaceLinkState;
