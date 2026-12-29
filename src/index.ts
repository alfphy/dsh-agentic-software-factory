/** Host half of the plugin bundle; the Client module owns the UI. */
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import { applyHostPlugin } from './host/plugin.ts'
import { registerHostRoutes } from './host/routes.ts'

export const name = 'dsh-agentic-software-factory'

/** Plugin configuration; the client id is public, never a secret. */
export const Config = z
  .object({
    githubClientId: z.string().optional(),
  })
  .default({})

/**
 * Every DSH service the factory host needs. Cordis activates `apply` only
 * while all of them are live; when one is absent the host service does not
 * start, so the browser's host requests fail visibly instead of falling back
 * to browser-local run execution. `agentDefaultModel` is required because the
 * agent adapter passes the host default route to root create and resume.
 */
export const inject = [
  'webServer',
  'workspaceRegistry',
  'agents',
  'subagents',
  'agentPresets',
  'attachments',
  'storageDomain',
  'credentials',
  'sessions',
  'subprocess',
  'agentDefaultModel',
  'llm',
]

export async function apply(
  ctx: Context,
  config: { readonly githubClientId?: string | undefined } = {},
): Promise<void> {
  await applyHostPlugin(ctx, {
    registerRoutes: registerHostRoutes,
    githubClientId: config.githubClientId ?? null,
  })
}
