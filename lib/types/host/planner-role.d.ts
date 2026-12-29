/**
 * Preset-scoped plugin for the `software-factory-planner` preset.
 *
 * The preset registry loads this module as the preset's only plugin. Its
 * context is the preset's scope, which is what makes `tools.restrict` legal:
 * the empty allow-list removes every host-inherited tool from Agents composed
 * with the preset, leaving no file, shell, network, or delegation tools. The
 * stage returns its result as JSON in its final assistant message.
 */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "dsh-agentic-software-factory-planner-role";
export declare const inject: string[];
export declare function apply(ctx: Context): void;
