import type { RoleProfile, StageSpec } from '../workflow/contracts.ts'
import type { PlanRoleProfile, TaskNode } from '../workflow/plan.ts'
import type {
  ArtifactRef,
  AttemptFailureCode,
  RunRecord,
  StageAttempt,
  StageAttemptState,
} from './records.ts'
import { MAX_FEEDBACK_CHARS } from './records.ts'
import { buildResultSchema } from '../artifacts/result-schema.ts'
import type { ResultSchema } from '../artifacts/result-schema.ts'
import { utf8ByteLength } from '../artifacts/markdown.ts'

/**
 * Stage prompt builder (section 4.7 of the plan).
 *
 * Pure: builds the single text message an activation receives. It contains the
 * role instructions, explicit identity, the work-item prompt, the accepted input
 * artifacts (bounded), the required outputs and gate limits, the exact result
 * schema, and either a curated retry context or bare repair feedback. It never
 * includes a child transcript.
 */

/** The work-item prompt is bounded to this many Unicode code points. */
export const MAX_RUN_PROMPT_CHARS = 16_000

/** Each accepted input artifact is embedded up to this many UTF-8 bytes. */
export const MAX_PROMPT_ARTIFACT_BYTES = 65_536

/** Repair feedback is bounded to this many Unicode code points. */
export const MAX_PROMPT_FEEDBACK_CHARS = MAX_FEEDBACK_CHARS

/** Aggregate prior-attempt evidence is bounded to this many Unicode code points. */
export const MAX_PROMPT_RETRY_EVIDENCE_CHARS = 64_000

/** Each attempt summary in the retry history is bounded to this many characters. */
export const MAX_PROMPT_RETRY_ATTEMPT_SUMMARY_CHARS = 1_200

/** The retry history shows at most this many previous attempts. */
export const MAX_PROMPT_RETRY_HISTORY_ATTEMPTS = 12

export interface PromptInputArtifact {
  readonly ref: ArtifactRef
  readonly content: string
}

/** One earlier attempt, reduced to the facts useful to the next attempt. */
export interface RetryAttemptContext {
  readonly stageId: string
  readonly stageName: string
  readonly number: number
  readonly state: StageAttemptState
  readonly failureCode: AttemptFailureCode | null
  readonly summary: string | null
  readonly failureMessage: string | null
}

export interface RetryWorktreeContext {
  readonly branch: string
  readonly baseCommit: string
  readonly headCommit: string | null
}

/**
 * Curated, non-transcript handoff for a retry. The engine derives this at
 * prompt-build time from the run record, accepted artifacts, and worktree HEAD.
 * Prior evidence is context only and never satisfies the stage's inputs or
 * gates.
 */
export interface RetryContext {
  readonly trigger: RetryAttemptContext | null
  readonly previousAttempts: readonly RetryAttemptContext[]
  readonly worktree: RetryWorktreeContext | null
  readonly immediateFeedback: string | null
  readonly priorEvidence: readonly PromptInputArtifact[]
  readonly notes: readonly string[]
}

export interface StagePromptInput {
  readonly run: RunRecord
  readonly stage: StageSpec
  readonly attempt: StageAttempt
  readonly role: RoleProfile
  readonly inputs: readonly PromptInputArtifact[]
  readonly retryContext?: RetryContext | undefined
}

function truncateChars(text: string, maxChars: number): string {
  const chars = [...text]

  if (chars.length <= maxChars) return text

  return chars.slice(0, maxChars).join('')
}

function truncateBytes(text: string, maxBytes: number): string {
  if (utf8ByteLength(text) <= maxBytes) return text

  const parts: string[] = []
  let bytes = 0

  for (const char of text) {
    const charBytes = utf8ByteLength(char)

    if (bytes + charBytes > maxBytes) break

    parts.push(char)
    bytes += charBytes
  }

  return parts.join('')
}

function truncateWithMarker(text: string, maxChars: number, label: string): string {
  const chars = [...text]

  if (chars.length <= maxChars) return text

  return `${chars.slice(0, maxChars).join('')}\n\n[${label}: showing the first ${maxChars} of ${chars.length} characters.]`
}

