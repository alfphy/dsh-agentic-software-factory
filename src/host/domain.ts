/**
 * The `software_factory` storage domain declaration and its run-record schema.
 *
 * The zod schema mirrors the pure `RunRecord` shape from
 * `src/factory/execution/records.ts`; a compile-time equality check keeps the
 * two from drifting. `defineDomain`/`domainTable` from DSH are identity helpers
 * that validate at module load, so the plain spec below is equivalent (the host
 * bundle must keep DSH imports type-only).
 *
 * Write-time validation lives in `records.ts`: the DSH domain validates stored
 * records only at open (S2), so `create`/`update` parse the complete record
 * before any table call. `invalidRecords` is deliberately not set: well-formed
 * documents that fail this schema reject at open rather than being skipped.
 *
 * Accepted M1 limit (S2): the `storage-json` per-record backend reads malformed
 * JSON and documents with an unaccepted version as absent records; open
 * succeeds, the files remain on disk, and there is no separate integrity layer.
 */
import { z } from 'zod'
import type { Context } from '@deepseek-ai/cordis'
import type { Domain, DomainSpec, KvTable } from '@deepseek-ai/dsh-storage-domain'
import type { RunRecord } from '../factory/execution/records.ts'

export const SOFTWARE_FACTORY_DOMAIN_NAME = 'software_factory'

export const SOFTWARE_FACTORY_DOMAIN_VERSION = 2

export const SOFTWARE_FACTORY_RUNS_TABLE = 'runs'

export const SOFTWARE_FACTORY_GITHUB_CONNECTIONS_TABLE = 'github_connections'

/** Per-record keys must match this backend rule; the adapter validates before any table call. */
export const RUNS_KEY_PATTERN = /^[a-zA-Z0-9_-]+$/

export class InvalidRunKeyError extends Error {
  readonly code = 'invalid-run-key'
  readonly key: string

  constructor(key: string) {
    super(`Run record key "${key}" must match ${String(RUNS_KEY_PATTERN)}.`)
    this.name = 'InvalidRunKeyError'
    this.key = key
  }
}

/** Compose the safe `<workspaceId>_<runId>` per-record key. */
export function runsKey(workspaceId: string, runId: string): string {
  const key = `${workspaceId}_${runId}`

  if (workspaceId.length === 0 || runId.length === 0 || !RUNS_KEY_PATTERN.test(key)) {
    throw new InvalidRunKeyError(key)
  }

  return key
}

export function isSafeRunsKey(key: string): boolean {
  return RUNS_KEY_PATTERN.test(key)
}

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

const STAGE_ATTEMPT_STATES = [
  'queued',
  'running',
  'passed',
  'failed',
  'needs_revision',
  'blocked',
  'cancelled',
] as const

const ATTEMPT_FAILURE_CODES = [
  'invalid-result',
  'gate-failed',
  'execution-failed',
  'execution-timeout',
  'producer-failed',
  'producer-needs-input',
  'producer-blocked',
  'needs-revision',
  'interrupted',
  'cancelled',
] as const

const RUN_BLOCK_CODES = [
  ...ATTEMPT_FAILURE_CODES,
  'attempt-limit',
  'stage-time-limit',
  'capability-unavailable',
  'root-unavailable',
  'repair-limit',
  'invalid-state',
  'plan-invalid',
  'plan-revision-limit',
  'task-attempt-limit',
  'task-failed',
  'merge-failed',
] as const

const runStateSchema = z.enum(RUN_STATES)
const stageAttemptStateSchema = z.enum(STAGE_ATTEMPT_STATES)
const attemptFailureCodeSchema = z.enum(ATTEMPT_FAILURE_CODES)
const runBlockCodeSchema = z.enum(RUN_BLOCK_CODES)
const templateIdSchema = z.enum(['plan', 'full', 'light'])
const gateTypeSchema = z.enum(['artifact', 'command'])
const gateStatusSchema = z.enum(['pass', 'fail'])

const attemptFailureSchema = z.strictObject({
  code: attemptFailureCodeSchema,
  message: z.string(),
})

const artifactRefSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  format: z.enum(['markdown', 'text']),
  sha256: z.string(),
  bytes: z.number(),
  attachmentId: z.string(),
  stageId: z.string(),
  attemptId: z.string(),
  acceptedAt: z.number(),
  commitId: z.string().optional(),
  superseded: z.boolean().optional(),
})

const acceptedResultSchema = z.strictObject({
  attemptId: z.string(),
  producerStatus: z.literal('completed'),
  summary: z.string(),
  outputs: z.array(artifactRefSchema),
  acceptedAt: z.number(),
})

const gateEvidenceSchema = z.strictObject({
  kind: gateTypeSchema,
  detail: z.string(),
})

const gateResultSchema = z.strictObject({
  gateId: z.string(),
  type: gateTypeSchema,
  status: gateStatusSchema,
  reasons: z.array(z.string()),
  evidence: z.array(gateEvidenceSchema),
  evaluatedAt: z.number(),
})

const stageAttemptSchema = z.strictObject({
  id: z.string(),
  stageId: z.string(),
  number: z.number(),
  fencingToken: z.number(),
  state: stageAttemptStateSchema,
  inputRefs: z.array(artifactRefSchema),
  feedback: z.string().nullable(),
  notBefore: z.number(),
  createdAt: z.number(),
  startedAt: z.number().nullable(),
  deadlineAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  result: acceptedResultSchema.nullable(),
  gateResults: z.array(gateResultSchema),
  failure: attemptFailureSchema.nullable(),
  commitId: z.string().nullable().optional(),
  stageCycleStartedAt: z.number().nullable().optional(),
  stageActivityAt: z.number().nullable().optional(),
})

const requiredSectionSchema = z.strictObject({
  heading: z.string(),
  minChars: z.number(),
})

const artifactChecksSchema = z.strictObject({
  nonEmpty: z.literal(true),
  maxBytes: z.number(),
  minChars: z.number(),
  requiredSections: z.array(requiredSectionSchema),
})

const artifactGateSchema = z.strictObject({
  id: z.string(),
  type: z.literal('artifact'),
  required: z.boolean(),
  artifact: z.string(),
  checks: artifactChecksSchema,
})

const commandGateSchema = z.strictObject({
  id: z.string(),
  type: z.literal('command'),
  required: z.boolean(),
  argv: z.array(z.string()),
  timeoutMs: z.number(),
  maxOutputBytes: z.number(),
})

const gateSpecSchema = z.discriminatedUnion('type', [artifactGateSchema, commandGateSchema])

const outputContractSchema = z.strictObject({
  name: z.string(),
  format: z.literal('markdown'),
  required: z.literal(true),
})

const captureSpecSchema = z.strictObject({
  name: z.string(),
  kind: z.literal('git-diff'),
  format: z.literal('text'),
  maxBytes: z.number(),
})

const reviewContractSchema = z.strictObject({
  decisions: z.array(z.enum(['pass', 'needs_revision'])),
})

const repairPolicySchema = z.strictObject({
  targetStageId: z.string(),
  maxRounds: z.number(),
})

const stageSpecSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  kind: z.enum(['agent', 'checks', 'report']),
  pattern: z.literal('single'),
  role: z.string().nullable(),
  inputs: z.array(z.string()),
  outputs: z.array(outputContractSchema),
  gates: z.array(gateSpecSchema),
  onPass: z.string().nullable(),
  retry: z.strictObject({
    maxAttempts: z.number(),
    backoffMs: z.array(z.number()),
  }),
  limits: z.strictObject({
    maxAttemptMs: z.number(),
    maxStageMs: z.number(),
  }),
  isolation: z.strictObject({
    mode: z.enum(['readOnly', 'workspace']),
  }),
  producer: z.enum(['agent', 'engine']).optional(),
  captures: z.array(captureSpecSchema).optional(),
  review: reviewContractSchema.nullable().optional(),
  repair: repairPolicySchema.nullable().optional(),
  plan: z.strictObject({ producesGraph: z.literal(true) }).nullable().optional(),
  graph: z
    .strictObject({
      maxConcurrency: z.number(),
      maxAttempts: z.number(),
      maxAttemptMs: z.number(),
      protectedPaths: z.array(z.string()),
    })
    .nullable()
    .optional(),
})

