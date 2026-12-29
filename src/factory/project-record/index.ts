/**
 * Pure project-record model for the `.factory/` workspace export.
 *
 * `.factory` is a derived, human-readable project record beside the DSH
 * authoritative run history. `project.json` is the only non-rebuildable piece
 * (the project id); each `runs/<runId>/manifest.json` is a deterministic
 * snapshot of one run plus copies of its accepted artifact bodies. This module
 * owns the formats and path rules only: no Node, DSH, DOM, or timer imports.
 */
import { z } from 'zod'
import type { RunRecord, RunState } from '../execution/records.ts'
import { isActiveArtifact } from '../execution/records.ts'
import { projectRunSummary, projectStageViews } from '../execution/projection.ts'

/** Version of the `.factory/project.json` format. */
export const PROJECT_RECORD_SCHEMA_VERSION = 1

/** Version of the `.factory/runs/<runId>/manifest.json` format. */
export const RUN_MANIFEST_SCHEMA_VERSION = 1

/** Plugin identifier recorded in every `.factory` document. */
export const FACTORY_PLUGIN = 'dsh-agentic-software-factory'

/** Directory name at the workspace root. */
export const FACTORY_DIRECTORY = '.factory'

/** Project identity file, relative to the workspace root. */
export const PROJECT_RECORD_FILE = `${FACTORY_DIRECTORY}/project.json`

/** Per-run directory name prefix. */
export const RUNS_DIRECTORY = 'runs'

/** Manifest file name inside one run directory. */
export const RUN_MANIFEST_FILE = 'manifest.json'

/** Accepted artifact directory name inside one run directory. */
export const ARTIFACTS_DIRECTORY = 'artifacts'

/** Generated project ids are `prj_` plus a UUID. */
export const FACTORY_PROJECT_ID_PATTERN =
  /^prj_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Artifact and run path segments: one safe, non-hidden path component. */
const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

/** Windows device names cannot be used as a file or directory name. */
const WINDOWS_RESERVED_PATTERN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const RUN_STATES = [
  'queued',
  'running',
  'awaiting_approval',
  'awaiting_decision',
  'blocked',
  'completed',
  'failed',
  'cancelled',
] as const

const STAGE_VIEW_STATES = ['queued', 'running', 'passed', 'failed', 'blocked', 'cancelled'] as const

const STOPPED_RUN_STATES: ReadonlySet<RunState> = new Set<RunState>([
  'blocked',
  'completed',
  'failed',
  'cancelled',
])

export type ProjectRecordErrorCode = 'invalid-project-record' | 'unsafe-export-path'

/** Typed pure-module failure; the host turns it into a diagnostic. */
export class ProjectRecordError extends Error {
  readonly code: ProjectRecordErrorCode
  readonly value: string | null

  constructor(code: ProjectRecordErrorCode, message: string, value: string | null = null) {
    super(message)
    this.name = 'ProjectRecordError'
    this.code = code
    this.value = value
  }
}

/** True when `value` has the generated `prj_<uuid>` shape. */
export function isFactoryProjectId(value: string): boolean {
  return FACTORY_PROJECT_ID_PATTERN.test(value)
}

/**
 * Mint a project id from a host-provided UUID (`crypto.randomUUID()`). Kept
 * here so the id format has one definition; the UUID itself is passed in
 * because the pure module imports no Node API.
 */
export function factoryProjectIdFromUuid(uuid: string): string {
  const normalized = uuid.toLowerCase()

  if (!UUID_PATTERN.test(normalized)) {
    throw new ProjectRecordError('invalid-project-record', `Cannot mint a project id from "${uuid}".`)
  }

  return `prj_${normalized}`
}

// ---------------------------------------------------------------------------
// Project identity
// ---------------------------------------------------------------------------

export const projectRecordSchema = z.strictObject({
  schemaVersion: z.literal(PROJECT_RECORD_SCHEMA_VERSION),
  factoryProjectId: z.string().regex(FACTORY_PROJECT_ID_PATTERN),
  plugin: z.literal(FACTORY_PLUGIN),
  pluginVersion: z.string().min(1),
  createdAt: z.iso.datetime(),
})

export type ProjectRecord = z.infer<typeof projectRecordSchema>

export interface BuildProjectRecordInput {
  readonly factoryProjectId: string
  readonly pluginVersion: string
  /** The moment the record is created; serialized as ISO-8601 UTC. */
  readonly now: Date | string | number
}

