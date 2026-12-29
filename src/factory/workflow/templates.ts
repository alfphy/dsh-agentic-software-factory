import {
  DEFAULT_TASK_CONCURRENCY,
  DEFAULT_TASK_MAX_ATTEMPTS,
  DEFAULT_TASK_MAX_ATTEMPT_MS,
  PROTECTED_TASK_PATHS,
} from './plan.ts'
import type {
  ArtifactChecks,
  CaptureSpec,
  GateSpec,
  OutputContract,
  RepairPolicy,
  RoleProfile,
  StageSpecV2,
  StageSpecV3,
  StageSpecV4,
  WorkflowTemplate,
  WorkflowTemplateV3,
  WorkflowTemplateV4,
} from './contracts.ts'

/** Maximum accepted UTF-8 size of any Plan artifact. */
export const PLAN_ARTIFACT_MAX_BYTES = 65_536

/** Maximum accepted UTF-8 size of any v3 Markdown artifact. */
export const V3_ARTIFACT_MAX_BYTES = 65_536

/** Evidence budget for the engine-captured implementation diff. Oversized diffs are bounded with a notice. */
export const IMPLEMENT_DIFF_MAX_BYTES = 262_144

/** Maximum number of repair rounds one Light/Full run may consume. */
export const V3_MAX_REPAIR_ROUNDS = 2

/** Registered DSH preset used by the implementer role. */
export const IMPLEMENTER_PRESET_ID = 'software-factory-implementer'

/** Registered DSH preset used by the read-only reviewer role. */
export const REVIEWER_PRESET_ID = 'software-factory-reviewer'

const PLANNER_ROLE: RoleProfile = {
  id: 'planner',
  preset: 'software-factory-planner',
  instructions:
    'You are the Software Factory planner. Produce reviewable planning documents from the work item prompt and the accepted inputs. Follow the requested output schema exactly. You have no file or command tools. Never claim that a tool ran or a file was written. If the task cannot be completed from the information given, return producerStatus "needs_input" or "blocked" with a concrete reason instead of inventing artifacts.',
}

const IMPLEMENTER_ROLE: RoleProfile = {
  id: 'implementer',
  preset: IMPLEMENTER_PRESET_ID,
  instructions:
    'You are the Software Factory implementer. You are the only role that may change code. Your working directory is an isolated git worktree on the run branch, never the main working tree. Implement the work item prompt in that worktree and write or update the tests the project verification commands require. Use the accepted planning artifacts (brief, requirements, design) and any committed plan files in the worktree as the specification. Do not commit, amend, merge, rebase, push, or switch branches: the engine commits the worktree and captures the diff itself. When the implementation and its tests are complete, return the structured result with producerStatus "completed" and the implementation.md output summarizing what changed and how it was verified. If the work cannot be completed, return "needs_input", "blocked", or "failed" with a concrete reason instead of claiming success.',
}

const REVIEWER_ROLE: RoleProfile = {
  id: 'reviewer',
  preset: REVIEWER_PRESET_ID,
  instructions:
    'You are the independent Software Factory reviewer. You have read-only file and search access to the run worktree and cannot write, edit, run commands, change git state, or delegate. Review the implementation commit against the work item prompt, the accepted planning artifacts, and any committed plan files in the worktree. Read the implementation notes, the captured diff, and the engine-produced test report from the accepted input artifacts. Return the structured result with producerStatus "completed", the review.md output, and decision "pass" when the change satisfies the specification, or "needs_revision" with concrete, bounded findings when it does not. Never claim that a tool ran when it did not; never invent a diff or test result that is not in the accepted inputs.',
}

function artifactGate(stageId: string, artifact: string, checks: ArtifactChecks): GateSpec {
  return {
    id: `${stageId}.output`,
    type: 'artifact',
    required: true,
    artifact,
    checks,
  }
}

const BRIEF_GATE = artifactGate('brief', 'brief.md', {
  nonEmpty: true,
  maxBytes: PLAN_ARTIFACT_MAX_BYTES,
  minChars: 300,
  requiredSections: [
    { heading: 'Problem', minChars: 80 },
    { heading: 'Goals', minChars: 80 },
    { heading: 'Constraints', minChars: 40 },
    { heading: 'Success Criteria', minChars: 40 },
  ],
})

