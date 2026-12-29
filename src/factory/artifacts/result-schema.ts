import type { GateSpec, ReviewDecision, StageSpec } from '../workflow/contracts.ts'
import { countCodePoints, utf8ByteLength } from './markdown.ts'

/**
 * The per-attempt structured-output schema and the engine's own draft
 * validation. Pure: the provider's `structured_output` tool enforces the schema
 * from section 4.3 of the plan, and the engine revalidates the value here with
 * the length / identity rules that the supported JSON-schema subset cannot say.
 */

export const PRODUCER_STATUSES = ['completed', 'needs_input', 'blocked', 'failed'] as const

export type ProducerStatus = (typeof PRODUCER_STATUSES)[number]

/** Bounds the schema subset cannot express; engine code enforces them. */
export const MAX_RESULT_SUMMARY_CHARS = 4000

export const MAX_RESULT_REASON_CHARS = 4000

/** UTF-8 bytes of the JSON serialization of the outputs array. */
export const MAX_RESULT_CONTENT_BYTES = 262_144

/** A JSON-shaped value as it can arrive from a provider's structured output. */
export type StructuredValue =
  | string
  | number
  | boolean
  | null
  | readonly StructuredValue[]
  | StructuredRecord

export interface StructuredRecord {
  readonly [key: string]: StructuredValue
}

export interface ValidatedOutput {
  readonly name: string
  readonly content: string
}

export interface ValidatedResultDraft {
  readonly runId: string
  readonly stageId: string
  readonly attemptId: string
  readonly producerStatus: ProducerStatus
  readonly summary: string
  readonly outputs: readonly ValidatedOutput[]
  readonly reason: string | null
  /** Present only for a review stage with a review/decision contract. */
  readonly decision?: ReviewDecision | null | undefined
  /** Raw plan graph value for a plan-producing stage; the engine validates it. */
  readonly plan?: StructuredValue | undefined
}

export interface ResultDraftValidation {
  readonly ok: boolean
  readonly reasons: readonly string[]
  readonly draft: ValidatedResultDraft | null
}

/** The identity a draft must match, plus the stage whose contract it satisfies. */
export interface ResultIdentity {
  readonly runId: string
  readonly stage: StageSpec
  readonly attemptId: string
}

export interface ResultOutputItemSchema {
  readonly type: 'object'
  readonly additionalProperties: false
  readonly required: readonly ['name', 'content']
  readonly properties: {
    readonly name: { readonly type: 'string'; readonly enum: readonly string[] }
    readonly content: { readonly type: 'string' }
  }
}

export type ResultRequiredFields =
  | readonly ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs']
  | readonly ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs', 'decision']
  | readonly ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs', 'plan']
  | readonly ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs', 'decision', 'plan']

export interface PlanTaskResultSchema {
  readonly type: 'object'
  readonly additionalProperties: false
  readonly required: readonly [
    'id',
    'title',
    'description',
    'dependsOn',
    'writeScope',
    'acceptance',
    'checks',
    'role',
  ]
  readonly properties: {
    readonly id: { readonly type: 'string' }
    readonly title: { readonly type: 'string' }
    readonly description: { readonly type: 'string' }
    readonly dependsOn: { readonly type: 'array'; readonly items: { readonly type: 'string' } }
    readonly writeScope: { readonly type: 'array'; readonly items: { readonly type: 'string' } }
    readonly acceptance: { readonly type: 'array'; readonly items: { readonly type: 'string' } }
    readonly checks: { readonly type: 'array'; readonly items: { readonly type: 'string' } }
    readonly role: { readonly type: 'string' }
    readonly limits: {
      readonly type: 'object'
      readonly additionalProperties: false
      readonly required: readonly ['maxAttempts', 'maxAttemptMs']
      readonly properties: {
        readonly maxAttempts: { readonly type: 'number' }
        readonly maxAttemptMs: { readonly type: 'number' }
      }
    }
  }
}

export interface PlanRoleResultSchema {
  readonly type: 'object'
  readonly additionalProperties: false
  readonly required: readonly ['id', 'name', 'description', 'preset', 'instructions', 'capability']
  readonly properties: {
    readonly id: { readonly type: 'string' }
    readonly name: { readonly type: 'string' }
    readonly description: { readonly type: 'string' }
    readonly preset: { readonly type: 'string' }
    readonly instructions: { readonly type: 'string' }
    readonly capability: { readonly type: 'string'; readonly enum: readonly ['workspace', 'readOnly'] }
    readonly defaultModel: { readonly type: 'string' }
  }
}

