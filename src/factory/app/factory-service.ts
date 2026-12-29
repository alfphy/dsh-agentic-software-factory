/**
 * Pure application service over the execution engine (plan T1.7).
 *
 * It maps route-shaped commands to engine calls, validates the M1 start
 * preconditions with `checkStartSupport` and workspace resolution, projects
 * records through the read model, and turns engine failures into typed
 * `AppError`s for the route layer. No DSH, Node, DOM, or framework imports.
 */
import { checkStartSupport } from '../workflow/catalog.ts'
import type {
  CancelRunRequest,
  DecidePlanInput,
  SetPlanRoleModelsInput,
  StartRunInput,
} from '../execution/engine.ts'
import { EngineError } from '../execution/engine.ts'
import type { RunDetailView, RunSummaryView } from '../execution/projection.ts'
import { projectRunDetail, projectRunSummary, projectRunSummaryList } from '../execution/projection.ts'
import type { ArtifactRef, RunRecord } from '../execution/records.ts'
import type { GitHubAvailability } from '../execution/ports.ts'
import type { PlanSupport } from '../workflow/plan.ts'
import { AppError, engineErrorToAppError, internalAppError } from './errors.ts'
import type {
  GitHubAuthStatus,
  GitHubCloneInput,
  GitHubCloneJobView,
  GitHubConnectInput,
  GitHubConnectionView,
  GitHubCreateRepositoryInput,
  GitHubDeviceFlowView,
  GitHubRepositoryPage,
  GitHubRepositoryView,
  GitHubService,
} from './github.ts'

/** The route-shaped start body; `session` is `{ mode: 'new' }` in M1. */
export interface StartRunRequest {
  readonly workItemId: string
  readonly prompt: string
  readonly templateId: string
  readonly approvalMode: string
  readonly session: { readonly mode: string }
  readonly delivery?: {
    readonly mode: string
    readonly draft?: boolean | undefined
    readonly baseBranch?: string | null | undefined
    readonly remote?: string | null | undefined
  } | undefined
  readonly title?: string | undefined
  readonly roleModels?: Readonly<Record<string, string>> | undefined
}

export interface ArtifactReadResult {
  readonly ref: ArtifactRef
  readonly data: Uint8Array
}

/** The engine surface the app service consumes; `ExecutionEngine` satisfies it. */
export interface FactoryRunEngine {
  start(input: StartRunInput): Promise<RunRecord>
  cancel(input: CancelRunRequest): Promise<RunRecord>
  get(runId: string): Promise<RunRecord | null>
  list(workspaceId?: string): Promise<readonly RunRecord[]>
  readArtifact(ref: ArtifactRef): Promise<Uint8Array>
  resolveWorkspace(workspaceId: string): Promise<{ readonly path: string } | null>
  decidePlan(input: DecidePlanInput): Promise<RunRecord>
  setPlanRoleModels(input: SetPlanRoleModelsInput): Promise<RunRecord>
  planSupport(): Promise<PlanSupport>
  githubAvailability(workspaceId: string): Promise<GitHubAvailability>
  retryDelivery(runId: string): Promise<RunRecord>
}

async function callEngine<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof EngineError) throw engineErrorToAppError(error)

    if (error instanceof Error) throw internalAppError(error)

    throw internalAppError()
  }
}

function requireNonEmpty(value: string, field: string): void {
  if (value.length === 0) {
    throw new AppError('invalid-input', `${field} must be a non-empty string.`, field)
  }
}

export class FactoryService {
  private readonly engine: FactoryRunEngine
  private readonly github: GitHubService | null

  constructor(engine: FactoryRunEngine, github: GitHubService | null = null) {
    this.engine = engine
    this.github = github
  }

  private requireGitHub(): GitHubService {
    if (this.github === null) {
      throw new AppError('github-unavailable', 'GitHub account and repository support is unavailable on this host.')
    }

    return this.github
  }

