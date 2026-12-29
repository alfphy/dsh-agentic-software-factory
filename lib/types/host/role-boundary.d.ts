/**
 * Preset-scoped role-boundary plugin for the implementer and reviewer presets.
 *
 * `tools.restrict` at preset scope cannot name the preset's own tool plugins
 * (Phase 0 spike, section 1), so the restriction is applied at agent scope from
 * the serial `agent/created` event, before the child's first turn. Any failure
 * propagates and fails agent creation instead of running unrestricted.
 */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "dsh-agentic-software-factory-role-boundary";
export declare const inject: string[];
export interface RoleBoundaryConfig {
    /** Preset this boundary applies to. */
    readonly presetId: string;
    /** Tool names this role may keep; absent tools are skipped. */
    readonly allow: readonly string[];
}
export declare function apply(ctx: Context, config: RoleBoundaryConfig): void;
