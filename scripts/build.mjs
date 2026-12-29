#!/usr/bin/env node
/**
 * Build the shipped artifacts:
 *   lib/index.js         host entry (ESM)
 *   lib/client.js        client entry (classic script wrapped in the DSH loader envelope)
 *   lib/types/**\/*.d.ts declarations for both entries
 * tsdown reads tsdown.config.ts; tsc emits declarations from tsconfig.build.json.
 */
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const bin = (name) => fileURLToPath(new URL(`../node_modules/.bin/${name}`, import.meta.url))

rmSync(new URL('../lib', import.meta.url), { recursive: true, force: true })

const run = (name, args) => {
  execFileSync(bin(name), args, { cwd: root, stdio: 'inherit' })
}

run('tsdown', [])

run('tsc', ['-p', 'tsconfig.build.json'])