const roleProfileSchema = z.strictObject({
  id: z.string(),
  preset: z.string(),
  instructions: z.string(),
})

const completionSpecSchema = z.strictObject({
  stageId: z.string(),
  artifact: z.string(),
})

const eventEnvelope = {
  seq: z.number(),
  at: z.number(),
  runId: z.string(),
}

const journalEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...eventEnvelope, type: z.literal('run.created') }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('run.started'),
    rootSessionId: z.string(),
    stageId: z.string(),
    attemptId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('run.recovered'),
    stageId: z.string().nullable(),
    attemptId: z.string().nullable(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('run.blocked'),
    code: runBlockCodeSchema,
    message: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('run.completed'),
    artifactId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('run.delivery'),
    status: z.enum(['pending', 'succeeded', 'failed', 'skipped']),
    message: z.string().nullable(),
  }),
  z.strictObject({ ...eventEnvelope, type: z.literal('run.cancelled') }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('attempt.queued'),
    stageId: z.string(),
    attemptId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('attempt.started'),
    stageId: z.string(),
    attemptId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('attempt.passed'),
    stageId: z.string(),
    attemptId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('attempt.failed'),
    stageId: z.string(),
    attemptId: z.string(),
    code: attemptFailureCodeSchema,
    message: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('attempt.blocked'),
    stageId: z.string(),
    attemptId: z.string(),
    code: attemptFailureCodeSchema,
    message: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('attempt.cancelled'),
    stageId: z.string(),
    attemptId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('attempt.needs_revision'),
    stageId: z.string(),
    attemptId: z.string(),
    targetStageId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('gate.evaluated'),
    stageId: z.string(),
    attemptId: z.string(),
    gateId: z.string(),
    status: gateStatusSchema,
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('artifact.accepted'),
    stageId: z.string(),
    attemptId: z.string(),
    artifactId: z.string(),
    name: z.string(),
    sha256: z.string(),
    bytes: z.number(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('plan.submitted'),
    planRevision: z.number(),
    planHash: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('plan.approval_requested'),
    requestId: z.string(),
    planRevision: z.number(),
    planHash: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('plan.decided'),
    requestId: z.string(),
    planRevision: z.number(),
    planHash: z.string(),
    outcome: z.enum(['approve', 'request_changes', 'reject']),
    actor: z.enum(['human', 'auto']),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('plan.models_changed'),
    planRevision: z.number(),
    planHash: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('task.dispatched'),
    taskId: z.string(),
    attemptId: z.string(),
    roleId: z.string(),
    model: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('task.started'),
    taskId: z.string(),
    attemptId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('task.passed'),
    taskId: z.string(),
    attemptId: z.string(),
    commitId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('task.failed'),
    taskId: z.string(),
    attemptId: z.string(),
    code: attemptFailureCodeSchema,
    message: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('task.merged'),
    taskId: z.string(),
    commitId: z.string(),
  }),
  z.strictObject({
    ...eventEnvelope,
    type: z.literal('task.invalidated'),
    taskId: z.string(),
    reason: z.string(),
  }),
])

const sessionSchema = z.strictObject({
  mode: z.literal('new'),
  mainSessionId: z.string().nullable(),
})

const blockedSchema = z.strictObject({
  code: runBlockCodeSchema,
  message: z.string(),
})

const leaseSchema = z.strictObject({
  owner: z.string(),
  epoch: z.number(),
})

const worktreeBindingSchema = z.strictObject({
  path: z.string(),
  workspaceRoot: z.string().optional(),
  branch: z.string(),
  baseCommit: z.string(),
  repositoryRoot: z.string(),
  targetBranch: z.string().nullable().optional(),
  startedFromSnapshot: z.boolean().optional(),
})

const githubIssueSnapshotSchema = z.strictObject({
  reference: z.string(),
  repository: z.string(),
  number: z.number(),
  title: z.string(),
  body: z.string(),
  url: z.string(),
  state: z.string(),
  fetchedAt: z.number(),
})

const githubPullRequestSchema = z.strictObject({
  number: z.number(),
  url: z.string(),
  state: z.string(),
  baseBranch: z.string(),
  headBranch: z.string(),
  updatedAt: z.number(),
})

