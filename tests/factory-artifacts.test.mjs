import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  MAX_RESULT_CONTENT_BYTES,
  MAX_RESULT_REASON_CHARS,
  MAX_RESULT_SUMMARY_CHARS,
  PRODUCER_STATUSES,
  artifactId,
  artifactIdFromIdentityHash,
  artifactIdentityPayload,
  buildResultSchema,
  checkArtifactContent,
  countCodePoints,
  countNonWhitespaceChars,
  findMarkdownSection,
  scanMarkdownSections,
  utf8ByteLength,
  validateResultDraft,
} from '../src/factory/artifacts/index.ts'
import { LIGHT_TEMPLATE_V4, PLAN_TEMPLATE } from '../src/factory/workflow/index.ts'

const BRIEF = PLAN_TEMPLATE.stages[0]
const BRIEF_CHECKS = BRIEF.gates[0].checks

const IDENTITY = { runId: 'run-1', stage: BRIEF, attemptId: 'attempt-1' }

async function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

/** Build Markdown that satisfies every required section and total minimum of `checks`. */
function artifactFor(checks) {
  const lines = ['# Document', '']

  for (const section of checks.requiredSections) {
    lines.push(`## ${section.heading}`, 'x'.repeat(section.minChars + 20), '')
  }

  return lines.join('\n')
}

function completedDraft(overrides = {}) {
  return {
    runId: 'run-1',
    stageId: 'brief',
    attemptId: 'attempt-1',
    producerStatus: 'completed',
    summary: 'Done.',
    outputs: [{ name: 'brief.md', content: 'hello' }],
    ...overrides,
  }
}

function multiOutputStage() {
  const names = ['out1.md', 'out2.md', 'out3.md', 'out4.md']

  return {
    ...BRIEF,
    outputs: names.map(name => ({ name, format: 'markdown', required: true })),
    gates: names.map(name => ({
      id: `${name}.output`,
      type: 'artifact',
      required: true,
      artifact: name,
      checks: { nonEmpty: true, maxBytes: 70_000, minChars: 0, requiredSections: [] },
    })),
  }
}

function schemaKeywords(node, found = new Set()) {
  if (Array.isArray(node)) return found

  if (node === null || Object.prototype.toString.call(node) !== '[object Object]') return found

  for (const [key, value] of Object.entries(node)) {
    found.add(key)

    if (key === 'properties') {
      for (const child of Object.values(value)) schemaKeywords(child, found)
    } else if (key === 'items') {
      schemaKeywords(value, found)
    }
  }

  return found
}

test('non-whitespace, code-point, and byte counting follow the artifact rules', () => {
  assert.equal(countNonWhitespaceChars(' a b\tc\n'), 3)
  assert.equal(countNonWhitespaceChars('a\u00a0b'), 2)
  assert.equal(countNonWhitespaceChars('😀 a'), 2)
  assert.equal(countNonWhitespaceChars('   \n\t '), 0)

  assert.equal(countCodePoints('😀a'), 2)
  assert.equal(countCodePoints('é'), 1)
  assert.equal(countCodePoints(''), 0)

  assert.equal(utf8ByteLength(''), 0)
  assert.equal(utf8ByteLength('abc'), 3)
  assert.equal(utf8ByteLength('é'), 2)
  assert.equal(utf8ByteLength('中'), 3)
  assert.equal(utf8ByteLength('😀'), 4)
  assert.equal(utf8ByteLength('aé中😀'), 10)
})

