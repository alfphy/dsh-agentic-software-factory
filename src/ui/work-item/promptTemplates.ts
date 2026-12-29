import type { FactoryLocaleKey, FactoryTranslate } from '../locale.ts'

/**
 * Authoring aids for a new Work Item's Description.
 *
 * These are UI-only: the template writes an editable scaffold into the
 * Description and is never stored. They are unrelated to the Run domain's
 * workflow templates (Full, Light, Plan).
 */
export type PromptTemplateId = 'freeform' | 'basic'

export interface PromptTemplateDescriptor {
  readonly id: PromptTemplateId
  readonly labelKey: FactoryLocaleKey
  readonly descriptionKey: FactoryLocaleKey
  /** Locale key of the scaffold inserted into Description; null for no scaffold. */
  readonly scaffoldKey: FactoryLocaleKey | null
}

const FREE_FORM_TEMPLATE: PromptTemplateDescriptor = Object.freeze({
  id: 'freeform',
  labelKey: 'workItem.template.freeform',
  descriptionKey: 'workItem.template.freeformHint',
  scaffoldKey: null,
})

const BASIC_TEMPLATE: PromptTemplateDescriptor = Object.freeze({
  id: 'basic',
  labelKey: 'workItem.template.basic',
  descriptionKey: 'workItem.template.basicHint',
  scaffoldKey: 'workItem.template.basicScaffold',
})

export const PROMPT_TEMPLATES: readonly PromptTemplateDescriptor[] = Object.freeze([
  FREE_FORM_TEMPLATE,
  BASIC_TEMPLATE,
])

export function promptTemplateById(id: PromptTemplateId): PromptTemplateDescriptor {
  return id === 'basic' ? BASIC_TEMPLATE : FREE_FORM_TEMPLATE
}

/** Build the editable scaffold for a template in the current UI locale. */
export function promptScaffold(id: PromptTemplateId, t: FactoryTranslate): string | null {
  const { scaffoldKey } = promptTemplateById(id)

  return scaffoldKey === null ? null : t(scaffoldKey)
}
