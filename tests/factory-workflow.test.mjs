import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  FULL_TEMPLATE,
  FULL_TEMPLATE_V4,
  IMPLEMENT_DIFF_MAX_BYTES,
  IMPLEMENTER_PRESET_ID,
  LIGHT_TEMPLATE,
  LIGHT_TEMPLATE_V4,
  MAX_COMMAND_OUTPUT_BYTES,
  PLAN_ARTIFACT_MAX_BYTES,
  PLAN_TEMPLATE,
  REVIEWER_PRESET_ID,
  V3_MAX_REPAIR_ROUNDS,
  TemplateValidationError,
  WORKFLOW_CATALOG,
  WORKFLOW_DISPLAY_CATALOG,
  checkStartSupport,
  collectTemplateIssues,
  validateTemplate,
} from '../src/factory/workflow/index.ts'

const PLANNER_INSTRUCTIONS =
  'You are the Software Factory planner. Produce reviewable planning documents from the work item prompt and the accepted inputs. Follow the requested output schema exactly. You have no file or command tools. Never claim that a tool ran or a file was written. If the task cannot be completed from the information given, return producerStatus "needs_input" or "blocked" with a concrete reason instead of inventing artifacts.'

function cloneTemplate() {
  return structuredClone(PLAN_TEMPLATE)
}

/** Mutate a copy of the Plan template and assert the given issue code is reported. */
function expectIssue(mutate, code) {
  const template = cloneTemplate()
  mutate(template)

  const issues = collectTemplateIssues(template)
  const found = issues.map(issue => issue.code)

  assert.ok(found.includes(code), `expected issue ${code}, found ${JSON.stringify(found)}`)

  assert.throws(
    () => validateTemplate(template),
    error => {
      assert.ok(error instanceof TemplateValidationError)
      assert.equal(error.name, 'TemplateValidationError')
      assert.deepEqual(error.issues, issues)
      assert.match(error.message, /^Invalid workflow template: /)

      return true
    },
  )
}

const PLAN_STAGE_TABLE = [
  {
    id: 'brief',
    name: 'Brief',
    inputs: [],
    output: 'brief.md',
    totalMinChars: 300,
    sections: [
      { heading: 'Problem', minChars: 80 },
      { heading: 'Goals', minChars: 80 },
      { heading: 'Constraints', minChars: 40 },
      { heading: 'Success Criteria', minChars: 40 },
    ],
    onPass: 'requirement',
  },
  {
    id: 'requirement',
    name: 'Requirement',
    inputs: ['brief.md'],
    output: 'requirements.md',
    totalMinChars: 400,
    sections: [
      { heading: 'Functional Requirements', minChars: 100 },
      { heading: 'Non-functional Requirements', minChars: 60 },
      { heading: 'Acceptance Criteria', minChars: 80 },
      { heading: 'Open Questions', minChars: 20 },
    ],
    onPass: 'design',
  },
  {
    id: 'design',
    name: 'Design',
    inputs: ['brief.md', 'requirements.md'],
    output: 'design.md',
    totalMinChars: 600,
    sections: [
      { heading: 'Context', minChars: 60 },
      { heading: 'Proposed Design', minChars: 160 },
      { heading: 'Components and Interfaces', minChars: 120 },
      { heading: 'Data and State', minChars: 60 },
      { heading: 'Risks', minChars: 60 },
      { heading: 'Validation Plan', minChars: 80 },
    ],
    onPass: null,
  },
]

test('Plan v2 template has the exact contract shape', () => {
  assert.equal(PLAN_TEMPLATE.id, 'plan')
  assert.equal(PLAN_TEMPLATE.version, 2)
  assert.equal(PLAN_TEMPLATE.name, 'Plan')
  assert.ok(PLAN_TEMPLATE.description.length > 0)
  assert.equal(PLAN_TEMPLATE.executable, true)
  assert.equal(PLAN_TEMPLATE.entryStageId, 'brief')
  assert.deepEqual(PLAN_TEMPLATE.completion, { stageId: 'design', artifact: 'design.md' })
  assert.equal(PLAN_TEMPLATE.roles.length, 1)
  assert.deepEqual(PLAN_TEMPLATE.roles[0], {
    id: 'planner',
    preset: 'software-factory-planner',
    instructions: PLANNER_INSTRUCTIONS,
  })
  assert.deepEqual(
    PLAN_TEMPLATE.stages.map(stage => stage.id),
    ['brief', 'requirement', 'design'],
  )
  assert.equal(PLAN_ARTIFACT_MAX_BYTES, 65_536)
})

