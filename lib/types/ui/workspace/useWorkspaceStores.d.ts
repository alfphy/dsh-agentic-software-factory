import type { WorkspaceStores, WorkspaceStoresSnapshot } from './workspaceStores.ts';
/** View-model binding: the stores connected to the linked workspace. */
export declare function useWorkspaceStores(stores: WorkspaceStores): WorkspaceStoresSnapshot;
