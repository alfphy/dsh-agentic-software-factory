import type { Run } from './model.ts';
/**
 * Persistence port for a workspace's runs.
 *
 * Runs carry their own stage snapshot, so loading a run does not depend on the
 * current template definitions.
 */
export interface RunRepository {
    load(): readonly Run[];
    save(runs: readonly Run[]): void;
}