/** Build and validate one new project identity document. */
export function buildProjectRecord(input: BuildProjectRecordInput): ProjectRecord {
  const date = input.now instanceof Date ? input.now : new Date(input.now)

  if (Number.isNaN(date.getTime())) {
    throw new ProjectRecordError('invalid-project-record', 'The project record needs a valid creation time.')
  }

  const candidate = {
    schemaVersion: PROJECT_RECORD_SCHEMA_VERSION,
    factoryProjectId: input.factoryProjectId,
    plugin: FACTORY_PLUGIN,
    pluginVersion: input.pluginVersion,
    createdAt: date.toISOString(),
  }

  const parsed = projectRecordSchema.safeParse(candidate)

  if (!parsed.success) {
    throw new ProjectRecordError(
      'invalid-project-record',
      `The project record is invalid: ${parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`,
    )
  }

  return parsed.data
}

/** Parse `.factory/project.json` text; malformed or foreign content is rejected. */
export function parseProjectRecordJson(text: string): ProjectRecord {
  let raw: unknown

  try {
    // Strip one UTF-8 BOM; a BOM before the object must not read as invalid JSON.
    raw = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new ProjectRecordError('invalid-project-record', 'The project record is not valid JSON.')
  }

  const parsed = projectRecordSchema.safeParse(raw)

  if (!parsed.success) {
    throw new ProjectRecordError(
      'invalid-project-record',
      `The project record is invalid: ${parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`,
    )
  }

  return parsed.data
}

// ---------------------------------------------------------------------------
// Run manifest
// ---------------------------------------------------------------------------

const runManifestRunSchema = z.strictObject({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  workItemId: z.string(),
  templateId: z.enum(['plan', 'full', 'light']),
  templateVersion: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  approvalMode: z.enum(['auto', 'human']),
  state: z.enum(RUN_STATES),
  revision: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
  // v3 run metadata. Omitted for v2 Plan records so an old manifest rebuilds
  // byte-for-byte instead of being rewritten only because the code changed.
  branch: z.string().nullable().optional(),
  baseCommit: z.string().nullable().optional(),
  headCommit: z.string().nullable().optional(),
  repairRounds: z.number().int().nonnegative().optional(),
  reviewRequired: z.boolean().optional(),
  reviewOutcome: z.enum(['pass', 'needs_revision', 'failed', 'pending']).nullable().optional(),
  verification: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        argv: z.array(z.string()),
        timeoutMs: z.number(),
        maxOutputBytes: z.number(),
      }),
    )
    .optional(),
})

const runManifestStageSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  state: z.enum(STAGE_VIEW_STATES),
})

const runManifestGateSchema = z.strictObject({
  stageId: z.string().min(1),
  attemptId: z.string().min(1),
  gateId: z.string().min(1),
  type: z.enum(['artifact', 'command']),
  status: z.enum(['pass', 'fail']),
})

const runManifestArtifactSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  format: z.enum(['markdown', 'text']),
  stageId: z.string().min(1),
  attemptId: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().nonnegative(),
  path: z.string().min(1),
  acceptedAt: z.iso.datetime(),
  commitId: z.string().min(1).optional(),
})

export const runManifestSchema = z.strictObject({
  schemaVersion: z.literal(RUN_MANIFEST_SCHEMA_VERSION),
  factoryProjectId: z.string().regex(FACTORY_PROJECT_ID_PATTERN),
  plugin: z.literal(FACTORY_PLUGIN),
  pluginVersion: z.string().min(1),
  run: runManifestRunSchema,
  stages: z.array(runManifestStageSchema),
  gates: z.array(runManifestGateSchema),
  artifacts: z.array(runManifestArtifactSchema),
})

export type RunManifest = z.infer<typeof runManifestSchema>

/** A document this module serializes into `.factory`. */
export type FactoryDocument = ProjectRecord | RunManifest

export interface BuildRunManifestOptions {
  readonly factoryProjectId: string
  readonly pluginVersion: string
}

function isoFromEpochMs(ms: number, field: string): string {
  if (!Number.isFinite(ms)) {
    throw new ProjectRecordError('invalid-project-record', `Run field "${field}" is not a valid timestamp.`)
  }

  return new Date(ms).toISOString()
}

/**
 * Build the deterministic manifest snapshot for one run.
 *
 * Only accepted artifacts (`record.artifacts`) are listed, and only gate
 * outcomes appear; the prompt, session, workspace path, attempt results,
 * journal, gate reasons, and gate evidence are never included. Stage order is
 * the run's declared stage order, artifact order is acceptance order, and gate
 * order is attempt order.
 */