test('Plan v2 stages carry the specified sections, gates, retries, limits, and isolation', () => {
  assert.equal(PLAN_TEMPLATE.stages.length, PLAN_STAGE_TABLE.length)

  for (const [index, expected] of PLAN_STAGE_TABLE.entries()) {
    const stage = PLAN_TEMPLATE.stages[index]
    assert.equal(stage.id, expected.id)
    assert.equal(stage.name, expected.name)
    assert.ok(stage.description.length > 0)
    assert.equal(stage.kind, 'agent')
    assert.equal(stage.pattern, 'single')
    assert.equal(stage.role, 'planner')
    assert.deepEqual(stage.inputs, expected.inputs)
    assert.deepEqual(stage.outputs, [{ name: expected.output, format: 'markdown', required: true }])
    assert.equal(stage.onPass, expected.onPass)
    assert.deepEqual(stage.retry, { maxAttempts: 3, backoffMs: [2000, 8000] })
    assert.deepEqual(stage.limits, { maxAttemptMs: 600_000, maxStageMs: 1_800_000 })
    assert.deepEqual(stage.isolation, { mode: 'readOnly' })
    assert.equal(stage.gates.length, 1)
    assert.deepEqual(stage.gates[0], {
      id: `${expected.id}.output`,
      type: 'artifact',
      required: true,
      artifact: expected.output,
      checks: {
        nonEmpty: true,
        maxBytes: 65_536,
        minChars: expected.totalMinChars,
        requiredSections: expected.sections,
      },
    })
  }
})

test('the Plan template is valid and deeply frozen', () => {
  assert.deepEqual(collectTemplateIssues(PLAN_TEMPLATE), [])
  assert.doesNotThrow(() => validateTemplate(PLAN_TEMPLATE))
  assert.ok(Object.isFrozen(PLAN_TEMPLATE))
  assert.ok(Object.isFrozen(PLAN_TEMPLATE.stages))
  assert.ok(Object.isFrozen(PLAN_TEMPLATE.stages[0]))
  assert.ok(Object.isFrozen(PLAN_TEMPLATE.stages[0].gates[0].checks.requiredSections[0]))
  assert.throws(() => {
    PLAN_TEMPLATE.stages[0].name = 'Changed'
  }, TypeError)
})

test('a valid template with a bounded command gate passes validation', () => {
  const template = cloneTemplate()
  template.stages[0].gates.push({
    id: 'brief.check',
    type: 'command',
    required: true,
    argv: ['node', '--version'],
    timeoutMs: 1000,
    maxOutputBytes: MAX_COMMAND_OUTPUT_BYTES,
  })
  assert.deepEqual(collectTemplateIssues(template), [])
  assert.doesNotThrow(() => validateTemplate(template))
})

test('retry boundary values 1 and 5 are accepted', () => {
  const template = cloneTemplate()
  template.stages[0].retry = { maxAttempts: 1, backoffMs: [] }
  template.stages[1].retry = { maxAttempts: 5, backoffMs: [1, 2, 3, 4] }
  assert.deepEqual(collectTemplateIssues(template), [])
})

test('equal stage and attempt limits are accepted', () => {
  const template = cloneTemplate()
  template.stages[0].limits.maxStageMs = template.stages[0].limits.maxAttemptMs
  assert.deepEqual(collectTemplateIssues(template), [])
})

test('rejects duplicate ids', () => {
  expectIssue(template => {
    template.stages[1].id = 'brief'
  }, 'duplicate-stage-id')

  expectIssue(template => {
    template.roles.push({ ...template.roles[0] })
  }, 'duplicate-role-id')

  expectIssue(template => {
    template.stages[2].outputs.push({ ...template.stages[2].outputs[0] })
  }, 'duplicate-output')

  expectIssue(template => {
    template.stages[2].outputs.push({ name: 'brief.md', format: 'markdown', required: true })
  }, 'duplicate-output')

  expectIssue(template => {
    template.stages[1].gates[0].id = 'brief.output'
  }, 'duplicate-gate-id')
})

