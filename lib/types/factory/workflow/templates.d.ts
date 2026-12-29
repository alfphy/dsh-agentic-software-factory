import type { WorkflowTemplate, WorkflowTemplateV3, WorkflowTemplateV4 } from './contracts.ts';
/** Maximum accepted UTF-8 size of any Plan artifact. */
export declare const PLAN_ARTIFACT_MAX_BYTES = 65536;
/** Maximum accepted UTF-8 size of any v3 Markdown artifact. */
export declare const V3_ARTIFACT_MAX_BYTES = 65536;
/** Evidence budget for the engine-captured implementation diff. Oversized diffs are bounded with a notice. */
export declare const IMPLEMENT_DIFF_MAX_BYTES = 262144;
/** Maximum number of repair rounds one Light/Full run may consume. */
export declare const V3_MAX_REPAIR_ROUNDS = 2;
/** Registered DSH preset used by the implementer role. */
export declare const IMPLEMENTER_PRESET_ID = "software-factory-implementer";
/** Registered DSH preset used by the read-only reviewer role. */
export declare const REVIEWER_PRESET_ID = "software-factory-reviewer";
/** The preserved Plan v2 template: Brief → Requirement → Design, linear. */
export declare const PLAN_TEMPLATE: WorkflowTemplate;
/** Light v3: Brief → Implement → Test → Deliver, all against an isolated worktree. */
export declare const LIGHT_TEMPLATE: WorkflowTemplateV3;
/** Full v3: Brief → Requirement → Design → Implement → Test → Review → Deliver. */
export declare const FULL_TEMPLATE: WorkflowTemplateV3;
/**
 * Light v4: Brief → Plan → Implement (task graph) → Test → Deliver.
 * The Implement stage executes an approved task graph; it has no reviewer.
 */
export declare const LIGHT_TEMPLATE_V4: WorkflowTemplateV4;
/**
 * Full v4: Brief → Requirement → Design → Plan → Implement (task graph) →
 * Test → Review → Deliver. The Review stage keeps its own `reviewer` role;
 * the Implement task graph never inherits it implicitly.
 */
export declare const FULL_TEMPLATE_V4: WorkflowTemplateV4;