const REQUIREMENT_GATE = artifactGate('requirement', 'requirements.md', {
  nonEmpty: true,
  maxBytes: PLAN_ARTIFACT_MAX_BYTES,
  minChars: 400,
  requiredSections: [
    { heading: 'Functional Requirements', minChars: 100 },
    { heading: 'Non-functional Requirements', minChars: 60 },
    { heading: 'Acceptance Criteria', minChars: 80 },
    { heading: 'Open Questions', minChars: 20 },
  ],
})

const DESIGN_GATE = artifactGate('design', 'design.md', {
  nonEmpty: true,
  maxBytes: PLAN_ARTIFACT_MAX_BYTES,
  minChars: 600,
  requiredSections: [
    { heading: 'Context', minChars: 60 },
    { heading: 'Proposed Design', minChars: 160 },
    { heading: 'Components and Interfaces', minChars: 120 },
    { heading: 'Data and State', minChars: 60 },
    { heading: 'Risks', minChars: 60 },
    { heading: 'Validation Plan', minChars: 80 },
  ],
})

const STAGE_BRIEF: StageSpecV2 = {
  id: 'brief',
  name: 'Brief',
  description: 'Frame the ask: the problem, goals, constraints, and a testable definition of done.',
  kind: 'agent',
  pattern: 'single',
  role: 'planner',
  inputs: [],
  outputs: [{ name: 'brief.md', format: 'markdown', required: true }],
  gates: [BRIEF_GATE],
  onPass: 'requirement',
  retry: { maxAttempts: 3, backoffMs: [2000, 8000] },
  limits: { maxAttemptMs: 600_000, maxStageMs: 1_800_000 },
  isolation: { mode: 'readOnly' },
}

const STAGE_REQUIREMENT: StageSpecV2 = {
  id: 'requirement',
  name: 'Requirement',
  description: 'Turn the brief into explicit requirements, acceptance criteria, and open questions.',
  kind: 'agent',
  pattern: 'single',
  role: 'planner',
  inputs: ['brief.md'],
  outputs: [{ name: 'requirements.md', format: 'markdown', required: true }],
  gates: [REQUIREMENT_GATE],
  onPass: 'design',
  retry: { maxAttempts: 3, backoffMs: [2000, 8000] },
  limits: { maxAttemptMs: 600_000, maxStageMs: 1_800_000 },
  isolation: { mode: 'readOnly' },
}

const STAGE_DESIGN: StageSpecV2 = {
  id: 'design',
  name: 'Design',
  description: 'Shape the solution: context, components and interfaces, data and state, risks, and validation.',
  kind: 'agent',
  pattern: 'single',
  role: 'planner',
  inputs: ['brief.md', 'requirements.md'],
  outputs: [{ name: 'design.md', format: 'markdown', required: true }],
  gates: [DESIGN_GATE],
  onPass: null,
  retry: { maxAttempts: 3, backoffMs: [2000, 8000] },
  limits: { maxAttemptMs: 600_000, maxStageMs: 1_800_000 },
  isolation: { mode: 'readOnly' },
}

// ---------------------------------------------------------------------------
// v3 planning stages: Brief → (Requirement → Design) inside Light/Full runs
// ---------------------------------------------------------------------------

const BRIEF_OUTPUT: OutputContract = { name: 'brief.md', format: 'markdown', required: true }

const REQUIREMENT_OUTPUT: OutputContract = { name: 'requirements.md', format: 'markdown', required: true }

const DESIGN_OUTPUT: OutputContract = { name: 'design.md', format: 'markdown', required: true }

