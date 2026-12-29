#!/usr/bin/env node
/**
 * Static validation for the plugin package.
 *
 * Checks the pieces DSH reads at install time (manifest, patch, locales, icon,
 * built entry points) and the pieces this repo ships (TypeScript sources,
 * declarations, exports, files, docs). It does not start DSH or load the
 * plugin into a profile; run `npm run build` first, `npm run verify` does.
 */
import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import Schema from '@deepseek-ai/schemastery'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const BUILD_HINT = 'run "npm run build" first'
const FunctionSchema = Schema.function()

/** Decode an export condition target into its runtime and declaration paths. */
const ExportTargetSchema = Schema.union([
  Schema.transform(Schema.string(), runtime => ({ runtime, types: null })),
  Schema.transform(
    Schema.object({
      default: Schema.string().required(),
      types: Schema.string(),
    }).required(),
    target => ({ runtime: target.default, types: target.types ?? null }),
  ),
])

const ManifestSchema = Schema.object({
  name: Schema.string().min(1).required(),
  version: Schema.string().min(1).required(),
  private: Schema.boolean(),
  type: Schema.string().required(),
  engines: Schema.object({
    dsh: Schema.string().min(1).required(),
  }).required(),
  scripts: Schema.object({
    build: Schema.string().required(),
    typecheck: Schema.string().required(),
  }).required(),
  exports: Schema.dict(ExportTargetSchema).required(),
  files: Schema.array(Schema.string()).required(),
  dependencies: Schema.object({
    zod: Schema.string().min(1).required(),
  }).required(),
  main: Schema.string().required(),
  types: Schema.string().required(),
  icon: Schema.string().required(),
  dsh: Schema.object({
    bundle: Schema.object({
      patch: Schema.string().required(),
    }).required(),
    client: Schema.object({
      platform: Schema.string().required(),
      immediately: Schema.boolean().required(),
      inject: Schema.array(Schema.string()).required(),
    }).required(),
  }).required(),
})

const LocaleSchema = Schema.object({
  meta: Schema.object({
    title: Schema.const('Software Factory').required(),
    description: Schema.string().min(1).required(),
  }).required(),
})

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function check(label, fn) {
  try {
    await fn()
    console.log(`ok   ${label}`)
  } catch (error) {
    failures.push({ label, error })
    console.error(`FAIL ${label}\n     ${error.message}`)
  }
}

function readManifest() {
  const raw = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

  try {
    return ManifestSchema(raw)
  } catch (error) {
    throw new Error(`package.json does not match the plugin manifest contract: ${error.message}`)
  }
}

function exportTarget(key) {
  const target = manifest.exports[key]
  assert(target, `missing export "${key}"`)

  return target
}