export interface PlanResultSchema {
  readonly type: 'object'
  readonly additionalProperties: false
  readonly required: readonly ['tasks', 'roles']
  readonly properties: {
    readonly tasks: { readonly type: 'array'; readonly items: PlanTaskResultSchema }
    readonly roles: { readonly type: 'array'; readonly items: PlanRoleResultSchema }
  }
}

/** The complete nested `plan` schema a plan-producing stage must return. */
const PLAN_RESULT_SCHEMA: PlanResultSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['tasks', 'roles'],
  properties: {
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'title', 'description', 'dependsOn', 'writeScope', 'acceptance', 'checks', 'role'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          dependsOn: { type: 'array', items: { type: 'string' } },
          writeScope: { type: 'array', items: { type: 'string' } },
          acceptance: { type: 'array', items: { type: 'string' } },
          checks: { type: 'array', items: { type: 'string' } },
          role: { type: 'string' },
          limits: {
            type: 'object',
            additionalProperties: false,
            required: ['maxAttempts', 'maxAttemptMs'],
            properties: {
              maxAttempts: { type: 'number' },
              maxAttemptMs: { type: 'number' },
            },
          },
        },
      },
    },
    roles: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'name', 'description', 'preset', 'instructions', 'capability'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string' },
          preset: { type: 'string' },
          instructions: { type: 'string' },
          capability: { type: 'string', enum: ['workspace', 'readOnly'] },
          defaultModel: { type: 'string' },
        },
      },
    },
  },
}

export interface ResultSchema {
  readonly type: 'object'
  readonly additionalProperties: false
  readonly required: ResultRequiredFields
  readonly properties: {
    readonly runId: { readonly type: 'string'; readonly const: string }
    readonly stageId: { readonly type: 'string'; readonly const: string }
    readonly attemptId: { readonly type: 'string'; readonly const: string }
    readonly producerStatus: { readonly type: 'string'; readonly enum: readonly ProducerStatus[] }
    readonly summary: { readonly type: 'string' }
    readonly outputs: {
      readonly type: 'array'
      readonly items: ResultOutputItemSchema
    }
    readonly reason: { readonly type: 'string' }
    readonly decision?: { readonly type: 'string'; readonly enum: readonly ReviewDecision[] }
    readonly plan?: PlanResultSchema
  }
}

/** Build the exact per-attempt schema (section 4.3), using only supported keywords. */
export function buildResultSchema(identity: ResultIdentity): ResultSchema {
  const { runId, stage, attemptId } = identity
  const review = stage.review

  const base: ResultSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs'],
    properties: {
      runId: { type: 'string', const: runId },
      stageId: { type: 'string', const: stage.id },
      attemptId: { type: 'string', const: attemptId },
      producerStatus: { type: 'string', enum: [...PRODUCER_STATUSES] },
      summary: { type: 'string' },
      outputs: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'content'],
          properties: {
            name: { type: 'string', enum: stage.outputs.map(output => output.name) },
            content: { type: 'string' },
          },
        },
      },
      reason: { type: 'string' },
    },
  }

  const planStage = stage.plan !== null && stage.plan !== undefined && stage.plan.producesGraph === true
  const reviewStage = review !== null && review !== undefined

  if (!reviewStage && !planStage) return base

  if (reviewStage && review !== undefined && planStage) {
    return {
      ...base,
      required: [
        'runId',
        'stageId',
        'attemptId',
        'producerStatus',
        'summary',
        'outputs',
        'decision',
        'plan',
      ],
      properties: {
        ...base.properties,
        decision: { type: 'string', enum: [...review.decisions] },
        plan: PLAN_RESULT_SCHEMA,
      },
    }
  }

  if (reviewStage && review !== undefined) {
    return {
      ...base,
      required: [
        'runId',
        'stageId',
        'attemptId',
        'producerStatus',
        'summary',
        'outputs',
        'decision',
      ],
      properties: {
        ...base.properties,
        decision: { type: 'string', enum: [...review.decisions] },
      },
    }
  }

  return {
    ...base,
    required: ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs', 'plan'],
    properties: {
      ...base.properties,
      plan: PLAN_RESULT_SCHEMA,
    },
  }
}

const RESULT_FIELDS = new Set([
  'runId',
  'stageId',
  'attemptId',
  'producerStatus',
  'summary',
  'outputs',
  'reason',
  'decision',
  'plan',
])

const OUTPUT_FIELDS = new Set(['name', 'content'])

function isStructuredRecord(value: StructuredValue): value is StructuredRecord {
  return value !== null && Object.prototype.toString.call(value) === '[object Object]'
}

function isStringValue(value: StructuredValue): value is string {
  return Object.prototype.toString.call(value) === '[object String]'
}

function isStructuredArray(value: StructuredValue): value is readonly StructuredValue[] {
  return Array.isArray(value)
}