test('rejects unknown roles and unsupported stage shapes', () => {
  expectIssue(template => {
    template.stages[1].role = 'reviewer'
  }, 'unknown-role')

  expectIssue(template => {
    template.stages[0].kind = 'command'
  }, 'unsupported-kind')

  expectIssue(template => {
    template.stages[0].pattern = 'fanout'
  }, 'unsupported-pattern')

  expectIssue(template => {
    template.stages[0].isolation.mode = 'readWrite'
  }, 'unsupported-isolation')
})

test('rejects non-linear and unknown onPass', () => {
  expectIssue(template => {
    template.stages[0].onPass = 'design'
  }, 'non-linear-onpass')

  expectIssue(template => {
    template.stages[1].onPass = 'brief'
  }, 'non-linear-onpass')

  expectIssue(template => {
    template.stages[1].onPass = null
  }, 'non-linear-onpass')

  expectIssue(template => {
    template.stages[2].onPass = 'brief'
  }, 'non-linear-onpass')

  expectIssue(template => {
    template.stages[1].onPass = 'review'
  }, 'unknown-onpass')
})

test('rejects a stage input not produced by an earlier stage', () => {
  expectIssue(template => {
    template.stages[1].inputs.push('design.md')
  }, 'input-not-produced')

  expectIssue(template => {
    template.stages[0].inputs = ['brief.md']
  }, 'input-not-produced')

  expectIssue(template => {
    template.stages[1].inputs = ['requirements.md']
  }, 'input-not-produced')
})

test('rejects a required output without exactly one required artifact gate', () => {
  expectIssue(template => {
    template.stages[2].gates = []
  }, 'output-without-gate')

  expectIssue(template => {
    template.stages[2].gates[0].artifact = 'other.md'
  }, 'output-without-gate')

  expectIssue(template => {
    template.stages[2].gates[0].required = false
  }, 'output-without-gate')
})

test('rejects duplicate artifact-gate targets', () => {
  expectIssue(template => {
    const duplicate = structuredClone(template.stages[2].gates[0])
    duplicate.id = 'design.extra'
    template.stages[2].gates.push(duplicate)
  }, 'duplicate-artifact-gate')
})

test('rejects a stage with no required gate', () => {
  expectIssue(template => {
    template.stages[1].gates = []
  }, 'no-required-gate')

  expectIssue(template => {
    template.stages[1].gates[0].required = false
  }, 'no-required-gate')
})

test('rejects invalid command gates', () => {
  const withCommandGate = mutate => template => {
    const gate = {
      id: 'brief.check',
      type: 'command',
      required: true,
      argv: ['node', '--version'],
      timeoutMs: 1000,
      maxOutputBytes: 1024,
    }

    template.stages[0].gates.push(gate)
    mutate(template, gate)
  }

  expectIssue(
    withCommandGate((_template, gate) => {
      gate.argv = []
    }),
    'empty-argv',
  )

  expectIssue(
    withCommandGate((_template, gate) => {
      gate.timeoutMs = 0
    }),
    'invalid-command-timeout',
  )

  expectIssue(
    withCommandGate((_template, gate) => {
      gate.timeoutMs = -5
    }),
    'invalid-command-timeout',
  )

  expectIssue(
    withCommandGate((_template, gate) => {
      gate.maxOutputBytes = MAX_COMMAND_OUTPUT_BYTES + 1
    }),
    'command-output-limit',
  )

  expectIssue(
    withCommandGate((_template, gate) => {
      gate.maxOutputBytes = 0
    }),
    'invalid-command-output-limit',
  )
})

test('rejects invalid retry configuration', () => {
  for (const maxAttempts of [0, 6, 2.5]) {
    expectIssue(template => {
      template.stages[0].retry.maxAttempts = maxAttempts
    }, 'attempts-range')
  }

  expectIssue(template => {
    template.stages[0].retry.backoffMs = [2000]
  }, 'backoff-length')

  expectIssue(template => {
    template.stages[0].retry.backoffMs = [2000, 8000, 1000]
  }, 'backoff-length')

  expectIssue(template => {
    template.stages[0].retry.backoffMs = [2000, -1]
  }, 'invalid-backoff')
})

test('rejects invalid limits', () => {
  expectIssue(template => {
    template.stages[0].limits.maxAttemptMs = 0
  }, 'non-positive-limit')

  expectIssue(template => {
    template.stages[0].limits.maxStageMs = -1
  }, 'non-positive-limit')

  expectIssue(template => {
    template.stages[0].limits.maxStageMs = 599_999
  }, 'stage-limit-below-attempt')
})

