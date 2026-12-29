/**
 * Task DAG plan contract (task-dag plan sections 5.1 and 5.5).
 *
 * Pure data and rules: task nodes, plan-level role profiles, the canonical
 * plan hash payload, validation (structure, roles, capability, model
 * selection), write-scope overlap, and the deterministic ready-set scheduler.
 * Nothing here performs IO, calls a model, or touches DSH.
 */

import type { RoleId } from './contracts.ts'

export type TaskId = string

/** Task execution states (section 5.3). `ready` is derived, never stored. */
export type TaskState =
  | 'pending'
  | 'ready'
  | 'running'
  | 'passed'
  | 'failed'
  | 'blocked'
  | 'cancelled'

/** One task node of the plan graph. */
export interface TaskNode {
  readonly id: TaskId
  readonly title: string
  readonly description: string
  readonly dependsOn: readonly TaskId[]
  /** Repo-relative POSIX globs the task may write. */
  readonly writeScope: readonly string[]
  readonly acceptance: readonly string[]
  /** Ids from the run's snapshotted verification commands. */
  readonly checks: readonly string[]
  readonly role: RoleId
  readonly limits?: {
    readonly maxAttempts: number
    readonly maxAttemptMs: number
  } | undefined
}

/** A plan-level role profile, not an agent or session. */
export interface PlanRoleProfile {
  readonly id: RoleId
  readonly name: string
  readonly description: string
  /** Registered host preset the role runs under. */
  readonly preset: string
  readonly instructions: string
  readonly capability: RoleCapability
  readonly defaultModel?: string | undefined
}

export type RoleCapability = 'workspace' | 'readOnly'

export interface TaskGraph {
  readonly tasks: readonly TaskNode[]
  readonly roles: readonly PlanRoleProfile[]
}

/** One plan revision: graph + approved model mapping + content hash. */
export interface PlanRevision {
  readonly revision: number
  readonly graph: TaskGraph
  readonly roleModels: Readonly<Record<RoleId, string>>
  readonly planHash: string
}

export type PlanDecisionOutcome = 'approve' | 'request_changes' | 'reject'

/** A durable human decision bound to one plan revision and hash. */
export interface PlanDecision {
  readonly requestId: string
  readonly runId: string
  readonly planRevision: number
  readonly planHash: string
  readonly outcome: PlanDecisionOutcome
  readonly message?: string | undefined
  readonly actor: 'human'
  readonly decidedAt: number
}

/** A planning artifact whose content defines the specification. */
export interface PlanSpecArtifact {
  readonly name: string
  readonly sha256: string
}

/** Host facts a plan revision validates against. */
export interface PlanPresetSupport {
  readonly preset: string
  readonly capability: RoleCapability
}

export interface PlanModelSupport {
  readonly provider: string
  readonly model: string
  readonly name?: string
}

export interface PlanSupport {
  readonly presets: readonly PlanPresetSupport[]
  readonly models: readonly PlanModelSupport[]
  /** Host default route, as a `provider/model` key. */
  readonly defaultModel: string
}

/** Maximum planner revisions before a request-changes loop blocks. */
export const MAX_PLAN_REVISIONS = 3

/** Default per-run task concurrency (section 4 defaults). */
export const DEFAULT_TASK_CONCURRENCY = 2

/** Default task attempt cap when a node declares no limit. */
export const DEFAULT_TASK_MAX_ATTEMPTS = 3

/** Default per-task attempt wall clock. */
export const DEFAULT_TASK_MAX_ATTEMPT_MS = 900_000

/**
 * Paths task workers may never write. Test files are allowed only when the
 * approved task scope explicitly includes them (enforced by writeScope).
 */
export const PROTECTED_TASK_PATHS: readonly string[] = Object.freeze([
  '.factory/config.json',
  '.factory/project.json',
  '.github/workflows',
  '.gitlab-ci.yml',
  '.circleci',
])

/** Canonical `provider/model` role-model key. */
export function modelKey(provider: string, model: string): string {
  return `${provider}/${model}`
}

/** Split a canonical key at the first slash; `null` when malformed. */
export function parseModelKey(key: string): { readonly provider: string; readonly model: string } | null {
  const slash = key.indexOf('/')

  if (slash <= 0 || slash === key.length - 1) return null

  const provider = key.slice(0, slash)
  const model = key.slice(slash + 1)

  if (provider.length === 0 || model.length === 0) return null

  return { provider, model }
}