export function buildRunManifest(record: RunRecord, options: BuildRunManifestOptions): RunManifest {
  const activeArtifacts = record.artifacts.filter(isActiveArtifact)
  const paths = validateExportPaths(record.id, activeArtifacts.map(artifact => artifact.name))
  const artifactPaths = new Map(paths.artifacts.map(artifact => [artifact.name, artifact.path]))

  const stages = projectStageViews(record).map(stage => ({
    id: stage.id,
    name: stage.name,
    state: stage.state,
  }))

  const gates = record.attempts.flatMap(attempt =>
    attempt.gateResults.map(gate => ({
      stageId: attempt.stageId,
      attemptId: attempt.id,
      gateId: gate.gateId,
      type: gate.type,
      status: gate.status,
    })),
  )

  const artifacts = activeArtifacts.map(artifact => {
    const entry = {
      id: artifact.id,
      name: artifact.name,
      format: artifact.format,
      stageId: artifact.stageId,
      attemptId: artifact.attemptId,
      sha256: artifact.sha256,
      bytes: artifact.bytes,
      // SAFETY: every accepted artifact name was validated by validateExportPaths.
      path: artifactPaths.get(artifact.name) as string,
      acceptedAt: isoFromEpochMs(artifact.acceptedAt, 'artifacts.acceptedAt'),
    }

    return artifact.commitId === undefined ? entry : { ...entry, commitId: artifact.commitId }
  })

  const baseRun = {
    id: record.id,
    workspaceId: record.workspaceId,
    workItemId: record.workItemId,
    templateId: record.templateId,
    templateVersion: record.templateVersion,
    approvalMode: record.approvalMode,
    state: record.state,
    revision: record.revision,
    createdAt: isoFromEpochMs(record.createdAt, 'createdAt'),
    finishedAt: record.finishedAt === null ? null : isoFromEpochMs(record.finishedAt, 'finishedAt'),
  }

  const summary = projectRunSummary(record)

  const run =
    record.templateVersion >= 3
      ? {
          ...baseRun,
          branch: summary.branch,
          baseCommit: summary.baseCommit,
          headCommit: summary.headCommit,
          repairRounds: summary.repairRounds,
          reviewRequired: summary.reviewRequired,
          reviewOutcome: summary.reviewOutcome,
          verification: record.verification ?? [],
        }
      : baseRun

  const candidate = {
    schemaVersion: RUN_MANIFEST_SCHEMA_VERSION,
    factoryProjectId: options.factoryProjectId,
    plugin: FACTORY_PLUGIN,
    pluginVersion: options.pluginVersion,
    run,
    stages,
    gates,
    artifacts,
  }

  const parsed = runManifestSchema.safeParse(candidate)

  if (!parsed.success) {
    throw new ProjectRecordError(
      'invalid-project-record',
      `The run manifest is invalid: ${parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`,
    )
  }

  return parsed.data
}

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

export interface ExportArtifactPath {
  /** Accepted artifact name. */
  readonly name: string
  /** Manifest `path`: relative to the run directory (`artifacts/<name>`). */
  readonly path: string
  /** Workspace-relative file path (`.factory/runs/<runId>/artifacts/<name>`). */
  readonly filePath: string
}

export interface ExportPaths {
  readonly runId: string
  /** Workspace-relative `.factory` directory. */
  readonly projectDirectory: string
  /** Workspace-relative `.factory/project.json`. */
  readonly projectFile: string
  /** Workspace-relative `.factory/runs/<runId>`. */
  readonly runDirectory: string
  /** Workspace-relative `.factory/runs/<runId>/manifest.json`. */
  readonly manifestPath: string
  /** Workspace-relative `.factory/runs/<runId>/artifacts`. */
  readonly artifactDirectory: string
  readonly artifacts: readonly ExportArtifactPath[]
}

function assertSafeSegment(value: string, what: string): string {
  if (value.length === 0) {
    throw new ProjectRecordError('unsafe-export-path', `${what} must not be empty.`, value)
  }

  if (value === '.' || value === '..') {
    throw new ProjectRecordError('unsafe-export-path', `${what} "${value}" is not a safe path segment.`, value)
  }

  if (value.includes('/') || value.includes('\\') || value.includes('\0')) {
    throw new ProjectRecordError('unsafe-export-path', `${what} "${value}" must be one path segment.`, value)
  }

  if (!SAFE_SEGMENT_PATTERN.test(value)) {
    throw new ProjectRecordError(
      'unsafe-export-path',
      `${what} "${value}" must match ${String(SAFE_SEGMENT_PATTERN)}.`,
      value,
    )
  }

  if (value.endsWith('.')) {
    throw new ProjectRecordError(
      'unsafe-export-path',
      `${what} "${value}" must not end with a dot.`,
      value,
    )
  }

  if (WINDOWS_RESERVED_PATTERN.test(value)) {
    throw new ProjectRecordError(
      'unsafe-export-path',
      `${what} "${value}" is a reserved Windows device name.`,
      value,
    )
  }

  return value
}

