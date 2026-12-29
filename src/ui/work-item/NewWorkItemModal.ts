import { createElement, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { workItemDraftErrors, type WorkItemDraft } from '../../factory/work-item/index.ts'
import type { FactoryTranslate } from '../locale.ts'
import { CloseIcon } from '../shared/icons.ts'
import {
  PROMPT_TEMPLATES,
  promptScaffold,
  promptTemplateById,
  type PromptTemplateId,
} from './promptTemplates.ts'

export interface NewWorkItemModalProps {
  readonly t: FactoryTranslate
  readonly onClose: () => void
  /** Returns false when the store rejected the draft. */
  readonly onCreate: (draft: WorkItemDraft) => boolean
}

/**
 * Modal form for a new work item. Only title and description are collected;
 * the prompt template is an authoring aid that writes text into Description
 * and is never stored. Run setup is chosen later, in the New run dialog.
 */
export function NewWorkItemModal(props: NewWorkItemModalProps) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [templateId, setTemplateId] = useState<PromptTemplateId>('freeform')
  const [pendingTemplate, setPendingTemplate] = useState<PromptTemplateId | null>(null)
  const [failed, setFailed] = useState(false)
  const titleRef = useRef<HTMLInputElement | null>(null)
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null)
  const errors = workItemDraftErrors({ title, description })
  const canCreate = !errors.title && !errors.description
  const template = promptTemplateById(templateId)

  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return

      event.preventDefault()
      props.onClose()
    }

    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  })

  const chooseTemplate = (nextId: PromptTemplateId) => {
    setFailed(false)

    if (nextId === 'freeform') {
      setTemplateId('freeform')
      setPendingTemplate(null)

      return
    }

    const scaffold = promptScaffold(nextId, props.t)

    if (scaffold === null) {
      setTemplateId(nextId)
      setPendingTemplate(null)

      return
    }

    if (description.length === 0) {
      setDescription(scaffold)
      setTemplateId(nextId)
      setPendingTemplate(null)
      descriptionRef.current?.focus()

      return
    }

    if (description === scaffold) {
      setTemplateId(nextId)
      setPendingTemplate(null)

      return
    }

    setPendingTemplate(nextId)
  }

  const replaceDescription = () => {
    if (pendingTemplate === null) return

    const scaffold = promptScaffold(pendingTemplate, props.t)

    if (scaffold !== null) setDescription(scaffold)

    setTemplateId(pendingTemplate)
    setPendingTemplate(null)
    setFailed(false)
    descriptionRef.current?.focus()
  }

  const keepDescription = () => {
    setPendingTemplate(null)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!canCreate) return

    const created = props.onCreate({ title, description })

    if (!created) setFailed(true)
  }

  return createElement(
    'div',
    {
      className: 'sf-modal-backdrop',
      onClick: event => {
        if (event.target === event.currentTarget) props.onClose()
      },
    },
    createElement(
      'div',
      {
        className: 'sf-panel sf-modal sf-modal-sm',
        id: 'sf-new-work-item',
        role: 'dialog',
        'aria-modal': true,
        'aria-labelledby': 'sf-new-work-item-heading',
      },
      createElement(
        'header',
        { className: 'sf-modal-head' },
        createElement(
          'div',
          null,
          createElement(
            'h2',
            { className: 'sf-modal-title', id: 'sf-new-work-item-heading' },
            props.t('workItem.new'),
          ),
          createElement('p', { className: 'sf-modal-sub' }, props.t('workItem.newHint')),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-modal-close',
            'aria-label': props.t('action.close'),
            onClick: props.onClose,
          },
          createElement(CloseIcon, { size: 14 }),
        ),
      ),
      createElement(
        'form',
        { className: 'sf-form-stack', onSubmit: submit, noValidate: true },
        createElement(
          'div',
          { className: 'sf-field' },
          createElement(
            'label',
            { className: 'sf-field-label', htmlFor: 'sf-new-work-item-title' },
            props.t('workItem.titleLabel'),
          ),
          createElement('input', {
            id: 'sf-new-work-item-title',
            ref: titleRef,
            className: 'sf-input',
            type: 'text',
            value: title,
            required: true,
            autoComplete: 'off',
            placeholder: props.t('workItem.titlePlaceholder'),
            onChange: event => {
              setTitle(event.target.value)
              setFailed(false)
            },
          }),
        ),
        createElement(
          'div',
          { className: 'sf-field' },
          createElement(
            'label',
            { className: 'sf-field-label', htmlFor: 'sf-new-work-item-template' },
            props.t('workItem.template.label'),
          ),
          createElement(
            'select',
            {
              id: 'sf-new-work-item-template',
              className: 'sf-input',
              value: templateId,
              onChange: (event: ChangeEvent<HTMLSelectElement>) => {
                chooseTemplate(event.target.value === 'basic' ? 'basic' : 'freeform')
              },
            },
            PROMPT_TEMPLATES.map(option =>
              createElement('option', { key: option.id, value: option.id }, props.t(option.labelKey)),
            ),
          ),
          createElement('p', { className: 'sf-field-help' }, props.t(template.descriptionKey)),
        ),
        createElement(
          'div',
          { className: 'sf-field' },
          createElement(
            'label',
            { className: 'sf-field-label', htmlFor: 'sf-new-work-item-description' },
            props.t('workItem.descriptionLabel'),
          ),
          createElement('textarea', {
            id: 'sf-new-work-item-description',
            ref: descriptionRef,
            className: 'sf-input sf-textarea',
            rows: 4,
            value: description,
            required: true,
            placeholder: props.t('workItem.descriptionPlaceholder'),
            onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
              setDescription(event.target.value)
              setFailed(false)
            },
          }),
          pendingTemplate === null
            ? null
            : createElement(
                'div',
                { className: 'sf-template-confirm', role: 'status' },
                createElement(
                  'p',
                  { className: 'sf-template-confirm-text' },
                  props.t('workItem.template.replaceConfirm'),
                ),
                createElement(
                  'div',
                  { className: 'sf-template-confirm-actions' },
                  createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'sf-btn sf-btn-secondary',
                      onClick: keepDescription,
                    },
                    props.t('workItem.template.keep'),
                  ),
                  createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'sf-btn sf-btn-primary',
                      onClick: replaceDescription,
                    },
                    props.t('workItem.template.replace'),
                  ),
                ),
              ),
        ),
        createElement('p', { className: 'sf-field-help' }, props.t('workItem.requiredHint')),
        createElement('p', { className: 'sf-field-help' }, props.t('workItem.template.hint')),
        failed ? createElement('p', { className: 'sf-error' }, props.t('workItem.createError')) : null,
        createElement(
          'footer',
          { className: 'sf-panel-foot sf-modal-foot' },
          createElement(
            'button',
            { type: 'button', className: 'sf-btn sf-btn-secondary', onClick: props.onClose },
            props.t('action.cancel'),
          ),
          createElement(
            'button',
            { type: 'submit', className: 'sf-btn sf-btn-primary', disabled: !canCreate },
            props.t('workItem.create'),
          ),
        ),
      ),
    ),
  )
}