// ---------------------------------------------------------------------------
// Write scopes and protected paths
// ---------------------------------------------------------------------------

/**
 * Normalize a write-scope pattern: strip a leading `./` and trailing slashes.
 * Patterns are POSIX and may only use `*` and `?` as wildcards.
 */
function normalizePattern(value: string): string {
  return value.replace(/^\.\//, '').replace(/\/+$/, '')
}

/** One path segment contains a glob metacharacter. */
function isGlobSegment(segment: string): boolean {
  return /[*?]/.test(segment)
}

/**
 * Validate one repo-relative POSIX glob. Rejects absolute paths, parent
 * traversal, empty patterns, and backslashes.
 */
export function validateWriteScopePattern(pattern: string): string | null {
  if (pattern.length === 0) return 'Write scope patterns must be non-empty.'

  if (pattern.startsWith('/') || /^[A-Za-z]:[\\/]/.test(pattern)) {
    return `Write scope pattern "${pattern}" must be repository-relative.`
  }

  if (pattern.includes('\\')) return `Write scope pattern "${pattern}" must use POSIX separators.`

  if (/[[\]{}]/.test(pattern)) {
    return `Write scope pattern "${pattern}" may only use "*" and "?" as wildcards.`
  }

  const normalized = normalizePattern(pattern)

  if (normalized.length === 0) return `Write scope pattern "${pattern}" is empty after normalization.`

  const segments = normalized.split('/')

  if (segments.some(segment => segment === '..')) {
    return `Write scope pattern "${pattern}" must not traverse parent directories.`
  }

  return null
}

function scopeSegments(pattern: string): readonly string[] {
  return normalizePattern(pattern).split('/')
}

/**
 * Conservative overlap test between two write scopes. Two patterns overlap
 * when every leading literal segment is equal and either continues into a
 * glob or is a prefix of the other. Unknown/empty scopes never overlap.
 */
export function writeScopesOverlap(
  left: readonly string[],
  right: readonly string[],
): boolean {
  if (left.length === 0 || right.length === 0) return false

  for (const leftPattern of left) {
    for (const rightPattern of right) {
      if (patternsOverlap(leftPattern, rightPattern)) return true
    }
  }

  return false
}

function patternsOverlap(left: string, right: string): boolean {
  const a = scopeSegments(left)
  const b = scopeSegments(right)
  const length = Math.min(a.length, b.length)

  for (let index = 0; index < length; index++) {
    const leftSegment = a[index] ?? ''
    const rightSegment = b[index] ?? ''

    if (isGlobSegment(leftSegment) || isGlobSegment(rightSegment)) return true

    // Case-only variants overlap on case-insensitive filesystems (NTFS/APFS),
    // so serialize them conservatively rather than risk two writers.
    if (leftSegment.toLowerCase() !== rightSegment.toLowerCase()) return false
  }

  return true
}

/**
 * True when `path` matches a repo-relative write-scope glob. The path is
 * compared exactly as reported: no trimming, separator conversion, or other
 * rewriting, so a literal `src\\escape.ts` cannot slip under a `src/**` scope.
 */
export function writeScopeAllows(scope: readonly string[], path: string): boolean {
  if (path.length === 0 || scope.length === 0) return false

  const segments = path.split('/')

  for (const pattern of scope) {
    if (globMatches(scopeSegments(pattern), segments)) return true
  }

  return false
}

function globMatches(pattern: readonly string[], path: readonly string[]): boolean {
  if (pattern.length === 0) return path.length === 0

  const [segment, ...rest] = pattern

  if (segment === undefined) return path.length === 0

  if (segment === '**') {
    if (globMatches(rest, path)) return true

    return path.length > 0 && globMatches(pattern, path.slice(1))
  }

  const [first, ...tail] = path

  if (first === undefined) return false

  if (!segmentMatches(segment, first)) return false

  return globMatches(rest, tail)
}

/**
 * Match one path segment against one glob segment. `*` matches any run of
 * characters and `?` matches exactly one; every other character is literal, so
 * a bracket or brace never reaches a regular expression.
 */
function segmentMatches(pattern: string, value: string): boolean {
  let patternIndex = 0
  let valueIndex = 0
  let starPatternIndex = -1
  let starValueIndex = 0

  while (valueIndex < value.length) {
    const patternChar = pattern[patternIndex]

    if (patternChar === '*') {
      starPatternIndex = patternIndex
      starValueIndex = valueIndex
      patternIndex += 1

      continue
    }

    if (patternChar === '?' || patternChar === value[valueIndex]) {
      patternIndex += 1
      valueIndex += 1

      continue
    }

    if (starPatternIndex === -1) return false

    patternIndex = starPatternIndex + 1
    starValueIndex += 1
    valueIndex = starValueIndex
  }

  while (pattern[patternIndex] === '*') patternIndex += 1

  return patternIndex === pattern.length
}

/**
 * True when a write-scope glob covers a protected path (or a directory above
 * it). Conservative: a glob segment over the protected path counts as covering.
 */
function patternCoversPath(pattern: string, path: string): boolean {
  const segments = scopeSegments(pattern)
  const target = path.split('/').map(segment => segment.toLowerCase())

  for (const [index, segment] of segments.entries()) {
    if (segment === '**') return true

    const wanted = target[index]

    if (wanted === undefined) return false

    if (isGlobSegment(segment)) return true

    if (segment.toLowerCase() !== wanted) return false
  }

  return segments.length === target.length
}

/** True when a path is a protected gate/CI path a task may not write. */
export function isProtectedTaskPath(path: string, protectedPaths: readonly string[] = PROTECTED_TASK_PATHS): boolean {
  const foldedPath = path.toLowerCase()

  for (const protectedPath of protectedPaths) {
    const prefix = normalizePattern(protectedPath).toLowerCase()

    if (prefix.length === 0) continue

    if (foldedPath === prefix) return true

    if (foldedPath.startsWith(`${prefix}/`)) return true
  }

  return false
}

/**
 * The write-scope patterns that cover any of `protectedPaths`. Uses the same
 * case-insensitive conservative coverage rule as plan validation so callers
 * (including workspace-remapped protected paths) share one policy.
 */
export function protectedScopeCoverage(
  scope: readonly string[],
  protectedPaths: readonly string[] = PROTECTED_TASK_PATHS,
): readonly string[] {
  return scope.filter(pattern =>
    protectedPaths.some(protectedPath => patternCoversPath(pattern, protectedPath)),
  )
}

// ---------------------------------------------------------------------------
// Graph validation
// ---------------------------------------------------------------------------

export interface PlanIssue {
  readonly code: string
  /** Where the problem is, e.g. `tasks[1].dependsOn`. */
  readonly path: string
  readonly message: string
}

const MAX_TASK_TEXT_CHARS = 8000
const MAX_TASKS = 64
const MAX_ROLES = 32
const MAX_MODEL_KEY_CHARS = 256

/** JSON-shaped value the planner result carries (the artifacts boundary type). */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonRecord

export interface JsonRecord {
  readonly [key: string]: JsonValue
}

/** Result of parsing a planner-supplied graph value. */
export interface TaskGraphParse {
  readonly ok: boolean
  readonly graph: TaskGraph | null
  readonly issues: readonly PlanIssue[]
}

function isJsonRecord(value: JsonValue | undefined): value is JsonRecord {
  return value !== null && value !== undefined && Object.prototype.toString.call(value) === '[object Object]'
}

function isJsonString(value: JsonValue | undefined): value is string {
  return Object.prototype.toString.call(value) === '[object String]'
}

function isJsonNumber(value: JsonValue | undefined): value is number {
  return Object.prototype.toString.call(value) === '[object Number]'
}

function isStringArray(value: JsonValue | undefined): readonly string[] | null {
  if (!Array.isArray(value)) return null

  const strings: string[] = []

  for (const item of value) {
    if (!isJsonString(item)) return null

    strings.push(item)
  }

  return strings
}

/**
 * Normalize the LLM-shaped writeScope value: a missing/null scope is empty, a
 * single string is a one-glob scope, and an array must contain only strings.
 * Anything else is rejected. Empty-scope legality is checked per role later.
 */
function normalizeWriteScope(value: JsonValue | undefined): readonly string[] | null {
  if (value === undefined || value === null) return []

  if (isJsonString(value)) return [value]

  return isStringArray(value)
}

function boundedString(value: JsonValue | undefined, maxChars: number): string | null {
  if (!isJsonString(value)) return null

  if (value.length === 0 || [...value].length > maxChars) return null

  return value
}

/**
 * Validate an untrusted plan-graph value (the planner's structured result).
 * Returns the narrowed graph only when every structure/business rule passes.
 */
export function parseTaskGraph(value: JsonValue | undefined): TaskGraphParse {
  const issues: PlanIssue[] = []

  if (!isJsonRecord(value)) {
    return {
      ok: false,
      graph: null,
      issues: [{ code: 'invalid-graph', path: 'plan', message: 'The plan graph must be an object.' }],
    }
  }

  for (const key of Object.keys(value)) {
    if (key !== 'tasks' && key !== 'roles') {
      issues.push({ code: 'unknown-field', path: `plan.${key}`, message: `Unknown plan field "${key}".` })
    }
  }

  const rawTasks = value['tasks']
  const rawRoles = value['roles']

  if (!Array.isArray(rawTasks)) {
    issues.push({ code: 'invalid-graph', path: 'plan.tasks', message: 'The plan graph needs a tasks array.' })
  } else if (rawTasks.length === 0) {
    issues.push({ code: 'empty-graph', path: 'plan.tasks', message: 'The task graph must not be empty.' })
  } else if (rawTasks.length > MAX_TASKS) {
    issues.push({ code: 'graph-too-large', path: 'plan.tasks', message: `The task graph may declare at most ${MAX_TASKS} tasks.` })
  }

  if (!Array.isArray(rawRoles)) {
    issues.push({ code: 'invalid-graph', path: 'plan.roles', message: 'The plan graph needs a roles array.' })
  } else if (rawRoles.length === 0) {
    issues.push({ code: 'empty-roles', path: 'plan.roles', message: 'The plan graph must declare at least one role.' })
  } else if (rawRoles.length > MAX_ROLES) {
    issues.push({ code: 'too-many-roles', path: 'plan.roles', message: `A plan may declare at most ${MAX_ROLES} roles.` })
  }

  const declaredRoles: PlanRoleProfile[] = []
  const roleIds = new Set<string>()

  if (Array.isArray(rawRoles)) {
    for (const [index, raw] of rawRoles.entries()) {
      const path = `plan.roles[${index}]`
      const role = parseRole(raw, path, issues)

      if (role === null) continue

      if (roleIds.has(role.id)) {
        issues.push({ code: 'duplicate-role-id', path: `${path}.id`, message: `Role id "${role.id}" is declared more than once.` })
      } else {
        roleIds.add(role.id)
      }

      declaredRoles.push(role)
    }
  }

  const tasks: TaskNode[] = []
  const taskIds = new Set<string>()
  // Report the original array index even when an earlier entry was dropped.
  const taskIndices = new Map<string, number>()

  if (Array.isArray(rawTasks)) {
    for (const [index, raw] of rawTasks.entries()) {
      const path = `plan.tasks[${index}]`
      const task = parseTask(raw, path, issues)

      if (task === null) continue

      if (taskIds.has(task.id)) {
        issues.push({ code: 'duplicate-task-id', path: `${path}.id`, message: `Task id "${task.id}" is declared more than once.` })
      } else {
        taskIds.add(task.id)
      }

      taskIndices.set(task.id, index)
      tasks.push(task)
    }
  }

  const taskIndex = (task: TaskNode): number => taskIndices.get(task.id) ?? 0

  const graph: TaskGraph = { tasks, roles: declaredRoles }

  for (const task of tasks) {
    for (const dependency of task.dependsOn) {
      if (dependency === task.id) {
        issues.push({
          code: 'self-dependency',
          path: `plan.tasks[${taskIndex(task)}].dependsOn`,
          message: `Task "${task.id}" depends on itself.`,
        })
      } else if (!taskIds.has(dependency)) {
        issues.push({
          code: 'unknown-dependency',
          path: `plan.tasks[${taskIndex(task)}].dependsOn`,
          message: `Task "${task.id}" depends on unknown task "${dependency}".`,
        })
      }
    }
  }

  const cycle = findCycle(graph)

  if (cycle !== null) {
    issues.push({
      code: 'cycle',
      path: 'plan.tasks',
      message: `The task graph has a dependency cycle: ${cycle.join(' -> ')}.`,
    })
  }

  for (const task of tasks) {
    if (!roleIds.has(task.role)) {
      issues.push({
        code: 'unknown-role',
        path: `plan.tasks[${taskIndex(task)}].role`,
        message: `Task "${task.id}" references undefined role "${task.role}".`,
      })
    }
  }

  const usedRoles = new Set(tasks.map(task => task.role))

  // Roles that no task uses are normalized out of the task graph instead of
  // failing the plan. The approval panel and role-model rows show only roles
  // that actually execute tasks.
  const roles = declaredRoles.filter(role => usedRoles.has(role.id))
  const finalGraph: TaskGraph = { tasks, roles }

  for (const task of tasks) {
    const path = `plan.tasks[${taskIndex(task)}].writeScope`

    if (task.writeScope.length === 0 && roleCapabilityFor(roles, task.role) === 'workspace') {
      issues.push({
        code: 'missing-write-scope',
        path,
        message: `Task "${task.id}" is assigned to a workspace role but declares no write scope.`,
      })
    }

    if (task.writeScope.length > 0 && roleCapabilityFor(roles, task.role) === 'readOnly') {
      issues.push({
        code: 'readonly-write-task',
        path,
        message: `Task "${task.id}" writes files but its role "${task.role}" is read-only.`,
      })
    }

    // A protected gate/CI path must be refused at plan time, not only after a
    // task has already written it.
    const covered = protectedScopeCoverage(task.writeScope, PROTECTED_TASK_PATHS)

    if (covered.length > 0) {
      issues.push({
        code: 'protected-write-scope',
        path,
        message: `Task "${task.id}" write scope covers a protected path: ${covered.join(', ')}.`,
      })
    }
  }

  return { ok: issues.length === 0, graph: issues.length === 0 ? finalGraph : null, issues }
}

function parseRole(value: JsonValue | undefined, path: string, issues: PlanIssue[]): PlanRoleProfile | null {
  if (!isJsonRecord(value)) {
    issues.push({ code: 'invalid-role', path, message: 'A role profile must be an object.' })

    return null
  }

  const allowed = new Set(['id', 'name', 'description', 'preset', 'instructions', 'capability', 'defaultModel'])

  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) issues.push({ code: 'unknown-field', path: `${path}.${key}`, message: `Unknown role field "${key}".` })
  }

  const id = boundedString(value['id'], 128)
  const name = boundedString(value['name'], 200)
  const description = boundedString(value['description'], MAX_TASK_TEXT_CHARS)
  const preset = boundedString(value['preset'], 200)
  const instructions = boundedString(value['instructions'], MAX_TASK_TEXT_CHARS)
  const capability = value['capability']

  if (id === null) issues.push({ code: 'invalid-role', path: `${path}.id`, message: 'A role needs a non-empty id.' })

  if (name === null) issues.push({ code: 'invalid-role', path: `${path}.name`, message: 'A role needs a non-empty name.' })

  if (description === null) issues.push({ code: 'invalid-role', path: `${path}.description`, message: 'A role needs a non-empty description.' })

  if (preset === null) issues.push({ code: 'invalid-role', path: `${path}.preset`, message: 'A role needs a non-empty preset id.' })

  if (instructions === null) issues.push({ code: 'invalid-role', path: `${path}.instructions`, message: 'A role needs non-empty instructions.' })

  if (capability !== 'workspace' && capability !== 'readOnly') {
    issues.push({ code: 'unsupported-capability', path: `${path}.capability`, message: 'Role capability must be "workspace" or "readOnly".' })
  }

  const defaultModelField = value['defaultModel']
  let defaultModel: string | undefined

  if (defaultModelField !== undefined) {
    if (!isJsonString(defaultModelField) || defaultModelField.length === 0 || defaultModelField.length > MAX_MODEL_KEY_CHARS) {
      issues.push({ code: 'invalid-model', path: `${path}.defaultModel`, message: 'defaultModel must be a valid provider/model key.' })
    } else if (parseModelKey(defaultModelField) === null) {
      issues.push({ code: 'invalid-model', path: `${path}.defaultModel`, message: `defaultModel "${defaultModelField}" is not a provider/model key.` })
    } else {
      defaultModel = defaultModelField
    }
  }

  if (
    id === null ||
    name === null ||
    description === null ||
    preset === null ||
    instructions === null ||
    (capability !== 'workspace' && capability !== 'readOnly')
  ) {
    return null
  }

  const profile: PlanRoleProfile = {
    id,
    name,
    description,
    preset,
    instructions,
    capability,
  }

  return defaultModel === undefined ? profile : { ...profile, defaultModel }
}

