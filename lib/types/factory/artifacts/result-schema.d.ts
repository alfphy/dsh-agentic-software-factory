import type { ReviewDecision, StageSpec } from '../workflow/contracts.ts';
/**
 * The per-attempt structured-output schema and the engine's own draft
 * validation. Pure: the provider's `structured_output` tool enforces the schema
 * from section 4.3 of the plan, and the engine revalidates the value here with
 * the length / identity rules that the supported JSON-schema subset cannot say.
 */
export declare const PRODUCER_STATUSES: readonly ["completed", "needs_input", "blocked", "failed"];
export type ProducerStatus = (typeof PRODUCER_STATUSES)[number];
/** Bounds the schema subset cannot express; engine code enforces them. */
export declare const MAX_RESULT_SUMMARY_CHARS = 4000;
export declare const MAX_RESULT_REASON_CHARS = 4000;
/** UTF-8 bytes of the JSON serialization of the outputs array. */
export declare const MAX_RESULT_CONTENT_BYTES = 262144;
/** A JSON-shaped value as it can arrive from a provider's structured output. */
export type StructuredValue = string | number | boolean | null | readonly StructuredValue[] | StructuredRecord;
export interface StructuredRecord {
    readonly [key: string]: StructuredValue;
}
export interface ValidatedOutput {
    readonly name: string;
    readonly content: string;
}
export interface ValidatedResultDraft {
    readonly runId: string;
    readonly stageId: string;
    readonly attemptId: string;
    readonly producerStatus: ProducerStatus;
    readonly summary: string;
    readonly outputs: readonly ValidatedOutput[];
    readonly reason: string | null;
    /** Present only for a review stage with a review/decision contract. */
    readonly decision?: ReviewDecision | null | undefined;
    /** Raw plan graph value for a plan-producing stage; the engine validates it. */
    readonly plan?: StructuredValue | undefined;
}
export interface ResultDraftValidation {
    readonly ok: boolean;
    readonly reasons: readonly string[];
    readonly draft: ValidatedResultDraft | null;
}
/** The identity a draft must match, plus the stage whose contract it satisfies. */
export interface ResultIdentity {
    readonly runId: string;
    readonly stage: StageSpec;
    readonly attemptId: string;
}
export interface ResultOutputItemSchema {
    readonly type: 'object';
    readonly additionalProperties: false;
    readonly required: readonly ['name', 'content'];
    readonly properties: {
        readonly name: {
            readonly type: 'string';
            readonly enum: readonly string[];
        };
        readonly content: {
            readonly type: 'string';
        };
    };
}
export type ResultRequiredFields = readonly ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs'] | readonly ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs', 'decision'] | readonly ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs', 'plan'] | readonly ['runId', 'stageId', 'attemptId', 'producerStatus', 'summary', 'outputs', 'decision', 'plan'];
export interface PlanTaskResultSchema {
    readonly type: 'object';
    readonly additionalProperties: false;
    readonly required: readonly [
        'id',
        'title',
        'description',
        'dependsOn',
        'writeScope',
        'acceptance',
        'checks',
        'role'
    ];
    readonly properties: {
        readonly id: {
            readonly type: 'string';
        };
        readonly title: {
            readonly type: 'string';
        };
        readonly description: {
            readonly type: 'string';
        };
        readonly dependsOn: {
            readonly type: 'array';
            readonly items: {
                readonly type: 'string';
            };
        };
        readonly writeScope: {
            readonly type: 'array';
            readonly items: {
                readonly type: 'string';
            };
        };
        readonly acceptance: {
            readonly type: 'array';
            readonly items: {
                readonly type: 'string';
            };
        };
        readonly checks: {
            readonly type: 'array';
            readonly items: {
                readonly type: 'string';
            };
        };
        readonly role: {
            readonly type: 'string';
        };
        readonly limits: {
            readonly type: 'object';
            readonly additionalProperties: false;
            readonly required: readonly ['maxAttempts', 'maxAttemptMs'];
            readonly properties: {
                readonly maxAttempts: {
                    readonly type: 'number';
                };
                readonly maxAttemptMs: {
                    readonly type: 'number';
                };
            };
        };
    };
}
export interface PlanRoleResultSchema {
    readonly type: 'object';
    readonly additionalProperties: false;
    readonly required: readonly ['id', 'name', 'description', 'preset', 'instructions', 'capability'];
    readonly properties: {
        readonly id: {
            readonly type: 'string';
        };
        readonly name: {
            readonly type: 'string';
        };
        readonly description: {
            readonly type: 'string';
        };
        readonly preset: {
            readonly type: 'string';
        };
        readonly instructions: {
            readonly type: 'string';
        };
        readonly capability: {
            readonly type: 'string';
            readonly enum: readonly ['workspace', 'readOnly'];
        };
        readonly defaultModel: {
            readonly type: 'string';
        };
    };
}
export interface PlanResultSchema {
    readonly type: 'object';
    readonly additionalProperties: false;
    readonly required: readonly ['tasks', 'roles'];
    readonly properties: {
        readonly tasks: {
            readonly type: 'array';
            readonly items: PlanTaskResultSchema;
        };
        readonly roles: {
            readonly type: 'array';
            readonly items: PlanRoleResultSchema;
        };
    };
}
export interface ResultSchema {
    readonly type: 'object';
    readonly additionalProperties: false;
    readonly required: ResultRequiredFields;
    readonly properties: {
        readonly runId: {
            readonly type: 'string';
            readonly const: string;
        };
        readonly stageId: {
            readonly type: 'string';
            readonly const: string;
        };
        readonly attemptId: {
            readonly type: 'string';
            readonly const: string;
        };
        readonly producerStatus: {
            readonly type: 'string';
            readonly enum: readonly ProducerStatus[];
        };
        readonly summary: {
            readonly type: 'string';
        };
        readonly outputs: {
            readonly type: 'array';
            readonly items: ResultOutputItemSchema;
        };
        readonly reason: {
            readonly type: 'string';
        };
        readonly decision?: {
            readonly type: 'string';
            readonly enum: readonly ReviewDecision[];
        };
        readonly plan?: PlanResultSchema;
    };
}
/** Build the exact per-attempt schema (section 4.3), using only supported keywords. */
export declare function buildResultSchema(identity: ResultIdentity): ResultSchema;
/**
 * Validate an untrusted structured result against the schema, the attempt
 * identity, the stage contract, summary/reason bounds, completed-output
 * completeness, per-output gate byte limits, and the total serialized-content
 * cap. Every problem is returned as a reason; a malformed draft yields
 * `ok: false` with `draft: null`.
 */
export declare function validateResultDraft(value: StructuredValue | undefined, identity: ResultIdentity): ResultDraftValidation;
