/** Workspace resolution port backed by the DSH workspace registry. */
import type { Context } from '@deepseek-ai/cordis';
export interface WorkspacesPort {
    resolve(workspaceId: string): Promise<{
        path: string;
    } | null>;
}
export interface WorkspaceRegistryPort extends WorkspacesPort {
    register(path: string, title?: string): Promise<{
        readonly workspaceId: string;
        readonly title: string;
    }>;
    list(): Promise<readonly {
        readonly path: string;
    }[]>;
}
export declare function createWorkspacesAdapter(ctx: Context): WorkspaceRegistryPort;