const githubDeliverySchema = z.strictObject({
  status: z.enum(['pending', 'succeeded', 'failed', 'skipped']),
  message: z.string().nullable(),
  at: z.number(),
})

const runDeliverySchema = z.strictObject({
  mode: z.enum(['local', 'github-pr']),
  draft: z.boolean().optional(),
  baseBranch: z.string().nullable().optional(),
  remote: z.string().nullable().optional(),
  title: z.string().optional(),
})

const runGitHubSchema = z.strictObject({
  issue: githubIssueSnapshotSchema.nullable().optional(),
  pullRequest: githubPullRequestSchema.nullable().optional(),
  delivery: githubDeliverySchema.nullable().optional(),
})

const verificationCommandSchema = z.strictObject({
  id: z.string(),
  argv: z.array(z.string()),
  timeoutMs: z.number(),
  maxOutputBytes: z.number(),
})

const taskNodeSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  dependsOn: z.array(z.string()),
  writeScope: z.array(z.string()),
  acceptance: z.array(z.string()),
  checks: z.array(z.string()),
  role: z.string(),
  limits: z
    .strictObject({
      maxAttempts: z.number(),
      maxAttemptMs: z.number(),
    })
    .optional(),
})

const planRoleProfileSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  preset: z.string(),
  instructions: z.string(),
  capability: z.enum(['workspace', 'readOnly']),
  defaultModel: z.string().optional(),
})

const planSpecArtifactSchema = z.strictObject({
  name: z.string(),
  sha256: z.string(),
})

const planDecisionSchema = z.strictObject({
  requestId: z.string(),
  runId: z.string(),
  planRevision: z.number(),
  planHash: z.string(),
  outcome: z.enum(['approve', 'request_changes', 'reject']),
  message: z.string().optional(),
  actor: z.literal('human'),
  decidedAt: z.number(),
})

const planStateSchema = z.strictObject({
  revision: z.number(),
  graph: z.strictObject({
    tasks: z.array(taskNodeSchema),
    roles: z.array(planRoleProfileSchema),
  }),
  roleModels: z.record(z.string(), z.string()),
  planHash: z.string(),
  requestId: z.string().nullable(),
  requestedAt: z.number().nullable(),
  approvedAt: z.number().nullable(),
  approvalSource: z.enum(['human', 'auto']).nullable(),
  decisions: z.array(planDecisionSchema),
  spec: z.array(planSpecArtifactSchema),
})

const taskRecordSchema = z.strictObject({
  id: z.string(),
  state: z.enum(['pending', 'ready', 'running', 'passed', 'failed', 'blocked', 'cancelled']),
  attemptIds: z.array(z.string()),
  acceptedAttemptId: z.string().nullable(),
  acceptedCommitId: z.string().nullable(),
  branch: z.string().nullable(),
  worktree: worktreeBindingSchema.nullable(),
  baseCommit: z.string().nullable(),
  dependsOnCommits: z.record(z.string(), z.string()),
  merge: z.strictObject({
    state: z.enum(['none', 'pending', 'merging', 'merged']),
    commitId: z.string().nullable(),
  }),
  feedback: z.string().nullable(),
  attempts: z.number(),
  repairRounds: z.number(),
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
})

const taskAttemptSchema = z.strictObject({
  id: z.string(),
  taskId: z.string(),
  number: z.number(),
  fencingToken: z.number(),
  state: stageAttemptStateSchema,
  roleId: z.string(),
  model: z.string(),
  baseCommit: z.string().nullable(),
  worktree: worktreeBindingSchema.nullable(),
  feedback: z.string().nullable(),
  createdAt: z.number(),
  startedAt: z.number().nullable(),
  deadlineAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  summary: z.string().nullable(),
  failure: attemptFailureSchema.nullable(),
  gateResults: z.array(gateResultSchema),
  commitId: z.string().nullable(),
  childSessionId: z.string().nullable(),
  durationMs: z.number(),
  usage: z
    .strictObject({
      inputTokens: z.number(),
      outputTokens: z.number(),
      totalTokens: z.number().nullable(),
    })
    .nullable(),
})

