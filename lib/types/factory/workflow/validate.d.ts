import type { ExecutableWorkflowTemplate } from './contracts.ts';
/** Hard ceiling on a command gate's declared collected output. */
export declare const MAX_COMMAND_OUTPUT_BYTES = 262144;
export declare const MIN_ATTEMPTS = 1;
export declare const MAX_ATTEMPTS = 5;
/** Every reason `validateTemplate` can reject a template. */
export type TemplateIssueCode = 'duplicate-stage-id' | 'duplicate-role-id' | 'duplicate-output' | 'duplicate-gate-id' | 'unknown-role' | 'unsupported-kind' | 'unsupported-pattern' | 'unsupported-isolation' | 'unknown-onpass' | 'non-linear-onpass' | 'input-not-produced' | 'output-without-gate' | 'duplicate-artifact-gate' | 'no-required-gate' | 'empty-argv' | 'invalid-command-timeout' | 'invalid-command-output-limit' | 'gate-not-produced' | 'command-output-limit' | 'attempts-range' | 'backoff-length' | 'invalid-backoff' | 'non-positive-limit' | 'stage-limit-below-attempt' | 'completion-stage' | 'completion-artifact' | 'entry-stage' | 'role-forbidden' | 'producer-kind-mismatch' | 'unsupported-producer' | 'invalid-capture' | 'capture-duplicate' | 'invalid-review' | 'invalid-repair' | 'unknown-repair-target' | 'repair-target-order' | 'invalid-graph-contract' | 'invalid-plan-contract';
export interface TemplateIssue {
    readonly code: TemplateIssueCode;
    /** Where the problem is, e.g. `stages[1].retry.maxAttempts`. */
    readonly path: string;
    readonly message: string;
}
/** Thrown by `validateTemplate`; carries every issue found, not only the first. */
export declare class TemplateValidationError extends Error {
    readonly issues: readonly TemplateIssue[];
    constructor(issues: readonly TemplateIssue[]);
}
/**
 * Collect every contract violation in a template. Pure: the template is only
 * read. v2 templates (Plan) keep their original rules; v3 templates add stage
 * kinds, engine producers, captures, review decisions, and repair targets.
 */
export declare function collectTemplateIssues(template: ExecutableWorkflowTemplate): readonly TemplateIssue[];
/**
 * Validate a workflow template for the engine.
 *
 * @throws {TemplateValidationError} when the template has any contract issue.
 */
export declare function validateTemplate(template: ExecutableWorkflowTemplate): void;