function parseTask(value: JsonValue | undefined, path: string, issues: PlanIssue[]): TaskNode | null {
  if (!isJsonRecord(value)) {
    issues.push({ code: 'invalid-task', path, message: 'A task node must be an object.' })

    return null
  }

  const allowed = new Set([
    'id',
    'title',
    'description',
    'dependsOn',
    'writeScope',
    'acceptance',
    'checks',
    'role',
    'limits',
  ])

  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) issues.push({ code: 'unknown-field', path: `${path}.${key}`, message: `Unknown task field "${key}".` })
  }

  const id = boundedString(value['id'], 128)
  const title = boundedString(value['title'], 300)
  const description = boundedString(value['description'], MAX_TASK_TEXT_CHARS)
  const role = boundedString(value['role'], 128)
  const dependsOn = isStringArray(value['dependsOn'])
  const writeScope = normalizeWriteScope(value['writeScope'])
  const acceptance = isStringArray(value['acceptance'])
  const checks = isStringArray(value['checks'])

  if (id === null) issues.push({ code: 'invalid-task', path: `${path}.id`, message: 'A task needs a non-empty id.' })

  if (title === null) issues.push({ code: 'invalid-task', path: `${path}.title`, message: 'A task needs a non-empty title.' })

  if (description === null) issues.push({ code: 'invalid-task', path: `${path}.description`, message: 'A task needs a non-empty description.' })

  if (role === null) issues.push({ code: 'invalid-task', path: `${path}.role`, message: 'A task needs a role id.' })

  if (dependsOn === null) issues.push({ code: 'invalid-task', path: `${path}.dependsOn`, message: 'dependsOn must be an array of task ids.' })

  if (writeScope === null) {
    issues.push({
      code: 'invalid-task',
      path: `${path}.writeScope`,
      message: 'writeScope must be a string or an array of globs.',
    })
  }

  if (acceptance === null) issues.push({ code: 'invalid-task', path: `${path}.acceptance`, message: 'acceptance must be an array of strings.' })

  if (checks === null) issues.push({ code: 'invalid-task', path: `${path}.checks`, message: 'checks must be an array of command ids.' })

  if (writeScope !== null) {
    for (const pattern of writeScope) {
      const problem = validateWriteScopePattern(pattern)

      if (problem !== null) {
        issues.push({ code: 'invalid-write-scope', path: `${path}.writeScope`, message: problem })
      }
    }
  }

  if (checks !== null) {
    for (const check of checks) {
      if (check.length === 0) {
        issues.push({ code: 'invalid-check', path: `${path}.checks`, message: 'A task check id must be non-empty.' })
      }
    }
  }

  let limits: TaskNode['limits']

  if (value['limits'] !== undefined) {
    const raw = value['limits']

    if (!isJsonRecord(raw)) {
      issues.push({ code: 'invalid-limits', path: `${path}.limits`, message: 'Task limits must be an object.' })
    } else {
      const maxAttemptsField = raw['maxAttempts']
      const maxAttemptMsField = raw['maxAttemptMs']
      const maxAttempts = isJsonNumber(maxAttemptsField) ? maxAttemptsField : null
      const maxAttemptMs = isJsonNumber(maxAttemptMsField) ? maxAttemptMsField : null

      if (maxAttempts === null || !Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) {
        issues.push({ code: 'invalid-limits', path: `${path}.limits.maxAttempts`, message: 'maxAttempts must be an integer from 1 to 5.' })
      }

      if (maxAttemptMs === null || !Number.isFinite(maxAttemptMs) || maxAttemptMs <= 0) {
        issues.push({ code: 'invalid-limits', path: `${path}.limits.maxAttemptMs`, message: 'maxAttemptMs must be a positive number.' })
      }

      if (
        maxAttempts !== null &&
        Number.isInteger(maxAttempts) &&
        maxAttempts >= 1 &&
        maxAttempts <= 5 &&
        maxAttemptMs !== null &&
        Number.isFinite(maxAttemptMs) &&
        maxAttemptMs > 0
      ) {
        limits = { maxAttempts, maxAttemptMs }
      }
    }
  }

  if (
    id === null ||
    title === null ||
    description === null ||
    role === null ||
    dependsOn === null ||
    writeScope === null ||
    acceptance === null ||
    checks === null
  ) {
    return null
  }

  const node: TaskNode = {
    id,
    title,
    description,
    dependsOn,
    writeScope,
    acceptance,
    checks,
    role,
  }

  return limits === undefined ? node : { ...node, limits }
}

