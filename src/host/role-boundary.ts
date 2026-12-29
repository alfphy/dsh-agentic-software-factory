/**
 * Preset-scoped role-boundary plugin for the implementer and reviewer presets.
 *
 * `tools.restrict` at preset scope cannot name the preset's own tool plugins
 * (Phase 0 spike, section 1), so the restriction is applied at agent scope from
 * the serial `agent/created` event, before the child's first turn. Any failure
 * propagates and fails agent creation instead of running unrestricted.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-tools'

export const name = 'dsh-agentic-software-factory-role-boundary'

export const inject = ['tools', 'agentPresets']

export interface RoleBoundaryConfig {
  /** Preset this boundary applies to. */
  readonly presetId: string
  /** Tool names this role may keep; absent tools are skipped. */
  readonly allow: readonly string[]
}

export function apply(ctx: Context, config: RoleBoundaryConfig): void {
  ctx.on('agent/created', ({ agent }) => {
    if (ctx.agentPresets.composedPreset(agent.ctx) !== config.presetId) return

    // SAFETY: the spike proved ctx.tools.get(name, agent) returns the tool
    // definition visible in this agent's scope, or undefined when absent.
    const present = config.allow.filter(toolName => ctx.tools.get(toolName, agent) !== undefined)

    agent.ctx.tools.restrict({ allow: present })
  })
}
