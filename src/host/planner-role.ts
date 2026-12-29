/**
 * Preset-scoped plugin for the `software-factory-planner` preset.
 *
 * The preset registry loads this module as the preset's only plugin. Its
 * context is the preset's scope, which is what makes `tools.restrict` legal:
 * the empty allow-list removes every host-inherited tool from Agents composed
 * with the preset, leaving no file, shell, network, or delegation tools. The
 * stage returns its result as JSON in its final assistant message.
 */
import type { Context } from '@deepseek-ai/cordis'
// Type-only: pulls the Context merge that declares `ctx.tools`.
import type {} from '@deepseek-ai/dsh-tools'

export const name = 'dsh-agentic-software-factory-planner-role'

export const inject = ['tools']

export function apply(ctx: Context): void {
  const dispose = ctx.tools.restrict({ allow: [] })
  ctx.effect(() => dispose, 'dsh-agentic-software-factory/planner-role')
}
