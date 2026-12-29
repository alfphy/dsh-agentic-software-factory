import { type ProjectRepository } from '../../factory/project/index.ts';
export declare const FACTORY_PROJECT_STORAGE_KEY = "dsh-agentic-software-factory.project";
/**
 * Browser-local adapter for the project link.
 *
 * Only the workspace id is stored; title and path always come from DSH's
 * workspace snapshot. This adapter is deliberately behind the
 * `ProjectRepository` port so the host can own the link later.
 */
export declare function createBrowserProjectRepository(storageKey?: string): ProjectRepository;