test('scanMarkdownSections finds ATX level-1/2 headings and ends bodies at the next one', () => {
  const markdown = [
    '# Title',
    'intro',
    '## Problem',
    'problem body',
    '### Details',
    'details body',
    '## Goals',
    'goal body',
    '# Appendix',
    'after',
  ].join('\n')

  const sections = scanMarkdownSections(markdown)

  assert.deepEqual(
    sections.map(section => [section.level, section.heading]),
    [
      [1, 'Title'],
      [2, 'Problem'],
      [2, 'Goals'],
      [1, 'Appendix'],
    ],
  )

  const problem = sections.find(section => section.heading === 'Problem')
  assert.match(problem.body, /problem body/)
  assert.match(problem.body, /### Details/)
  assert.match(problem.body, /details body/)
  assert.doesNotMatch(problem.body, /goal body/)
  assert.equal(problem.bodyChars, countNonWhitespaceChars(problem.body))
  assert.equal(problem.line, 2)

  const goals = sections.find(section => section.heading === 'Goals')
  assert.match(goals.body, /goal body/)
  assert.doesNotMatch(goals.body, /after/)
})

test('heading parsing trims, strips closing hashes, and rejects non-ATX lines', () => {
  assert.deepEqual(
    scanMarkdownSections('## Problem ##\nbody').map(section => section.heading),
    ['Problem'],
  )
  assert.deepEqual(
    scanMarkdownSections('  ##   Spaced   Heading  \nbody').map(section => section.heading),
    ['Spaced   Heading'],
  )
  assert.deepEqual(scanMarkdownSections('##NoSpace\n#Ok\n    ## Indented\n### Three\n#### Four\n'), [])
  assert.deepEqual(scanMarkdownSections('## Problem\r\nbody\r\n## Goals\r\nmore\r\n').map(section => section.heading), [
    'Problem',
    'Goals',
  ])
})

test('fenced code blocks are ignored by the heading scan and do not end a section', () => {
  const markdown = [
    '## Problem',
    'real body',
    '```markdown',
    '## Not A Section',
    '```',
    'still problem body',
    '~~~',
    '## Also Not A Section',
    '~~~',
    '## Goals',
    'goal body',
  ].join('\n')

  const sections = scanMarkdownSections(markdown)

  assert.deepEqual(
    sections.map(section => section.heading),
    ['Problem', 'Goals'],
  )

  const problem = sections.find(section => section.heading === 'Problem')
  assert.match(problem.body, /Not A Section/)
  assert.match(problem.body, /still problem body/)
  assert.match(problem.body, /Also Not A Section/)
  assert.doesNotMatch(problem.body, /goal body/)
})

test('a 4-backtick fence is not closed by a 3-backtick line', () => {
  const markdown = ['## Problem', '````', '```', '## Fake', '```', '````', '## Goals', 'body'].join('\n')

  assert.deepEqual(
    scanMarkdownSections(markdown).map(section => section.heading),
    ['Problem', 'Goals'],
  )
})

test('findMarkdownSection matches level-2 headings case-insensitively after trimming', () => {
  const sections = scanMarkdownSections(
    ['# Problem', 'not a section candidate', '## pRoBlEm', 'body', '## goals', 'goal body'].join('\n'),
  )

  assert.equal(findMarkdownSection(sections, '  PROBLEM  ').body.trim(), 'body')
  assert.equal(findMarkdownSection(sections, 'Goals').heading, 'goals')
  assert.equal(findMarkdownSection(sections, 'Missing'), null)
})

test('a valid Plan artifact passes every check', () => {
  for (const stage of PLAN_TEMPLATE.stages) {
    const checks = stage.gates[0].checks
    const outcome = checkArtifactContent(artifactFor(checks), checks)

    assert.deepEqual(outcome, { ok: true, reasons: [] })
  }
})

test('required sections match case-insensitively and after trimming', () => {
  const content = [
    '# Brief',
    '##   problem   ',
    'p'.repeat(100),
    '## GOALS',
    'g'.repeat(100),
    '## constraints ##',
    'c'.repeat(60),
    '## Success Criteria',
    's'.repeat(60),
    'extra '.repeat(10),
  ].join('\n')

  assert.deepEqual(checkArtifactContent(content, BRIEF_CHECKS), { ok: true, reasons: [] })
})

test('a missing required section names the section and the actual/required counts', () => {
  const content = [
    '# Brief',
    '## Problem',
    'p'.repeat(100),
    '## Constraints',
    'c'.repeat(60),
    '## Success Criteria',
    's'.repeat(60),
    'pad'.repeat(20),
  ].join('\n')

  const outcome = checkArtifactContent(content, BRIEF_CHECKS)

  assert.equal(outcome.ok, false)
  assert.deepEqual(outcome.reasons, [
    'Missing required section "Goals": found 0 non-whitespace characters, requires at least 80.',
  ])
})

test('a short required section names the section and the actual/required counts', () => {
  const content = [
    '# Brief',
    '## Problem',
    'p'.repeat(79),
    '## Goals',
    'g'.repeat(100),
    '## Constraints',
    'c'.repeat(60),
    '## Success Criteria',
    's'.repeat(60),
    'extra'.repeat(30),
  ].join('\n')

  const outcome = checkArtifactContent(content, BRIEF_CHECKS)

  assert.equal(outcome.ok, false)
  assert.deepEqual(outcome.reasons, [
    'Section "Problem" has 79 non-whitespace characters; requires at least 80.',
  ])
})

test('a heading inside a fenced block does not satisfy a required section', () => {
  const content = [
    '# Brief',
    '## Problem',
    'p'.repeat(100),
    '```markdown',
    '## Goals',
    'g'.repeat(100),
    '```',
    '## Constraints',
    'c'.repeat(60),
    '## Success Criteria',
    's'.repeat(60),
  ].join('\n')

  const outcome = checkArtifactContent(content, BRIEF_CHECKS)

  assert.equal(outcome.ok, false)
  assert.equal(outcome.reasons.length, 1)
  assert.match(outcome.reasons[0], /^Missing required section "Goals"/)
})

test('a level-1 heading ends a section body', () => {
  const content = [
    '# Brief',
    '## Problem',
    'p'.repeat(40),
    '# Other',
    'p'.repeat(100),
    '## Goals',
    'g'.repeat(100),
    '## Constraints',
    'c'.repeat(60),
    '## Success Criteria',
    's'.repeat(60),
  ].join('\n')

  const outcome = checkArtifactContent(content, BRIEF_CHECKS)

  assert.equal(outcome.ok, false)
  assert.deepEqual(outcome.reasons, [
    'Section "Problem" has 40 non-whitespace characters; requires at least 80.',
  ])
})

test('total non-whitespace minimum and byte maximum are enforced', () => {
  const shortContent = checkArtifactContent('a b c d', {
    nonEmpty: true,
    maxBytes: 1000,
    minChars: 10,
    requiredSections: [],
  })

  assert.equal(shortContent.ok, false)
  assert.deepEqual(shortContent.reasons, [
    'Artifact has 4 non-whitespace characters; requires at least 10.',
  ])

  const atMax = checkArtifactContent('a'.repeat(10), {
    nonEmpty: true,
    maxBytes: 10,
    minChars: 0,
    requiredSections: [],
  })

  assert.deepEqual(atMax, { ok: true, reasons: [] })

  const overBytes = checkArtifactContent('é'.repeat(6), {
    nonEmpty: true,
    maxBytes: 10,
    minChars: 0,
    requiredSections: [],
  })

  assert.equal(overBytes.ok, false)
  assert.deepEqual(overBytes.reasons, ['Artifact is 12 bytes; the limit is 10 bytes.'])

  const emojiOver = checkArtifactContent('😀'.repeat(3), {
    nonEmpty: true,
    maxBytes: 10,
    minChars: 0,
    requiredSections: [],
  })

  assert.equal(emojiOver.ok, false)
  assert.deepEqual(emojiOver.reasons, ['Artifact is 12 bytes; the limit is 10 bytes.'])
})

test('non-empty rejects empty and whitespace-only artifacts', () => {
  const checks = { nonEmpty: true, maxBytes: 100, minChars: 0, requiredSections: [] }

  for (const content of ['', '   \n\t  ']) {
    assert.deepEqual(checkArtifactContent(content, checks), { ok: false, reasons: ['Artifact is empty.'] })
  }
})

test('buildResultSchema matches the Plan brief contract exactly', () => {
  const schema = buildResultSchema(IDENTITY)

  assert.deepEqual(schema, {
    type: 'object',
    additionalProperties: false,
    required: ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs'],
    properties: {
      runId: { type: 'string', const: 'run-1' },
      stageId: { type: 'string', const: 'brief' },
      attemptId: { type: 'string', const: 'attempt-1' },
      producerStatus: { type: 'string', enum: ['completed', 'needs_input', 'blocked', 'failed'] },
      summary: { type: 'string' },
      outputs: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'content'],
          properties: {
            name: { type: 'string', enum: ['brief.md'] },
            content: { type: 'string' },
          },
        },
      },
      reason: { type: 'string' },
    },
  })
})