/** One v3 planning stage: the planner produces an accepted Markdown artifact. */
function planningStage(
  id: 'brief' | 'requirement' | 'design',
  name: string,
  description: string,
  inputs: readonly string[],
  output: OutputContract,
  gate: GateSpec,
  onPass: string,
): StageSpecV3 {
  return {
    id,
    name,
    description,
    kind: 'agent',
    pattern: 'single',
    role: 'planner',
    inputs,
    outputs: [output],
    captures: [],
    gates: [gate],
    onPass,
    retry: { maxAttempts: 3, backoffMs: [2000, 8000] },
    limits: { maxAttemptMs: 600_000, maxStageMs: 1_800_000 },
    isolation: { mode: 'readOnly' },
    producer: 'agent',
    review: null,
    repair: null,
  }
}

function stageBrief(onPass: string): StageSpecV3 {
  return planningStage(
    'brief',
    'Brief',
    'Frame the ask: the problem, goals, constraints, and a testable definition of done.',
    [],
    BRIEF_OUTPUT,
    BRIEF_GATE,
    onPass,
  )
}

function stageRequirement(onPass: string): StageSpecV3 {
  return planningStage(
    'requirement',
    'Requirement',
    'Turn the brief into explicit requirements, acceptance criteria, and open questions.',
    ['brief.md'],
    REQUIREMENT_OUTPUT,
    REQUIREMENT_GATE,
    onPass,
  )
}

function stageDesign(onPass: string): StageSpecV3 {
  return planningStage(
    'design',
    'Design',
    'Shape the solution: context, components and interfaces, data and state, risks, and validation.',
    ['brief.md', 'requirements.md'],
    DESIGN_OUTPUT,
    DESIGN_GATE,
    onPass,
  )
}

// ---------------------------------------------------------------------------
// v3 stage contracts: Implement → Test → (Review) → Deliver
// ---------------------------------------------------------------------------

const IMPLEMENT_OUTPUT: OutputContract = { name: 'implementation.md', format: 'markdown', required: true }

const TEST_OUTPUT: OutputContract = { name: 'test-report.md', format: 'markdown', required: true }

const REVIEW_OUTPUT: OutputContract = { name: 'review.md', format: 'markdown', required: true }

const DELIVER_OUTPUT: OutputContract = { name: 'delivery.md', format: 'markdown', required: true }

const IMPLEMENT_DIFF_CAPTURE: CaptureSpec = {
  name: 'implement.diff',
  kind: 'git-diff',
  format: 'text',
  maxBytes: IMPLEMENT_DIFF_MAX_BYTES,
}

const IMPLEMENT_GATE = artifactGate('implement', 'implementation.md', {
  nonEmpty: true,
  maxBytes: V3_ARTIFACT_MAX_BYTES,
  minChars: 1,
  requiredSections: [],
})

const TEST_GATE = artifactGate('test', 'test-report.md', {
  nonEmpty: true,
  maxBytes: V3_ARTIFACT_MAX_BYTES,
  minChars: 1,
  requiredSections: [],
})

const REVIEW_GATE = artifactGate('review', 'review.md', {
  nonEmpty: true,
  maxBytes: V3_ARTIFACT_MAX_BYTES,
  minChars: 1,
  requiredSections: [],
})

const DELIVER_GATE = artifactGate('deliver', 'delivery.md', {
  nonEmpty: true,
  maxBytes: V3_ARTIFACT_MAX_BYTES,
  minChars: 1,
  requiredSections: [],
})

const IMPLEMENT_REPAIR_LIMIT: RepairPolicy = {
  targetStageId: 'implement',
  maxRounds: V3_MAX_REPAIR_ROUNDS,
}

function stageImplement(inputs: readonly string[]): StageSpecV3 {
  return {
    id: 'implement',
    name: 'Implement',
    description:
      'Implement the work item in the isolated run worktree and write the tests the verification commands need.',
    kind: 'agent',
    pattern: 'single',
    role: 'implementer',
    inputs,
    outputs: [IMPLEMENT_OUTPUT],
    captures: [IMPLEMENT_DIFF_CAPTURE],
    gates: [IMPLEMENT_GATE],
    onPass: 'test',
    retry: { maxAttempts: 3, backoffMs: [2000, 8000] },
    limits: { maxAttemptMs: 900_000, maxStageMs: 2_700_000 },
    isolation: { mode: 'workspace' },
    producer: 'agent',
    review: null,
    repair: null,
  }
}