function roleCapabilityFor(roles: readonly PlanRoleProfile[], roleId: string): RoleCapability | null {
  return roles.find(role => role.id === roleId)?.capability ?? null
}

function findCycle(graph: TaskGraph): readonly string[] | null {
  const byId = new Map(graph.tasks.map(task => [task.id, task]))
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const stack: string[] = []

  const visit = (id: string): readonly string[] | null => {
    if (visited.has(id)) return null

    if (visiting.has(id)) {
      const start = stack.indexOf(id)

      return [...stack.slice(start), id]
    }

    const task = byId.get(id)

    if (task === undefined) return null

    visiting.add(id)
    stack.push(id)

    for (const dependency of task.dependsOn) {
      const found = visit(dependency)

      if (found !== null) return found
    }

    stack.pop()
    visiting.delete(id)
    visited.add(id)

    return null
  }

  for (const task of graph.tasks) {
    const found = visit(task.id)

    if (found !== null) return found
  }

  return null
}

/**
 * Validate a graph against the host: every role's preset must be supported
 * with the declared capability, every role must have a valid selected model,
 * and every task check must name a snapshotted verification command.
 */
export function validatePlanForSupport(
  graph: TaskGraph,
  roleModels: Readonly<Record<string, string>>,
  support: PlanSupport,
  verificationIds: readonly string[],
): readonly PlanIssue[] {
  const issues: PlanIssue[] = []
  const presetById = new Map(support.presets.map(preset => [preset.preset, preset]))
  const modelKeys = new Set(support.models.map(option => modelKey(option.provider, option.model)))
  const roleIds = new Set(graph.roles.map(role => role.id))
  const checkIds = new Set(verificationIds)

  for (const [index, role] of graph.roles.entries()) {
    const preset = presetById.get(role.preset)

    if (preset === undefined) {
      issues.push({
        code: 'unsupported-preset',
        path: `plan.roles[${index}].preset`,
        message: `Role "${role.id}" uses preset "${role.preset}", which the host does not support.`,
      })
    } else if (preset.capability !== role.capability) {
      issues.push({
        code: 'capability-mismatch',
        path: `plan.roles[${index}].capability`,
        message: `Role "${role.id}" declares capability "${role.capability}", but preset "${role.preset}" is ${preset.capability}.`,
      })
    }

    const model = roleModels[role.id]

    if (model === undefined || model.length === 0) {
      issues.push({
        code: 'missing-model',
        path: `plan.roleModels.${role.id}`,
        message: `Role "${role.id}" has no selected model.`,
      })
    } else if (!modelKeys.has(model)) {
      issues.push({
        code: 'unsupported-model',
        path: `plan.roleModels.${role.id}`,
        message: `Model "${model}" is not available on the host.`,
      })
    }
  }

  for (const key of Object.keys(roleModels)) {
    if (!roleIds.has(key)) {
      issues.push({
        code: 'unknown-role-model',
        path: `plan.roleModels.${key}`,
        message: `Selected model mapping references undefined role "${key}".`,
      })
    }
  }

  for (const task of graph.tasks) {
    for (const check of task.checks) {
      if (!checkIds.has(check)) {
        issues.push({
          code: 'unknown-check',
          path: `plan.tasks[${graph.tasks.indexOf(task)}].checks`,
          message: `Task "${task.id}" references unknown verification command "${check}".`,
        })
      }
    }
  }

  return issues
}

