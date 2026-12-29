/**
 * Host lifecycle for the Software Factory run pipeline (plan section 6).
 *
 * `src/index.ts` is the DSH plugin entry; this module owns what `apply` does:
 * register the planner and captain presets, open the `software_factory`
 * storage domain, build the `.factory` workspace exporter (reading the plugin
 * version from the package export) and the DSH-backed engine ports, start
 * recovery and the export backfill, and register the owner-only host routes.
 * Every acquired resource is released through one `ctx.effect` disposer in
 * reverse acquisition order, so an unload stops new requests, disposes the
 * engine (timers, activations, root handles), stops scheduling exports,
 * closes the domain, and only then removes the presets. The same ordered
 * teardown runs when activation fails part way through, so a failed
 * registration never leaves a half-mounted service behind.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { FactoryService } from '../factory/app/index.ts';
import type { ExecutionEngine } from '../factory/execution/index.ts';
import type { HostRouteRegistrar } from './routes.ts';
/** Preset id stage children are started with (`agentPreset`). */
export declare const PLANNER_PRESET_ID = "software-factory-planner";
/** Preset id the run's main (Captain/Lead) session is composed under. */
export declare const CAPTAIN_PRESET_ID = "software-factory-captain";
/** Role-boundary plugin installed in the implementer and reviewer presets. */
export declare const ROLE_BOUNDARY_PLUGIN = "dsh-agentic-software-factory/role-boundary";
/** DSH tool packages mounted inside the write/read role presets (Phase 0). */
export declare const TOOL_FS_PLUGIN = "@deepseek-ai/dsh-tool-fs";
export declare const TOOL_FS_SEARCH_PLUGIN = "@deepseek-ai/dsh-tool-fs-search";
export declare const TOOL_BASH_PLUGIN = "@deepseek-ai/dsh-tool-bash";
/** Tools the implementer child may keep (write + shell; no delegation/web). */
export declare const IMPLEMENTER_TOOL_ALLOW: readonly ["bash", "read", "write", "edit", "apply_patch", "glob", "grep", "read_image"];
/** Tools the reviewer child may keep (read/search only; no mutation/shell). */
export declare const REVIEWER_TOOL_ALLOW: readonly ["read", "glob", "grep", "read_image"];
/**
 * The preset's only plugin, mounted by the installed package export name. It
 * must never be a file URL: the preset registry resolves plugin specifiers
 * against the host's installed package set (the S1b probe used a file URL;
 * T2.8/T4.3 verify the installed export resolves).
 */
export declare const PLANNER_ROLE_PLUGIN = "dsh-agentic-software-factory/planner-role";
/** Label of the single effect that owns host-service teardown. */
export declare const HOST_SERVICE_LABEL = "dsh-agentic-software-factory: host service";
export interface HostPluginDeps {
    /**
     * Register the host routes for `service`; the returned disposer
     * unregisters them. `src/host/routes.ts` owns the route implementation.
     */
    readonly registerRoutes: HostRouteRegistrar;
    /** OAuth App client id override for GitHub device flow; absent disables it. */
    readonly githubClientId?: string | null;
}
/** Testable handle returned by {@link applyHostPlugin}; `apply` ignores it. */
export interface HostServiceHandle {
    readonly engine: ExecutionEngine;
    readonly service: FactoryService;
    /**
     * Resolve when no engine mutation, scheduled engine timer, startup export
     * backfill, or in-flight `.factory` export remains.
     */
    whenIdle(): Promise<void>;
}
/**
 * Apply the host half of the plugin. Preset registration happens first and is
 * fatal; a failed preset registration, domain open, or route registration
 * rejects `apply`, so Cordis does not activate the plugin and the browser's
 * host requests fail instead of falling back to browser-local execution.
 */
export declare function applyHostPlugin(ctx: Context, deps: HostPluginDeps): Promise<HostServiceHandle>;