test('buildResultSchema uses only the allowed keyword whitelist', () => {
  const schema = buildResultSchema(IDENTITY)
  const keywords = schemaKeywords(schema)
  const allowed = ['additionalProperties', 'const', 'enum', 'items', 'properties', 'required', 'type']

  assert.deepEqual([...keywords].sort(), allowed)

  for (const forbidden of ['minLength', 'maxLength', 'minItems', 'maxItems', 'pattern', 'format']) {
    assert.ok(!keywords.has(forbidden), `schema must not use ${forbidden}`)
    assert.ok(!JSON.stringify(schema).includes(`"${forbidden}"`), `schema must not mention ${forbidden}`)
  }

  assert.deepEqual(
    buildResultSchema({ ...IDENTITY, stage: PLAN_TEMPLATE.stages[2] }).properties.outputs.items.properties.name.enum,
    ['design.md'],
  )
  assert.deepEqual(PRODUCER_STATUSES, ['completed', 'needs_input', 'blocked', 'failed'])
})

test('a plan stage result schema carries the complete nested task graph shape', () => {
  const planStage = LIGHT_TEMPLATE_V4.stages.find(stage => stage.id === 'plan')
  const schema = buildResultSchema({ ...IDENTITY, stage: planStage })

  assert.deepEqual(schema.required, [
    'runId',
    'stageId',
    'attemptId',
    'producerStatus',
    'summary',
    'outputs',
    'plan',
  ])
  assert.deepEqual(schema.properties.plan.required, ['tasks', 'roles'])

  const task = schema.properties.plan.properties.tasks.items
  const profile = schema.properties.plan.properties.roles.items

  assert.deepEqual(task.required, [
    'id',
    'title',
    'description',
    'dependsOn',
    'writeScope',
    'acceptance',
    'checks',
    'role',
  ])
  assert.deepEqual(task.properties.writeScope, { type: 'array', items: { type: 'string' } })
  assert.deepEqual(profile.required, ['id', 'name', 'description', 'preset', 'instructions', 'capability'])
  assert.deepEqual(profile.properties.capability.enum, ['workspace', 'readOnly'])

  const keywords = schemaKeywords(schema)
  const allowed = ['additionalProperties', 'const', 'enum', 'items', 'properties', 'required', 'type']

  for (const keyword of keywords) {
    assert.ok(allowed.includes(keyword), `unexpected schema keyword ${keyword}`)
  }
})