  /**
   * Validate the start request (support matrix, workspace), map its session
   * `{ mode }` to the engine's `sessionMode`, and return the new run summary.
   */
  async startRun(workspaceId: string, request: StartRunRequest): Promise<RunSummaryView> {
    requireNonEmpty(workspaceId, 'workspaceId')
    requireNonEmpty(request.workItemId, 'workItemId')

    if (request.prompt.trim().length === 0) {
      throw new AppError('invalid-input', 'prompt must be a non-empty string.', 'prompt')
    }

    const support = checkStartSupport({
      templateId: request.templateId,
      approvalMode: request.approvalMode,
      sessionMode: request.session.mode,
    })

    if (!support.ok) throw new AppError(support.code, support.message)

    const workspace = await callEngine(() => this.engine.resolveWorkspace(workspaceId))

    if (workspace === null) {
      throw new AppError('workspace-not-found', `Workspace "${workspaceId}" was not found.`)
    }

    let startInput: StartRunInput = {
      workspaceId,
      workItemId: request.workItemId,
      prompt: request.prompt,
      templateId: request.templateId,
      approvalMode: request.approvalMode,
      sessionMode: request.session.mode,
    }

    if (request.delivery !== undefined) {
      startInput = { ...startInput, delivery: request.delivery }
    }

    if (request.title !== undefined) {
      startInput = { ...startInput, title: request.title }
    }

    if (request.roleModels !== undefined) {
      startInput = { ...startInput, roleModels: request.roleModels }
    }

    const created = await callEngine(() => this.engine.start(startInput))

    return projectRunSummary(created)
  }

  /** Runs for one workspace, newest first; an unknown workspace is a 404. */
  async listRuns(workspaceId: string): Promise<readonly RunSummaryView[]> {
    requireNonEmpty(workspaceId, 'workspaceId')

    const workspace = await callEngine(() => this.engine.resolveWorkspace(workspaceId))

    if (workspace === null) {
      throw new AppError('workspace-not-found', `Workspace "${workspaceId}" was not found.`)
    }

    const records = await callEngine(() => this.engine.list(workspaceId))

    return projectRunSummaryList(records)
  }

  /** Run detail for one workspace; an unknown or wrong-workspace run is a 404. */
  async getRun(workspaceId: string, runId: string): Promise<RunDetailView> {
    const record = await callEngine(() => this.engine.get(runId))

    if (record === null || record.workspaceId !== workspaceId) {
      throw new AppError('run-not-found', `Run "${runId}" was not found.`)
    }

    const detail = projectRunDetail(record)

    if (record.templateVersion !== 4 && (record.plan === null || record.plan === undefined)) {
      return detail
    }

    try {
      const planSupport = await callEngine(() => this.engine.planSupport())

      return { ...detail, planSupport }
    } catch {
      return { ...detail, planSupport: null }
    }
  }

  /** Record one human plan decision bound to the open plan request. */
  async decidePlan(
    workspaceId: string,
    runId: string,
    input: Omit<DecidePlanInput, 'runId' | 'workspaceId'>,
  ): Promise<RunSummaryView> {
    const record = await callEngine(() => this.engine.decidePlan({ ...input, runId, workspaceId }))

    return projectRunSummary(record)
  }

  /** Update the pending plan's role→model mapping before approval. */
  async setPlanRoleModels(
    workspaceId: string,
    runId: string,
    input: Omit<SetPlanRoleModelsInput, 'runId' | 'workspaceId'>,
  ): Promise<RunSummaryView> {
    const record = await callEngine(() =>
      this.engine.setPlanRoleModels({ ...input, runId, workspaceId }),
    )

    return projectRunSummary(record)
  }

  /** Cancel one run with an expected-revision check scoped to its workspace. */
  async cancelRun(workspaceId: string, runId: string, expectedRevision: number): Promise<RunSummaryView> {
    const record = await callEngine(() => this.engine.cancel({
      runId,
      expectedRevision,
      workspaceId,
    }))

    return projectRunSummary(record)
  }

  /** GitHub availability (gh/auth/remote/branches) for one workspace. */
  async githubAvailability(workspaceId: string): Promise<GitHubAvailability> {
    requireNonEmpty(workspaceId, 'workspaceId')

    return callEngine(() => this.engine.githubAvailability(workspaceId))
  }

  /** Signed-in GitHub account status (never the token). */
  async githubAuthStatus(): Promise<GitHubAuthStatus> {
    return this.requireGitHub().authStatus()
  }

  /** Start a GitHub device-flow sign-in. */
  async startGitHubDeviceFlow(): Promise<GitHubDeviceFlowView> {
    return this.requireGitHub().startDeviceFlow()
  }

  /** Poll one sign-in flow's host-side state. */
  async githubDeviceFlowStatus(flowId: string): Promise<GitHubDeviceFlowView> {
    requireNonEmpty(flowId, 'flowId')

    return this.requireGitHub().deviceFlowStatus(flowId)
  }

  /** Stop polling one sign-in flow. */
  async cancelGitHubDeviceFlow(flowId: string): Promise<GitHubDeviceFlowView> {
    requireNonEmpty(flowId, 'flowId')

    return this.requireGitHub().cancelDeviceFlow(flowId)
  }

