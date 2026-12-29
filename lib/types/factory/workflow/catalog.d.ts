import type { LegacyWorkflowTemplate, StartSupport, StartSupportInput, WorkflowCatalogEntry, WorkflowTemplateV3, WorkflowTemplateV4 } from './contracts.ts';
/**
 * The startable workflow catalog. Light and Full are the only templates a new
 * run may start with; Light is listed first because it is the default choice.
 */
export declare const WORKFLOW_CATALOG: readonly (WorkflowTemplateV3 | WorkflowTemplateV4)[];
/**
 * The Plan template's runs stay recoverable, so its entry is preserved for
 * display and name resolution only. It is never offered for a new run.
 */
export declare const LEGACY_PLAN_ENTRY: LegacyWorkflowTemplate;
/** Light v3 stays executable for existing runs, but is not startable. */
export declare const LEGACY_LIGHT_ENTRY: LegacyWorkflowTemplate;
/** Full v3 stays executable for existing runs, but is not startable. */
export declare const LEGACY_FULL_ENTRY: LegacyWorkflowTemplate;
/** Catalog rows (startable first, then legacy) for display-only lookups. */
export declare const WORKFLOW_DISPLAY_CATALOG: readonly WorkflowCatalogEntry[];
/** Display name for any template id, including legacy Plan runs. */
export declare function workflowTemplateName(templateId: string): string;
/** The v2 template preserved solely for Plan recovery; never returned by the catalog. */
export declare const LEGACY_PLAN_TEMPLATE: import("./contracts.ts").WorkflowTemplate;
/** The v3 templates preserved for Light/Full recovery; never returned by the catalog. */
export declare const LEGACY_LIGHT_TEMPLATE: WorkflowTemplateV3;
export declare const LEGACY_FULL_TEMPLATE: WorkflowTemplateV3;
/**
 * Decide whether a start request is supported. The UI and the host call the
 * same function; the host never trusts the UI's verdict.
 *
 * Precedence: template, then approval mode, then session mode. Only the
 * startable Light/Full v4 templates are accepted with `auto` or `human`; the
 * preserved v2/v3 templates are refused with `unsupported-template`.
 */
export declare function checkStartSupport(input: StartSupportInput): StartSupport;
