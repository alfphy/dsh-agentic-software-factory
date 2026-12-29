import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = rel => readFileSync(join(root, rel), 'utf8')
const manifest = JSON.parse(read('package.json'))

const HOST_ENTRIES = ['lib/index.js', 'lib/planner-role.js', 'lib/role-boundary.js']

// Preset plugin specifiers the host bundle declares as data (not imports): the
// implementer/reviewer presets mount these DSH tool packages at activation.
const DECLARED_DSH_TOOL_PACKAGES = [
  '@deepseek-ai/dsh-tool-fs',
  '@deepseek-ai/dsh-tool-fs-search',
  '@deepseek-ai/dsh-tool-bash',
]

const HOST_TYPE_PACKAGES = [
  '@deepseek-ai/dsh-agent',
  '@deepseek-ai/dsh-agent-default-model',
  '@deepseek-ai/dsh-agent-preset-registry',
  '@deepseek-ai/dsh-attachment',
  '@deepseek-ai/dsh-credentials',
  '@deepseek-ai/dsh-host-webserver',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-storage-domain',
  '@deepseek-ai/dsh-subagent',
  '@deepseek-ai/dsh-subprocess',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-workspace',
]

const CLIENT_TYPE_PACKAGES = [
  '@deepseek-ai/dsh-client-locale',
  '@deepseek-ai/dsh-client-ui-layout',
  '@deepseek-ai/dsh-client-ui-renderer',
  '@deepseek-ai/dsh-client-ui-sidebar',
  '@deepseek-ai/dsh-client-ui-slots',
]

// Host-only service names and identifiers that must never reach the client bundle.
const HOST_BUNDLE_MARKERS = [
  'storageDomain',
  'webServer',
  'agentDefaultModel',
  'agentPresets',
  'subagents',
  'workspaceRegistry',
  'subprocess',
  'planner-role',
  'role-boundary',
  'software_factory',
]

/** Resolve an export target: string shorthand or conditions object. */
function targetFile(target) {
  return target.default ?? target
}

/** Collect static and literal-dynamic module specifiers from emitted ESM text. */
function moduleSpecifiers(source) {
  const specifiers = new Set()

  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]

  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) specifiers.add(match[1])
  }

  return [...specifiers]
}

test('manifest targets DeepSeek Harness 0.4 with a web bundle', () => {
  assert.equal(manifest.name, 'dsh-agentic-software-factory')
  assert.notEqual(manifest.private, true)
  assert.equal(manifest.type, 'module')
  assert.match(manifest.engines.dsh, /0\.4\.0/)
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  assert.ok(Array.isArray(manifest.dsh.client.inject))
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-layout'))
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-locale'))
})

