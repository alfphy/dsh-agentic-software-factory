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
import type { Context, Logger } from '@deepseek-ai/cordis'
import { homedir } from 'node:os'
import { join } from 'node:path'
// Type-only: pulls the Context merge that declares `ctx.agentPresets`.
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import { createFactoryService } from '../factory/app/index.ts'
import type { FactoryService } from '../factory/app/index.ts'
import { createEngine } from '../factory/execution/index.ts'
import type { EngineDiagnostic, EnginePorts, ExecutionEngine } from '../factory/execution/index.ts'
import type { HostRouteRegistrar } from './routes.ts'
import { createAgentAdapter } from './agents.ts'
import { createArtifactsAdapter } from './artifacts.ts'
import { createClockAdapter } from './clock.ts'
import { createCommandsAdapter } from './commands.ts'
import {
  SOFTWARE_FACTORY_DOMAIN_NAME,
  SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE,
  SOFTWARE_FACTORY_RUNS_TABLE,
  openSoftwareFactoryDomain,
} from './domain.ts'
import { createHashAdapter } from './hash.ts'
import { createIdsAdapter } from './ids.ts'
import { createNodeProjectFiles, createProjectExporter } from './project-export.ts'
import type { ProjectExportDiagnostic, ProjectExporter } from './project-export.ts'
import { readPluginVersion } from './plugin-version.ts'
import { createExportingRecordsAdapter, createRecordsAdapter } from './records.ts'
import { createWorkspacesAdapter } from './workspaces.ts'
import { createWorktreeAdapter } from './worktree.ts'
import { createProjectConfigAdapter } from './project-config.ts'
import { createGitHubAdapter } from './github.ts'
import { createGitHubApi } from './github-api.ts'
import { createGitHubAuthService, createGitHubCredentialStore } from './github-auth.ts'
import { createGitHubCloneService } from './github-clone.ts'
import {
  createGitHubConnectionStoreFromTable,
  createGitHubConnectionsService,
} from './github-connection.ts'
import { createGitHubRepositoriesService } from './github-repositories.ts'
import { createGitHubService } from './github-service.ts'
import { createGitCommandRunner } from './git-command.ts'
import { IMPLEMENTER_PRESET_ID, REVIEWER_PRESET_ID } from '../factory/workflow/templates.ts'

/** Preset id stage children are started with (`agentPreset`). */
export const PLANNER_PRESET_ID = 'software-factory-planner'

/** Preset id the run's main (Captain/Lead) session is composed under. */
export const CAPTAIN_PRESET_ID = 'software-factory-captain'

/** Role-boundary plugin installed in the implementer and reviewer presets. */
export const ROLE_BOUNDARY_PLUGIN = 'dsh-agentic-software-factory/role-boundary'

/** DSH tool packages mounted inside the write/read role presets (Phase 0). */
export const TOOL_FS_PLUGIN = '@deepseek-ai/dsh-tool-fs'
export const TOOL_FS_SEARCH_PLUGIN = '@deepseek-ai/dsh-tool-fs-search'
export const TOOL_BASH_PLUGIN = '@deepseek-ai/dsh-tool-bash'