function formatInputs(inputs: readonly PromptInputArtifact[]): string {
  if (inputs.length === 0) return 'No accepted input artifacts.'

  return inputs
    .map(input => {
      const body = truncateBytes(input.content, MAX_PROMPT_ARTIFACT_BYTES)
      const truncated = utf8ByteLength(input.content) > MAX_PROMPT_ARTIFACT_BYTES

      const note = truncated
        ? `\n\n[This artifact is truncated for the prompt: showing the first ${MAX_PROMPT_ARTIFACT_BYTES} of ${input.ref.bytes} bytes. Inspect the artifact or run worktree for the remainder.]`
        : ''

      return `## ${input.ref.name} (sha256: ${input.ref.sha256}, ${input.ref.bytes} bytes)\n\n${body}${note}`
    })
    .join('\n\n')
}

function formatRequiredOutputs(stage: StageSpec): string {
  if (stage.outputs.length === 0) return 'No required outputs are declared.'

  const blocks: string[] = []

  for (const output of stage.outputs) {
    const lines = [`## ${output.name}`, '', `- Format: ${output.format}`, `- Required: yes`]

    const gate = stage.gates.find(
      candidate =>
        candidate.type === 'artifact' && candidate.required === true && candidate.artifact === output.name,
    )

    if (gate !== undefined && gate.type === 'artifact') {
      lines.push(`- Required gate: ${gate.id}`)

      if (gate.checks.nonEmpty) lines.push('- Must not be empty.')

      lines.push(`- Maximum UTF-8 bytes: ${gate.checks.maxBytes}`)
      lines.push(`- Minimum non-whitespace characters (whole artifact): ${gate.checks.minChars}`)

      if (gate.checks.requiredSections.length === 0) {
        lines.push('- Required level-2 sections: none')
      } else {
        lines.push(
          '- Required level-2 sections (minimum non-whitespace characters in the section body):',
        )

        for (const section of gate.checks.requiredSections) {
          lines.push(`  - ${section.heading}: at least ${section.minChars}`)
        }
      }
    }

    blocks.push(lines.join('\n'))
  }

  return blocks.join('\n\n')
}

function formatGates(stage: StageSpec): string {
  if (stage.gates.length === 0) return 'No gates are declared.'

  const lines: string[] = []

  for (const gate of stage.gates) {
    if (gate.type === 'artifact') {
      const sections =
        gate.checks.requiredSections.length === 0
          ? 'none'
          : gate.checks.requiredSections
              .map(section => `${section.heading} >= ${section.minChars}`)
              .join(', ')

      lines.push(
        `- ${gate.id}: artifact gate over ${gate.artifact}; must not be empty; max ${gate.checks.maxBytes} bytes; min ${gate.checks.minChars} non-whitespace characters; required sections: ${sections}`,
      )
    } else {
      lines.push(
        `- ${gate.id}: command gate; argv ${JSON.stringify(gate.argv)}; timeout ${gate.timeoutMs} ms; max output ${gate.maxOutputBytes} bytes`,
      )
    }
  }

  return lines.join('\n')
}

function formatStructuredResult(schema: ResultSchema): string {
  return [
    'Return exactly one JSON object as your entire final assistant message, matching this JSON schema exactly (no additional fields are allowed):',
    '',
    '```json',
    JSON.stringify(schema, null, 2),
    '```',
    '',
    '- Do not add prose before or after the JSON object and do not wrap it in a markdown code fence.',
    '- Use producerStatus "completed" only when every required output is complete and satisfies its gates; otherwise use "needs_input", "blocked", or "failed" and include a non-empty "reason".',
    '- For "completed", list every declared output exactly once in "outputs", each with its full Markdown content.',
    '- The engine revalidates this result; prose outside the JSON, chat messages, or stop reasons never complete the stage.',
  ].join('\n')
}

function formatAttemptSummary(attempt: RetryAttemptContext): string {
  const source = attempt.summary ?? attempt.failureMessage ?? 'No summary was recorded.'
  const summary = truncateWithMarker(source, MAX_PROMPT_RETRY_ATTEMPT_SUMMARY_CHARS, 'Attempt summary truncated')

  const codeIsState =
    attempt.failureCode === attempt.state ||
    (attempt.state === 'needs_revision' && attempt.failureCode === 'needs-revision')

  const code =
    attempt.failureCode !== null && !codeIsState
      ? ` (${attempt.failureCode})`
      : ''

  return `- ${attempt.stageId} #${attempt.number}: ${attempt.state}${code} — ${summary}`
}