test('rejects an invalid completion', () => {
  expectIssue(template => {
    template.completion.artifact = 'brief.md'
  }, 'completion-artifact')

  expectIssue(template => {
    template.completion.stageId = 'review'
  }, 'completion-artifact')

  expectIssue(template => {
    template.completion = { stageId: 'requirement', artifact: 'requirements.md' }
  }, 'completion-stage')
})

test('rejects an entry stage that is not the first stage', () => {
  expectIssue(template => {
    template.entryStageId = 'requirement'
  }, 'entry-stage')

  expectIssue(template => {
    template.stages = []
  }, 'entry-stage')
})

test('validation collects every issue in one error', () => {
  const template = cloneTemplate()
  template.entryStageId = 'requirement'
  template.stages[0].kind = 'command'
  template.stages[0].retry.maxAttempts = 2

  const issues = collectTemplateIssues(template)
  const codes = issues.map(issue => issue.code)
  assert.ok(codes.includes('entry-stage'))
  assert.ok(codes.includes('unsupported-kind'))
  assert.ok(codes.includes('backoff-length'))
  assert.ok(issues.every(issue => issue.path.length > 0 && issue.message.length > 0))

  assert.throws(
    () => validateTemplate(template),
    error => {
      assert.ok(error instanceof TemplateValidationError)
      assert.equal(error.issues.length, issues.length)

      return true
    },
  )
})

test('Light v3 is the startable Brief → Implement → Test → Deliver flow', () => {
  assert.equal(LIGHT_TEMPLATE.id, 'light')
  assert.equal(LIGHT_TEMPLATE.version, 3)
  assert.equal(LIGHT_TEMPLATE.executable, true)
  assert.equal(LIGHT_TEMPLATE.entryStageId, 'brief')
  assert.deepEqual(LIGHT_TEMPLATE.completion, { stageId: 'deliver', artifact: 'delivery.md' })
  assert.deepEqual(
    LIGHT_TEMPLATE.stages.map(stage => [stage.id, stage.kind, stage.producer]),
    [
      ['brief', 'agent', 'agent'],
      ['implement', 'agent', 'agent'],
      ['test', 'checks', 'engine'],
      ['deliver', 'report', 'engine'],
    ],
  )

  const brief = LIGHT_TEMPLATE.stages[0]
  assert.equal(brief.role, 'planner')
  assert.equal(brief.isolation.mode, 'readOnly')
  assert.deepEqual(brief.outputs.map(output => output.name), ['brief.md'])
  assert.equal(brief.onPass, 'implement')

  const implement = LIGHT_TEMPLATE.stages[1]
  assert.equal(implement.role, 'implementer')
  assert.equal(implement.isolation.mode, 'workspace')
  assert.deepEqual(implement.inputs, ['brief.md'])
  assert.deepEqual(implement.captures, [
    {
      name: 'implement.diff',
      kind: 'git-diff',
      format: 'text',
      maxBytes: IMPLEMENT_DIFF_MAX_BYTES,
    },
  ])
  assert.deepEqual(implement.outputs.map(output => output.name), ['implementation.md'])
  assert.equal(implement.repair, null)

  const test = LIGHT_TEMPLATE.stages[2]
  assert.equal(test.role, null)
  assert.deepEqual(test.inputs, ['implement.diff'])
  assert.deepEqual(test.repair, { targetStageId: 'implement', maxRounds: V3_MAX_REPAIR_ROUNDS })
  assert.deepEqual(test.outputs.map(output => output.name), ['test-report.md'])

  const deliver = LIGHT_TEMPLATE.stages[3]
  assert.equal(deliver.role, null)
  assert.equal(deliver.repair, null)
  assert.deepEqual(deliver.inputs, ['implementation.md', 'implement.diff', 'test-report.md'])
  assert.equal(deliver.onPass, null)

  assert.deepEqual(
    LIGHT_TEMPLATE.roles.map(role => [role.id, role.preset]),
    [
      ['planner', 'software-factory-planner'],
      ['implementer', IMPLEMENTER_PRESET_ID],
    ],
  )
  assert.deepEqual(collectTemplateIssues(LIGHT_TEMPLATE), [])
  assert.doesNotThrow(() => validateTemplate(LIGHT_TEMPLATE))
  assert.ok(Object.isFrozen(LIGHT_TEMPLATE.stages[1].captures[0]))
})

