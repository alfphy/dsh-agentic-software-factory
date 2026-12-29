import type {
  LegacyWorkflowTemplate,
  StartSupport,
  StartSupportInput,
  WorkflowCatalogEntry,
  WorkflowTemplateV3,
  WorkflowTemplateV4,
} from './contracts.ts'
import {
  FULL_TEMPLATE,
  FULL_TEMPLATE_V4,
  LIGHT_TEMPLATE,
  LIGHT_TEMPLATE_V4,
  PLAN_TEMPLATE,
} from './templates.ts'

/**
 * The startable workflow catalog. Light and Full are the only templates a new
 * run may start with; Light is listed first because it is the default choice.
 */
export const WORKFLOW_CATALOG: readonly (WorkflowTemplateV3 | WorkflowTemplateV4)[] = Object.freeze([
  LIGHT_TEMPLATE_V4,
  FULL_TEMPLATE_V4,
])

/**
 * The Plan template's runs stay recoverable, so its entry is preserved for
 * display and name resolution only. It is never offered for a new run.
 */
export const LEGACY_PLAN_ENTRY: LegacyWorkflowTemplate = Object.freeze({
  id: 'plan',
  version: 2,
  name: 'Plan',
  description: 'Legacy planning template; preserved for recovering existing Plan v2 runs.',
  executable: false,
  reasonCode: 'legacy-runs-only',
  reason:
    'The Plan template is no longer startable. Planning happens in a DSH session; existing Plan runs remain recoverable.',
})

/** Light v3 stays executable for existing runs, but is not startable. */
export const LEGACY_LIGHT_ENTRY: LegacyWorkflowTemplate = Object.freeze({
  id: 'light',
  version: 3,
  name: 'Light',
  description: 'Legacy Light v3 template; preserved for recovering existing Light v3 runs.',
  executable: false,
  reasonCode: 'legacy-runs-only',
  reason: 'Light v3 is no longer startable; existing Light v3 runs remain recoverable.',
})

/** Full v3 stays executable for existing runs, but is not startable. */
export const LEGACY_FULL_ENTRY: LegacyWorkflowTemplate = Object.freeze({
  id: 'full',
  version: 3,
  name: 'Full',
  description: 'Legacy Full v3 template; preserved for recovering existing Full v3 runs.',
  executable: false,
  reasonCode: 'legacy-runs-only',
  reason: 'Full v3 is no longer startable; existing Full v3 runs remain recoverable.',
})

/** Catalog rows (startable first, then legacy) for display-only lookups. */
export const WORKFLOW_DISPLAY_CATALOG: readonly WorkflowCatalogEntry[] = Object.freeze([
  ...WORKFLOW_CATALOG,
  LEGACY_PLAN_ENTRY,
  LEGACY_LIGHT_ENTRY,
  LEGACY_FULL_ENTRY,
])

/** Display name for any template id, including legacy Plan runs. */
export function workflowTemplateName(templateId: string): string {
  const entry = WORKFLOW_DISPLAY_CATALOG.find(candidate => candidate.id === templateId)

  return entry?.name ?? templateId
}

/** The v2 template preserved solely for Plan recovery; never returned by the catalog. */
export const LEGACY_PLAN_TEMPLATE = PLAN_TEMPLATE

/** The v3 templates preserved for Light/Full recovery; never returned by the catalog. */
export const LEGACY_LIGHT_TEMPLATE = LIGHT_TEMPLATE

export const LEGACY_FULL_TEMPLATE = FULL_TEMPLATE

/**
 * Decide whether a start request is supported. The UI and the host call the
 * same function; the host never trusts the UI's verdict.
 *
 * Precedence: template, then approval mode, then session mode. Only the
 * startable Light/Full v4 templates are accepted with `auto` or `human`; the
 * preserved v2/v3 templates are refused with `unsupported-template`.
 */
export function checkStartSupport(input: StartSupportInput): StartSupport {
  const entry = WORKFLOW_DISPLAY_CATALOG.find(candidate => candidate.id === input.templateId)

  if (entry === undefined) {
    return {
      ok: false,
      code: 'unsupported-template',
      message: `Unknown workflow template "${input.templateId}".`,
    }
  }

  if (!entry.executable) {
    return { ok: false, code: 'unsupported-template', message: entry.reason }
  }

  if (input.approvalMode !== 'auto' && input.approvalMode !== 'human') {
    return {
      ok: false,
      code: 'unsupported-approval',
      message: `Approval mode "${input.approvalMode}" is not supported; use "auto" or "human".`,
    }
  }

  if (input.sessionMode !== 'new') {
    return {
      ok: false,
      code: 'unsupported-session',
      message: `Session mode "${input.sessionMode}" is not supported; only a new session ("new") is supported.`,
    }
  }

  return { ok: true }
}