test('a valid completed draft passes and returns the normalized draft', () => {
  const result = validateResultDraft(completedDraft(), IDENTITY)

  assert.deepEqual(result, {
    ok: true,
    reasons: [],
    draft: {
      runId: 'run-1',
      stageId: 'brief',
      attemptId: 'attempt-1',
      producerStatus: 'completed',
      summary: 'Done.',
      outputs: [{ name: 'brief.md', content: 'hello' }],
      reason: null,
    },
  })
})

test('non-completed statuses require a reason and may have empty outputs', () => {
  for (const producerStatus of ['needs_input', 'blocked', 'failed']) {
    const result = validateResultDraft(
      completedDraft({ producerStatus, reason: 'Not enough information.', outputs: [] }),
      IDENTITY,
    )

    assert.equal(result.ok, true)
    assert.equal(result.draft.producerStatus, producerStatus)
    assert.equal(result.draft.reason, 'Not enough information.')
    assert.deepEqual(result.draft.outputs, [])
  }

  const missing = validateResultDraft(completedDraft({ producerStatus: 'needs_input', outputs: [] }), IDENTITY)
  assert.equal(missing.ok, false)
  assert.deepEqual(missing.reasons, ['Result reason is required when producerStatus is "needs_input".'])

  const completedWithReason = validateResultDraft(completedDraft({ reason: 'All done.' }), IDENTITY)
  assert.equal(completedWithReason.ok, true)
  assert.equal(completedWithReason.draft.reason, 'All done.')
})

test('missing and non-object results are rejected', () => {
  assert.deepEqual(validateResultDraft(undefined, IDENTITY), {
    ok: false,
    reasons: ['Missing structured result.'],
    draft: null,
  })

  for (const value of [null, 'text', 5, true, []]) {
    assert.deepEqual(validateResultDraft(value, IDENTITY), {
      ok: false,
      reasons: ['Result must be a JSON object.'],
      draft: null,
    })
  }
})

test('unknown top-level fields are rejected', () => {
  const result = validateResultDraft({ ...completedDraft(), extra: true }, IDENTITY)

  assert.equal(result.ok, false)
  assert.deepEqual(result.reasons, ['Result has unknown field "extra".'])
})

test('every schema-required field is required', () => {
  for (const field of ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs']) {
    const value = completedDraft()
    delete value[field]

    const result = validateResultDraft(value, IDENTITY)

    assert.equal(result.ok, false)
    assert.ok(
      result.reasons.some(reason => reason.includes(`missing required field "${field}"`)),
      `expected missing ${field} reason, got ${JSON.stringify(result.reasons)}`,
    )
  }
})