function readRequiredString(record: StructuredRecord, key: string, reasons: string[]): string | null {
  const field = record[key]

  if (field === undefined) {
    reasons.push(`Result is missing required field "${key}".`)

    return null
  }

  if (!isStringValue(field)) {
    reasons.push(`Result field "${key}" must be a string.`)

    return null
  }

  return field
}

function artifactGateFor(stage: StageSpec, name: string): Extract<GateSpec, { type: 'artifact' }> | null {
  for (const gate of stage.gates) {
    if (gate.type === 'artifact' && gate.required === true && gate.artifact === name) return gate
  }

  return null
}

/**
 * Validate an untrusted structured result against the schema, the attempt
 * identity, the stage contract, summary/reason bounds, completed-output
 * completeness, per-output gate byte limits, and the total serialized-content
 * cap. Every problem is returned as a reason; a malformed draft yields
 * `ok: false` with `draft: null`.
 */
export function validateResultDraft(
  value: StructuredValue | undefined,
  identity: ResultIdentity,
): ResultDraftValidation {
  if (value === undefined) {
    return { ok: false, reasons: ['Missing structured result.'], draft: null }
  }

  if (!isStructuredRecord(value)) {
    return { ok: false, reasons: ['Result must be a JSON object.'], draft: null }
  }

  const reasons: string[] = []

  for (const key of Object.keys(value)) {
    if (!RESULT_FIELDS.has(key)) reasons.push(`Result has unknown field "${key}".`)
  }

  const runId = readRequiredString(value, 'runId', reasons)
  const stageId = readRequiredString(value, 'stageId', reasons)
  const attemptId = readRequiredString(value, 'attemptId', reasons)

  if (runId !== null && runId !== identity.runId) {
    reasons.push(`Result runId "${runId}" does not match the expected run "${identity.runId}".`)
  }

  if (stageId !== null && stageId !== identity.stage.id) {
    reasons.push(`Result stageId "${stageId}" does not match the expected stage "${identity.stage.id}".`)
  }

  if (attemptId !== null && attemptId !== identity.attemptId) {
    reasons.push(`Result attemptId "${attemptId}" does not match the expected attempt "${identity.attemptId}".`)
  }

  const statusField = value['producerStatus']
  let producerStatus: ProducerStatus | null = null

  if (statusField === undefined) {
    reasons.push('Result is missing required field "producerStatus".')
  } else if (!isStringValue(statusField)) {
    reasons.push('Result field "producerStatus" must be a string.')
  } else {
    const matched = PRODUCER_STATUSES.find(status => status === statusField)

    if (matched === undefined) {
      reasons.push(
        `Result producerStatus "${statusField}" must be one of ${PRODUCER_STATUSES.join(', ')}.`,
      )
    } else {
      producerStatus = matched
    }
  }

  const summary = readRequiredString(value, 'summary', reasons)

  if (summary !== null) {
    const summaryChars = countCodePoints(summary)

    if (summaryChars < 1 || summaryChars > MAX_RESULT_SUMMARY_CHARS) {
      reasons.push(
        `Result summary must be 1..${MAX_RESULT_SUMMARY_CHARS} characters; found ${summaryChars}.`,
      )
    }
  }

  const reasonField = value['reason']
  let reason: string | null = null

  if (reasonField !== undefined) {
    if (isStringValue(reasonField)) {
      reason = reasonField
    } else {
      reasons.push('Result field "reason" must be a string.')
    }
  }

  const decisionField = value['decision']
  let decision: ReviewDecision | null = null
  const review = identity.stage.review

  if (review === null || review === undefined) {
    if (decisionField !== undefined) {
      reasons.push('Result field "decision" is only allowed for a review stage.')
    }
  } else if (decisionField === undefined) {
    reasons.push('Result is missing required field "decision" for a review stage.')
  } else if (!isStringValue(decisionField)) {
    reasons.push('Result field "decision" must be a string.')
  } else {
    const matched = review.decisions.find(candidate => candidate === decisionField)

    if (matched === undefined) {
      reasons.push(
        `Result decision "${decisionField}" must be one of ${review.decisions.join(', ')}.`,
      )
    } else {
      decision = matched
    }
  }

  const planField = value['plan']
  const planStage = identity.stage.plan !== null && identity.stage.plan !== undefined && identity.stage.plan.producesGraph === true
  let plan: StructuredValue | undefined

  if (!planStage) {
    if (planField !== undefined) reasons.push('Result field "plan" is only allowed for a plan stage.')
  } else if (planField === undefined) {
    if (producerStatus === 'completed') reasons.push('Result is missing required field "plan" for a plan stage.')
  } else if (!isStructuredRecord(planField)) {
    reasons.push('Result field "plan" must be an object.')
  } else {
    plan = planField
  }

  if (producerStatus !== null && producerStatus !== 'completed') {
    if (reasonField === undefined) {
      reasons.push(`Result reason is required when producerStatus is "${producerStatus}".`)
    }
  }

  if (reason !== null) {
    const reasonChars = countCodePoints(reason)

    if (reasonChars < 1 || reasonChars > MAX_RESULT_REASON_CHARS) {
      reasons.push(
        `Result reason must be 1..${MAX_RESULT_REASON_CHARS} characters; found ${reasonChars}.`,
      )
    }
  }

  const declaredNames = new Set(identity.stage.outputs.map(output => output.name))
  const outputsField = value['outputs']
  const outputs: ValidatedOutput[] = []
  let outputsParsed = outputsField !== undefined && isStructuredArray(outputsField)

  if (outputsField === undefined) {
    reasons.push('Result is missing required field "outputs".')
  } else if (!isStructuredArray(outputsField)) {
    reasons.push('Result field "outputs" must be an array.')
  } else {
    for (const [index, item] of outputsField.entries()) {
      const itemPath = `Result output at index ${index}`

      if (!isStructuredRecord(item)) {
        reasons.push(`${itemPath} must be an object.`)
        outputsParsed = false
        continue
      }

      for (const key of Object.keys(item)) {
        if (!OUTPUT_FIELDS.has(key)) reasons.push(`${itemPath} has unknown field "${key}".`)
      }

      const nameField = item['name']
      const contentField = item['content']
      let name: string | null = null
      let content: string | null = null

      if (nameField === undefined) {
        reasons.push(`${itemPath} is missing required field "name".`)
      } else if (!isStringValue(nameField)) {
        reasons.push(`${itemPath} field "name" must be a string.`)
      } else if (!declaredNames.has(nameField)) {
        reasons.push(`${itemPath} has unknown output name "${nameField}".`)
      } else {
        name = nameField
      }

      if (contentField === undefined) {
        reasons.push(`${itemPath} is missing required field "content".`)
      } else if (!isStringValue(contentField)) {
        reasons.push(`${itemPath} field "content" must be a string.`)
      } else {
        content = contentField
      }

      if (name === null || content === null) {
        outputsParsed = false
        continue
      }

      outputs.push({ name, content })
    }
  }

  if (outputsParsed) {
    const serializedBytes = utf8ByteLength(JSON.stringify(outputs))

    if (serializedBytes > MAX_RESULT_CONTENT_BYTES) {
      reasons.push(
        `Result outputs serialize to ${serializedBytes} bytes; the limit is ${MAX_RESULT_CONTENT_BYTES} bytes.`,
      )
    }
  }

  if (producerStatus === 'completed' && outputsParsed) {
    const seen = new Set<string>()
    const duplicates = new Set<string>()

    for (const output of outputs) {
      if (seen.has(output.name)) duplicates.add(output.name)
      else seen.add(output.name)
    }

    for (const name of duplicates) {
      reasons.push(`Result output "${name}" appears more than once.`)
    }

    for (const declared of identity.stage.outputs) {
      if (!seen.has(declared.name)) reasons.push(`Result is missing required output "${declared.name}".`)
    }

    for (const output of outputs) {
      const gate = artifactGateFor(identity.stage, output.name)

      if (gate === null) {
        reasons.push(`Output "${output.name}" has no required artifact gate with a byte limit.`)
        continue
      }

      const bytes = utf8ByteLength(output.content)

      if (bytes > gate.checks.maxBytes) {
        reasons.push(
          `Output "${output.name}" is ${bytes} bytes; the gate limit is ${gate.checks.maxBytes} bytes.`,
        )
      }
    }

  }

  if (reasons.length === 0) {
    if (
      runId !== null &&
      stageId !== null &&
      attemptId !== null &&
      producerStatus !== null &&
      summary !== null &&
      outputsParsed
    ) {
      const baseDraft = { runId, stageId, attemptId, producerStatus, summary, outputs, reason }
      const reviewable = review !== null && review !== undefined

      if (!reviewable && plan === undefined) {
        return { ok: true, reasons: [], draft: baseDraft }
      }

      if (reviewable && plan === undefined) {
        return { ok: true, reasons: [], draft: { ...baseDraft, decision } }
      }

      if (!reviewable) {
        return { ok: true, reasons: [], draft: { ...baseDraft, plan } }
      }

      return { ok: true, reasons: [], draft: { ...baseDraft, decision, plan } }
    }

    reasons.push('Result is incomplete.')
  }

  return { ok: false, reasons, draft: null }
}