// ---------------------------------------------------------------------------
// Canonical plan hash payload
// ---------------------------------------------------------------------------

function taskJson(task: TaskNode): JsonRecord {
  const base = {
    id: task.id,
    title: task.title,
    description: task.description,
    dependsOn: [...task.dependsOn],
    writeScope: [...task.writeScope],
    acceptance: [...task.acceptance],
    checks: [...task.checks],
    role: task.role,
  }

  if (task.limits === undefined) return base

  return {
    ...base,
    limits: { maxAttempts: task.limits.maxAttempts, maxAttemptMs: task.limits.maxAttemptMs },
  }
}

function roleJson(role: PlanRoleProfile): JsonRecord {
  const base = {
    id: role.id,
    name: role.name,
    description: role.description,
    preset: role.preset,
    instructions: role.instructions,
    capability: role.capability,
  }

  if (role.defaultModel === undefined) return base

  return { ...base, defaultModel: role.defaultModel }
}

/** Deterministic JSON: object keys sorted recursively; array order preserved. */
export function stableStringify(value: JsonValue): string {
  if (Array.isArray(value)) return `[${value.map(item => stableStringify(item)).join(',')}]`

  if (isJsonRecord(value)) {
    const keys = Object.keys(value).sort()

    return `{${keys.map(key => `${JSON.stringify(key)}:${stableStringify(value[key] ?? null)}`).join(',')}}`
  }

  return JSON.stringify(value) ?? 'null'
}

