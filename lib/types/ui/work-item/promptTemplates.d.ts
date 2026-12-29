import type { FactoryLocaleKey, FactoryTranslate } from '../locale.ts';
/**
 * Authoring aids for a new Work Item's Description.
 *
 * These are UI-only: the template writes an editable scaffold into the
 * Description and is never stored. They are unrelated to the Run domain's
 * workflow templates (Full, Light, Plan).
 */
export type PromptTemplateId = 'freeform' | 'basic';
export interface PromptTemplateDescriptor {
    readonly id: PromptTemplateId;
    readonly labelKey: FactoryLocaleKey;
    readonly descriptionKey: FactoryLocaleKey;
    /** Locale key of the scaffold inserted into Description; null for no scaffold. */
    readonly scaffoldKey: FactoryLocaleKey | null;
}
export declare const PROMPT_TEMPLATES: readonly PromptTemplateDescriptor[];
export declare function promptTemplateById(id: PromptTemplateId): PromptTemplateDescriptor;
/** Build the editable scaffold for a template in the current UI locale. */
export declare function promptScaffold(id: PromptTemplateId, t: FactoryTranslate): string | null;