function assertLooseExists(target) {
  if (target.includes('*')) {
    const dir = join(root, dirname(target))
    assert(existsSync(dir) && statSync(dir).isDirectory(), `directory missing: ${target}`)
    assert(readdirSync(dir).some(file => file.endsWith('.json')), `no files under: ${target}`)
  } else {
    const file = join(root, target)
    assert(existsSync(file) && statSync(file).isFile(), `file missing: ${target}`)
  }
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

/** Built host bundles may import Node builtins and relative chunks only. */
function isSelfContainedSpecifier(specifier) {
  return specifier.startsWith('node:') || specifier.startsWith('./') || specifier.startsWith('../')
}

/** True when `path` is covered by one of the package's shipped `files` entries. */
function isShipped(path) {
  return manifest.files.some((entry) => {
    const shipped = entry.replace(/\/$/, '')

    return path === shipped || path.startsWith(`${shipped}/`)
  })
}

const HOST_ENTRIES = ['.', './planner-role', './role-boundary']

// Preset plugin specifiers the host bundle declares as data (not imports).
const DECLARED_DSH_TOOL_PACKAGES = [
  '@deepseek-ai/dsh-tool-fs',
  '@deepseek-ai/dsh-tool-fs-search',
  '@deepseek-ai/dsh-tool-bash',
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
  'software_factory',
]

let manifest

try {
  manifest = readManifest()
} catch (error) {
  console.error(`FAIL package.json manifest\n     ${error.message}`)
  process.exit(1)
}

await check('package.json identifies the plugin', () => {
  assert(manifest.name.length > 0, 'missing name')
  assert(manifest.version.length > 0, 'missing version')
  assert(manifest.private !== true, 'published bundle must not be private')
  assert(manifest.type === 'module', 'host entry expects type: module')
  assert(manifest.engines.dsh.length > 0, 'missing engines.dsh compatibility range')
})

await check('TypeScript sources and build tooling exist', () => {
  for (const file of ['src/index.ts', 'src/client.ts', 'src/host/planner-role.ts', 'src/host/role-boundary.ts', 'tsconfig.json', 'tsconfig.build.json', 'tsdown.config.ts']) {
    assert(existsSync(join(root, file)), `missing ${file}`)
  }

  assert(existsSync(join(root, 'scripts/build.mjs')), 'missing scripts/build.mjs')
  assert(!existsSync(join(root, 'src/index.js')), 'src/index.js should be replaced by src/index.ts')
  assert(!existsSync(join(root, 'src/client.js')), 'src/client.js should be replaced by src/client.ts')
  assert(manifest.scripts.build, 'missing scripts.build')
  assert(manifest.scripts.typecheck, 'missing scripts.typecheck')
})

await check('built host entry is ESM and exports apply()', async () => {
  for (const key of HOST_ENTRIES) {
    const hostTarget = exportTarget(key).runtime
    const hostPath = join(root, hostTarget)
    assert(existsSync(hostPath), `host bundle missing: ${hostTarget} (${BUILD_HINT})`)
    const module = await import(pathToFileURL(hostPath).href)
    FunctionSchema(module.apply)
  }
})

await check('planner-role entry exports the preset-scoped Cordis plugin', async () => {
  const target = exportTarget('./planner-role').runtime
  const module = await import(pathToFileURL(join(root, target)).href)
  assert(module.name && module.name.length > 0, 'planner-role must export a plugin name')
  assert(Array.isArray(module.inject) && module.inject.includes('tools'), 'planner-role must inject "tools"')
  FunctionSchema(module.apply)
})

await check('role-boundary entry exports the preset-scoped Cordis plugin', async () => {
  const target = exportTarget('./role-boundary').runtime
  const module = await import(pathToFileURL(join(root, target)).href)
  assert(module.name && module.name.length > 0, 'role-boundary must export a plugin name')
  assert(
    Array.isArray(module.inject) &&
      module.inject.includes('tools') &&
      module.inject.includes('agentPresets'),
    'role-boundary must inject "tools" and "agentPresets"',
  )
  FunctionSchema(module.apply)
})

await check('host bundles contain no bare DSH or runtime imports', () => {
  for (const key of HOST_ENTRIES) {
    const runtime = exportTarget(key).runtime
    const source = readFileSync(join(root, runtime), 'utf8')

    for (const specifier of moduleSpecifiers(source)) {
      assert(isSelfContainedSpecifier(specifier), `export "${key}" (${runtime}) has a bare import "${specifier}"`)
    }

    for (const match of source.matchAll(/@deepseek-ai\/[A-Za-z0-9._-]+/g)) {
      assert(
        DECLARED_DSH_TOOL_PACKAGES.includes(match[0]),
        `export "${key}" (${runtime}) references undeclared DSH package "${match[0]}"`,
      )
    }
  }
})

await check('built client entry exists', () => {
  const clientTarget = exportTarget('./client').runtime
  assert(existsSync(join(root, clientTarget)), `client bundle missing: ${clientTarget} (${BUILD_HINT})`)
})

await check('exports targets resolve, including declarations', () => {
  for (const [key, target] of Object.entries(manifest.exports)) {
    assertLooseExists(target.runtime)

    if (target.types !== null) {
      assert(target.types.endsWith('.d.ts'), `export "${key}" types target must end in .d.ts`)
      assert(existsSync(join(root, target.types)), `export "${key}" types missing: ${target.types} (${BUILD_HINT})`)
    }
  }

  for (const needed of ['.', './planner-role', './client', './icon', './locale/*.json']) {
    assert(manifest.exports[needed], `missing export "${needed}"`)
  }

  for (const key of ['.', './planner-role', './client']) {
    assert(exportTarget(key).types, `export "${key}" must expose a "types" condition`)
  }

  assert(manifest.types.endsWith('.d.ts'), 'manifest "types" must point at a declaration file')
  assert(existsSync(join(root, manifest.types)), `manifest types missing: ${manifest.types} (${BUILD_HINT})`)
  assert(existsSync(join(root, manifest.main)), `manifest main missing: ${manifest.main} (${BUILD_HINT})`)
})

await check('files entries exist and ship the build output', () => {
  for (const entry of manifest.files) {
    assert(existsSync(join(root, entry)), `files entry missing: ${entry}`)
  }

  assert(manifest.files.includes('lib'), 'files must ship lib/ (prebuilt JS and declarations)')
  assert(manifest.files.includes('src'), 'files should ship src/ TypeScript sources')

  for (const [key, target] of Object.entries(manifest.exports)) {
    for (const path of [target.runtime, target.types]) {
      if (path === null || path.includes('*') || path === './package.json') continue
      assert(isShipped(path.replace(/^\.\//, '')), `export "${key}" target ${path} is not covered by files`)
    }
  }
})

await check('bundle patch declares the plugin', () => {
  const patchPath = manifest.dsh.bundle.patch
  assert(patchPath, 'missing dsh.bundle.patch')
  const patch = readFileSync(join(root, patchPath), 'utf8')
  assert(/^- insert:\s*$/m.test(patch), 'patch must contain "- insert:"')
  assert(new RegExp(`^\\s*-?\\s*id:\\s*${manifest.name}\\s*$`, 'm').test(patch), 'patch must insert id equal to package name')
  assert(new RegExp(`^\\s*name:\\s*'?${manifest.name}'?\\s*$`, 'm').test(patch), 'patch must insert name equal to package name')
})

await check('dsh.client declares the web bundle', () => {
  const client = manifest.dsh.client
  assert(client.platform === 'web', 'dsh.client.platform must be "web"')
  assert(client.inject.length > 0 && client.inject.every(id => id.length > 0), 'dsh.client.inject must be string[]')
})

await check('client bundle is a classic script in the module-loader envelope', () => {
  const clientTarget = exportTarget('./client').runtime
  const clientPath = join(root, clientTarget)
  assert(existsSync(clientPath), `client bundle missing: ${clientTarget} (${BUILD_HINT})`)
  const source = readFileSync(clientPath, 'utf8')
  assert(!/^\s*(import|export)\s/m.test(source), 'client bundle must not use ESM import/export')
  assert(/window\.__ModuleLoader__\.load\(/.test(source), 'client bundle must call window.__ModuleLoader__.load')
  assert(source.includes(`id: '${manifest.name}'`), 'client module id must equal the package name')
  assert(/factory\s*\(\s*require\s*\)/.test(source), 'client bundle must define factory(require)')
  const requires = [...source.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map(match => match[1])
  assert(requires.length > 0, 'client bundle must read React from the module table')

  for (const specifier of requires) {
    assert(specifier === 'react', `client bundle may only require "react", found "${specifier}"`)
  }
})

await check('client bundle carries no zod or host code', () => {
  const clientTarget = exportTarget('./client').runtime
  const source = readFileSync(join(root, clientTarget), 'utf8')
  assert(!/\bzod\b/i.test(source), 'client bundle must not contain zod')
  assert(!/@deepseek-ai\//.test(source), 'client bundle must not reference DSH host packages')

  for (const marker of HOST_BUNDLE_MARKERS) {
    assert(!source.includes(marker), `client bundle must not contain host code (${marker})`)
  }
})

await check('host entry loads without a browser', async () => {
  const hostTarget = exportTarget('.').runtime
  const module = await import(pathToFileURL(join(root, hostTarget)).href)
  assert(module.name === manifest.name, 'host entry name must equal the package name')
  assert(Array.isArray(module.inject), 'host entry must export an inject array')

  for (const service of [
    'webServer',
    'workspaceRegistry',
    'agents',
    'subagents',
    'agentPresets',
    'attachments',
    'storageDomain',
    'sessions',
    'subprocess',
    'agentDefaultModel',
  ]) {
    assert(module.inject.includes(service), `host entry must inject "${service}"`)
  }

  FunctionSchema(module.apply)
  assert(module.apply.constructor.name === 'AsyncFunction', 'host entry apply must be async')
})

await check('locale resources are valid and titled', () => {
  const locales = readdirSync(join(root, 'locale')).filter(file => file.endsWith('.json'))
  assert(locales.includes('en.json'), 'locale/en.json is required by DSH')

  for (const file of locales) {
    const data = LocaleSchema(JSON.parse(readFileSync(join(root, 'locale', file), 'utf8')))
    assert(data.meta.title === 'Software Factory', `${file}: meta.title must be "Software Factory"`)
    assert(data.meta.description.length > 0, `${file}: missing meta.description`)
  }
})

await check('icon.svg is a usable package icon', () => {
  const icon = readFileSync(join(root, manifest.icon), 'utf8')
  assert(icon.trimStart().startsWith('<svg'), 'icon must start with <svg')
  assert(icon.includes('xmlns='), 'icon needs an xmlns attribute')
  assert(/viewBox=/.test(icon), 'icon needs a viewBox')
  assert(!/<script|onload=/i.test(icon), 'icon must not contain scripts')
})

await check('README carries the powered-by-dsh badge', () => {
  const readme = readFileSync(join(root, 'README.md'), 'utf8')
  assert(readme.includes('https://img.shields.io/badge/powered_by-dsh-4D6BFE'), 'README badge missing')
  assert(readme.includes('https://github.com/deepseek-ai/deepseek-harness'), 'README badge link missing')
})

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`)
  process.exit(1)
}

console.log('\nall checks passed')