function formatTrigger(stage: StageSpec, trigger: RetryAttemptContext | null): string {
  if (trigger === null) {
    return 'No failed earlier attempt is recorded for this retry. Use the previous attempts and worktree state below to reconstruct the current state.'
  }

  const label =
    trigger.stageId === stage.id
      ? `Attempt ${trigger.number}`
      : `${trigger.stageName} (${trigger.stageId}) attempt ${trigger.number}`

  const detailSource =
    trigger.state === 'needs_revision'
      ? trigger.summary ?? trigger.failureMessage
      : trigger.failureMessage ?? trigger.summary

  const detail = truncateWithMarker(
    detailSource ?? 'No summary was recorded.',
    MAX_PROMPT_RETRY_ATTEMPT_SUMMARY_CHARS,
    'Trigger summary truncated',
  )

  if (trigger.state === 'needs_revision' || trigger.failureCode === 'needs-revision') {
    return `${label} requested revision (needs_revision): ${detail}`
  }

  if (trigger.failureCode !== null) {
    return `${label} failed (${trigger.failureCode}): ${detail}`
  }

  return `${label} ended ${trigger.state}: ${detail}`
}

function formatRetryHistory(context: RetryContext): string {
  if (context.previousAttempts.length === 0) {
    return 'No earlier attempts are recorded.'
  }

  const visible = context.previousAttempts.slice(-MAX_PROMPT_RETRY_HISTORY_ATTEMPTS)
  const omitted = context.previousAttempts.length - visible.length
  const lines = visible.map(formatAttemptSummary)

  if (omitted > 0) {
    lines.push(
      `${omitted} older attempt${omitted === 1 ? '' : 's'} omitted from this history because only the most recent ${MAX_PROMPT_RETRY_HISTORY_ATTEMPTS} are shown.`,
    )
  }

  return lines.join('\n')
}

function formatRetryWorktree(worktree: RetryWorktreeContext | null): string {
  if (worktree === null) {
    return 'No run worktree state is recorded for this attempt. Previous work may be unavailable; do not assume the main working tree contains it.'
  }

  const lines = [`- Branch: ${worktree.branch}`, `- Base commit: ${worktree.baseCommit}`]

  if (worktree.headCommit === null) {
    lines.push('- Current HEAD: unknown (the run worktree HEAD could not be read)')
  } else if (worktree.headCommit === worktree.baseCommit) {
    lines.push(
      `- Current HEAD: ${worktree.headCommit} (no earlier attempt commit is recorded on this branch yet; uncommitted work may still exist)`,
    )
  } else {
    lines.push(
      `- Current HEAD: ${worktree.headCommit} (contains work committed by earlier attempts)`,
    )
  }

  lines.push(
    `- Prior work is already in the worktree. Run \`git status --short\` and \`git log --oneline ${worktree.baseCommit}..HEAD\` before re-reading the specification; preserve working code and change only what the feedback requires.`,
  )

  return lines.join('\n')
}

function formatAttemptContext(stage: StageSpec, attempt: StageAttempt, context: RetryContext): string {
  const feedback =
    context.immediateFeedback === null || context.immediateFeedback.length === 0
      ? 'No explicit feedback was recorded for this retry. Re-read the specification and inspect the worktree.'
      : truncateChars(context.immediateFeedback, MAX_PROMPT_FEEDBACK_CHARS)

  const sections = [
    '# Attempt context',
    '',
    `This is attempt ${attempt.number} of ${stage.retry.maxAttempts} for ${stage.name} (${stage.id}).`,
    '',
    '## Why this attempt is running',
    '',
    formatTrigger(stage, context.trigger),
    '',
    '## Previous attempts',
    '',
    formatRetryHistory(context),
    '',
    '## Worktree',
    '',
    formatRetryWorktree(context.worktree),
    '',
    '## Immediate feedback',
    '',
    feedback,
  ]

  if (context.notes.length > 0) {
    sections.push('', '## Notes', '', context.notes.map(note => `- ${note}`).join('\n'))
  }

  return sections.join('\n')
}

