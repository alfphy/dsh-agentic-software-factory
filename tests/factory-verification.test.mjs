import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createProjectConfigAdapter } from '../src/host/project-config.ts'
import {
  DEFAULT_VERIFY_MAX_OUTPUT_BYTES,
  DEFAULT_VERIFY_TIMEOUT_MS,
  LIGHT_TEMPLATE,
  MAX_COMMAND_OUTPUT_BYTES,
  MAX_VERIFY_COMMANDS,
  resolveRunStages,
  verificationCommandGates,
} from '../src/factory/workflow/index.ts'
import { parseVerificationConfigText } from '../src/factory/verification/index.ts'

const VALID = {
  schemaVersion: 1,
  verify: [{ id: 'tests', argv: ['npm', 'test'] }],
}

test('a minimal verification config resolves to one bounded command', () => {
  const parsed = parseVerificationConfigText(JSON.stringify(VALID))

  assert.deepEqual(parsed, {
    ok: true,
    commands: [
      {
        id: 'tests',
        argv: ['npm', 'test'],
        timeoutMs: DEFAULT_VERIFY_TIMEOUT_MS,
        maxOutputBytes: DEFAULT_VERIFY_MAX_OUTPUT_BYTES,
      },
    ],
  })
})

test('explicit command limits are preserved and command gates are derived', () => {
  const parsed = parseVerificationConfigText(
    JSON.stringify({
      schemaVersion: 1,
      verify: [
        { id: 'unit', argv: ['npm', 'test'], timeoutMs: 120000, maxOutputBytes: 4096 },
        { id: 'lint', argv: ['npm', 'run', 'lint'], timeoutMs: 30000, maxOutputBytes: 2048 },
      ],
    }),
  )

  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.commands, [
    { id: 'unit', argv: ['npm', 'test'], timeoutMs: 120000, maxOutputBytes: 4096 },
    { id: 'lint', argv: ['npm', 'run', 'lint'], timeoutMs: 30000, maxOutputBytes: 2048 },
  ])
  assert.deepEqual(verificationCommandGates(parsed.commands), [
    {
      id: 'verify.unit',
      type: 'command',
      required: true,
      argv: ['npm', 'test'],
      timeoutMs: 120000,
      maxOutputBytes: 4096,
    },
    {
      id: 'verify.lint',
      type: 'command',
      required: true,
      argv: ['npm', 'run', 'lint'],
      timeoutMs: 30000,
      maxOutputBytes: 2048,
    },
  ])
})

test('a malformed or empty verification config is refused with reasons', () => {
  const cases = [
    ['not json', /not valid JSON/],
    [JSON.stringify(null), /schemaVersion|JSON object|expected object/],
    [JSON.stringify({ schemaVersion: 2, verify: [] }), /schemaVersion/],
    [JSON.stringify({ schemaVersion: 1 }), /verify/],
    [JSON.stringify({ schemaVersion: 1, verify: [] }), /at least one|Too small/],
    [
      JSON.stringify({ schemaVersion: 1, verify: [{ id: 'tests', argv: ['npm'] }], extra: true }),
      /extra|Unrecognized/i,
    ],
    [
      JSON.stringify({ schemaVersion: 1, verify: [{ id: 'tests', argv: [] }] }),
      /argv/,
    ],
    [
      JSON.stringify({ schemaVersion: 1, verify: [{ id: 'bad id', argv: ['npm'] }] }),
      /id/,
    ],
  ]

  for (const [text, pattern] of cases) {
    const parsed = parseVerificationConfigText(text)

    assert.equal(parsed.ok, false, text)

    if (!parsed.ok) {
      assert.match(parsed.reasons.join(' | '), pattern)
      assert.ok(parsed.reasons.length > 0)
    }
  }
})