/**
 * The canonical plan-hash payload. It covers the graph, role definitions,
 * selected role models, and the planning artifacts that define the
 * specification; any semantic edit changes the payload (and so the hash).
 */
export function canonicalPlanPayload(input: {
  readonly graph: TaskGraph
  readonly roleModels: Readonly<Record<string, string>>
  readonly spec: readonly PlanSpecArtifact[]
}): string {
  // Build from entries so a key such as `__proto__` stays an own data property.
  const roleModels = Object.fromEntries(
    Object.keys(input.roleModels)
      .sort()
      .flatMap(key => {
        const value = input.roleModels[key]

        return value === undefined ? [] : [[key, value] as const]
      }),
  )

  return stableStringify({
    version: 1,
    graph: {
      tasks: input.graph.tasks.map(taskJson),
      roles: input.graph.roles.map(roleJson),
    },
    roleModels,
    // Code-unit order, not locale collation, so the hash is host-independent.
    spec: [...input.spec]
      .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
      .map(entry => ({ name: entry.name, sha256: entry.sha256 })),
  })
}

// ---------------------------------------------------------------------------
// Ready-set scheduler
// ---------------------------------------------------------------------------

export interface TaskSchedulerEntry {
  readonly id: TaskId
  readonly state: TaskState
  readonly merged: boolean
}

