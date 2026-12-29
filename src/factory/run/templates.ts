import {
  RunValidationError,
  isApprovalMode,
  type ApprovalMode,
  type Run,
  type RunSessionBinding,
  type RunSessionChoice,
  type RunStage,
  type RunStartInput,
  type RunTemplate,
  type RunTemplateId,
  type RunTemplateStage,
} from './model.ts'

const STAGE_BRIEF: RunTemplateStage = {
  id: 'brief',
  name: 'Brief',
  description: 'Frame the ask: the problem, scope, constraints, and a testable definition of done.',
  output: 'brief.md',
}

const STAGE_REQUIREMENT: RunTemplateStage = {
  id: 'requirement',
  name: 'Requirement',
  description: 'Turn the brief into explicit requirements, acceptance checks, and edge cases.',
  output: 'requirements.md',
}

const STAGE_DESIGN: RunTemplateStage = {
  id: 'design',
  name: 'Design',
  description: 'Shape the solution: interfaces, data flow, file plan, and test strategy.',
  output: 'design.md',
}

const STAGE_IMPLEMENT: RunTemplateStage = {
  id: 'implement',
  name: 'Implement',
  description: 'Build the change in isolated tasks, then hand back a reviewable diff and implementation notes.',
  output: 'implement.diff',
}

const STAGE_REVIEW: RunTemplateStage = {
  id: 'review',
  name: 'Review',
  description: 'Review the diff against the requirements and design; reopen a repair round when needed.',
  output: 'review.md',
}

const STAGE_TEST: RunTemplateStage = {
  id: 'test',
  name: 'Test',
  description: 'Run the agreed verification commands and record evidence for every acceptance check.',
  output: 'test-report.md',
}

const STAGE_DELIVER: RunTemplateStage = {
  id: 'deliver',
  name: 'Deliver',
  description: 'Summarize the change, attach the final diff and evidence, and prepare the hand-off.',
  output: 'delivery.md',
}

function defineTemplate(id: RunTemplateId, name: string, stages: readonly RunTemplateStage[]): RunTemplate {
  return Object.freeze({
    id,
    name,
    stages: Object.freeze(stages.map(stage => Object.freeze(stage))),
  })
}

/** Built-in workflow templates. A run copies these stages; it never shares them. */
export const RUN_TEMPLATES: readonly RunTemplate[] = Object.freeze([
  defineTemplate('full', 'Full', [
    STAGE_BRIEF,
    STAGE_REQUIREMENT,
    STAGE_DESIGN,
    STAGE_IMPLEMENT,
    STAGE_REVIEW,
    STAGE_TEST,
    STAGE_DELIVER,
  ]),
  defineTemplate('light', 'Light', [STAGE_BRIEF, STAGE_IMPLEMENT, STAGE_TEST, STAGE_DELIVER]),
  defineTemplate('plan', 'Plan', [STAGE_BRIEF, STAGE_REQUIREMENT, STAGE_DESIGN]),
])

export function runTemplateById(id: string): RunTemplate | null {
  for (const template of RUN_TEMPLATES) {
    if (template.id === id) return template
  }

  return null
}

/** Copy a template's stages into fresh, queued stage snapshots. */
export function snapshotRunStages(template: RunTemplate): readonly RunStage[] {
  return template.stages.map<RunStage>(stage => ({
    id: stage.id,
    name: stage.name,
    description: stage.description,
    output: stage.output,
    state: 'queued',
  }))
}

function bindSession(choice: RunSessionChoice): RunSessionBinding {
  if (choice === undefined || choice === null) {
    throw new RunValidationError('session', 'A run needs a session choice')
  }

  if (choice.mode === 'new') return { mode: 'new', mainSessionId: null }

  if (choice.mode === 'existing') {
    let sessionId = ''

    try {
      sessionId = choice.sessionId.trim()
    } catch {
      throw new RunValidationError('session', 'An existing session needs a session id')
    }

    if (sessionId.length === 0) {
      throw new RunValidationError('session', 'An existing session needs a session id')
    }

    return { mode: 'existing', mainSessionId: sessionId }
  }

  throw new RunValidationError('session', 'Unknown session mode')
}

/**
 * Build a new queued run. Nothing advances it: there is no execution engine in
 * this slice, so every stage stays queued and there is no active stage.
 */
export function createQueuedRun(number: number, createdAt: number, input: RunStartInput): Run {
  const workItemId = input.workItemId.trim()
  const prompt = input.prompt.trim()

  if (workItemId.length === 0) throw new RunValidationError('workItemId', 'A run needs a work item')

  if (prompt.length === 0) throw new RunValidationError('prompt', 'A run needs a prompt')

  if (!isApprovalMode(input.approvalMode)) throw new RunValidationError('approvalMode', 'Unknown approval mode')

  const template = runTemplateById(input.templateId)

  if (template === null) throw new RunValidationError('templateId', 'Unknown workflow template')

  const session = bindSession(input.session)

  if (!Number.isInteger(number) || number < 1) {
    throw new RangeError('A run number must be a positive integer')
  }

  if (!Number.isFinite(createdAt)) throw new RangeError('A run needs a finite createdAt')

  const approvalMode: ApprovalMode = input.approvalMode

  return {
    id: `run-${workItemId}-${number}`,
    number,
    workItemId,
    prompt,
    templateId: template.id,
    approvalMode,
    session,
    stages: snapshotRunStages(template),
    state: 'queued',
    activeStageId: null,
    createdAt,
  }
}