function stageTest(onPass: 'review' | 'deliver'): StageSpecV3 {
  return {
    id: 'test',
    name: 'Test',
    description:
      'Run the snapshotted project verification commands in the run worktree and record their evidence.',
    kind: 'checks',
    pattern: 'single',
    role: null,
    inputs: ['implement.diff'],
    outputs: [TEST_OUTPUT],
    captures: [],
    gates: [TEST_GATE],
    onPass,
    retry: { maxAttempts: 2, backoffMs: [2000] },
    limits: { maxAttemptMs: 1_200_000, maxStageMs: 2_400_000 },
    isolation: { mode: 'readOnly' },
    producer: 'engine',
    review: null,
    repair: IMPLEMENT_REPAIR_LIMIT,
  }
}

function stageReview(): StageSpecV3 {
  return {
    id: 'review',
    name: 'Review',
    description:
      'Independently review the implementation diff, implementation notes, and test report against the specification.',
    kind: 'agent',
    pattern: 'single',
    role: 'reviewer',
    inputs: [
      'brief.md',
      'requirements.md',
      'design.md',
      'implementation.md',
      'implement.diff',
      'test-report.md',
    ],
    outputs: [REVIEW_OUTPUT],
    captures: [],
    gates: [REVIEW_GATE],
    onPass: 'deliver',
    retry: { maxAttempts: 2, backoffMs: [2000] },
    limits: { maxAttemptMs: 600_000, maxStageMs: 1_200_000 },
    isolation: { mode: 'readOnly' },
    producer: 'agent',
    review: { decisions: ['pass', 'needs_revision'] },
    repair: IMPLEMENT_REPAIR_LIMIT,
  }
}

function deliverStage(templateId: 'light' | 'full'): StageSpecV3 {
  return {
    id: 'deliver',
    name: 'Deliver',
    description:
      'Summarize the retained branch, commits, verification evidence, and accepted artifacts for hand-off.',
    kind: 'report',
    pattern: 'single',
    role: null,
    inputs:
      templateId === 'full'
        ? ['implementation.md', 'implement.diff', 'test-report.md', 'review.md']
        : ['implementation.md', 'implement.diff', 'test-report.md'],
    outputs: [DELIVER_OUTPUT],
    captures: [],
    gates: [DELIVER_GATE],
    onPass: null,
    // Engine-owned report: an interrupted attempt may retry once; repeated
    // failures still block through the attempt cap (there is no repair target).
    retry: { maxAttempts: 2, backoffMs: [2000] },
    limits: { maxAttemptMs: 120_000, maxStageMs: 240_000 },
    isolation: { mode: 'readOnly' },
    producer: 'engine',
    review: null,
    repair: null,
  }
}

/** Deep-freeze every level of a v2 or v3 template so callers cannot mutate it. */
function freezeStage(stage: StageSpecV2 | StageSpecV3 | StageSpecV4): void {
  Object.freeze(stage.retry.backoffMs)
  Object.freeze(stage.retry)
  Object.freeze(stage.limits)
  Object.freeze(stage.isolation)
  Object.freeze(stage.inputs)

  for (const output of stage.outputs) Object.freeze(output)

  Object.freeze(stage.outputs)

  for (const gate of stage.gates) {
    if (gate.type === 'artifact') {
      for (const section of gate.checks.requiredSections) Object.freeze(section)

      Object.freeze(gate.checks.requiredSections)
      Object.freeze(gate.checks)
    } else {
      Object.freeze(gate.argv)
    }

    Object.freeze(gate)
  }

  Object.freeze(stage.gates)

  if ('captures' in stage) {
    for (const capture of stage.captures) Object.freeze(capture)

    Object.freeze(stage.captures)
  }

  if ('review' in stage && stage.review !== null && stage.review !== undefined) {
    Object.freeze(stage.review.decisions)
    Object.freeze(stage.review)
  }

  if ('repair' in stage && stage.repair !== null && stage.repair !== undefined) Object.freeze(stage.repair)

  if ('graph' in stage && stage.graph !== null && stage.graph !== undefined) {
    Object.freeze(stage.graph.protectedPaths)
    Object.freeze(stage.graph)
  }

  if ('plan' in stage && stage.plan !== null && stage.plan !== undefined) Object.freeze(stage.plan)

  Object.freeze(stage)
}

