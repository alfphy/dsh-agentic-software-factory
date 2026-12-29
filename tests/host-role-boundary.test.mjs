import test from 'node:test'
import assert from 'node:assert/strict'
import {
  IMPLEMENTER_PRESET_ID,
  REVIEWER_PRESET_ID,
} from '../src/factory/workflow/index.ts'
import {
  IMPLEMENTER_TOOL_ALLOW,
  REVIEWER_TOOL_ALLOW,
  ROLE_BOUNDARY_PLUGIN,
  TOOL_BASH_PLUGIN,
  TOOL_FS_PLUGIN,
  TOOL_FS_SEARCH_PLUGIN,
} from '../src/host/plugin.ts'
import {
  apply as applyRoleBoundary,
  inject as roleBoundaryInject,
  name as roleBoundaryName,
} from '../src/host/role-boundary.ts'

function makeHarness(options = {}) {
  const restrictCalls = []
  const listeners = []
  const visible = new Set(options.visible ?? ['read', 'write', 'bash'])
  let composed = options.composed ?? 'preset-a'

  const ctx = {
    agentPresets: {
      composedPreset: () => composed,
    },
    tools: {
      get(name) {
        return visible.has(name) ? { name } : undefined
      },
      restrict() {
        throw new Error('the restriction must be applied at agent scope')
      },
    },
    on(name, listener) {
      listeners.push({ name, listener })

      return () => {}
    },
  }

  const emit = (name, payload) => {
    for (const listener of listeners) {
      if (listener.name === name) listener.listener(payload)
    }
  }

  return {
    ctx,
    restrictCalls,
    emit,
    setComposed: next => {
      composed = next
    },
    agent: {
      ctx: {
        tools: {
          restrict(filter) {
            if (options.restrictError !== undefined) throw options.restrictError

            restrictCalls.push(filter)

            return () => {}
          },
        },
      },
    },
  }
}

test('role-boundary exports a preset-scoped Cordis plugin', () => {
  assert.ok(roleBoundaryName.length > 0)
  assert.equal(roleBoundaryName, 'dsh-agentic-software-factory-role-boundary')
  assert.deepEqual(roleBoundaryInject, ['tools', 'agentPresets'])
  assert.equal(applyRoleBoundary instanceof Function, true)
})

test('role-boundary applies an agent-scope allow-list of the present tools', () => {
  const harness = makeHarness({ composed: 'preset-a', visible: ['read', 'write', 'bash', 'web_fetch'] })

  applyRoleBoundary(harness.ctx, {
    presetId: 'preset-a',
    allow: ['read', 'write', 'missing_tool'],
  })
  harness.emit('agent/created', { agent: harness.agent })

  assert.deepEqual(harness.restrictCalls, [{ allow: ['read', 'write'] }])
})

test('role-boundary ignores agents composed under other presets', () => {
  const harness = makeHarness({ composed: 'preset-b', visible: ['read', 'write'] })

  applyRoleBoundary(harness.ctx, { presetId: 'preset-a', allow: ['read'] })
  harness.emit('agent/created', { agent: harness.agent })

  assert.deepEqual(harness.restrictCalls, [])
})

test('role-boundary propagates a restrict failure instead of running unrestricted', () => {
  const harness = makeHarness({ composed: 'preset-a', restrictError: new Error('restrict refused') })

  applyRoleBoundary(harness.ctx, { presetId: 'preset-a', allow: ['read'] })

  assert.throws(() => harness.emit('agent/created', { agent: harness.agent }), /restrict refused/)
})

test('the preset tool allow-lists and mounted packages match the Phase 0 design', () => {
  assert.ok(IMPLEMENTER_TOOL_ALLOW.includes('bash'))
  assert.ok(IMPLEMENTER_TOOL_ALLOW.includes('write'))
  assert.ok(IMPLEMENTER_TOOL_ALLOW.includes('edit'))
  assert.ok(IMPLEMENTER_TOOL_ALLOW.includes('apply_patch'))
  assert.ok(!IMPLEMENTER_TOOL_ALLOW.includes('subagent'))
  assert.ok(!IMPLEMENTER_TOOL_ALLOW.includes('web_fetch'))

  assert.deepEqual([...REVIEWER_TOOL_ALLOW].sort(), ['glob', 'grep', 'read', 'read_image'])
  assert.ok(!REVIEWER_TOOL_ALLOW.includes('bash'))
  assert.ok(!REVIEWER_TOOL_ALLOW.includes('write'))
  assert.ok(!REVIEWER_TOOL_ALLOW.includes('edit'))
  assert.ok(!REVIEWER_TOOL_ALLOW.includes('apply_patch'))

  assert.equal(ROLE_BOUNDARY_PLUGIN, 'dsh-agentic-software-factory/role-boundary')
  assert.equal(TOOL_FS_PLUGIN, '@deepseek-ai/dsh-tool-fs')
  assert.equal(TOOL_FS_SEARCH_PLUGIN, '@deepseek-ai/dsh-tool-fs-search')
  assert.equal(TOOL_BASH_PLUGIN, '@deepseek-ai/dsh-tool-bash')
  assert.equal(IMPLEMENTER_PRESET_ID, 'software-factory-implementer')
  assert.equal(REVIEWER_PRESET_ID, 'software-factory-reviewer')
})
