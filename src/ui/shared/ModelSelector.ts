import { createElement } from 'react'
import type { FactoryTranslate } from '../locale.ts'

export interface ModelOption {
  readonly provider: string
  readonly model: string
  readonly name?: string | undefined
}

export interface ModelSelectorProps {
  readonly id: string
  readonly label: string
  readonly value: string | undefined
  readonly models: readonly ModelOption[]
  readonly loading: boolean
  readonly error: string | null
  readonly disabled?: boolean | undefined
  readonly onChange: (value: string | undefined) => void
  readonly onRetry: () => void
  readonly t: FactoryTranslate
}

function modelKey(option: ModelOption): string {
  return `${option.provider}/${option.model}`
}

function optionLabel(option: ModelOption): string {
  const key = modelKey(option)

  return option.name === undefined ? key : `${option.name} (${key})`
}

/**
 * Shared agent model selector. Uses a native select so keyboard and form
 * semantics work, groups options by provider, keeps an unsupported current
 * value visible, and exposes loading/error/retry states.
 */
export function ModelSelector(props: ModelSelectorProps) {
  const { id, label, value, models, loading, error, disabled, onChange, onRetry, t } = props
  const providers = new Map<string, ModelOption[]>()
  const keys = new Set<string>()

  for (const option of models) {
    const key = modelKey(option)

    keys.add(key)

    const group = providers.get(option.provider)

    if (group === undefined) providers.set(option.provider, [option])
    else group.push(option)
  }

  const unsupported = value !== undefined && !keys.has(value)
  const groups: ReturnType<typeof createElement>[] = []

  for (const [provider, options] of providers) {
    groups.push(
      createElement(
        'optgroup',
        { key: provider, label: provider },
        options.map(option =>
          createElement('option', { key: modelKey(option), value: modelKey(option) }, optionLabel(option)),
        ),
      ),
    )
  }

  return createElement(
    'div',
    { className: 'sf-field sf-model-selector' },
    createElement('label', { className: 'sf-field-label', htmlFor: id }, label),
    loading
      ? createElement('p', { className: 'sf-field-help', role: 'status' }, t('run.modelsLoading'))
      : error !== null
        ? createElement(
            'div',
            { className: 'sf-plan-disapprove' },
            createElement('p', { className: 'sf-error', role: 'alert' }, error || t('run.modelsError')),
            createElement(
              'button',
              { type: 'button', className: 'sf-btn sf-btn-secondary', onClick: onRetry },
              t('run.modelsRetry'),
            ),
          )
        : createElement(
            'select',
            {
              id,
              className: 'sf-input',
              value: value ?? '',
              disabled: disabled === true,
              'aria-busy': loading,
              onChange: (event: { target: { value: string } }) => {
                onChange(event.target.value === '' ? undefined : event.target.value)
              },
            },
            createElement('option', { value: '' }, t('run.modelDefault')),
            unsupported
              ? createElement('option', { key: 'unsupported', value: value }, `${value} — unsupported`)
              : null,
            groups,
          ),
  )
}
