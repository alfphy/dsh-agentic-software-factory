import type { FactoryTranslate } from '../locale.ts';
export interface ModelOption {
    readonly provider: string;
    readonly model: string;
    readonly name?: string | undefined;
}
export interface ModelSelectorProps {
    readonly id: string;
    readonly label: string;
    readonly value: string | undefined;
    readonly models: readonly ModelOption[];
    readonly loading: boolean;
    readonly error: string | null;
    readonly disabled?: boolean | undefined;
    readonly onChange: (value: string | undefined) => void;
    readonly onRetry: () => void;
    readonly t: FactoryTranslate;
}
/**
 * Shared agent model selector. Uses a native select so keyboard and form
 * semantics work, groups options by provider, keeps an unsupported current
 * value visible, and exposes loading/error/retry states.
 */
export declare function ModelSelector(props: ModelSelectorProps): import("react").DetailedReactHTMLElement<{
    className: string;
}, HTMLElement>;