export interface ReadyTasksInput {
  readonly graph: TaskGraph
  readonly tasks: readonly TaskSchedulerEntry[]
  readonly capacity: number
}

/**
 * Pure deterministic ready-set: pending tasks whose dependencies are passed
 * and merged, whose write scope is disjoint from every running task, within
 * the concurrency budget, in graph order. At most one ready task means the
 * serial path; nothing fans out speculatively.
 */
export function readyTaskIds(input: ReadyTasksInput): readonly TaskId[] {
  if (input.capacity <= 0) return []

  const entries = new Map(input.tasks.map(entry => [entry.id, entry]))
  const nodes = new Map(input.graph.tasks.map(node => [node.id, node]))
  const running = input.tasks.filter(entry => entry.state === 'running')

  const runningNodes = running
    .map(entry => nodes.get(entry.id))
    .filter((node): node is TaskNode => node !== undefined)

  let slots = Math.max(0, input.capacity - running.length)
  const ready: TaskId[] = []

  for (const node of input.graph.tasks) {
    if (slots === 0) break

    const entry = entries.get(node.id)

    if (entry === undefined || entry.state !== 'pending') continue

    const dependenciesReady = node.dependsOn.every((dependency) => {
      const dependencyEntry = entries.get(dependency)

      return dependencyEntry !== undefined && dependencyEntry.state === 'passed' && dependencyEntry.merged
    })

    if (!dependenciesReady) continue

    // A task selected earlier in this pass also holds its scope.
    const overlaps = runningNodes.some(candidate => writeScopesOverlap(node.writeScope, candidate.writeScope))

    if (overlaps) continue

    ready.push(node.id)
    runningNodes.push(node)
    slots -= 1
  }

  return ready
}

export interface TaskLimits {
  readonly maxAttempts: number
  readonly maxAttemptMs: number
}

/** Default per-task attempt limit and wall clock from node/plan defaults. */
export function taskLimits(node: TaskNode): TaskLimits {
  return {
    maxAttempts: node.limits?.maxAttempts ?? DEFAULT_TASK_MAX_ATTEMPTS,
    maxAttemptMs: node.limits?.maxAttemptMs ?? DEFAULT_TASK_MAX_ATTEMPT_MS,
  }
}
