import type { FactoryProject } from '../../factory/project/index.ts'
import type { WorkspacesHook, WorkspaceView } from '../contracts.ts'

/** The connected workspace as the UI can currently see it. */
export interface WorkspaceLinkState {
  readonly selected: WorkspaceView | null
  readonly loading: boolean
  readonly missing: boolean
  /** The linked workspace's session membership, or empty without a linked workspace. */
  readonly sessionIds: readonly string[]
  /** The registry-global archived session set from the workspace snapshot. */
  readonly archivedSessionIds: readonly string[]
}

/**
 * View-model binding between the factory's project link and DSH's workspace
 * snapshot. The link stores only an id; title and path are resolved live here.
 */
export function useWorkspaceLink(
  useWorkspaces: WorkspacesHook,
  project: FactoryProject | null,
): WorkspaceLinkState {
  const snapshot = useWorkspaces(state => state)
  const workspaceId = project?.workspaceId ?? null

  const selected =
    workspaceId === null
      ? null
      : snapshot.items.find(item => item.workspaceId === workspaceId) ?? null

  const loading = workspaceId !== null && snapshot.phase !== 'ready'
  const missing = workspaceId !== null && snapshot.phase === 'ready' && selected === null

  return {
    selected,
    loading,
    missing,
    sessionIds: selected?.sessionIds ?? [],
    archivedSessionIds: snapshot.archivedSessionIds,
  }
}