function formatRetryEvidence(evidence: readonly PromptInputArtifact[]): string {
  if (evidence.length === 0) {
    return 'No prior accepted artifacts from earlier attempts are available for this retry.'
  }

  let remaining = MAX_PROMPT_RETRY_EVIDENCE_CHARS
  const blocks: string[] = []

  for (const item of evidence) {
    const byteBounded = truncateBytes(item.content, MAX_PROMPT_ARTIFACT_BYTES)
    const byteTruncated = utf8ByteLength(item.content) > MAX_PROMPT_ARTIFACT_BYTES
    const chars = [...byteBounded]
    const taken = Math.min(chars.length, remaining)
    const body = chars.slice(0, taken).join('')
    const budgetTruncated = taken < chars.length
    const notes: string[] = []

    remaining -= taken

    if (byteTruncated) {
      notes.push(
        `[This artifact is truncated for the prompt: showing the first ${MAX_PROMPT_ARTIFACT_BYTES} of ${item.ref.bytes} bytes. Inspect the artifact or run worktree for the remainder.]`,
      )
    }

    if (budgetTruncated) {
      notes.push(
        taken === 0
          ? `[This artifact is omitted because the ${MAX_PROMPT_RETRY_EVIDENCE_CHARS}-character prior-evidence budget is exhausted. Inspect the run artifacts or worktree for it.]`
          : `[This artifact is truncated because the ${MAX_PROMPT_RETRY_EVIDENCE_CHARS}-character prior-evidence budget allows only the first ${taken} of ${chars.length} characters. Inspect the run artifacts or worktree for the remainder.]`,
      )
    }

    const noteText = notes.length === 0 ? '' : `\n\n${notes.join('\n\n')}`

    blocks.push(
      `## ${item.ref.name} (sha256: ${item.ref.sha256}, ${item.ref.bytes} bytes)\n\n${body}${noteText}`,
    )
  }

  return blocks.join('\n\n')
}

function formatPriorEvidence(context: RetryContext): string {
  return [
    '# Prior attempt evidence (context only)',
    '',
    'These artifacts are from earlier attempts and are superseded for gate purposes. They are included so you do not have to rediscover the work. They are NOT accepted inputs and cannot satisfy this stage\'s gates.',
    '',
    formatRetryEvidence(context.priorEvidence),
  ].join('\n')
}

function formatRetryReminder(stage: StageSpec, attempt: StageAttempt): string {
  return [
    '# Retry reminder',
    '',
    `This is attempt ${attempt.number} for ${stage.name} (${stage.id}), not a first attempt. Read \`# Attempt context\` above before re-reading the specification.`,
    '',
    'The worktree may already contain prior work: inspect it first and preserve working code. `# Prior attempt evidence (context only)` is not accepted input and cannot satisfy any gate; only fresh outputs from this attempt count.',
  ].join('\n')
}

/**
 * Build the complete stage prompt text. Every component is bounded:
 * run prompt ≤ 16000 code points, each input artifact ≤ 65536 UTF-8 bytes,
 * feedback ≤ 8000 code points, and retry evidence ≤ 64000 code points.
 */