test('runId, stageId, and attemptId must be strings that match exactly', () => {
  for (const [field, wrong, expected] of [
    ['runId', 'run-2', 'run-1'],
    ['stageId', 'design', 'brief'],
    ['attemptId', 'attempt-2', 'attempt-1'],
  ]) {
    const mismatch = validateResultDraft(completedDraft({ [field]: wrong }), IDENTITY)

    assert.equal(mismatch.ok, false)
    assert.equal(mismatch.reasons.length, 1)
    assert.ok(mismatch.reasons[0].includes(`does not match the expected`))
    assert.ok(mismatch.reasons[0].includes(wrong))
    assert.ok(mismatch.reasons[0].includes(expected))

    const wrongType = validateResultDraft(completedDraft({ [field]: 7 }), IDENTITY)

    assert.equal(wrongType.ok, false)
    assert.ok(wrongType.reasons.some(reason => reason.includes(`field "${field}" must be a string`)))
  }
})

test('producerStatus must be one of the four enum values', () => {
  const unknown = validateResultDraft(completedDraft({ producerStatus: 'done' }), IDENTITY)

  assert.equal(unknown.ok, false)
  assert.equal(unknown.reasons.length, 1)
  assert.match(unknown.reasons[0], /producerStatus "done" must be one of completed, needs_input, blocked, failed/)

  const wrongType = validateResultDraft(completedDraft({ producerStatus: 5 }), IDENTITY)
  assert.equal(wrongType.ok, false)
  assert.ok(wrongType.reasons.some(reason => reason.includes('field "producerStatus" must be a string')))
})

test('summary and reason bounds are enforced in code points', () => {
  assert.equal(MAX_RESULT_SUMMARY_CHARS, 4000)
  assert.equal(MAX_RESULT_REASON_CHARS, 4000)

  const emptySummary = validateResultDraft(completedDraft({ summary: '' }), IDENTITY)
  assert.equal(emptySummary.ok, false)
  assert.ok(emptySummary.reasons.some(reason => reason.includes('summary must be 1..4000 characters; found 0')))

  const longSummary = validateResultDraft(completedDraft({ summary: 'a'.repeat(4001) }), IDENTITY)
  assert.equal(longSummary.ok, false)
  assert.ok(longSummary.reasons.some(reason => reason.includes('found 4001')))

  assert.equal(validateResultDraft(completedDraft({ summary: 'a'.repeat(4000) }), IDENTITY).ok, true)
  assert.equal(validateResultDraft(completedDraft({ summary: '😀'.repeat(4000) }), IDENTITY).ok, true)
  assert.equal(validateResultDraft(completedDraft({ summary: '😀'.repeat(4001) }), IDENTITY).ok, false)

  const nonStringSummary = validateResultDraft(completedDraft({ summary: 5 }), IDENTITY)
  assert.equal(nonStringSummary.ok, false)
  assert.ok(nonStringSummary.reasons.some(reason => reason.includes('field "summary" must be a string')))

  const emptyReason = validateResultDraft(
    completedDraft({ producerStatus: 'blocked', reason: '', outputs: [] }),
    IDENTITY,
  )

  assert.equal(emptyReason.ok, false)
  assert.ok(emptyReason.reasons.some(reason => reason.includes('reason must be 1..4000 characters')))

  const longReason = validateResultDraft(
    completedDraft({ producerStatus: 'blocked', reason: 'r'.repeat(4001), outputs: [] }),
    IDENTITY,
  )

  assert.equal(longReason.ok, false)
  assert.ok(longReason.reasons.some(reason => reason.includes('found 4001')))

  assert.equal(
    validateResultDraft(completedDraft({ producerStatus: 'blocked', reason: 'r'.repeat(4000), outputs: [] }), IDENTITY)
      .ok,
    true,
  )

  const nonStringReason = validateResultDraft(completedDraft({ reason: 5 }), IDENTITY)
  assert.equal(nonStringReason.ok, false)
  assert.deepEqual(nonStringReason.reasons, ['Result field "reason" must be a string.'])
})

