/**
 * DSH-backed agent port for the execution engine.
 *
 * Run roots are real DSH Agents owned through `ctx.agents`; stage children are
 * caller-delivery `spawn` activations under a live root. The root is the run's
 * Captain session: it is composed under the Captain preset and receives the
 * engine's coordination messages. All DSH packages are imported type-only so
 * the host bundle stays self-contained.
 */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { AgentHandle, ModelSelection } from '@deepseek-ai/dsh-agent'
import type { AgentOptions } from '@deepseek-ai/dsh-agent'
import type { StructuredRecord } from '../factory/artifacts/index.ts'
// Type-only: pulls the Context merge that declares `ctx.agentDefaultModel`.
import type {} from '@deepseek-ai/dsh-agent-default-model'
// Type-only: pulls the Context merge that declares `ctx.agentPresets`.
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type { ContentBlock, MessageId, UserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
// Type-only: pulls the Context merge that declares `ctx.subagents`.
import type {} from '@deepseek-ai/dsh-subagent'
// Type-only: pulls the Context merge that declares `ctx.llm`.
import type {} from '@deepseek-ai/dsh-llm'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import {
  IMPLEMENTER_PRESET_ID,
  REVIEWER_PRESET_ID,
} from '../factory/workflow/templates.ts'
import { modelKey, parseModelKey } from '../factory/workflow/plan.ts'
import type { PlanSupport } from '../factory/workflow/plan.ts'
// Local optional-service descriptors for permissionPresets/sandboxPolicy.
import type {} from './host-services.ts'

const SPAWN_PROVIDER = 'spawn'

const ROLE_MAX_DEPTH = 1

/**
 * How long a released root waits for its Captain turn to settle. The engine
 * releases retained roots concurrently, so unload is bounded by this window.
 */
const CAPTAIN_RELEASE_WAIT_MS = 5_000

/** Capabilities the stage child needs from the spawn provider. */
const REQUIRED_CAPABILITIES = ['agentPreset', 'depthLimit'] as const

/** Additional capability needed when an attempt pins a provider/model route. */
const MODEL_CAPABILITY = 'agentOptions'

export interface AgentAdapterOptions {
  /**
   * Preset the run's main session is composed under. The run root is the
   * Captain session; when this is omitted no preset is selected (tests and
   * callers that only exercise the stage path).
   */
  readonly captainPresetId?: string
}

export interface RootInput {
  readonly sessionId: string
  readonly workspaceId: string
  readonly cwd: string
}

export interface StageStartInput {
  readonly rootSessionId: string
  readonly attemptId: string
  readonly stageId: string
  readonly cwd: string
  readonly rolePreset: string
  /** Selected `provider/model` route for this attempt; absent follows the host default. */
  readonly model?: string | undefined
  readonly prompt: string
  /**
   * Engine-built result schema. It is carried on the port for result-building
   * fakes; DSH 0.4 no longer accepts it as a subagent start option, and the
   * engine revalidates the child's final-output result itself.
   */
  readonly outputSchema: unknown
  /** When true, the final assistant text is returned as the task summary. */
  readonly summaryText?: boolean | undefined
  readonly signal: AbortSignal
}

/** The engine-facing result envelope; nothing is read from a transcript. */
export interface StageResult {
  stopReason: string
  structured?: unknown
  diagnostic?: string
  /** Final assistant text, used as the task-attempt summary. */
  text?: string | undefined
  /** Summed token accounting of this child's model steps. */
  usage?: {
    readonly inputTokens: number
    readonly outputTokens: number
    readonly totalTokens: number | null
  } | null | undefined
}

export interface StageActivation {
  readonly childSessionId: string
  readonly result: Promise<StageResult>
  dispose(): Promise<void>
}

export type CapabilityCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string }

