import { useSyncExternalStore } from 'react'
import type { FactoryProject, ProjectStore } from '../../factory/project/index.ts'

/** View-model binding: the connected factory project, or null. */
export function useProject(store: ProjectStore): FactoryProject | null {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)

  return snapshot.project
}