test('outputs must be a well-formed array of declared {name, content} entries', () => {
  const nonArray = validateResultDraft(completedDraft({ outputs: 'brief.md' }), IDENTITY)
  assert.equal(nonArray.ok, false)
  assert.deepEqual(nonArray.reasons, ['Result field "outputs" must be an array.'])

  const nonObject = validateResultDraft(completedDraft({ outputs: ['brief.md'] }), IDENTITY)
  assert.equal(nonObject.ok, false)
  assert.deepEqual(nonObject.reasons, ['Result output at index 0 must be an object.'])

  const missingName = validateResultDraft(completedDraft({ outputs: [{ content: 'x' }] }), IDENTITY)
  assert.equal(missingName.ok, false)
  assert.ok(missingName.reasons.some(reason => reason.includes('missing required field "name"')))

  const missingContent = validateResultDraft(completedDraft({ outputs: [{ name: 'brief.md' }] }), IDENTITY)
  assert.equal(missingContent.ok, false)
  assert.ok(missingContent.reasons.some(reason => reason.includes('missing required field "content"')))

  const wrongContent = validateResultDraft(completedDraft({ outputs: [{ name: 'brief.md', content: 5 }] }), IDENTITY)
  assert.equal(wrongContent.ok, false)
  assert.ok(wrongContent.reasons.some(reason => reason.includes('field "content" must be a string')))

  const extraField = validateResultDraft(
    completedDraft({ outputs: [{ name: 'brief.md', content: 'x', extra: true }] }),
    IDENTITY,
  )

  assert.equal(extraField.ok, false)
  assert.deepEqual(extraField.reasons, ['Result output at index 0 has unknown field "extra".'])
})

test('completed results must contain every declared output exactly once', () => {
  const missing = validateResultDraft(completedDraft({ outputs: [] }), IDENTITY)
  assert.equal(missing.ok, false)
  assert.deepEqual(missing.reasons, ['Result is missing required output "brief.md".'])

  const duplicate = validateResultDraft(
    completedDraft({
      outputs: [
        { name: 'brief.md', content: 'a' },
        { name: 'brief.md', content: 'b' },
      ],
    }),
    IDENTITY,
  )

  assert.equal(duplicate.ok, false)
  assert.deepEqual(duplicate.reasons, ['Result output "brief.md" appears more than once.'])

  const unknown = validateResultDraft(
    completedDraft({
      outputs: [
        { name: 'brief.md', content: 'a' },
        { name: 'other.md', content: 'b' },
      ],
    }),
    IDENTITY,
  )

  assert.equal(unknown.ok, false)
  assert.deepEqual(unknown.reasons, ['Result output at index 1 has unknown output name "other.md".'])

  const unknownOnFailure = validateResultDraft(
    completedDraft({ producerStatus: 'failed', reason: 'no', outputs: [{ name: 'other.md', content: 'b' }] }),
    IDENTITY,
  )

  assert.equal(unknownOnFailure.ok, false)
  assert.deepEqual(unknownOnFailure.reasons, ['Result output at index 0 has unknown output name "other.md".'])
})

test('completed output content is limited by its artifact gate maxBytes', () => {
  const atLimit = validateResultDraft(
    completedDraft({ outputs: [{ name: 'brief.md', content: 'a'.repeat(65_536) }] }),
    IDENTITY,
  )

  assert.equal(atLimit.ok, true)

  const over = validateResultDraft(
    completedDraft({ outputs: [{ name: 'brief.md', content: 'a'.repeat(65_537) }] }),
    IDENTITY,
  )

  assert.equal(over.ok, false)
  assert.deepEqual(over.reasons, ['Output "brief.md" is 65537 bytes; the gate limit is 65536 bytes.'])

  const multibyte = validateResultDraft(
    completedDraft({ outputs: [{ name: 'brief.md', content: '😀'.repeat(16_385) }] }),
    IDENTITY,
  )

  assert.equal(multibyte.ok, false)
  assert.deepEqual(multibyte.reasons, ['Output "brief.md" is 65540 bytes; the gate limit is 65536 bytes.'])

  const emptyContent = validateResultDraft(
    completedDraft({ outputs: [{ name: 'brief.md', content: '' }] }),
    IDENTITY,
  )

  assert.equal(emptyContent.ok, true, 'artifact gate checks run after draft shape validation')
})

