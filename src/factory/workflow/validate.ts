import type {
  CaptureSpec,
  ExecutableWorkflowTemplate,
  GateSpec,
  ReviewContract,
  StageSpec,
  StageSpecV2,
  StageSpecV3,
} from './contracts.ts'
import { MAX_TIMER_MS } from './verification.ts'

/** Hard ceiling on a command gate's declared collected output. */
export const MAX_COMMAND_OUTPUT_BYTES = 262_144

export const MIN_ATTEMPTS = 1
export const MAX_ATTEMPTS = 5

/** Every reason `validateTemplate` can reject a template. */
export type TemplateIssueCode =
  | 'duplicate-stage-id'
  | 'duplicate-role-id'
  | 'duplicate-output'
  | 'duplicate-gate-id'
  | 'unknown-role'
  | 'unsupported-kind'
  | 'unsupported-pattern'
  | 'unsupported-isolation'
  | 'unknown-onpass'
  | 'non-linear-onpass'
  | 'input-not-produced'
  | 'output-without-gate'
  | 'duplicate-artifact-gate'
  | 'no-required-gate'
  | 'empty-argv'
  | 'invalid-command-timeout'
  | 'invalid-command-output-limit'
  | 'gate-not-produced'
  | 'command-output-limit'
  | 'attempts-range'
  | 'backoff-length'
  | 'invalid-backoff'
  | 'non-positive-limit'
  | 'stage-limit-below-attempt'
  | 'completion-stage'
  | 'completion-artifact'
  | 'entry-stage'
  | 'role-forbidden'
  | 'producer-kind-mismatch'
  | 'unsupported-producer'
  | 'invalid-capture'
  | 'capture-duplicate'
  | 'invalid-review'
  | 'invalid-repair'
  | 'unknown-repair-target'
  | 'repair-target-order'
  | 'invalid-graph-contract'
  | 'invalid-plan-contract'

export interface TemplateIssue {
  readonly code: TemplateIssueCode
  /** Where the problem is, e.g. `stages[1].retry.maxAttempts`. */
  readonly path: string
  readonly message: string
}

/** Thrown by `validateTemplate`; carries every issue found, not only the first. */
export class TemplateValidationError extends Error {
  readonly issues: readonly TemplateIssue[]

