import type { GateSpec, StageSpecV3, VerificationCommand } from './contracts.ts';
/** User-owned verification configuration, relative to the workspace root. */
export declare const VERIFICATION_CONFIG_FILE = ".factory/config.json";
/** The only accepted `.factory/config.json` schema version. */
export declare const VERIFICATION_CONFIG_SCHEMA_VERSION = 1;
/** Default per-command timeout when the config omits it. */
export declare const DEFAULT_VERIFY_TIMEOUT_MS = 600000;
/** Default per-command output bound when the config omits it. */
export declare const DEFAULT_VERIFY_MAX_OUTPUT_BYTES = 65536;
/** Maximum commands one project may declare. */
export declare const MAX_VERIFY_COMMANDS = 16;
/**
 * Longest delay a Node timer honours. A longer timeout is clamped to 1 ms, so
 * any declared timeout above this bound is rejected instead.
 */
export declare const MAX_TIMER_MS = 2147483647;
/** Command gates for one snapshotted verification command list. */
export declare function verificationCommandGates(commands: readonly VerificationCommand[]): readonly GateSpec[];
/**
 * Snapshot a v3 template's stages for one run: the checks stage receives the
 * resolved verification command gates next to its own artifact gate, so the
 * run record carries the exact command contract it was started with.
 */
export declare function resolveRunStages<T extends StageSpecV3>(stages: readonly T[], commands: readonly VerificationCommand[]): readonly T[];
