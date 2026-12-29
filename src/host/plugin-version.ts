/**
 * Host-only plugin version lookup.
 *
 * The `.factory` documents record the installed plugin version. It is read
 * once at activation through the package's public `./package.json` export
 * (self-reference resolution), so it works from both `src/` in tests and the
 * prebuilt `lib/` host bundle in an installed profile, and never goes stale
 * when the package version changes without rebuilding.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { z } from 'zod'

const PACKAGE_NAME = 'dsh-agentic-software-factory'

const packageManifestSchema = z.object({
  version: z.string().min(1),
})

export function readPluginVersion(): string {
  let manifestPath: string

  try {
    const require = createRequire(import.meta.url)

    manifestPath = require.resolve(`${PACKAGE_NAME}/package.json`)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)

    throw new Error(`The plugin version could not be resolved from "${PACKAGE_NAME}/package.json": ${detail}`)
  }

  let manifest: z.infer<typeof packageManifestSchema>

  try {
    manifest = packageManifestSchema.parse(JSON.parse(readFileSync(manifestPath, 'utf8')))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)

    throw new Error(`The plugin manifest "${manifestPath}" has no valid version: ${detail}`)
  }

  return manifest.version
}
