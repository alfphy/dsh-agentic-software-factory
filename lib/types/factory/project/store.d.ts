import { type FactoryProject } from './model.ts';
import type { ProjectRepository } from './repository.ts';
/** Immutable view of the connected project. */
export interface ProjectStoreSnapshot {
    readonly project: FactoryProject | null;
}
/**
 * Observable owner of the connected factory project.
 *
 * Framework-free: the UI subscribes through a `useSyncExternalStore` binding
 * and the host can later replace the repository with its own storage.
 */
export interface ProjectStore {
    getSnapshot(): ProjectStoreSnapshot;
    subscribe(listener: () => void): () => void;
    connect(workspaceId: string): void;
    disconnect(): void;
}
export declare function createProjectStore(repository: ProjectRepository): ProjectStore;
