import {
  factoryProjectForWorkspace,
  type FactoryProject,
  type ProjectRepository,
} from '../../factory/project/index.ts'
import { browserLocalStorage } from '../shared/browserStorage.ts'

export const FACTORY_PROJECT_STORAGE_KEY = 'dsh-agentic-software-factory.project'

/**
 * Browser-local adapter for the project link.
 *
 * Only the workspace id is stored; title and path always come from DSH's
 * workspace snapshot. This adapter is deliberately behind the
 * `ProjectRepository` port so the host can own the link later.
 */
export function createBrowserProjectRepository(
  storageKey: string = FACTORY_PROJECT_STORAGE_KEY,
): ProjectRepository {
  return {
    load() {
      try {
        const raw = browserLocalStorage()?.getItem(storageKey) ?? ''
        const workspaceId = raw.trim()

        return workspaceId.length > 0 ? factoryProjectForWorkspace(workspaceId) : null
      } catch {
        return null
      }
    },
    save(project: FactoryProject | null) {
      try {
        const storage = browserLocalStorage()

        if (storage === null) return

        if (project === null) {
          storage.removeItem(storageKey)
        } else {
          storage.setItem(storageKey, project.workspaceId)
        }
      } catch {
        // A storage denial must not break the working connection.
      }
    },
  }
}