test('total serialized output content is capped at 262144 bytes', () => {
  assert.equal(MAX_RESULT_CONTENT_BYTES, 262_144)

  const stage = multiOutputStage()
  const identity = { runId: 'run-1', stage, attemptId: 'attempt-1' }
  const names = stage.outputs.map(output => output.name)
  const emptyOutputs = names.map(name => ({ name, content: '' }))
  const overhead = utf8ByteLength(JSON.stringify(emptyOutputs))
  const budget = MAX_RESULT_CONTENT_BYTES - overhead
  const base = Math.floor(budget / names.length)
  const remainder = budget - base * names.length

  const atLimitOutputs = names.map((name, index) => ({
    name,
    content: 'a'.repeat(base + (index === 0 ? remainder : 0)),
  }))

  assert.equal(utf8ByteLength(JSON.stringify(atLimitOutputs)), MAX_RESULT_CONTENT_BYTES)
  assert.equal(validateResultDraft({ ...completedDraft(), outputs: atLimitOutputs }, identity).ok, true)

  const overLimitOutputs = atLimitOutputs.map((output, index) => ({
    name: output.name,
    content: index === 0 ? `${output.content}a` : output.content,
  }))

  const over = validateResultDraft({ ...completedDraft(), outputs: overLimitOutputs }, identity)

  assert.equal(over.ok, false)
  assert.deepEqual(over.reasons, [
    `Result outputs serialize to ${MAX_RESULT_CONTENT_BYTES + 1} bytes; the limit is 262144 bytes.`,
  ])
})

test('artifact identity follows the documented sha256 formula', async () => {
  const input = { stageId: 'brief', name: 'brief.md', contentSha256: 'a'.repeat(64) }
  const payload = artifactIdentityPayload(input)
  const identityHash = createHash('sha256').update(payload).digest('hex')
  const expected = `art-${identityHash.slice(0, 32)}`

  assert.equal(payload, `brief\nbrief.md\n${'a'.repeat(64)}`)
  assert.match(expected, /^art-[0-9a-f]{32}$/)
  assert.equal(artifactIdFromIdentityHash(identityHash), expected)
  assert.equal(await artifactId(input, sha256Hex), expected)
  assert.equal(await artifactId(input, sha256Hex), expected, 'identity is deterministic')

  const variants = [
    { ...input, stageId: 'design' },
    { ...input, name: 'other.md' },
    { ...input, contentSha256: 'b'.repeat(64) },
  ]

  for (const variant of variants) {
    const variantId = await artifactId(variant, sha256Hex)
    assert.notEqual(variantId, expected)
    assert.match(variantId, /^art-[0-9a-f]{32}$/)
  }
})

test('artifacts modules are pure: relative imports only, no React/DOM/DSH/Node', () => {
  const directory = fileURLToPath(new URL('../src/factory/artifacts/', import.meta.url))

  for (const file of ['markdown.ts', 'result-schema.ts', 'index.ts']) {
    const source = readFileSync(join(directory, file), 'utf8')
    const specifiers = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1])

    for (const specifier of specifiers) {
      assert.ok(specifier.startsWith('.'), `${file} imports non-local module ${specifier}`)
    }

    assert.doesNotMatch(source, /@deepseek-ai\//, `${file} must not import DSH`)
    assert.doesNotMatch(source, /['"]react['"]/, `${file} must not import React`)
    assert.doesNotMatch(source, /['"]node:/, `${file} must not import Node modules`)
    assert.doesNotMatch(source, /\brequire\s*\(/, `${file} must not use require`)
  }
})

test('a leading UTF-8 BOM does not hide a first-line Markdown heading', () => {
  const sections = scanMarkdownSections('\uFEFF# Brief\n\nBody text.\n')

  assert.equal(sections.length, 1)
  assert.equal(sections[0].level, 1)
  assert.equal(sections[0].heading, 'Brief')
})

test('reason and serialized-output bounds apply to every producer status', () => {
  const completedLongReason = validateResultDraft(
    completedDraft({ reason: 'r'.repeat(4001) }),
    IDENTITY,
  )

  assert.equal(completedLongReason.ok, false)
  assert.ok(completedLongReason.reasons.some(reason => reason.includes('reason must be 1..4000 characters')))

  const blockedHugeOutputs = validateResultDraft(
    completedDraft({
      producerStatus: 'blocked',
      reason: 'Blocked.',
      outputs: [{ name: 'brief.md', content: 'x'.repeat(MAX_RESULT_CONTENT_BYTES) }],
    }),
    IDENTITY,
  )

  assert.equal(blockedHugeOutputs.ok, false)
  assert.ok(blockedHugeOutputs.reasons.some(reason => reason.includes('serialize to')))
})
