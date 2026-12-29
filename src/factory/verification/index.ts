/**
 * `.factory/config.json` parsing: the user-owned project verification contract.
 *
 * The host reads the file text; this module validates it with zod and resolves
 * each command into the complete bounded contract snapshotted into a run. The
 * factory never guesses a verification command.
 */
import { z } from 'zod'
import type { VerificationCommand } from '../workflow/contracts.ts'
import {
  DEFAULT_VERIFY_MAX_OUTPUT_BYTES,
  DEFAULT_VERIFY_TIMEOUT_MS,
  MAX_TIMER_MS,
  MAX_VERIFY_COMMANDS,
  VERIFICATION_CONFIG_SCHEMA_VERSION,
} from '../workflow/verification.ts'
import { MAX_COMMAND_OUTPUT_BYTES } from '../workflow/validate.ts'

const COMMAND_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

const verificationCommandSchema = z.strictObject({
  id: z.string().regex(COMMAND_ID_PATTERN),
  argv: z.array(z.string().min(1)).min(1),
  timeoutMs: z.number().finite().positive().max(MAX_TIMER_MS).optional(),
  maxOutputBytes: z.number().int().positive().max(MAX_COMMAND_OUTPUT_BYTES).optional(),
})

const verificationConfigSchema = z.strictObject({
  schemaVersion: z.literal(VERIFICATION_CONFIG_SCHEMA_VERSION),
  verify: z.array(verificationCommandSchema).min(1).max(MAX_VERIFY_COMMANDS),
  /**
   * Skip git hooks for host-driven commits/merges in this project. Hooks run
   * by default (they are part of the user's trust boundary).
   */
  skipHooks: z.boolean().optional(),
})

export type VerificationConfigParse =
  | {
      readonly ok: true
      readonly commands: readonly VerificationCommand[]
      /** Present only when the project explicitly asked to skip host git hooks. */
      readonly skipHooks?: true
    }
  | { readonly ok: false; readonly reasons: readonly string[] }

function failure(reasons: readonly string[]): VerificationConfigParse {
  return { ok: false, reasons }
}

/**
 * Parse and validate `.factory/config.json` text. Missing commands, duplicate
 * ids, unknown fields, an unsupported schema version, and out-of-bound command
 * contracts are all reported as reasons instead of a partial config.
 */
export function parseVerificationConfigText(text: string): VerificationConfigParse {
  let raw: unknown

  try {
    // Strip one UTF-8 BOM; a BOM before the object must not read as invalid JSON.
    raw = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return failure(['The verification config is not valid JSON.'])
  }

  const parsed = verificationConfigSchema.safeParse(raw)

  if (!parsed.success) {
    return failure(
      parsed.error.issues.map(issue => {
        const field = issue.path.map(String).join('.')

        return field.length === 0 ? issue.message : `${field}: ${issue.message}`
      }),
    )
  }

  const seen = new Set<string>()
  const duplicates: string[] = []

  for (const command of parsed.data.verify) {
    if (seen.has(command.id)) duplicates.push(command.id)
    else seen.add(command.id)
  }

  if (duplicates.length > 0) {
    return failure(duplicates.map(id => `verify: command id "${id}" is declared more than once.`))
  }

  const result: VerificationConfigParse = {
    ok: true,
    commands: parsed.data.verify.map(command => ({
      id: command.id,
      argv: command.argv,
      timeoutMs: command.timeoutMs ?? DEFAULT_VERIFY_TIMEOUT_MS,
      maxOutputBytes: command.maxOutputBytes ?? DEFAULT_VERIFY_MAX_OUTPUT_BYTES,
    })),
  }

  return parsed.data.skipHooks === true ? { ...result, skipHooks: true } : result
}