test('manifest exports and files point at built and source package content', () => {
  assert.deepEqual(manifest.exports['.'], {
    types: './lib/types/index.d.ts',
    default: './lib/index.js',
  })
  assert.deepEqual(manifest.exports['./client'], {
    types: './lib/types/client.d.ts',
    default: './lib/client.js',
  })
  assert.deepEqual(manifest.exports['./planner-role'], {
    types: './lib/types/host/planner-role.d.ts',
    default: './lib/planner-role.js',
  })
  assert.deepEqual(manifest.exports['./role-boundary'], {
    types: './lib/types/host/role-boundary.d.ts',
    default: './lib/role-boundary.js',
  })
  assert.deepEqual(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.deepEqual(manifest.exports['./icon'], './icon.svg')
  assert.equal(manifest.icon, 'icon.svg')
  assert.equal(manifest.main, './lib/index.js')
  assert.equal(manifest.types, './lib/types/index.d.ts')
  assert.ok(existsSync(join(root, 'src/index.ts')), 'TypeScript host source missing')
  assert.ok(existsSync(join(root, 'src/host/planner-role.ts')), 'TypeScript planner-role source missing')
  assert.ok(existsSync(join(root, 'src/host/role-boundary.ts')), 'TypeScript role-boundary source missing')
  assert.ok(existsSync(join(root, 'src/client.ts')), 'TypeScript client source missing')
  assert.ok(existsSync(join(root, 'tsconfig.json')), 'tsconfig.json missing')
  assert.ok(existsSync(join(root, 'tsdown.config.ts')), 'tsdown.config.ts missing')

  for (const [key, target] of Object.entries(manifest.exports)) {
    const file = targetFile(target)

    if (file.includes('*')) {
      const dir = join(root, file.slice(0, file.lastIndexOf('/')))
      assert.ok(readdirSync(dir).length > 0, `export ${key} has no files`)
    } else {
      assert.ok(existsSync(join(root, file)), `export ${key} missing ${file}`)
    }

    if (target.default !== undefined) {
      assert.ok(target.default, `export ${key} missing default condition`)
      assert.ok(existsSync(join(root, target.types)), `export ${key} missing declarations ${target.types}`)
    }
  }

  for (const [key, target] of Object.entries(manifest.exports)) {
    for (const file of [targetFile(target), target.types]) {
      if (!file || file.includes('*') || file === './package.json') continue
      const shipped = manifest.files.some(entry => file === `./${entry}` || file.startsWith(`./${entry}/`))
      assert.ok(shipped, `export ${key} target ${file} is not covered by files`)
    }
  }

  for (const file of manifest.files) {
    assert.ok(existsSync(join(root, file)), `files entry missing: ${file}`)
  }

  assert.ok(manifest.files.includes('lib'))
  assert.ok(manifest.files.includes('src'))
  assert.ok(!manifest.files.includes('tests'))
  assert.ok(!manifest.files.includes('scripts'))
})

test('host entry is an ESM DSH plugin exporting name, inject, and an async apply', async () => {
  const entry = await import(new URL('../lib/index.js', import.meta.url))
  assert.equal(entry.name, 'dsh-agentic-software-factory')
  assert.equal(entry.apply.name, 'apply')
  assert.equal(entry.apply.constructor.name, 'AsyncFunction')
  assert.ok(Array.isArray(entry.inject))

  for (const service of [
    'webServer',
    'workspaceRegistry',
    'agents',
    'subagents',
    'agentPresets',
    'attachments',
    'storageDomain',
    'credentials',
    'sessions',
    'subprocess',
    'agentDefaultModel',
  ]) {
    assert.ok(entry.inject.includes(service), `host entry must inject "${service}"`)
  }
})

test('planner-role entry is a preset-scoped Cordis plugin', async () => {
  const role = await import(new URL('../lib/planner-role.js', import.meta.url))
  assert.equal(role.apply.name, 'apply')
  assert.ok(Array.isArray(role.inject), 'planner-role must export an inject array')
  assert.ok(role.inject.includes('tools'), 'planner-role must inject "tools"')
  assert.ok(role.name, 'planner-role must export a name')
  assert.ok(role.name.length > 0)
})

test('role-boundary entry is a preset-scoped Cordis plugin', async () => {
  const role = await import(new URL('../lib/role-boundary.js', import.meta.url))
  assert.equal(role.apply.name, 'apply')
  assert.ok(Array.isArray(role.inject), 'role-boundary must export an inject array')
  assert.ok(role.inject.includes('tools'), 'role-boundary must inject "tools"')
  assert.ok(role.inject.includes('agentPresets'), 'role-boundary must inject "agentPresets"')
  assert.ok(role.name, 'role-boundary must export a name')
  assert.ok(role.name.length > 0)
})

test('toolchain pins the verified DSH line and the running zod version', () => {
  assert.equal(manifest.dependencies.zod, '4.6.6')
  const installedZod = JSON.parse(read('node_modules/zod/package.json')).version
  assert.equal(installedZod, manifest.dependencies.zod)
  assert.equal(manifest.devDependencies['@deepseek-ai/cordis'], '~4.3.0')
  assert.equal(manifest.devDependencies['@deepseek-ai/schemastery'], '3.21.0')

  for (const name of HOST_TYPE_PACKAGES) {
    assert.equal(manifest.devDependencies[name], '0.4.0-rc.1', `${name} must be pinned to 0.4.0-rc.1`)
  }

  for (const name of CLIENT_TYPE_PACKAGES) {
    assert.equal(manifest.devDependencies[name], '0.4.0-rc.1', `${name} must be pinned to 0.4.0-rc.1`)
  }
})

test('host bundles resolve without bare DSH or runtime imports', () => {
  for (const file of HOST_ENTRIES) {
    const source = read(file)

    for (const specifier of moduleSpecifiers(source)) {
      assert.ok(
        specifier.startsWith('node:') || specifier.startsWith('./') || specifier.startsWith('../'),
        `${file} imports bare specifier "${specifier}"`,
      )
    }

    for (const match of source.matchAll(/@deepseek-ai\/[A-Za-z0-9._-]+/g)) {
      assert.ok(
        DECLARED_DSH_TOOL_PACKAGES.includes(match[0]),
        `${file} references undeclared DSH package "${match[0]}"`,
      )
    }
  }
})

test('client bundle carries no zod or host code', () => {
  const source = read('lib/client.js')
  assert.doesNotMatch(source, /\bzod\b/i)
  assert.doesNotMatch(source, /@deepseek-ai\//)

  for (const marker of HOST_BUNDLE_MARKERS) {
    assert.ok(!source.includes(marker), `client bundle contains host marker "${marker}"`)
  }
})

test('bundle patch inserts the plugin into a DSH profile', () => {
  const patch = read('cordis.patch.yml')
  assert.match(patch, /^- insert:/m)
  assert.match(patch, /^\s+-\s+id: dsh-agentic-software-factory$/m)
  assert.match(patch, /^\s+name: dsh-agentic-software-factory$/m)
})

test('locale resources agree on the visible title and point at docs', () => {
  const files = readdirSync(join(root, 'locale')).filter(name => name.endsWith('.json'))
  assert.ok(files.includes('en.json'), 'DSH requires locale/en.json')

  for (const file of files) {
    const data = JSON.parse(read(`locale/${file}`))
    assert.equal(data.meta.title, 'Software Factory', file)
    assert.ok(data.meta.description.length > 0, file)
    assert.ok(existsSync(join(root, data.meta.detail)), `${file} references missing ${data.meta.detail}`)
  }
})

test('icon is a standalone SVG with no scripting', () => {
  const icon = read('icon.svg')
  assert.match(icon, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.match(icon, /viewBox="0 0 24 24"/)
  assert.doesNotMatch(icon, /<script|on\w+=|href=|url\(/i)
})

test('README documents installation and keeps the powered-by-dsh badge', () => {
  const readme = read('README.md')
  assert.ok(readme.includes('https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white'))
  assert.ok(readme.includes('https://github.com/deepseek-ai/deepseek-harness'))
  assert.ok(readme.includes('dsh plugin --profile'))
  assert.ok(readme.includes('Software Factory'))
})
