import type { RunRecord, StageAttempt } from './records.ts'

/**
 * Captain-facing coordination messages for a run.
 *
 * The run's main session is the Captain (Lead) session. These messages let the
 * engine keep that session visibly involved without giving it control: the
 * engine still schedules stages, evaluates gates, and decides completion. The
 * Captain reads accepted results and failure notices and replies with its
 * coordination notes. Nothing the Captain says is read back as control state.
 */

const MAX_CAPTAIN_ARTIFACT_CHARS = 32_000

/** One accepted artifact as shown to the Captain. */
export interface CaptainArtifact {
  readonly name: string
  readonly bytes: number
  readonly sha256: string
  readonly content: string
}

function truncateCodePoints(text: string, maxChars: number): string {
  const chars = [...text]

  if (chars.length <= maxChars) return text

  return `${chars.slice(0, maxChars).join('')}\n[truncated at ${maxChars} characters]`
}

function stageName(record: RunRecord, stageId: string): string {
  return record.stages.find(stage => stage.id === stageId)?.name ?? stageId
}

function shortDigest(sha256: string): string {
  return sha256.slice(0, 8)
}

function artifactBlock(artifact: CaptainArtifact): string {
  return [
    `--- ${artifact.name} (${artifact.bytes} bytes, sha256 ${shortDigest(artifact.sha256)}) ---`,
    truncateCodePoints(artifact.content, MAX_CAPTAIN_ARTIFACT_CHARS),
    `--- end ${artifact.name} ---`,
  ].join('\n')
}

/** The opening message that makes the run's main session an active Captain. */
export function buildCaptainKickoff(record: RunRecord): string {
  return [
    'You are the Captain (Lead) for this Software Factory run.',
    '',
    'The factory engine schedules the stages, enforces the gates, and records completion. Stage agents run as your subagents and produce the artifacts. You own intent, coordination, and final sign-off. Do not schedule stages or modify the workspace from this conversation; your replies are coordination notes, not control commands.',
    '',
    `Run: ${record.id}`,
    `Template: ${record.templateId}`,
    `Stages: ${record.stages.map(stage => `${stage.name} (${stage.id})`).join(' → ')}`,
    '',
    'Work item request:',
    record.prompt,
    '',
    'The engine will send you accepted stage results and any failure that needs your attention. Review each message and reply with a concise coordination note.',
  ].join('\n')
}

/** A non-terminal attempt passed; the engine continues with the next stage. */
export function buildCaptainStagePassed(
  record: RunRecord,
  attempt: StageAttempt,
  artifacts: readonly CaptainArtifact[],
): string {
  const lines = [
    `[Software Factory] Run ${record.id}: stage "${stageName(record, attempt.stageId)}" passed on attempt ${attempt.number}.`,
  ]

  const summary = attempt.result?.summary.trim() ?? ''

  if (summary.length > 0) lines.push(`Stage summary: ${summary}`)

  for (const artifact of artifacts) lines.push('', artifactBlock(artifact))

  lines.push(
    '',
    'The engine will continue with the next stage. Review this result and reply with a concise coordination note or approval.',
  )

  return lines.join('\n')
}

/** A non-terminal attempt failed and the engine is retrying or blocking. */
export function buildCaptainStageFailed(record: RunRecord, attempt: StageAttempt): string {
  const failure = attempt.failure
  const code = failure?.code ?? 'execution-failed'
  const message = failure?.message ?? 'The attempt failed.'

  const tail =
    record.state === 'running'
      ? 'The engine is retrying under the stage retry policy. Reply with concise guidance if useful.'
      : 'The run is no longer running. Review the failure and reply with a concise coordination note.'

  return [
    `[Software Factory] Run ${record.id}: stage "${stageName(record, attempt.stageId)}" attempt ${attempt.number} failed (${code}).`,
    message,
    '',
    tail,
  ].join('\n')
}

/** The run reached a terminal or blocked state; this is the Captain's final notice. */
export function buildCaptainFinal(
  record: RunRecord,
  finalArtifact: CaptainArtifact | null,
): string {
  const lines = [`[Software Factory] Run ${record.id} is ${record.state}.`]

  if (finalArtifact !== null) lines.push('', artifactBlock(finalArtifact))

  if (record.state === 'completed') {
    const names = record.artifacts.map(artifact => artifact.name).join(', ')

    lines.push(
      '',
      `All stages passed. Accepted artifacts: ${names}.`,
      'Provide the final coordination sign-off for the user.',
    )
  } else if (record.state === 'blocked') {
    lines.push(
      '',
      record.blocked === null
        ? 'The run is blocked.'
        : `Blocked (${record.blocked.code}): ${record.blocked.message}`,
      'Reply with a concise coordination note for the user.',
    )
  } else if (record.state === 'cancelled') {
    lines.push('', 'The run was cancelled.')
  } else {
    lines.push('', 'The run ended without completing. Reply with a concise coordination note for the user.')
  }

  return lines.join('\n')
}
