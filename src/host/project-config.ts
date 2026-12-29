/**
 * Host adapter for the user-owned `.factory/config.json` verification config.
 *
 * The adapter only reads and parses; it never writes the file. Resolution
 * returns the complete command contract the engine snapshots into a run.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ProjectConfigPort, VerificationConfigRead } from '../factory/execution/ports.ts'
import { parseVerificationConfigText } from '../factory/verification/index.ts'
import { VERIFICATION_CONFIG_FILE } from '../factory/workflow/verification.ts'

export function createProjectConfigAdapter(): ProjectConfigPort {
  return {
    async readVerificationConfig(workspacePath: string): Promise<VerificationConfigRead> {
      let text: string

      try {
        text = await readFile(join(workspacePath, VERIFICATION_CONFIG_FILE), 'utf8')
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
          return { kind: 'missing' }
        }

        return {
          kind: 'invalid',
          message: `The workspace verification config could not be read: ${error instanceof Error ? error.message : String(error)}`,
        }
      }

      const parsed = parseVerificationConfigText(text)

      if (!parsed.ok) {
        return {
          kind: 'invalid',
          message: `The workspace verification config is invalid: ${parsed.reasons.join('; ')}`,
        }
      }

      if (parsed.skipHooks === true) {
        return { kind: 'ok', commands: parsed.commands, skipHooks: true }
      }

      return { kind: 'ok', commands: parsed.commands }
    },
  }
}