function freezeTemplate<T extends WorkflowTemplate | WorkflowTemplateV3 | WorkflowTemplateV4>(template: T): T {
  for (const role of template.roles) Object.freeze(role)

  for (const stage of template.stages) freezeStage(stage)

  Object.freeze(template.roles)
  Object.freeze(template.completion)
  Object.freeze(template.stages)

  return Object.freeze(template)
}

/** The preserved Plan v2 template: Brief → Requirement → Design, linear. */
export const PLAN_TEMPLATE: WorkflowTemplate = freezeTemplate({
  id: 'plan',
  version: 2,
  name: 'Plan',
  description:
    'Turn a work item prompt into reviewable planning documents: a brief, requirements, and a design.',
  executable: true,
  entryStageId: 'brief',
  completion: { stageId: 'design', artifact: 'design.md' },
  roles: [PLANNER_ROLE],
  stages: [STAGE_BRIEF, STAGE_REQUIREMENT, STAGE_DESIGN],
})

/** Light v3: Brief → Implement → Test → Deliver, all against an isolated worktree. */
export const LIGHT_TEMPLATE: WorkflowTemplateV3 = freezeTemplate({
  id: 'light',
  version: 3,
  name: 'Light',
  description:
    'Frame the change in a brief, implement it in an isolated git worktree, run the project verification commands, and deliver the retained branch.',
  executable: true,
  entryStageId: 'brief',
  completion: { stageId: 'deliver', artifact: 'delivery.md' },
  roles: [PLANNER_ROLE, IMPLEMENTER_ROLE],
  stages: [
    stageBrief('implement'),
    stageImplement(['brief.md']),
    stageTest('deliver'),
    deliverStage('light'),
  ],
})

const PLAN_STAGE_GATE = artifactGate('plan', 'plan.md', {
  nonEmpty: true,
  maxBytes: V3_ARTIFACT_MAX_BYTES,
  minChars: 1,
  requiredSections: [],
})

/** Task-graph Implement contract shared by Light v4 and Full v4. */
const TASK_GRAPH_CONTRACT = {
  maxConcurrency: DEFAULT_TASK_CONCURRENCY,
  maxAttempts: DEFAULT_TASK_MAX_ATTEMPTS,
  maxAttemptMs: DEFAULT_TASK_MAX_ATTEMPT_MS,
  protectedPaths: [...PROTECTED_TASK_PATHS],
} as const

/** v4 Plan stage: the planner returns plan.md plus the structured task graph. */
function stagePlan(inputs: readonly string[], onPass: string): StageSpecV4 {
  return {
    id: 'plan',
    name: 'Plan',
    description:
      'Decompose the accepted planning artifacts into an approvable task graph: task nodes, dependencies, write scopes, acceptance, checks, and Implement task role profiles.',
    kind: 'agent',
    pattern: 'single',
    role: 'planner',
    inputs,
    outputs: [{ name: 'plan.md', format: 'markdown', required: true }],
    captures: [],
    gates: [PLAN_STAGE_GATE],
    onPass,
    retry: { maxAttempts: 3, backoffMs: [2000, 8000] },
    limits: { maxAttemptMs: 600_000, maxStageMs: 1_800_000 },
    isolation: { mode: 'readOnly' },
    producer: 'agent',
    review: null,
    repair: null,
    plan: { producesGraph: true },
    graph: null,
  }
}

/**
 * v4 Implement stage: an agent stage whose graph contract makes the engine
 * schedule one fresh subagent per task attempt instead of a single child.
 */
