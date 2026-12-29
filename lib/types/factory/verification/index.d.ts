import type { VerificationCommand } from '../workflow/contracts.ts';
export type VerificationConfigParse = {
    readonly ok: true;
    readonly commands: readonly VerificationCommand[];
    /** Present only when the project explicitly asked to skip host git hooks. */
    readonly skipHooks?: true;
} | {
    readonly ok: false;
    readonly reasons: readonly string[];
};
/**
 * Parse and validate `.factory/config.json` text. Missing commands, duplicate
 * ids, unknown fields, an unsupported schema version, and out-of-bound command
 * contracts are all reported as reasons instead of a partial config.
 */
export declare function parseVerificationConfigText(text: string): VerificationConfigParse;