/** Join only visible text blocks from the child's final assistant output. */
function finalText(output: readonly ContentBlock[] | undefined): string | null {
  if (!Array.isArray(output)) return null

  const parts: string[] = []

  for (const block of output) {
    if (block.type === 'text') parts.push(block.text)
  }

  const text = parts.join('').trim()

  return text.length === 0 ? null : text
}

/**
 * Read the engine result from a child's final assistant output.
 *
 * DSH 0.4 removed the structured-output tool and `SubagentResult.structured`;
 * a child returns its result as its final assistant output. The engine keeps
 * the same strict draft validation, so only a complete JSON object in the
 * final message is a candidate result. A single surrounding `json`/plain code
 * fence is tolerated (models commonly add one); prose around the object, a
 * partial object, or any other non-JSON text yields no structured result and
 * becomes an invalid-result attempt.
 */
export function extractStructuredOutput(
  output: readonly ContentBlock[] | undefined,
): StructuredRecord | undefined {
  let text = finalText(output)

  if (text === null) return undefined

  if (text.startsWith('```')) {
    const fenced = /^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/.exec(text)

    if (fenced === null) return undefined

    text = (fenced[1] ?? '').trim()
  }

  try {
    const parsed: unknown = JSON.parse(text)

    if (Object.prototype.toString.call(parsed) !== '[object Object]') return undefined

    // SAFETY: JSON.parse yields JSON values only; the plain-object check above
    // narrows the value to a structured record whose fields validateResultDraft
    // revalidates before any transition.
    return parsed as StructuredRecord
  } catch {
    return undefined
  }
}

/**
 * The engine's `agent` port (plan section 5). `createRoot` rejects on failure so
 * the engine blocks the run with `root-unavailable`; `resumeRoot` reports the
 * same condition as `'unavailable'` after checking the archive set first.
 */
export interface AgentPort {
  createRoot(input: RootInput): Promise<void>
  resumeRoot(sessionId: string): Promise<'resumed' | 'unavailable'>
  releaseRoot(sessionId: string): Promise<void>
  startStage(input: StageStartInput): Promise<StageActivation>
  /**
   * Subscribe to observable progress for one stage child. Returns an
   * unsubscribe function. Absent ports keep wall-clock deadlines.
   */
  watchActivity?(childSessionId: string, listener: () => void): () => void
  wakeCaptain(input: { readonly rootSessionId: string; readonly message: string }): void
  checkCapabilities(): CapabilityCheck
  checkWriteCapabilities?(): CapabilityCheck
  /** Capability to pin a provider/model route; required by v4 task attempts. */
  checkModelCapabilities?(): CapabilityCheck
  listPlanSupport(): Promise<PlanSupport>
}

/**
 * Build the DSH-backed agent port from the host context. The adapter owns live
 * root handles in memory (keyed by root session id); it never hard-codes a
 * provider or model and never passes per-run model overrides.
 */