function stageGraphImplement(inputs: readonly string[]): StageSpecV4 {
  const implement = stageImplement(inputs)

  return {
    ...implement,
    description:
      'Execute the approved task graph: one fresh subagent per ready task attempt in its own worktree, then merge and retest on the run branch.',
    graph: TASK_GRAPH_CONTRACT,
    plan: null,
  }
}

function stageTestV4(onPass: 'review' | 'deliver'): StageSpecV4 {
  return { ...stageTest(onPass), plan: null, graph: null }
}

function stageBriefV4(onPass: string): StageSpecV4 {
  return { ...stageBrief(onPass), plan: null, graph: null }
}

function stageRequirementV4(onPass: string): StageSpecV4 {
  return { ...stageRequirement(onPass), plan: null, graph: null }
}

function stageDesignV4(onPass: string): StageSpecV4 {
  return { ...stageDesign(onPass), plan: null, graph: null }
}

function stageReviewV4(): StageSpecV4 {
  return { ...stageReview(), plan: null, graph: null }
}

function stageDeliverV4(templateId: 'light' | 'full'): StageSpecV4 {
  return { ...deliverStage(templateId), plan: null, graph: null }
}

/** Full v3: Brief → Requirement → Design → Implement → Test → Review → Deliver. */
export const FULL_TEMPLATE: WorkflowTemplateV3 = freezeTemplate({
  id: 'full',
  version: 3,
  name: 'Full',
  description:
    'Frame the change in a brief, requirements, and design, implement it in an isolated git worktree, run verification, independently review the diff, and deliver the retained branch.',
  executable: true,
  entryStageId: 'brief',
  completion: { stageId: 'deliver', artifact: 'delivery.md' },
  roles: [PLANNER_ROLE, IMPLEMENTER_ROLE, REVIEWER_ROLE],
  stages: [
    stageBrief('requirement'),
    stageRequirement('design'),
    stageDesign('implement'),
    stageImplement(['brief.md', 'requirements.md', 'design.md']),
    stageTest('review'),
    stageReview(),
    deliverStage('full'),
  ],
})

/**
 * Light v4: Brief → Plan → Implement (task graph) → Test → Deliver.
 * The Implement stage executes an approved task graph; it has no reviewer.
 */
export const LIGHT_TEMPLATE_V4: WorkflowTemplateV4 = freezeTemplate({
  id: 'light',
  version: 4,
  name: 'Light',
  description:
    'Frame the change in a brief, decompose it into an approved task graph, implement it in isolated task worktrees, run the project verification commands, and deliver the retained branch.',
  executable: true,
  entryStageId: 'brief',
  completion: { stageId: 'deliver', artifact: 'delivery.md' },
  roles: [PLANNER_ROLE, IMPLEMENTER_ROLE],
  stages: [
    stageBriefV4('plan'),
    stagePlan(['brief.md'], 'implement'),
    stageGraphImplement(['brief.md', 'plan.md']),
    stageTestV4('deliver'),
    stageDeliverV4('light'),
  ],
})

/**
 * Full v4: Brief → Requirement → Design → Plan → Implement (task graph) →
 * Test → Review → Deliver. The Review stage keeps its own `reviewer` role;
 * the Implement task graph never inherits it implicitly.
 */
export const FULL_TEMPLATE_V4: WorkflowTemplateV4 = freezeTemplate({
  id: 'full',
  version: 4,
  name: 'Full',
  description:
    'Frame the change in a brief, requirements, and design, decompose it into an approved task graph, implement it in isolated task worktrees, run verification, independently review the diff, and deliver the retained branch.',
  executable: true,
  entryStageId: 'brief',
  completion: { stageId: 'deliver', artifact: 'delivery.md' },
  roles: [PLANNER_ROLE, IMPLEMENTER_ROLE, REVIEWER_ROLE],
  stages: [
    stageBriefV4('requirement'),
    stageRequirementV4('design'),
    stageDesignV4('plan'),
    stagePlan(['brief.md', 'requirements.md', 'design.md'], 'implement'),
    stageGraphImplement(['brief.md', 'requirements.md', 'design.md', 'plan.md']),
    stageTestV4('review'),
    stageReviewV4(),
    stageDeliverV4('full'),
  ],
})
