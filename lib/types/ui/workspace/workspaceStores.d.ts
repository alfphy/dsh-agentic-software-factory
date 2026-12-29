import type { ProjectStore } from '../../factory/project/index.ts';
import { type WorkItemRepository, type WorkItemStore } from '../../factory/work-item/index.ts';
import type { HostRunClient } from '../run/hostRunClient.ts';
/** Repository/client factories the client composes for one workspace. */
export interface WorkspaceStoreFactories {
    readonly workItems: (workspaceId: string) => WorkItemRepository;
    /** Host run client for the linked workspace; the browser never stores runs. */
    readonly hostRunClient: () => HostRunClient;
}
/**
 * The work-item store and host run client connected to the currently linked
 * workspace. Runs are host-owned; the page no longer composes a browser-local
 * v1 run store.
 */
export interface WorkspaceStoresSnapshot {
    readonly workspaceId: string | null;
    readonly workItemStore: WorkItemStore | null;
    readonly hostRunClient: HostRunClient | null;
}
/**
 * Keeps the workspace-scoped pieces in step with the factory project link.
 *
 * A new workspace gets a fresh Work Item store over its own repository and the
 * configured host run client; disconnecting drops both. The UI subscribes
 * through `useSyncExternalStore`.
 */
export interface WorkspaceStores {
    getSnapshot(): WorkspaceStoresSnapshot;
    subscribe(listener: () => void): () => void;
    dispose(): void;
}
export declare function createWorkspaceStores(projectStore: ProjectStore, factories: WorkspaceStoreFactories): WorkspaceStores;