test('Full v3 adds planning documents and a read-only independent review before delivery', () => {
  assert.equal(FULL_TEMPLATE.id, 'full')
  assert.equal(FULL_TEMPLATE.version, 3)
  assert.equal(FULL_TEMPLATE.executable, true)
  assert.equal(FULL_TEMPLATE.entryStageId, 'brief')
  assert.deepEqual(
    FULL_TEMPLATE.stages.map(stage => [stage.id, stage.kind, stage.producer]),
    [
      ['brief', 'agent', 'agent'],
      ['requirement', 'agent', 'agent'],
      ['design', 'agent', 'agent'],
      ['implement', 'agent', 'agent'],
      ['test', 'checks', 'engine'],
      ['review', 'agent', 'agent'],
      ['deliver', 'report', 'engine'],
    ],
  )

  const implement = FULL_TEMPLATE.stages[3]
  const test = FULL_TEMPLATE.stages[4]
  const review = FULL_TEMPLATE.stages[5]

  assert.deepEqual(implement.inputs, ['brief.md', 'requirements.md', 'design.md'])
  assert.equal(test.onPass, 'review')
  assert.equal(review.role, 'reviewer')
  assert.equal(review.isolation.mode, 'readOnly')
  assert.deepEqual(review.review, { decisions: ['pass', 'needs_revision'] })
  assert.deepEqual(review.repair, { targetStageId: 'implement', maxRounds: V3_MAX_REPAIR_ROUNDS })
  assert.deepEqual(review.inputs, [
    'brief.md',
    'requirements.md',
    'design.md',
    'implementation.md',
    'implement.diff',
    'test-report.md',
  ])
  assert.equal(review.onPass, 'deliver')
  assert.deepEqual(FULL_TEMPLATE.stages[6].inputs, [
    'implementation.md',
    'implement.diff',
    'test-report.md',
    'review.md',
  ])
  assert.deepEqual(
    FULL_TEMPLATE.roles.map(role => [role.id, role.preset]),
    [
      ['planner', 'software-factory-planner'],
      ['implementer', IMPLEMENTER_PRESET_ID],
      ['reviewer', REVIEWER_PRESET_ID],
    ],
  )
  assert.deepEqual(collectTemplateIssues(FULL_TEMPLATE), [])
  assert.doesNotThrow(() => validateTemplate(FULL_TEMPLATE))
})

test('the catalog exposes only Light and Full v4 as startable and keeps legacy templates for display', () => {
  assert.ok(Object.isFrozen(WORKFLOW_CATALOG))
  assert.equal(WORKFLOW_CATALOG.length, 2)
  assert.deepEqual(
    WORKFLOW_CATALOG.map(entry => entry.id),
    ['light', 'full'],
  )
  assert.equal(WORKFLOW_CATALOG[0], LIGHT_TEMPLATE_V4)
  assert.equal(WORKFLOW_CATALOG[1], FULL_TEMPLATE_V4)
  assert.equal(WORKFLOW_CATALOG.every(entry => entry.version === 4), true)
  assert.equal(WORKFLOW_DISPLAY_CATALOG.length, 5)

  const plan = WORKFLOW_DISPLAY_CATALOG.find(entry => entry.id === 'plan')
  assert.equal(plan.executable, false)
  assert.equal(plan.reasonCode, 'legacy-runs-only')
  assert.equal('stages' in plan, false)
  assert.equal('roles' in plan, false)

  for (const id of ['light', 'full']) {
    const legacy = WORKFLOW_DISPLAY_CATALOG.find(entry => entry.id === id && entry.version === 3)
    assert.equal(legacy.executable, false)
    assert.equal(legacy.reasonCode, 'legacy-runs-only')
    assert.equal('stages' in legacy, false)
  }
})

