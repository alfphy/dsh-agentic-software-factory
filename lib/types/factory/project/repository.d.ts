import type { FactoryProject } from './model.ts';
/**
 * Persistence port for the factory project link.
 *
 * The browser implementation lives in `src/ui/project/`; the host can later
 * provide its own implementation without changing the store or the UI.
 */
export interface ProjectRepository {
    load(): FactoryProject | null;
    save(project: FactoryProject | null): void;
}