  constructor(issues: readonly TemplateIssue[]) {
    super(`Invalid workflow template: ${issues.map(issue => issue.message).join('; ')}`)
    this.name = 'TemplateValidationError'
    this.issues = issues
  }
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

function capturesOf(stage: StageSpec | StageSpecV2 | StageSpecV3): readonly CaptureSpec[] {
  return 'captures' in stage && stage.captures !== undefined ? stage.captures : []
}

function checkCommandGate(
  gate: Extract<GateSpec, { type: 'command' }>,
  path: string,
  add: (code: TemplateIssueCode, path: string, message: string) => void,
): void {
  if (!Array.isArray(gate.argv) || gate.argv.length === 0) {
    add('empty-argv', `${path}.argv`, `Command gate "${gate.id}" must declare a non-empty argv.`)
  }

  if (!isPositiveFinite(gate.timeoutMs)) {
    add(
      'invalid-command-timeout',
      `${path}.timeoutMs`,
      `Command gate "${gate.id}" timeoutMs must be a positive number, found ${String(gate.timeoutMs)}.`,
    )
  } else if (gate.timeoutMs > MAX_TIMER_MS) {
    add(
      'invalid-command-timeout',
      `${path}.timeoutMs`,
      `Command gate "${gate.id}" timeoutMs ${gate.timeoutMs} exceeds the ${MAX_TIMER_MS} ms timer bound.`,
    )
  }

  if (!isPositiveFinite(gate.maxOutputBytes)) {
    add(
      'invalid-command-output-limit',
      `${path}.maxOutputBytes`,
      `Command gate "${gate.id}" maxOutputBytes must be a positive number, found ${String(gate.maxOutputBytes)}.`,
    )
  } else if (gate.maxOutputBytes > MAX_COMMAND_OUTPUT_BYTES) {
    add(
      'command-output-limit',
      `${path}.maxOutputBytes`,
      `Command gate "${gate.id}" maxOutputBytes ${gate.maxOutputBytes} exceeds the ${MAX_COMMAND_OUTPUT_BYTES}-byte limit.`,
    )
  }
}

function checkCapture(
  capture: CaptureSpec,
  path: string,
  stageId: string,
  add: (code: TemplateIssueCode, path: string, message: string) => void,
): void {
  if (capture.kind !== 'git-diff') {
    add(
      'invalid-capture',
      `${path}.kind`,
      `Capture "${String(capture.name)}" of stage "${stageId}" must have kind "git-diff", found "${String(capture.kind)}".`,
    )
  }

  if (capture.format !== 'text') {
    add(
      'invalid-capture',
      `${path}.format`,
      `Capture "${String(capture.name)}" of stage "${stageId}" must have format "text", found "${String(capture.format)}".`,
    )
  }

  if (!isPositiveFinite(capture.maxBytes)) {
    add(
      'invalid-capture',
      `${path}.maxBytes`,
      `Capture "${String(capture.name)}" of stage "${stageId}" maxBytes must be a positive number, found ${String(capture.maxBytes)}.`,
    )
  }
}

function checkReview(
  review: ReviewContract | null,
  path: string,
  stage: StageSpec | StageSpecV2 | StageSpecV3,
  add: (code: TemplateIssueCode, path: string, message: string) => void,
): void {
  if (review === null) return

  if (stage.kind !== 'agent') {
    add(
      'invalid-review',
      `${path}.review`,
      `Stage "${stage.id}" has a review contract but kind "${String(stage.kind)}" is not an agent stage.`,
    )

    return
  }

  const decisions = review.decisions

  if (
    !Array.isArray(decisions) ||
    decisions.length !== 2 ||
    decisions[0] !== 'pass' ||
    decisions[1] !== 'needs_revision'
  ) {
    add(
      'invalid-review',
      `${path}.review.decisions`,
      `Stage "${stage.id}" review decisions must be exactly ["pass", "needs_revision"].`,
    )
  }
}

function checkRepair(
  stage: StageSpecV3,
  path: string,
  index: number,
  template: ExecutableWorkflowTemplate,
  add: (code: TemplateIssueCode, path: string, message: string) => void,
): void {
  const repair = stage.repair

  if (repair === null || repair === undefined) return

  const targetIndex = template.stages.findIndex(candidate => candidate.id === repair.targetStageId)

  if (targetIndex === -1) {
    add(
      'unknown-repair-target',
      `${path}.repair.targetStageId`,
      `Stage "${stage.id}" repairs to unknown stage "${String(repair.targetStageId)}".`,
    )
  } else if (targetIndex >= index) {
    add(
      'repair-target-order',
      `${path}.repair.targetStageId`,
      `Stage "${stage.id}" repair target "${repair.targetStageId}" must be an earlier stage.`,
    )
  }

  if (!Number.isInteger(repair.maxRounds) || repair.maxRounds < 1 || repair.maxRounds > 10) {
    add(
      'invalid-repair',
      `${path}.repair.maxRounds`,
      `Stage "${stage.id}" repair.maxRounds must be an integer in 1..10, found ${String(repair.maxRounds)}.`,
    )
  }
}

function checkStage(
  stage: StageSpec | StageSpecV2 | StageSpecV3,
  index: number,
  template: ExecutableWorkflowTemplate,
  roleIds: ReadonlySet<string>,
  stageIds: ReadonlySet<string>,
  producedBefore: ReadonlySet<string>,
  add: (code: TemplateIssueCode, path: string, message: string) => void,
): void {
  const path = `stages[${index}]`
  const nextStage = template.stages[index + 1]
  const v3 = template.version >= 3
  const v4 = template.version === 4
  const engineStage = v3 && (stage.kind === 'checks' || stage.kind === 'report')

  if (!v3) {
    if (stage.kind !== 'agent') {
      add('unsupported-kind', `${path}.kind`, `Stage "${stage.id}" kind must be "agent", found "${String(stage.kind)}".`)
    }
  } else if (stage.kind !== 'agent' && stage.kind !== 'checks' && stage.kind !== 'report') {
    add(
      'unsupported-kind',
      `${path}.kind`,
      `Stage "${stage.id}" kind must be "agent", "checks", or "report", found "${String(stage.kind)}".`,
    )
  }

  if (stage.pattern !== 'single') {
    add(
      'unsupported-pattern',
      `${path}.pattern`,
      `Stage "${stage.id}" pattern must be "single", found "${String(stage.pattern)}".`,
    )
  }

  if (v3) {
    // SAFETY: templateVersion 3 guarantees a StageSpecV3 stage snapshot.
    const stageV3 = stage as StageSpecV3

    if (stageV3.producer !== 'agent' && stageV3.producer !== 'engine') {
      add(
        'unsupported-producer',
        `${path}.producer`,
        `Stage "${stage.id}" producer must be "agent" or "engine", found "${String(stageV3.producer)}".`,
      )
    }

    if (stage.kind === 'agent' && stageV3.producer !== 'agent') {
      add(
        'producer-kind-mismatch',
        `${path}.producer`,
        `Stage "${stage.id}" is an agent stage but its producer is "${String(stageV3.producer)}".`,
      )
    }

    if ((stage.kind === 'checks' || stage.kind === 'report') && stageV3.producer !== 'engine') {
      add(
        'producer-kind-mismatch',
        `${path}.producer`,
        `Stage "${stage.id}" is a ${stage.kind} stage but its producer is "${String(stageV3.producer)}".`,
      )
    }

    const planContract = 'plan' in stage ? stage.plan : null
    const graph = 'graph' in stage ? stage.graph : null

    if (planContract !== null && planContract !== undefined) {
      if (!v4) {
        add(
          'invalid-plan-contract',
          `${path}.plan`,
          `Stage "${stage.id}" declares a plan contract, which requires a v4 template.`,
        )
      }

      if (stage.kind !== 'agent' || stageV3.producer !== 'agent') {
        add(
          'invalid-plan-contract',
          `${path}.plan`,
          `Stage "${stage.id}" declares a plan contract but is not an agent stage.`,
        )
      }

      if (planContract.producesGraph !== true) {
        add(
          'invalid-plan-contract',
          `${path}.plan.producesGraph`,
          `Stage "${stage.id}" plan contract must declare producesGraph: true.`,
        )
      }
    }

    if (graph !== null && graph !== undefined) {
      if (!v4) {
        add(
          'invalid-graph-contract',
          `${path}.graph`,
          `Stage "${stage.id}" declares a graph contract, which requires a v4 template.`,
        )
      }

      if (stage.kind !== 'agent' || stageV3.producer !== 'agent') {
        add(
          'invalid-graph-contract',
          `${path}.graph`,
          `Stage "${stage.id}" declares a graph contract but is not an agent stage.`,
        )
      }

      if (!Number.isInteger(graph.maxConcurrency) || graph.maxConcurrency < 1 || graph.maxConcurrency > 8) {
        add(
          'invalid-graph-contract',
          `${path}.graph.maxConcurrency`,
          `Stage "${stage.id}" maxConcurrency must be an integer from 1 to 8.`,
        )
      }

      if (!Number.isInteger(graph.maxAttempts) || graph.maxAttempts < 1 || graph.maxAttempts > 5) {
        add(
          'invalid-graph-contract',
          `${path}.graph.maxAttempts`,
          `Stage "${stage.id}" maxAttempts must be an integer from 1 to 5.`,
        )
      }

      if (!isPositiveFinite(graph.maxAttemptMs)) {
        add(
          'invalid-graph-contract',
          `${path}.graph.maxAttemptMs`,
          `Stage "${stage.id}" maxAttemptMs must be a positive number.`,
        )
      } else if (graph.maxAttemptMs > MAX_TIMER_MS) {
        add(
          'invalid-graph-contract',
          `${path}.graph.maxAttemptMs`,
          `Stage "${stage.id}" maxAttemptMs ${graph.maxAttemptMs} exceeds the ${MAX_TIMER_MS} ms timer bound.`,
        )
      }

      for (const [protectedIndex, protectedPath] of graph.protectedPaths.entries()) {
        if (
          Object.prototype.toString.call(protectedPath) !== '[object String]' ||
          protectedPath.length === 0 ||
          protectedPath.startsWith('/') ||
          protectedPath.split('/').includes('..')
        ) {
          add(
            'invalid-graph-contract',
            `${path}.graph.protectedPaths[${protectedIndex}]`,
            `Stage "${stage.id}" protected path must be repository-relative.`,
          )
        }
      }
    }
  }

  if (engineStage) {
    if (stage.role !== null) {
      add(
        'role-forbidden',
        `${path}.role`,
        `Engine-owned stage "${stage.id}" must not declare a role, found "${String(stage.role)}".`,
      )
    }
  } else if (stage.role === null || !roleIds.has(stage.role)) {
    add('unknown-role', `${path}.role`, `Stage "${stage.id}" references unknown role "${String(stage.role)}".`)
  }

  const isolationMode: string = stage.isolation.mode

  if (!v3) {
    if (isolationMode !== 'readOnly') {
      add(
        'unsupported-isolation',
        `${path}.isolation.mode`,
        `Stage "${stage.id}" isolation must be "readOnly", found "${String(isolationMode)}".`,
      )
    }
  } else if (isolationMode !== 'readOnly' && isolationMode !== 'workspace') {
    add(
      'unsupported-isolation',
      `${path}.isolation.mode`,
      `Stage "${stage.id}" isolation must be "readOnly" or "workspace", found "${String(isolationMode)}".`,
    )
  } else if (engineStage && isolationMode !== 'readOnly') {
    add(
      'unsupported-isolation',
      `${path}.isolation.mode`,
      `Engine-owned stage "${stage.id}" isolation must be "readOnly", found "${String(isolationMode)}".`,
    )
  }

  if (stage.onPass === null) {
    if (nextStage !== undefined) {
      add(
        'non-linear-onpass',
        `${path}.onPass`,
        `Stage "${stage.id}" must continue to the next stage "${nextStage.id}" but onPass is null.`,
      )
    }
  } else if (!stageIds.has(stage.onPass)) {
    add('unknown-onpass', `${path}.onPass`, `Stage "${stage.id}" onPass references unknown stage "${stage.onPass}".`)
  } else if (nextStage === undefined) {
    add(
      'non-linear-onpass',
      `${path}.onPass`,
      `Final stage "${stage.id}" must have onPass null, found "${stage.onPass}".`,
    )
  } else if (stage.onPass !== nextStage.id) {
    add(
      'non-linear-onpass',
      `${path}.onPass`,
      `Stage "${stage.id}" onPass must be the next stage "${nextStage.id}", found "${stage.onPass}".`,
    )
  }

  for (const [inputIndex, input] of stage.inputs.entries()) {
    if (!producedBefore.has(input)) {
      add(
        'input-not-produced',
        `${path}.inputs[${inputIndex}]`,
        `Stage "${stage.id}" input "${input}" is not produced by an earlier stage.`,
      )
    }
  }

  const requiredGates = stage.gates.filter(gate => gate.required === true)

  if (requiredGates.length === 0) {
    add('no-required-gate', `${path}.gates`, `Stage "${stage.id}" has no required gate.`)
  }

  for (const [outputIndex, output] of stage.outputs.entries()) {
    const covering = stage.gates.filter(
      gate => gate.type === 'artifact' && gate.required === true && gate.artifact === output.name,
    )

    if (covering.length !== 1) {
      add(
        'output-without-gate',
        `${path}.outputs[${outputIndex}]`,
        `Output "${output.name}" of stage "${stage.id}" must be covered by exactly one required artifact gate, found ${covering.length}.`,
      )
    }
  }

  const outputNames = new Set(stage.outputs.map(output => output.name))

  for (const [gateIndex, gate] of stage.gates.entries()) {
    if (gate.type === 'command') {
      checkCommandGate(gate, `${path}.gates[${gateIndex}]`, add)

      continue
    }

    // A gate for an artifact the stage never outputs can never pass.
    if (!outputNames.has(gate.artifact)) {
      add(
        'gate-not-produced',
        `${path}.gates[${gateIndex}].artifact`,
        `Artifact gate "${gate.id}" of stage "${stage.id}" targets "${gate.artifact}", which the stage does not output.`,
      )
    }
  }

  const retry = stage.retry

  if (!Number.isInteger(retry.maxAttempts) || retry.maxAttempts < MIN_ATTEMPTS || retry.maxAttempts > MAX_ATTEMPTS) {
    add(
      'attempts-range',
      `${path}.retry.maxAttempts`,
      `Stage "${stage.id}" retry.maxAttempts must be an integer in ${MIN_ATTEMPTS}..${MAX_ATTEMPTS}, found ${String(retry.maxAttempts)}.`,
    )
  }

  if (!Array.isArray(retry.backoffMs) || retry.backoffMs.length !== retry.maxAttempts - 1) {
    add(
      'backoff-length',
      `${path}.retry.backoffMs`,
      `Stage "${stage.id}" backoffMs must have maxAttempts - 1 = ${retry.maxAttempts - 1} entries, found ${Array.isArray(retry.backoffMs) ? retry.backoffMs.length : 'none'}.`,
    )
  } else {
    for (const [backoffIndex, backoff] of retry.backoffMs.entries()) {
      if (!Number.isFinite(backoff) || backoff < 0) {
        add(
          'invalid-backoff',
          `${path}.retry.backoffMs[${backoffIndex}]`,
          `Stage "${stage.id}" backoffMs entries must be non-negative numbers, found ${String(backoff)}.`,
        )
      }
    }
  }

  const limits = stage.limits
  const attemptLimitValid = isPositiveFinite(limits.maxAttemptMs)
  const stageLimitValid = isPositiveFinite(limits.maxStageMs)

  if (!attemptLimitValid) {
    add(
      'non-positive-limit',
      `${path}.limits.maxAttemptMs`,
      `Stage "${stage.id}" maxAttemptMs must be a positive number, found ${String(limits.maxAttemptMs)}.`,
    )
  }

  if (!stageLimitValid) {
    add(
      'non-positive-limit',
      `${path}.limits.maxStageMs`,
      `Stage "${stage.id}" maxStageMs must be a positive number, found ${String(limits.maxStageMs)}.`,
    )
  }

  if (attemptLimitValid && limits.maxAttemptMs > MAX_TIMER_MS) {
    add(
      'non-positive-limit',
      `${path}.limits.maxAttemptMs`,
      `Stage "${stage.id}" maxAttemptMs ${limits.maxAttemptMs} exceeds the ${MAX_TIMER_MS} ms timer bound.`,
    )
  }

  if (stageLimitValid && limits.maxStageMs > MAX_TIMER_MS) {
    add(
      'non-positive-limit',
      `${path}.limits.maxStageMs`,
      `Stage "${stage.id}" maxStageMs ${limits.maxStageMs} exceeds the ${MAX_TIMER_MS} ms timer bound.`,
    )
  }

  if (attemptLimitValid && stageLimitValid && limits.maxStageMs < limits.maxAttemptMs) {
    add(
      'stage-limit-below-attempt',
      `${path}.limits.maxStageMs`,
      `Stage "${stage.id}" maxStageMs ${limits.maxStageMs} must not be less than maxAttemptMs ${limits.maxAttemptMs}.`,
    )
  }

  if (v3) {
    // SAFETY: templateVersion 3 guarantees a StageSpecV3 stage snapshot.
    const stageV3 = stage as StageSpecV3

    for (const [captureIndex, capture] of capturesOf(stageV3).entries()) {
      checkCapture(capture, `${path}.captures[${captureIndex}]`, stage.id, add)

      if (stageV3.outputs.some(output => output.name === capture.name)) {
        add(
          'capture-duplicate',
          `${path}.captures[${captureIndex}].name`,
          `Capture "${capture.name}" of stage "${stage.id}" collides with an agent output name.`,
        )
      }
    }

    // Every declared artifact gate must target an agent output, not a capture.
    for (const [gateIndex, gate] of stage.gates.entries()) {
      if (gate.type !== 'artifact') continue

      if (capturesOf(stageV3).some(capture => capture.name === gate.artifact)) {
        add(
          'output-without-gate',
          `${path}.gates[${gateIndex}].artifact`,
          `Artifact gate "${gate.id}" targets capture "${gate.artifact}"; captures are validated by the engine, not by an artifact gate.`,
        )
      }
    }

    checkReview(stageV3.review ?? null, path, stage, add)
    checkRepair(stageV3, path, index, template, add)
  }

}

/**
 * Collect every contract violation in a template. Pure: the template is only
 * read. v2 templates (Plan) keep their original rules; v3 templates add stage
 * kinds, engine producers, captures, review decisions, and repair targets.
 */
export function collectTemplateIssues(template: ExecutableWorkflowTemplate): readonly TemplateIssue[] {
  const issues: TemplateIssue[] = []

  const add = (code: TemplateIssueCode, path: string, message: string): void => {
    issues.push({ code, path, message })
  }

  const stages = template.stages

  const stageIds = new Set<string>()

  for (const [index, stage] of stages.entries()) {
    if (stageIds.has(stage.id)) {
      add('duplicate-stage-id', `stages[${index}].id`, `Duplicate stage id "${stage.id}".`)
    } else {
      stageIds.add(stage.id)
    }
  }

  const roleIds = new Set<string>()

  for (const [index, role] of template.roles.entries()) {
    if (roleIds.has(role.id)) {
      add('duplicate-role-id', `roles[${index}].id`, `Duplicate role id "${role.id}".`)
    } else {
      roleIds.add(role.id)
    }
  }

  const outputOwner = new Map<string, string>()

  for (const [stageIndex, stage] of stages.entries()) {
    const declaredNames = [
      ...stage.outputs.map(output => output.name),
      ...(template.version >= 3 ? capturesOf(stage).map(capture => capture.name) : []),
    ]

    for (const [outputIndex, name] of declaredNames.entries()) {
      const previousOwner = outputOwner.get(name)

      if (previousOwner !== undefined) {
        add(
          'duplicate-output',
          `stages[${stageIndex}].outputs[${outputIndex}].name`,
          previousOwner === stage.id
            ? `Stage "${stage.id}" declares artifact "${name}" more than once.`
            : `Artifact "${name}" is declared by both stage "${previousOwner}" and stage "${stage.id}".`,
        )
      } else {
        outputOwner.set(name, stage.id)
      }
    }
  }

  const gateOwner = new Map<string, string>()

  for (const [stageIndex, stage] of stages.entries()) {
    for (const [gateIndex, gate] of stage.gates.entries()) {
      const previousOwner = gateOwner.get(gate.id)

      if (previousOwner !== undefined) {
        add(
          'duplicate-gate-id',
          `stages[${stageIndex}].gates[${gateIndex}].id`,
          previousOwner === stage.id
            ? `Stage "${stage.id}" declares gate id "${gate.id}" more than once.`
            : `Gate id "${gate.id}" is declared by both stage "${previousOwner}" and stage "${stage.id}".`,
        )
      } else {
        gateOwner.set(gate.id, stage.id)
      }
    }
  }

  const artifactTarget = new Map<string, string>()

  for (const [stageIndex, stage] of stages.entries()) {
    for (const [gateIndex, gate] of stage.gates.entries()) {
      if (gate.type !== 'artifact') continue

      const previousOwner = artifactTarget.get(gate.artifact)

      if (previousOwner !== undefined) {
        add(
          'duplicate-artifact-gate',
          `stages[${stageIndex}].gates[${gateIndex}].artifact`,
          `Artifact "${gate.artifact}" is targeted by more than one artifact gate (${previousOwner} and ${stage.id}.${gate.id}).`,
        )
      } else {
        artifactTarget.set(gate.artifact, `${stage.id}.${gate.id}`)
      }
    }
  }

  const produced = new Set<string>()

  for (const [index, stage] of stages.entries()) {
    checkStage(stage, index, template, roleIds, stageIds, produced, add)

    for (const output of stage.outputs) produced.add(output.name)

    if (template.version >= 3) {
      for (const capture of capturesOf(stage)) produced.add(capture.name)
    }
  }

  const completionStage = stages.find(stage => stage.id === template.completion.stageId)

  if (completionStage === undefined) {
    add(
      'completion-artifact',
      'completion.stageId',
      `Completion stage "${template.completion.stageId}" does not exist.`,
    )
  } else {
    if (!completionStage.outputs.some(output => output.name === template.completion.artifact)) {
      add(
        'completion-artifact',
        'completion.artifact',
        `Stage "${completionStage.id}" does not produce completion artifact "${template.completion.artifact}".`,
      )
    }

    const lastStage = stages[stages.length - 1]

    if (lastStage !== undefined && completionStage.id !== lastStage.id) {
      add(
        'completion-stage',
        'completion.stageId',
        `Completion stage "${completionStage.id}" must be the final stage "${lastStage.id}".`,
      )
    }
  }

  const entryStage = stages[0]

  if (entryStage === undefined) {
    add('entry-stage', 'entryStageId', `Workflow template "${template.id}" has no stages.`)
  } else if (template.entryStageId !== entryStage.id) {
    add(
      'entry-stage',
      'entryStageId',
      `Entry stage "${template.entryStageId}" must be the first stage "${entryStage.id}".`,
    )
  }

  return issues
}

/**
 * Validate a workflow template for the engine.
 *
 * @throws {TemplateValidationError} when the template has any contract issue.
 */
export function validateTemplate(template: ExecutableWorkflowTemplate): void {
  const issues = collectTemplateIssues(template)

  if (issues.length > 0) throw new TemplateValidationError(issues)
}