test('checkStartSupport covers every template, approval, and session combination', () => {
  const templates = ['light', 'full', 'plan']
  const approvals = ['auto', 'human', 'manual']
  const sessions = ['new', 'existing']
  let combinations = 0

  for (const templateId of templates) {
    for (const approvalMode of approvals) {
      for (const sessionMode of sessions) {
        combinations += 1

        const result = checkStartSupport({ templateId, approvalMode, sessionMode })

        const expectedCode =
          templateId === 'plan'
            ? 'unsupported-template'
            : approvalMode !== 'auto' && approvalMode !== 'human'
              ? 'unsupported-approval'
              : sessionMode !== 'new'
                ? 'unsupported-session'
                : null

        if (expectedCode === null) {
          assert.deepEqual(result, { ok: true })
          continue
        }

        assert.equal(result.ok, false)
        assert.equal(result.code, expectedCode)
        assert.ok(result.message.length > 0)
      }
    }
  }

  assert.equal(combinations, 18)
})

test('checkStartSupport rejects unknown template, approval, and session values', () => {
  const unknownTemplate = checkStartSupport({ templateId: 'nope', approvalMode: 'auto', sessionMode: 'new' })
  assert.equal(unknownTemplate.ok, false)
  assert.equal(unknownTemplate.code, 'unsupported-template')

  const legacyPlan = checkStartSupport({ templateId: 'plan', approvalMode: 'auto', sessionMode: 'new' })
  assert.equal(legacyPlan.ok, false)
  assert.equal(legacyPlan.code, 'unsupported-template')
  assert.match(legacyPlan.message, /no longer startable/i)

  const unknownApproval = checkStartSupport({ templateId: 'light', approvalMode: 'manual', sessionMode: 'new' })
  assert.equal(unknownApproval.ok, false)
  assert.equal(unknownApproval.code, 'unsupported-approval')

  const unknownSession = checkStartSupport({ templateId: 'light', approvalMode: 'auto', sessionMode: 'reuse' })
  assert.equal(unknownSession.ok, false)
  assert.equal(unknownSession.code, 'unsupported-session')

  for (const result of [unknownTemplate, legacyPlan, unknownApproval, unknownSession]) {
    assert.ok(result.message.length > 0)
  }
})

test('Light v4 and Full v4 add the Plan stage and graph-backed Implement stage', () => {
  assert.equal(LIGHT_TEMPLATE_V4.id, 'light')
  assert.equal(LIGHT_TEMPLATE_V4.version, 4)
  assert.equal(FULL_TEMPLATE_V4.id, 'full')
  assert.equal(FULL_TEMPLATE_V4.version, 4)

  assert.deepEqual(
    LIGHT_TEMPLATE_V4.stages.map(stage => stage.id),
    ['brief', 'plan', 'implement', 'test', 'deliver'],
  )
  assert.deepEqual(
    FULL_TEMPLATE_V4.stages.map(stage => stage.id),
    ['brief', 'requirement', 'design', 'plan', 'implement', 'test', 'review', 'deliver'],
  )

  assert.deepEqual(LIGHT_TEMPLATE_V4.roles.map(role => role.id), ['planner', 'implementer'])
  assert.deepEqual(FULL_TEMPLATE_V4.roles.map(role => role.id), ['planner', 'implementer', 'reviewer'])

  for (const template of [LIGHT_TEMPLATE_V4, FULL_TEMPLATE_V4]) {
    const plan = template.stages.find(stage => stage.id === 'plan')
    const implement = template.stages.find(stage => stage.id === 'implement')

    assert.equal(plan.kind, 'agent')
    assert.equal(plan.role, 'planner')
    assert.deepEqual(plan.outputs, [{ name: 'plan.md', format: 'markdown', required: true }])
    assert.deepEqual(plan.plan, { producesGraph: true })
    assert.equal(plan.graph, null)
    assert.equal(plan.onPass, 'implement')

    assert.equal(implement.kind, 'agent')
    assert.equal(implement.role, 'implementer')
    assert.equal(implement.producer, 'agent')
    assert.equal(implement.plan, null)
    assert.deepEqual(implement.graph, {
      maxConcurrency: 2,
      maxAttempts: 3,
      maxAttemptMs: 900_000,
      protectedPaths: [
        '.factory/config.json',
        '.factory/project.json',
        '.github/workflows',
        '.gitlab-ci.yml',
        '.circleci',
      ],
    })
    assert.deepEqual(
      implement.outputs.map(output => output.name),
      ['implementation.md'],
    )
    assert.deepEqual(implement.captures.map(capture => capture.name), ['implement.diff'])

    assert.deepEqual(collectTemplateIssues(template), [])
    assert.doesNotThrow(() => validateTemplate(template))
    assert.ok(Object.isFrozen(template.stages))
    assert.ok(Object.isFrozen(implement.graph.protectedPaths))
  }

  assert.deepEqual(
    LIGHT_TEMPLATE_V4.stages.find(stage => stage.id === 'implement').inputs,
    ['brief.md', 'plan.md'],
  )
  assert.deepEqual(
    FULL_TEMPLATE_V4.stages.find(stage => stage.id === 'implement').inputs,
    ['brief.md', 'requirements.md', 'design.md', 'plan.md'],
  )

  const review = FULL_TEMPLATE_V4.stages.find(stage => stage.id === 'review')
  assert.equal(review.role, 'reviewer')
  assert.equal(FULL_TEMPLATE_V4.stages.some(stage => stage.id === 'review'), true)
  assert.equal(
    ['brief', 'requirement', 'design', 'plan', 'implement', 'test', 'deliver'].some(
      id => FULL_TEMPLATE_V4.stages.find(stage => stage.id === id).role === 'reviewer',
    ),
    false,
    'reviewer belongs only to the Review stage',
  )
})