test('duplicate ids, too many commands, and out-of-bound limits are refused', () => {
  for (const config of [
    {
      schemaVersion: 1,
      verify: [
        { id: 'same', argv: ['a'] },
        { id: 'same', argv: ['b'] },
      ],
    },
    {
      schemaVersion: 1,
      verify: Array.from({ length: MAX_VERIFY_COMMANDS + 1 }, (_value, index) => ({
        id: `c${index}`,
        argv: ['x'],
      })),
    },
    {
      schemaVersion: 1,
      verify: [{ id: 'tests', argv: ['x'], maxOutputBytes: MAX_COMMAND_OUTPUT_BYTES + 1 }],
    },
    {
      schemaVersion: 1,
      verify: [{ id: 'tests', argv: ['x'], timeoutMs: 0 }],
    },
  ]) {
    const parsed = parseVerificationConfigText(JSON.stringify(config))

    assert.equal(parsed.ok, false)
  }
})

test('resolveRunStages injects command gates only into the checks stage', () => {
  const commands = [{ id: 'tests', argv: ['npm', 'test'], timeoutMs: 1000, maxOutputBytes: 1024 }]
  const stages = resolveRunStages(LIGHT_TEMPLATE.stages, commands)

  assert.equal(stages.length, 4)
  assert.deepEqual(
    stages[0].gates.map(gate => gate.id),
    ['brief.output'],
  )
  assert.deepEqual(
    stages[1].gates.map(gate => gate.id),
    ['implement.output'],
  )
  assert.deepEqual(
    stages[2].gates.map(gate => gate.id),
    ['test.output', 'verify.tests'],
  )
  assert.deepEqual(
    stages[3].gates.map(gate => gate.id),
    ['deliver.output'],
  )

  // The shared template is never mutated by the per-run snapshot.
  assert.deepEqual(
    LIGHT_TEMPLATE.stages[2].gates.map(gate => gate.id),
    ['test.output'],
  )
})

test('the host config adapter resolves, reports missing, and reports invalid configs', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'factory-config-test-'))

  t.after(() => rm(workspace, { recursive: true, force: true }))

  const adapter = createProjectConfigAdapter()

  assert.deepEqual(await adapter.readVerificationConfig(workspace), { kind: 'missing' })

  await mkdir(join(workspace, '.factory'), { recursive: true })
  await writeFile(join(workspace, '.factory', 'config.json'), JSON.stringify(VALID))

  const valid = await adapter.readVerificationConfig(workspace)

  assert.equal(valid.kind, 'ok')
  assert.deepEqual(
    valid.commands.map(command => [command.id, command.argv]),
    [['tests', ['npm', 'test']]],
  )

  await writeFile(join(workspace, '.factory', 'config.json'), '{not json')

  const invalid = await adapter.readVerificationConfig(workspace)

  assert.equal(invalid.kind, 'invalid')
  assert.match(invalid.message, /not valid JSON/)

  await writeFile(join(workspace, '.factory', 'config.json'), JSON.stringify({ schemaVersion: 1, verify: [] }))

  const empty = await adapter.readVerificationConfig(workspace)

  assert.equal(empty.kind, 'invalid')
  assert.match(empty.message, /at least one|Too small/)
})

test('a UTF-8 BOM and a timeout above the timer bound are handled explicitly', () => {
  const withBom = `\uFEFF${JSON.stringify(VALID)}`

  assert.equal(parseVerificationConfigText(withBom).ok, true)

  const huge = { schemaVersion: 1, verify: [{ id: 'tests', argv: ['npm', 'test'], timeoutMs: 3_000_000_000 }] }
  const parsed = parseVerificationConfigText(JSON.stringify(huge))

  assert.equal(parsed.ok, false)
})

test('skipHooks is an explicit opt-in and defaults to running hooks', () => {
  assert.equal(parseVerificationConfigText(JSON.stringify(VALID)).skipHooks, undefined)

  const skipped = parseVerificationConfigText(JSON.stringify({ ...VALID, skipHooks: true }))

  assert.equal(skipped.ok, true)
  assert.equal(skipped.skipHooks, true)

  const invalid = parseVerificationConfigText(JSON.stringify({ ...VALID, skipHooks: 'yes' }))

  assert.equal(invalid.ok, false)
})
