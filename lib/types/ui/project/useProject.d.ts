import type { FactoryProject, ProjectStore } from '../../factory/project/index.ts';
/** View-model binding: the connected factory project, or null. */
export declare function useProject(store: ProjectStore): FactoryProject | null;