/**
 * Validate the run id and accepted artifact names and return the safe relative
 * paths for the export. Separators, traversal, absolute paths, hidden segments,
 * duplicate names, and unsafe ids are rejected.
 */
export function validateExportPaths(runId: string, artifactNames: readonly string[]): ExportPaths {
  const safeRunId = assertSafeSegment(runId, 'runId')
  const seen = new Set<string>()
  const artifacts: ExportArtifactPath[] = []
  const runDirectory = `${FACTORY_DIRECTORY}/${RUNS_DIRECTORY}/${safeRunId}`

  for (const rawName of artifactNames) {
    const name = assertSafeSegment(rawName, 'artifact name')
    const folded = name.toLowerCase()

    if (seen.has(folded)) {
      throw new ProjectRecordError('unsafe-export-path', `Artifact name "${name}" is duplicated.`, name)
    }

    seen.add(folded)
    artifacts.push({
      name,
      path: `${ARTIFACTS_DIRECTORY}/${name}`,
      filePath: `${runDirectory}/${ARTIFACTS_DIRECTORY}/${name}`,
    })
  }

  return {
    runId: safeRunId,
    projectDirectory: FACTORY_DIRECTORY,
    projectFile: PROJECT_RECORD_FILE,
    runDirectory,
    manifestPath: `${runDirectory}/${RUN_MANIFEST_FILE}`,
    artifactDirectory: `${runDirectory}/${ARTIFACTS_DIRECTORY}`,
    artifacts,
  }
}

// ---------------------------------------------------------------------------
// Deterministic serialization and export eligibility
// ---------------------------------------------------------------------------

/** Stable, human-readable JSON with a trailing newline. */
export function serializeFactoryJson(value: FactoryDocument): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

/** True for the `blocked`/`completed`/`failed`/`cancelled` run states. */
export function isStoppedRunState(state: RunState): boolean {
  return STOPPED_RUN_STATES.has(state)
}

/**
 * Trigger rule for a committed run-record update: export when the accepted
 * artifact set grew or the run reached a stopped state. Artifact acceptance
 * during a running/blocked run is exported immediately so a live `.factory`
 * record tracks accepted outputs.
 */
export function shouldExportRunUpdate(previous: RunRecord, next: RunRecord): boolean {
  // Export whenever any manifest-relevant state changes: current evidence,
  // commit bindings, gate outcomes, stage state, repair rounds, review
  // outcome, or the verification contract. A revision bump alone does not
  // need a rewrite.
  const previousSignature = manifestStateSignature(previous)
  const nextSignature = manifestStateSignature(next)

  if (previousSignature !== nextSignature) return true

  return next.state !== previous.state && isStoppedRunState(next.state)
}

/** Stable projection of every run/stage/gate/artifact field the manifest prints. */
function manifestStateSignature(record: RunRecord): string {
  const summary = projectRunSummary(record)
  const stages = projectStageViews(record).map(stage => [stage.id, stage.state])

  const artifacts = record.artifacts
    .filter(isActiveArtifact)
    .map(artifact => [
      artifact.id,
      artifact.name,
      artifact.stageId,
      artifact.attemptId,
      artifact.sha256,
      artifact.bytes,
      artifact.acceptedAt,
      artifact.commitId ?? '',
    ])
    .sort()

  const gates = record.attempts
    .flatMap(attempt =>
      attempt.gateResults.map(gate => [
        attempt.stageId,
        attempt.id,
        gate.gateId,
        gate.type,
        gate.status,
      ]),
    )
    .sort()

  return JSON.stringify({
    state: summary.state,
    finishedAt: summary.finishedAt,
    branch: summary.branch,
    baseCommit: summary.baseCommit,
    headCommit: summary.headCommit,
    repairRounds: summary.repairRounds,
    reviewRequired: summary.reviewRequired,
    reviewOutcome: summary.reviewOutcome,
    verification: record.verification ?? [],
    stages,
    gates,
    artifacts,
  })
}

/**
 * Startup backfill rule: every stopped run (even one with no accepted
 * artifacts yet) and every live run that already has accepted artifacts gets
 * its `.factory` snapshot repaired.
 */
export function shouldBackfillRun(record: RunRecord): boolean {
  return record.artifacts.length > 0 || isStoppedRunState(record.state)
}
