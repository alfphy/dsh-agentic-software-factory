/** Workspace resolution port backed by the DSH workspace registry. */
import type { Context } from '@deepseek-ai/cordis'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace'

export interface WorkspacesPort {
  resolve(workspaceId: string): Promise<{ path: string } | null>
}

export interface WorkspaceRegistryPort extends WorkspacesPort {
  register(path: string, title?: string): Promise<{ readonly workspaceId: string; readonly title: string }>
  list(): Promise<readonly { readonly path: string }[]>
}

function mainDirectory(ctx: Context, workspaceId: string): string | null {
  try {
    // SAFETY: workspace ids come from the owner route or the registry itself;
    // DSH's WorkspaceId brand is type-only.
    const workspace = ctx.workspaceRegistry.get(workspaceId as WorkspaceId)

    if (workspace === undefined) return null

    return ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)
  } catch {
    return null
  }
}

export function createWorkspacesAdapter(ctx: Context): WorkspaceRegistryPort {
  return {
    async resolve(workspaceId: string): Promise<{ path: string } | null> {
      // SAFETY: workspace ids come from the owner-only route path or the
      // engine's run record; DSH's WorkspaceId brand is type-only.
      const path = mainDirectory(ctx, workspaceId)

      return path === null ? null : { path }
    },

    async register(path, title) {
      const workspace = await ctx.workspaceRegistry.create(path, title)

      return { workspaceId: workspace.id, title: workspace.title }
    },

    async list() {
      const entries: { path: string }[] = []

      for (const workspace of ctx.workspaceRegistry.list()) {
        const path = mainDirectory(ctx, workspace.id)

        if (path !== null) entries.push({ path })
      }

      return entries
    },
  }
}