test('v4 validation keeps graph and plan contracts on v4 agent stages', () => {
  const graphStage = structuredClone(LIGHT_TEMPLATE_V4)
  graphStage.stages[2].kind = 'graph'

  assert.ok(collectTemplateIssues(graphStage).some(issue => issue.code === 'unsupported-kind'))

  const graphOnChecks = structuredClone(LIGHT_TEMPLATE_V4)
  graphOnChecks.stages[3].graph = graphOnChecks.stages[2].graph

  assert.ok(collectTemplateIssues(graphOnChecks).some(issue => issue.code === 'invalid-graph-contract'))

  const planOnChecks = structuredClone(LIGHT_TEMPLATE_V4)
  planOnChecks.stages[3].plan = { producesGraph: true }

  assert.ok(collectTemplateIssues(planOnChecks).some(issue => issue.code === 'invalid-plan-contract'))

  const legacyGraph = structuredClone(LIGHT_TEMPLATE)
  legacyGraph.stages[1].graph = structuredClone(LIGHT_TEMPLATE_V4.stages[2].graph)

  assert.ok(collectTemplateIssues(legacyGraph).some(issue => issue.code === 'invalid-graph-contract'))

  const legacyPlan = structuredClone(LIGHT_TEMPLATE)
  legacyPlan.stages[1].plan = { producesGraph: true }

  assert.ok(collectTemplateIssues(legacyPlan).some(issue => issue.code === 'invalid-plan-contract'))
})

test('workflow modules are pure: only relative type-only or local imports', () => {
  const directory = fileURLToPath(new URL('../src/factory/workflow/', import.meta.url))

  for (const file of ['contracts.ts', 'templates.ts', 'catalog.ts', 'validate.ts', 'index.ts']) {
    const source = readFileSync(join(directory, file), 'utf8')
    const specifiers = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1])

    for (const specifier of specifiers) {
      assert.ok(specifier.startsWith('./'), `${file} imports non-local module ${specifier}`)
    }

    assert.doesNotMatch(source, /@deepseek-ai\//, `${file} must not import DSH`)
    assert.doesNotMatch(source, /['"]react['"]/, `${file} must not import React`)
    assert.doesNotMatch(source, /['"]node:/, `${file} must not import Node modules`)
    assert.doesNotMatch(source, /\brequire\s*\(/, `${file} must not use require`)
  }
})

test('v3 validation reports missing captures as an input issue instead of a TypeError', () => {
  const template = structuredClone(LIGHT_TEMPLATE)

  delete template.stages.find(stage => stage.id === 'implement').captures

  const issues = collectTemplateIssues(template)

  assert.ok(issues.some(issue => issue.code === 'input-not-produced'))
  assert.throws(() => validateTemplate(template), TemplateValidationError)
})

test('a gate that targets an artifact the stage never outputs is rejected', () => {
  const template = structuredClone(LIGHT_TEMPLATE_V4)
  const implement = template.stages[2]

  implement.gates.push({
    id: 'ghost-gate',
    type: 'artifact',
    required: false,
    artifact: 'ghost.md',
    checks: structuredClone(implement.gates[0].checks),
  })

  assert.ok(collectTemplateIssues(template).some(issue => issue.code === 'gate-not-produced'))
})