export function createAgentAdapter(ctx: Context, options: AgentAdapterOptions = {}): AgentPort {
  const roots = new Map<string, AgentHandle>()

  /** Give a root session the Captain preset while it has no turn yet. */
  async function ensureCaptainPreset(handle: AgentHandle): Promise<void> {
    if (options.captainPresetId === undefined) return

    if (ctx.agentPresets.presetForSession(handle.agent.session) === options.captainPresetId) return

    await ctx.agentPresets.select(handle.agent, options.captainPresetId)
  }

  /**
   * Re-mount the Captain preset on a resumed root. A resume opens a fresh
   * Agent scope, so a recorded preset is not composed automatically; mounting
   * it again preserves the no-tools boundary without recording a new choice.
   */
  async function restoreCaptainPreset(handle: AgentHandle): Promise<void> {
    if (options.captainPresetId === undefined) return

    const recorded = ctx.agentPresets.presetForSession(handle.agent.session)

    if (recorded !== null && recorded !== options.captainPresetId) {
      throw new Error(
        `Run root session "${handle.agent.id}" is composed under "${recorded}", not the Captain preset.`,
      )
    }

    await ctx.agentPresets.recompose(handle.agent.ctx, options.captainPresetId)
  }

  /** Wait a bounded time for the Captain's queued turn to finish before teardown. */
  async function settleCaptain(handle: AgentHandle): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined

    try {
      await Promise.race([
        handle.agent.whenIdle().catch(() => undefined),
        new Promise<void>((resolve) => {
          const timeout = setTimeout(resolve, CAPTAIN_RELEASE_WAIT_MS)

          timeout.unref()
          timer = timeout
        }),
      ])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  function providerFailure(): string | null {
    const provider = ctx.subagents.getProvider(SPAWN_PROVIDER)

    if (provider === undefined) {
      return `Subagent provider "${SPAWN_PROVIDER}" is not available.`
    }

    const missing = REQUIRED_CAPABILITIES.filter(name => !provider.capabilities[name])

    if (missing.length > 0) {
      return `Subagent provider "${SPAWN_PROVIDER}" lacks required capabilities: ${missing.join(', ')}.`
    }

    return null
  }

  function writeCapabilityFailure(): string | null {
    const base = providerFailure()

    if (base !== null) return base

    // Optional services must be read with ctx.get: a direct property read of a
    // service outside `inject` throws in Cordis ("cannot get property ... without
    // inject"), which would turn a typed capability refusal into an internal 500.
    // Only write-capable v3 children need these; legacy Plan children do not.
    if (ctx.get('permissionPresets') === undefined || ctx.get('sandboxPolicy') === undefined) {
      return 'The host does not provide the permissionPresets and sandboxPolicy services needed for a write-capable stage child.'
    }

    return null
  }

  /**
   * Phase 0: delegation pins approval to "never"; the run root must explicitly
   * run under workspace-write so a stage child inherits a sandbox rooted at its
   * worktree cwd instead of the deployment default. Services may be absent on a
   * legacy-only host; then the recorded deployment default applies.
   */
  function applyWorkspaceWrite(handle: AgentHandle): void {
    const permissions = ctx.get('permissionPresets')

    if (permissions !== undefined) {
      permissions.set(handle.agent.session, 'workspace-write')
    }

    const policy = ctx.get('sandboxPolicy')?.resolve({ session: handle.agent.session })

    if (policy !== undefined && policy.mode !== 'workspace-write') {
      throw new Error(`The run root resolved sandbox mode "${policy.mode}", not "workspace-write".`)
    }
  }

  function rootHandle(sessionId: string): AgentHandle {
    const handle = roots.get(sessionId)

    if (handle === undefined) {
      throw new Error(`Run root "${sessionId}" is not available.`)
    }

    return handle
  }

  return {
    async createRoot(input: RootInput): Promise<void> {
      if (roots.has(input.sessionId)) {
        throw new Error(`Run root "${input.sessionId}" is already live.`)
      }

      // SAFETY: engine root ids are minted as non-empty identifier strings by
      // the ids port; DSH's SessionId brand is type-only with no runtime check.
      const sessionId = input.sessionId as SessionId
      const agentOptions: ModelSelection = ctx.agentDefaultModel.currentSelection()

      const handle = await ctx.agents.create({
        sessionId,
        meta: { cwd: input.cwd },
        agentOptions,
      })

      try {
        await ensureCaptainPreset(handle)
        applyWorkspaceWrite(handle)
      } catch (error) {
        await handle.dispose().catch(() => undefined)
        throw error
      }

      // DSH 0.4 makes workspace membership explicit; a new root must be
      // attached to the run's workspace so the Runs view can resolve and open
      // its session. The workspace was resolved before the run was created.
      // SAFETY: workspace ids come from the run record, which the engine
      // resolved through the owner-only route; the brand is type-only.
      const workspace = ctx.workspaceRegistry.get(input.workspaceId as WorkspaceId)

      if (workspace === undefined) {
        await handle.dispose().catch(() => undefined)
        throw new Error(`Workspace "${input.workspaceId}" is not available for the run root.`)
      }

      try {
        await workspace.attachSession(sessionId)
      } catch (error) {
        await handle.dispose().catch(() => undefined)
        throw error
      }

      roots.set(input.sessionId, handle)
    },

    async resumeRoot(sessionId: string): Promise<'resumed' | 'unavailable'> {
      // Raw resume succeeds even for an archived session, so gate on the
      // registry-global archive set before asking DSH to resume anything.
      if (ctx.workspaceRegistry.archivedSessionIds.some(id => id === sessionId)) {
        return 'unavailable'
      }

      if (roots.has(sessionId)) {
        return 'resumed'
      }

      try {
        // SAFETY: the persisted root id is a non-empty identifier string that
        // DSH persisted for this run; the SessionId brand has no runtime check.
        const persistedId = sessionId as SessionId
        const agentOptions: ModelSelection = ctx.agentDefaultModel.currentSelection()

        const handle = await ctx.agents.resume({
          resumeSessionId: persistedId,
          agentOptions,
        })

        try {
          await restoreCaptainPreset(handle)
          // A resume opens a fresh scope and DSH may have lost the process-local
          // mode; re-pin workspace-write before any stage child is resumed.
          applyWorkspaceWrite(handle)
        } catch {
          await handle.dispose().catch(() => undefined)

          return 'unavailable'
        }

        roots.set(sessionId, handle)

        return 'resumed'
      } catch {
        return 'unavailable'
      }
    },

    async releaseRoot(sessionId: string): Promise<void> {
      const handle = roots.get(sessionId)

      if (handle === undefined) {
        return
      }

      // Drop the handle before disposal so a failed teardown never leaves a
      // dead root registered as usable.
      roots.delete(sessionId)
      // The final Captain notice was enqueued before release; give that turn a
      // bounded chance to settle so the user can read the Captain's answer.
      await settleCaptain(handle)
      await handle.dispose()
    },

    wakeCaptain(input): void {
      const handle = rootHandle(input.rootSessionId)

      // SAFETY: MessageId is a branded string with no runtime validation; a
      // fresh UUID identifies this engine-originated user-role message.
      const message: UserMessage = {
        id: randomUUID() as MessageId,
        role: 'user',
        content: [{ type: 'text', text: input.message }],
        source: { kind: 'user' },
      }

      handle.agent.followup(message)
    },

    checkCapabilities(): CapabilityCheck {
      const message = providerFailure()

      return message === null ? { ok: true } : { ok: false, message }
    },

    async listPlanSupport(): Promise<PlanSupport> {
      const presets: { preset: string; capability: 'workspace' | 'readOnly' }[] = [
        { preset: IMPLEMENTER_PRESET_ID, capability: 'workspace' },
        { preset: REVIEWER_PRESET_ID, capability: 'readOnly' },
      ]

      // A preset whose activation failed is still listed, with a `broken`
      // reason. It must never be advertised as usable.
      const usable = new Set(
        (await ctx.agentPresets.list())
          .filter(entry => entry.broken === undefined)
          .map(entry => entry.id),
      )

      const availablePresets = presets.filter(entry => usable.has(entry.preset))

      const models: { provider: string; model: string; name?: string }[] = []

      const llm = ctx.get('llm')

      if (llm !== undefined) {
        for (const provider of llm.listProviders()) {
          try {
            const listed = await llm.listModels(provider.id)

            for (const model of listed) {
              models.push({ provider: model.provider, model: model.id, name: model.name })
            }
          } catch {
            // One failing provider catalog must not hide every other provider.
          }
        }
      }

      const selection = ctx.agentDefaultModel.currentSelection()

      return {
        presets: availablePresets,
        models,
        defaultModel: modelKey(selection.provider, selection.model),
      }
    },

    checkWriteCapabilities(): CapabilityCheck {
      const message = writeCapabilityFailure()

      return message === null ? { ok: true } : { ok: false, message }
    },

    checkModelCapabilities(): CapabilityCheck {
      const provider = ctx.subagents.getProvider(SPAWN_PROVIDER)

      if (provider === undefined) {
        return { ok: false, message: `Subagent provider "${SPAWN_PROVIDER}" is not available.` }
      }

      if (!provider.capabilities[MODEL_CAPABILITY]) {
        return {
          ok: false,
          message: `Subagent provider "${SPAWN_PROVIDER}" cannot pin a model route (missing ${MODEL_CAPABILITY}).`,
        }
      }

      return { ok: true }
    },

    async startStage(input: StageStartInput): Promise<StageActivation> {
      const failure = providerFailure()

      if (failure !== null) {
        throw new Error(failure)
      }

      const root = rootHandle(input.rootSessionId)

      let agentOptions: AgentOptions | undefined

      if (input.model !== undefined) {
        const parsed = parseModelKey(input.model)

        if (parsed === null) {
          throw new Error(`Selected model "${input.model}" is not a provider/model route.`)
        }

        const provider = ctx.subagents.getProvider(SPAWN_PROVIDER)

        if (provider !== undefined && !provider.capabilities[MODEL_CAPABILITY]) {
          throw new Error(`Subagent provider "${SPAWN_PROVIDER}" cannot pin a per-attempt model.`)
        }

        agentOptions = { provider: parsed.provider, model: parsed.model }
      }

      const prompt: ContentBlock[] = [{ type: 'text', text: input.prompt }]

      const activationRequest = {
        provider: SPAWN_PROVIDER,
        label: `factory-${input.stageId}`,
        delivery: 'caller' as const,
        parent: root.agent,
        agentPreset: input.rolePreset,
        maxDepth: ROLE_MAX_DEPTH,
        cwd: input.cwd,
        prompt,
        signal: input.signal,
      }

      const activation =
        agentOptions === undefined
          ? await ctx.subagents.startActivation(activationRequest)
          : await ctx.subagents.startActivation({ ...activationRequest, agentOptions })

      let usage: {
        inputTokens: number
        outputTokens: number
        totalTokens: number | null
      } | null = null

      let detached = false

      const listenUsage = (): (() => void) =>
        ctx.on('session/event', (session, event) => {
          if (session.id !== activation.childId) return

          if (event === undefined || event.type !== 'assistant/message') return

          const reported = event.data.usage

          if (reported === undefined) return

          const previous = usage
          const reportedTotal = reported.totalTokens

          const totalTokens =
            reportedTotal === undefined
              ? previous?.totalTokens ?? null
              : (previous?.totalTokens ?? 0) + reportedTotal

          usage = {
            inputTokens: (previous?.inputTokens ?? 0) + reported.inputTokens,
            outputTokens: (previous?.outputTokens ?? 0) + reported.outputTokens,
            totalTokens,
          }
        })

      const detachUsage = input.summaryText === true ? listenUsage() : () => undefined

      const detach = (): void => {
        if (detached) return

        detached = true
        detachUsage()
      }

      const result = activation.result.then(
        (settled) => {
          detach()

          const wrapped: StageResult = { stopReason: settled.stopReason }

          if (usage !== null) wrapped.usage = usage

          if (settled.stopReason === 'completed') {
            const structured = extractStructuredOutput(settled.output)

            if (structured !== undefined) {
              wrapped.structured = structured
            } else if (input.summaryText === true) {
              const text = finalText(settled.output)

              if (text !== null) wrapped.text = text
            }
          }

          if (settled.diagnostic !== undefined) {
            wrapped.diagnostic = settled.diagnostic
          }

          return wrapped
        },
        (error) => {
          detach()

          throw error
        },
      )

      return {
        childSessionId: activation.childId,
        result,
        dispose: async () => {
          detach()
          await activation.dispose()
        },
      }
    },

    watchActivity(childSessionId: string, listener: () => void): () => void {
      return ctx.on('session/event', (session) => {
        if (session.id === childSessionId) listener()
      })
    },
  }
}
