/**
 * A factory project is the factory's 1:1 link to one DSH workspace.
 *
 * The factory never stores a root path of its own: the DSH workspace registry
 * owns the title and path. Factory-owned defaults (workflow template, roles)
 * can be added here later; each Run records the resolved values it used.
 */
export interface FactoryProject {
    readonly workspaceId: string;
}
/** Build the factory link for a DSH workspace id. */
export declare function factoryProjectForWorkspace(workspaceId: string): FactoryProject;