export function buildStagePrompt(input: StagePromptInput): string {
  const { run, stage, attempt, role, inputs, retryContext } = input
  const stageIndex = run.stages.findIndex(candidate => candidate.id === stage.id)
  const position = stageIndex >= 0 ? stageIndex + 1 : 0
  const schema = buildResultSchema({ runId: run.id, stage, attemptId: attempt.id })
  const feedback = attempt.feedback === null ? null : truncateChars(attempt.feedback, MAX_PROMPT_FEEDBACK_CHARS)
  const sections: string[] = []

  sections.push(role.instructions)

  sections.push(
    [
      '# Run identity',
      '',
      `- Run id: ${run.id}`,
      `- Work item id: ${run.workItemId}`,
      `- Template: ${run.templateId} (version ${run.templateVersion})`,
      `- Stage: ${stage.name} (${stage.id}), stage ${position} of ${run.stages.length}`,
      `- Role: ${role.id}`,
      `- Attempt: ${attempt.number}`,
      `- Attempt id: ${attempt.id}`,
      `- Result identity constants: runId = ${JSON.stringify(run.id)}, stageId = ${JSON.stringify(stage.id)}, attemptId = ${JSON.stringify(attempt.id)}`,
      `- Stage description: ${stage.description}`,
    ].join('\n'),
  )

  if (retryContext !== undefined) {
    sections.push(formatAttemptContext(stage, attempt, retryContext))
  }

  sections.push(['# Work item prompt', '', truncateChars(run.prompt, MAX_RUN_PROMPT_CHARS)].join('\n'))

  sections.push(['# Accepted input artifacts', '', formatInputs(inputs)].join('\n'))

  if (retryContext !== undefined) {
    sections.push(formatPriorEvidence(retryContext))
  }

  sections.push(['# Required outputs', '', formatRequiredOutputs(stage)].join('\n'))

  if (stage.plan !== null && stage.plan !== undefined && stage.plan.producesGraph === true) {
    sections.push(formatPlanGraphInstructions(run))
  }

  sections.push(
    [
      '# Declared gates',
      '',
      'Every required gate is evaluated by the engine after your result; a gate cannot be skipped.',
      '',
      formatGates(stage),
    ].join('\n'),
  )
  sections.push(['# Structured result', '', formatStructuredResult(schema)].join('\n'))

  if (retryContext === undefined && feedback !== null && feedback.length > 0) {
    sections.push(['# Repair feedback', '', feedback].join('\n'))
  }

  if (retryContext !== undefined) {
    sections.push(formatRetryReminder(stage, attempt))
  }

  return `${sections.join('\n\n')}\n`
}

/** Inputs for one task-attempt prompt (a fresh subagent, never a role session). */
export interface TaskPromptInput {
  readonly run: RunRecord
  readonly stage: StageSpec
  readonly task: TaskNode
  readonly role: PlanRoleProfile
  readonly model: string
  readonly baseCommit: string
  readonly dependsOnCommits: Readonly<Record<string, string>>
  readonly feedback: string | null
  /** Accepted planning artifacts (bounded) for the enclosing graph stage. */
  readonly inputs: readonly PromptInputArtifact[]
}

/**
 * Build the prompt for one task attempt. It carries the role profile, the task
 * node contract, the approved role model, the task's base and dependency
 * commits, and prior-attempt feedback. It is plain text: task children return a
 * short summary rather than the stage result schema.
 */
export function buildTaskPrompt(input: TaskPromptInput): string {
  const { run, stage, task, role, model, baseCommit, dependsOnCommits, feedback, inputs } = input

  const sections: string[] = [
    [
      '# Agent role',
      '',
      `- Role: ${role.name} (${role.id})`,
      `- Preset: ${role.preset}`,
      `- Capability: ${role.capability}`,
      `- Selected model: ${model}`,
      '',
      role.instructions,
    ].join('\n'),
    [
      '# Run and task',
      '',
      `- Run: ${run.id}`,
      `- Stage: ${stage.id}`,
      `- Task: ${task.id} — ${task.title}`,
      `- Base commit: ${baseCommit}`,
      '',
      '# Work item prompt',
      '',
      truncateChars(run.prompt, MAX_RUN_PROMPT_CHARS),
    ].join('\n'),
    [
      '# Task description',
      '',
      truncateChars(task.description, 8000),
    ].join('\n'),
    ['# Accepted planning artifacts', '', formatInputs(inputs)].join('\n'),
  ]

  const dependencies = task.dependsOn.map(dependency => {
    const commit = dependsOnCommits[dependency]

    return commit === undefined ? dependency : `${dependency} @ ${commit}`
  })

  sections.push(
    [
      '# Dependencies',
      '',
      dependencies.length === 0 ? 'None.' : dependencies.map(value => `- ${value}`).join('\n'),
    ].join('\n'),
  )

  sections.push(
    [
      '# Acceptance criteria',
      '',
      task.acceptance.length === 0 ? 'None declared.' : task.acceptance.map(item => `- ${item}`).join('\n'),
    ].join('\n'),
  )

  sections.push(
    [
      '# Write scope',
      '',
      task.writeScope.length === 0
        ? 'No files may be written by this task.'
        : task.writeScope.map(pattern => `- ${pattern}`).join('\n'),
      '',
      'The engine commits your worktree and rejects changes outside this scope or in protected gate/CI paths.',
    ].join('\n'),
  )

  sections.push(
    [
      '# Task checks',
      '',
      task.checks.length === 0
        ? 'The engine runs no task-specific verification before acceptance.'
        : task.checks.map(id => `- ${id}`).join('\n'),
    ].join('\n'),
  )

  sections.push(
    [
      '# Isolation and completion',
      '',
      `Your working directory is a fresh git worktree on task branch for this attempt, starting at ${baseCommit}.`,
      'Do not commit, amend, merge, rebase, push, or switch branches: the engine commits the worktree, enforces the write scope, runs the task checks, and merges the accepted commit.',
      'Another attempt of this task is a separate subagent with no shared conversation or memory.',
      'Finish by returning a short plain-text summary of what you changed and how it was verified. Do not return the stage result JSON.',
    ].join('\n'),
  )

  if (feedback !== null && feedback.length > 0) {
    sections.push(['# Feedback from the previous attempt', '', truncateChars(feedback, MAX_PROMPT_FEEDBACK_CHARS)].join('\n'))
  }

  return `${sections.join('\n\n')}\n`
}