  /** Validate and store a personal access token, never echoing it. */
  async signInGitHubPat(token: string): Promise<GitHubAuthStatus> {
    if (token.trim().length === 0) {
      throw new AppError('invalid-input', 'A personal access token is required.', 'token')
    }

    return this.requireGitHub().signInWithPat(token)
  }

  /** Delete the stored GitHub credential. */
  async disconnectGitHub(): Promise<GitHubAuthStatus> {
    return this.requireGitHub().disconnect()
  }

  /** One page of accessible GitHub repositories. */
  async listGitHubRepositories(page: number): Promise<GitHubRepositoryPage> {
    if (!Number.isInteger(page) || page < 1) {
      throw new AppError('invalid-input', 'page must be a positive integer.', 'page')
    }

    return this.requireGitHub().listRepositories(page)
  }

  /** Create one personal GitHub repository. */
  async createGitHubRepository(input: GitHubCreateRepositoryInput): Promise<GitHubRepositoryView> {
    return this.requireGitHub().createRepository(input)
  }

  /** Current link + git state for one workspace. */
  async githubConnection(workspaceId: string): Promise<GitHubConnectionView> {
    requireNonEmpty(workspaceId, 'workspaceId')

    return this.requireGitHub().connection(workspaceId)
  }

  /** Connect (or re-connect) the workspace to a repository. */
  async connectGitHub(workspaceId: string, input: GitHubConnectInput): Promise<GitHubConnectionView> {
    requireNonEmpty(workspaceId, 'workspaceId')

    return this.requireGitHub().connect(workspaceId, input)
  }

  /** Forget a workspace's repository link; git state is untouched. */
  async unlinkGitHub(workspaceId: string): Promise<GitHubConnectionView> {
    requireNonEmpty(workspaceId, 'workspaceId')

    return this.requireGitHub().unlink(workspaceId)
  }

  /** Start cloning a repository into a new workspace. */
  async startGitHubClone(input: GitHubCloneInput): Promise<GitHubCloneJobView> {
    return this.requireGitHub().startClone(input)
  }

  /** Read one clone job's state. */
  async githubCloneJob(jobId: string): Promise<GitHubCloneJobView> {
    requireNonEmpty(jobId, 'jobId')

    return this.requireGitHub().cloneJob(jobId)
  }

  /** Host model/preset catalog for New Run role selection. */
  async agentSupport(workspaceId: string): Promise<PlanSupport> {
    requireNonEmpty(workspaceId, 'workspaceId')

    const workspace = await callEngine(() => this.engine.resolveWorkspace(workspaceId))

    if (workspace === null) {
      throw new AppError('workspace-not-found', `Workspace "${workspaceId}" was not found.`)
    }

    return callEngine(() => this.engine.planSupport())
  }

  /** Retry push/PR delivery for a completed GitHub-delivery run. */
  async retryDelivery(workspaceId: string, runId: string): Promise<RunSummaryView> {
    requireNonEmpty(workspaceId, 'workspaceId')
    requireNonEmpty(runId, 'runId')

    const record = await callEngine(() => this.engine.get(runId))

    if (record === null || record.workspaceId !== workspaceId) {
      throw new AppError('run-not-found', `Run "${runId}" was not found.`)
    }

    const updated = await callEngine(() => this.engine.retryDelivery(runId))

    return projectRunSummary(updated)
  }

  /**
   * Read one artifact only if its ref belongs to the run in this workspace.
   * Missing blobs map to `artifact-not-found`; other read faults are internal.
   */
  async readArtifact(workspaceId: string, runId: string, artifactId: string): Promise<ArtifactReadResult> {
    const record = await callEngine(() => this.engine.get(runId))

    if (record === null || record.workspaceId !== workspaceId) {
      throw new AppError('run-not-found', `Run "${runId}" was not found.`)
    }

    const ref = record.artifacts.find(artifact => artifact.id === artifactId)

    if (ref === undefined) {
      throw new AppError('artifact-not-found', `Artifact "${artifactId}" was not found for run "${runId}".`)
    }

    let data: Uint8Array

    try {
      data = await this.engine.readArtifact(ref)
    } catch (error) {
      if (error instanceof AppError) throw error

      if (error instanceof Error && 'code' in error && error.code === 'artifact-not-found') {
        throw new AppError('artifact-not-found', `Artifact "${artifactId}" is not available.`, null, { cause: error })
      }

      if (error instanceof Error) throw internalAppError(error)
      throw internalAppError()
    }

    return { ref, data }
  }
}

export function createFactoryService(
  engine: FactoryRunEngine,
  github: GitHubService | null = null,
): FactoryService {
  return new FactoryService(engine, github)
}