const runRecordObjectSchema = z.strictObject({
  workspaceId: z.string(),
  workspacePath: z.string(),
  id: z.string(),
  number: z.number(),
  workItemId: z.string(),
  prompt: z.string(),
  templateId: templateIdSchema,
  templateVersion: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  approvalMode: z.enum(['auto', 'human']),
  session: sessionSchema,
  stages: z.array(stageSpecSchema),
  roles: z.array(roleProfileSchema),
  completion: completionSpecSchema,
  createdAt: z.number(),
  state: runStateSchema,
  revision: z.number(),
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  activeStageId: z.string().nullable(),
  activeAttemptId: z.string().nullable(),
  attempts: z.array(stageAttemptSchema),
  artifacts: z.array(artifactRefSchema),
  events: z.array(journalEventSchema),
  blocked: blockedSchema.nullable(),
  lease: leaseSchema.nullable(),
  nextFencingToken: z.number(),
  worktree: worktreeBindingSchema.nullable().optional(),
  headCommit: z.string().nullable().optional(),
  verification: z.array(verificationCommandSchema).nullable().optional(),
  skipHooks: z.boolean().optional(),
  agentModels: z.record(z.string(), z.string()).optional(),
  repairRounds: z.number().optional(),
  plan: planStateSchema.nullable().optional(),
  tasks: z.array(taskRecordSchema).optional(),
  taskAttempts: z.array(taskAttemptSchema).optional(),
  delivery: runDeliverySchema.optional(),
  github: runGitHubSchema.optional(),
})

const githubConnectionRepositorySchema = z.strictObject({
  id: z.number(),
  owner: z.string(),
  repo: z.string(),
  fullName: z.string(),
  htmlUrl: z.string(),
  defaultBranch: z.string(),
  private: z.boolean(),
})

/** One project↔repository link; no token, account, or filesystem path. */
export const githubConnectionSchema = z.strictObject({
  workspaceId: z.string(),
  repository: githubConnectionRepositorySchema,
  remote: z.strictObject({
    name: z.literal('origin'),
    url: z.string(),
  }),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export type GitHubConnectionRecord = z.infer<typeof githubConnectionSchema>

type RunRecordValue = z.infer<typeof runRecordObjectSchema>

type MutableDeep<T> = T extends readonly (infer U)[]
  ? MutableDeep<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: MutableDeep<T[K]> }
    : T

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never

/**
 * Compile-time alignment check: the schema output and the TS `RunRecord` must
 * be mutually assignable after dropping `readonly` modifiers. A field added to
 * one side without the other fails `tsc` here.
 */
export const RUN_RECORD_SCHEMA_ALIGNED = true satisfies Equal<MutableDeep<RunRecordValue>, MutableDeep<RunRecord>>

/** Boundary schema mirroring `RunRecord` (strict: unknown fields reject). */
export const runRecordSchema: z.ZodType<RunRecord> = runRecordObjectSchema

/**
 * Domain spec: version 2 adds the `github_connections` table; version 1 data
 * keeps loading because the runs schema is unchanged.
 */
export const SOFTWARE_FACTORY_DOMAIN_SPEC = {
  name: SOFTWARE_FACTORY_DOMAIN_NAME,
  version: SOFTWARE_FACTORY_DOMAIN_VERSION,
  compatibleVersions: [1],
  layout: 'per-record',
  tables: {
    runs: { valueSchema: runRecordSchema },
    github_connections: { valueSchema: githubConnectionSchema },
  },
} satisfies DomainSpec

export type SoftwareFactoryDomain = Domain<typeof SOFTWARE_FACTORY_DOMAIN_SPEC>

export type RunsTable = Pick<KvTable<string, RunRecord>, 'get' | 'entries' | 'put' | 'update'>

export type GitHubConnectionsTable = Pick<
  KvTable<string, GitHubConnectionRecord>,
  'get' | 'entries' | 'put' | 'delete'
>

/**
 * Open the run domain. The caller owns the returned handle and closes it on
 * unload; a failed open disables the host runs service (T2.5/T2.8).
 */
export async function openSoftwareFactoryDomain(ctx: Context): Promise<SoftwareFactoryDomain> {
  return ctx.storageDomain.open(SOFTWARE_FACTORY_DOMAIN_SPEC)
}