/**
 * Describe the structured `plan` field a plan stage must return. The host
 * validates every rule again; this text lets the planner produce a valid graph
 * on its first attempt.
 */
function formatPlanGraphInstructions(run: RunRecord): string {
  const checkIds = (run.verification ?? []).map(command => command.id)

  return [
    '# Plan graph (`plan` field)',
    '',
    'The structured result must include a `plan` object with exactly `tasks` and `roles`:',
    '',
    '```json',
    '{',
    '  "tasks": [',
    '    {',
    '      "id": "t1",',
    '      "title": "Short task title",',
    '      "description": "Concrete implementation task",',
    '      "dependsOn": [],',
    '      "writeScope": ["repo/relative/glob/**"],',
    '      "acceptance": ["testable criterion"],',
    '      "checks": [],',
    '      "role": "role-id",',
    '      "limits": { "maxAttempts": 3, "maxAttemptMs": 900000 }',
    '    }',
    '  ],',
    '  "roles": [',
    '    {',
    '      "id": "role-id",',
    '      "name": "Agent Role Name",',
    '      "description": "What this role is responsible for",',
    '      "preset": "software-factory-implementer",',
    '      "instructions": "Role instructions for every task attempt",',
    '      "capability": "workspace",',
    '      "defaultModel": "provider/model"',
    '    }',
    '  ]',
    '}',
    '```',
    '',
    '- `tasks` must be non-empty with unique ids; every `dependsOn` id must exist, no task may depend on itself, and the graph must be acyclic.',
    '- `plan.roles` are **Implement task roles only**. Do not copy the workflow template stage roles (planner, implementer, reviewer) into `plan.roles` unless a task is assigned to them. In Full, `reviewer` belongs to the Review stage and is not an implicit Implement task role.',
    '- Every task `role` must reference a role defined in `roles`. A role that no task uses is dropped from the graph, but you should normally declare only roles that tasks actually use.',
    '- `writeScope` must be an array of strings (a single string is accepted and normalized); use an empty array only for a read-only role task.',
    '- A write-capable role uses preset `software-factory-implementer` with capability `workspace` and must declare a non-empty writeScope on its tasks; a read-only role uses preset `software-factory-reviewer` with capability `readOnly` and may not declare a writeScope.',
    '- `writeScope` entries are repository-relative POSIX globs; tasks may not write `.factory/config.json` or CI workflow paths.',
    '- `checks` may reference only these snapshotted verification command ids: ' +
      (checkIds.length === 0 ? 'none are configured for this run.' : `${checkIds.join(', ')}.`),
    '- `defaultModel` is optional; when present it must be a host `provider/model` route. The host default route is used otherwise.',
  ].join('\n')
}