/** Tools the implementer child may keep (write + shell; no delegation/web). */
export const IMPLEMENTER_TOOL_ALLOW = ['bash', 'read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'read_image'] as const

/** Tools the reviewer child may keep (read/search only; no mutation/shell). */
export const REVIEWER_TOOL_ALLOW = ['read', 'glob', 'grep', 'read_image'] as const

/** Roster order for the implementer preset; the default preset is unaffected. */
const IMPLEMENTER_PRESET_ORDER = 80

/** Roster order for the reviewer preset; the default preset is unaffected. */
const REVIEWER_PRESET_ORDER = 85

/**
 * The preset's only plugin, mounted by the installed package export name. It
 * must never be a file URL: the preset registry resolves plugin specifiers
 * against the host's installed package set (the S1b probe used a file URL;
 * T2.8/T4.3 verify the installed export resolves).
 */
export const PLANNER_ROLE_PLUGIN = 'dsh-agentic-software-factory/planner-role'

/** Roster order for the factory's preset; the default preset is unaffected. */
const PLANNER_PRESET_ORDER = 100

/** Roster order for the Captain preset; the default preset is unaffected. */
const CAPTAIN_PRESET_ORDER = 90

/** Label of the single effect that owns host-service teardown. */
export const HOST_SERVICE_LABEL = 'dsh-agentic-software-factory: host service'

/** One resource the plugin acquired and must release on unload or failure. */
interface TeardownStep {
  readonly label: string
  readonly dispose: () => void | Promise<void>
}

export interface HostPluginDeps {
  /**
   * Register the host routes for `service`; the returned disposer
   * unregisters them. `src/host/routes.ts` owns the route implementation.
   */
  readonly registerRoutes: HostRouteRegistrar
  /** OAuth App client id override for GitHub device flow; absent disables it. */
  readonly githubClientId?: string | null
}

/** Testable handle returned by {@link applyHostPlugin}; `apply` ignores it. */
export interface HostServiceHandle {
  readonly engine: ExecutionEngine
  readonly service: FactoryService
  /**
   * Resolve when no engine mutation, scheduled engine timer, startup export
   * backfill, or in-flight `.factory` export remains.
   */
  whenIdle(): Promise<void>
}

/** Include a DSH error code in diagnostics without depending on its class. */
function errorDetail(error: Error): string {
  return 'code' in error ? `${error.message} (code: ${String(error.code)})` : error.message
}

function engineLogger(logger: Logger): (diagnostic: EngineDiagnostic) => void {
  return (diagnostic) => {
    const fields: string[] = []

    if (diagnostic.runId !== null) fields.push(`run=${diagnostic.runId}`)

    if (diagnostic.attemptId !== null) fields.push(`attempt=${diagnostic.attemptId}`)

    const where = fields.length === 0 ? '' : ` [${fields.join(' ')}]`
    const detail = diagnostic.detail === null ? '' : `: ${diagnostic.detail}`

    logger.warn(`Engine diagnostic: ${diagnostic.message}${where}${detail}`)
  }
}

function projectExportLogger(logger: Logger): (diagnostic: ProjectExportDiagnostic) => void {
  return (diagnostic) => {
    const where = diagnostic.runId === null ? '' : ` [run=${diagnostic.runId}]`

    logger.warn(`Project export diagnostic: ${diagnostic.message}${where}`)
  }
}

/**
 * Apply the host half of the plugin. Preset registration happens first and is
 * fatal; a failed preset registration, domain open, or route registration
 * rejects `apply`, so Cordis does not activate the plugin and the browser's
 * host requests fail instead of falling back to browser-local execution.
 */
export async function applyHostPlugin(ctx: Context, deps: HostPluginDeps): Promise<HostServiceHandle> {
  const logger = ctx.logger('software-factory')
  const steps: TeardownStep[] = []
  let teardownTask: Promise<void> | null = null

  const teardown = (): Promise<void> => {
    if (teardownTask !== null) return teardownTask

    teardownTask = (async () => {
      for (const step of [...steps].reverse()) {
        try {
          await step.dispose()
        } catch (error) {
          const detail = error instanceof Error ? errorDetail(error) : String(error)
          logger.warn(`Teardown of ${step.label} failed: ${detail}`)
        }
      }
    })()

    return teardownTask
  }

  try {
    // 1. Preset. Registration failure is fatal; nothing else has been touched.
    let disposePreset: () => Promise<void>

    try {
      disposePreset = await ctx.agentPresets.register({
        id: PLANNER_PRESET_ID,
        name: 'Software Factory Planner',
        description: 'Stage role for Software Factory runs: typed result only, no host tools.',
        order: PLANNER_PRESET_ORDER,
        plugins: [{ id: 'planner-role', name: PLANNER_ROLE_PLUGIN }],
      })
    } catch (error) {
      const detail = error instanceof Error ? errorDetail(error) : String(error)
      logger.error(`Planner preset "${PLANNER_PRESET_ID}" could not be registered: ${detail}`)
      throw error
    }

    steps.push({ label: 'planner preset', dispose: () => disposePreset() })
    logger.info(`Planner preset "${PLANNER_PRESET_ID}" registered with plugin "${PLANNER_ROLE_PLUGIN}".`)

    // The run's main session is its Captain (Lead): no host tools, so it can
    // read the engine's coordination messages but cannot bypass the stage
    // contracts by touching the workspace itself.
    let disposeCaptain: () => Promise<void>

    try {
      disposeCaptain = await ctx.agentPresets.register({
        id: CAPTAIN_PRESET_ID,
        name: 'Software Factory Captain',
        description: 'Run Captain/Lead role: intent, coordination, and sign-off, with no host tools.',
        order: CAPTAIN_PRESET_ORDER,
        plugins: [{ id: 'captain-role', name: PLANNER_ROLE_PLUGIN }],
      })
    } catch (error) {
      const detail = error instanceof Error ? errorDetail(error) : String(error)
      logger.error(`Captain preset "${CAPTAIN_PRESET_ID}" could not be registered: ${detail}`)
      throw error
    }

    steps.push({ label: 'captain preset', dispose: () => disposeCaptain() })
    logger.info(`Captain preset "${CAPTAIN_PRESET_ID}" registered with plugin "${PLANNER_ROLE_PLUGIN}".`)

    // The v3 stage roles. Each preset mounts its own DSH tool packages and the
    // role-boundary plugin, which applies the allow-list at agent scope from
    // `agent/created` (Phase 0: preset-scope allow-lists cannot name the
    // preset's own tools). Registration failure is fatal.
    let disposeImplementer: () => Promise<void>

    try {
      disposeImplementer = await ctx.agentPresets.register({
        id: IMPLEMENTER_PRESET_ID,
        name: 'Software Factory Implementer',
        description:
          'Stage role for Light/Full runs: write and shell tools in the isolated run worktree, no delegation.',
        order: IMPLEMENTER_PRESET_ORDER,
        plugins: [
          {
            id: 'implementer-boundary',
            name: ROLE_BOUNDARY_PLUGIN,
            config: { presetId: IMPLEMENTER_PRESET_ID, allow: [...IMPLEMENTER_TOOL_ALLOW] },
          },
          { id: 'implementer-fs', name: TOOL_FS_PLUGIN },
          {
            id: 'implementer-fs-search',
            name: TOOL_FS_SEARCH_PLUGIN,
            config: { sampleOverCapGlobResults: false },
          },
          { id: 'implementer-bash', name: TOOL_BASH_PLUGIN },
        ],
      })
    } catch (error) {
      const detail = error instanceof Error ? errorDetail(error) : String(error)
      logger.error(`Implementer preset "${IMPLEMENTER_PRESET_ID}" could not be registered: ${detail}`)
      throw error
    }

    steps.push({ label: 'implementer preset', dispose: () => disposeImplementer() })
    logger.info(
      `Implementer preset "${IMPLEMENTER_PRESET_ID}" registered with the role-boundary plugin.`,
    )

    let disposeReviewer: () => Promise<void>

    try {
      disposeReviewer = await ctx.agentPresets.register({
        id: REVIEWER_PRESET_ID,
        name: 'Software Factory Reviewer',
        description:
          'Stage role for Full runs: read-only inspection of the run worktree, no write, shell, or delegation tools.',
        order: REVIEWER_PRESET_ORDER,
        plugins: [
          {
            id: 'reviewer-boundary',
            name: ROLE_BOUNDARY_PLUGIN,
            config: { presetId: REVIEWER_PRESET_ID, allow: [...REVIEWER_TOOL_ALLOW] },
          },
          {
            id: 'reviewer-fs',
            name: TOOL_FS_PLUGIN,
            config: { write: false, edit: false, applyPatch: false },
          },
          {
            id: 'reviewer-fs-search',
            name: TOOL_FS_SEARCH_PLUGIN,
            config: { sampleOverCapGlobResults: false },
          },
        ],
      })
    } catch (error) {
      const detail = error instanceof Error ? errorDetail(error) : String(error)
      logger.error(`Reviewer preset "${REVIEWER_PRESET_ID}" could not be registered: ${detail}`)
      throw error
    }

    steps.push({ label: 'reviewer preset', dispose: () => disposeReviewer() })
    logger.info(`Reviewer preset "${REVIEWER_PRESET_ID}" registered with the role-boundary plugin.`)

    // Registration resolves even when a preset's composition cannot be built;
    // the failure is recorded on the roster as `broken`. A broken preset would
    // otherwise be advertised and approved, and then fail every stage run.
    const factoryPresetIds = [PLANNER_PRESET_ID, CAPTAIN_PRESET_ID, IMPLEMENTER_PRESET_ID, REVIEWER_PRESET_ID]

    const brokenPresets = (await ctx.agentPresets.list()).filter(
      entry => factoryPresetIds.includes(entry.id) && entry.broken !== undefined,
    )

    if (brokenPresets.length > 0) {
      const detail = brokenPresets.map(entry => `${entry.id} (${entry.broken ?? 'unknown reason'})`).join(', ')
      logger.error(`Software Factory presets could not be composed: ${detail}`)
      throw new Error(`Software Factory presets could not be composed: ${detail}`)
    }

    // 2. Storage domain. A failed open disables the host service (visible).
    let domain: Awaited<ReturnType<typeof openSoftwareFactoryDomain>>

    try {
      domain = await openSoftwareFactoryDomain(ctx)
    } catch (error) {
      const detail = error instanceof Error ? errorDetail(error) : String(error)
      logger.error(`Storage domain "${SOFTWARE_FACTORY_DOMAIN_NAME}" could not be opened: ${detail}`)
      throw error
    }

    steps.push({ label: 'storage domain', dispose: () => domain.close() })
    logger.info(`Storage domain "${SOFTWARE_FACTORY_DOMAIN_NAME}" opened (per-record, table "runs").`)

    // 3. Engine ports, engine, and the pure application service. The artifacts
    //    and workspaces adapters are created once and shared with the
    //    `.factory` exporter.
    const artifacts = createArtifactsAdapter(ctx)
  const workspaces = createWorkspacesAdapter(ctx)
  const gitRunner = createGitCommandRunner()
    let projectExporter: ProjectExporter | null = null

    try {
      const pluginVersion = readPluginVersion()

      projectExporter = createProjectExporter({
        workspaces,
        artifacts,
        files: createNodeProjectFiles(),
        pluginVersion,
        onDiagnostic: projectExportLogger(logger),
      })
      steps.push({ label: 'project exporter', dispose: () => projectExporter?.dispose() })
      logger.info(`Project export enabled for local workspaces (plugin version ${pluginVersion}).`)
    } catch (error) {
      const detail = error instanceof Error ? errorDetail(error) : String(error)
      logger.warn(`Project export is disabled: the plugin version could not be read: ${detail}`)
    }

    const baseRecords = createRecordsAdapter(domain.table(SOFTWARE_FACTORY_RUNS_TABLE))
    const records = projectExporter === null ? baseRecords : createExportingRecordsAdapter(baseRecords, projectExporter)

    const ports: EnginePorts = {
      clock: createClockAdapter(),
      ids: createIdsAdapter(),
      hash: createHashAdapter(),
      records,
      artifacts,
      agent: createAgentAdapter(ctx, { captainPresetId: CAPTAIN_PRESET_ID }),
      commands: createCommandsAdapter(ctx),
      workspaces,
      worktree: createWorktreeAdapter(),
      config: createProjectConfigAdapter(),
      github: createGitHubAdapter(),
    }

    const engine = createEngine(ports, { onDiagnostic: engineLogger(logger) })

    steps.push({ label: 'run engine', dispose: () => engine.dispose() })

    // GitHub account/repository layer: separate from the gh-based delivery
    // adapter above, with its own credential record and connection storage.
    const githubApi = createGitHubApi()

    const githubAuth = createGitHubAuthService({
      api: githubApi,
      credentials: createGitHubCredentialStore(ctx),
      clientId: deps.githubClientId?.trim() || process.env.DSH_SOFTWARE_FACTORY_GITHUB_CLIENT_ID?.trim() || null,
      defaultCloneParent: join(homedir(), 'GitHub'),
    })

    const githubRepositories = createGitHubRepositoriesService({ api: githubApi, auth: githubAuth })

    const githubConnectionStore = createGitHubConnectionStoreFromTable(
      domain.table(SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE),
    )

    const githubConnections = createGitHubConnectionsService({
      workspaces,
      repositories: githubRepositories,
      store: githubConnectionStore,
      runner: gitRunner,
    })

    const githubClones = createGitHubCloneService({
      auth: githubAuth,
      repositories: githubRepositories,
      workspaces,
      connections: githubConnectionStore,
      runner: gitRunner,
    })

    const githubService = createGitHubService({
      auth: githubAuth,
      repositories: githubRepositories,
      connections: githubConnections,
      clones: githubClones,
    })

    steps.push({ label: 'github sign-in', dispose: () => githubAuth.dispose() })
    steps.push({ label: 'github clone jobs', dispose: () => githubClones.dispose() })

    const service = createFactoryService(engine, githubService)

    // 4. Recovery is a kickoff: it must not hold activation (or the HTTP
    //    server) while a persisted root resumes. A load failure is logged and
    //    leaves the engine's own calls to surface `storage-failed`.
    void engine.recover().catch((error) => {
      const detail = error instanceof Error ? errorDetail(error) : String(error)
      logger.error(`Run recovery could not load persisted runs: ${detail}`)
    })
    logger.info('Run recovery started for persisted runs.')

    // Backfill/repair the `.factory` record for runs exported before this
    // activation or missed by an earlier export failure. Like recovery, it is
    // a non-blocking kickoff; a load failure is logged.
    let backfill: Promise<void> = Promise.resolve()

    if (projectExporter !== null) {
      const exporter = projectExporter

      backfill = records
        .loadAll()
        .then(loaded => exporter.reconcile(loaded))
        .catch((error) => {
          const detail = error instanceof Error ? errorDetail(error) : String(error)
          logger.error(`Project export backfill could not load persisted runs: ${detail}`)
        })
    }

    // 5. Routes. Registration failure is fatal and tears everything down.
    let disposeRoutes: () => void

    try {
      disposeRoutes = deps.registerRoutes(ctx, service)
    } catch (error) {
      const detail = error instanceof Error ? errorDetail(error) : String(error)
      logger.error(`Host route registration failed: ${detail}`)
      throw error
    }

    steps.push({ label: 'host routes', dispose: disposeRoutes })
    logger.info('Host routes registered.')

    // Cordis disposes different effects concurrently, so one effect owns the
    // ordered teardown instead of one effect per resource.
    ctx.effect(() => teardown, HOST_SERVICE_LABEL)
    logger.info('Software Factory host service activated.')

    const exporter = projectExporter

    return {
      engine,
      service,
      whenIdle: async () => {
        await engine.whenIdle()
        await backfill

        if (exporter !== null) await exporter.whenIdle()
      },
    }
  } catch (error) {
    await teardown()
    throw error
  }
}
