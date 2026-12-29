import {
  createElement,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { WORKFLOW_CATALOG, checkStartSupport } from '../../factory/workflow/catalog.ts'
import type { TemplateId } from '../../factory/workflow/contracts.ts'
import type { PlanSupport } from '../../factory/workflow/plan.ts'
import type { GitHubAvailability } from '../../factory/execution/ports.ts'
import type { WorkItem } from '../../factory/work-item/index.ts'
import type { FactoryLocaleKey, FactoryTranslate } from '../locale.ts'
import { CheckIcon, ChevronIcon, CloseIcon } from '../shared/icons.ts'
import { ModelSelector } from '../shared/ModelSelector.ts'
import { relativeAge } from './relativeAge.ts'
import { startSupportReasonKey, type RunStartFailure } from './runStart.ts'
import {
  checkSessionSelection,
  dialogSessionOptions,
  type SessionDialogInput,
} from './sessionCatalog.ts'

/** Approval choices the dialog exposes; M1 starts only automatic approval. */
export type RunApprovalMode = 'auto' | 'human'

/** Session choices the dialog exposes; M1 starts only a new session. */
export type RunSessionChoice =
  | { readonly mode: 'new' }
  | { readonly mode: 'existing'; readonly sessionId: string }

/** The execution choices collected by the New run dialog for one run. */
export interface RunSetup {
  readonly prompt: string
  readonly templateId: TemplateId
  readonly approvalMode: RunApprovalMode
  readonly session: RunSessionChoice
  readonly roleModels: Readonly<Record<string, string>>
  readonly delivery: {
    readonly mode: 'local' | 'github-pr'
    readonly draft?: boolean
    readonly baseBranch?: string
  }
}

/** Outcome of FactoryShell's Start-time recheck and host start call. */
export type RunStartOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly failure: RunStartFailure }

export interface NewRunModalProps {
  readonly workItem: WorkItem
  readonly t: FactoryTranslate
  readonly onClose: () => void
  /** Live linked-workspace session state: options and validation. */
  readonly sessionCatalog: SessionDialogInput
  /** Host model/preset catalog loader for Roles & models. */
  readonly loadAgentSupport?: (() => Promise<PlanSupport>) | undefined
  /** Host GitHub availability loader for the delivery selector. */
  readonly loadGitHub?: (() => Promise<GitHubAvailability>) | undefined
  /** Resolves true when the host accepted the run and the dialog may close. */
  readonly onStart: (setup: RunSetup) => RunStartOutcome | Promise<RunStartOutcome>
}

const APPROVAL_OPTIONS: readonly { readonly id: RunApprovalMode; readonly label: FactoryLocaleKey }[] = [
  { id: 'auto', label: 'run.approvalAuto' },
  { id: 'human', label: 'run.approvalHuman' },
]

const START_FAILURE_KEYS: Record<RunStartFailure, FactoryLocaleKey> = {
  stale: 'run.startErrorStale',
  conflict: 'run.startErrorConflict',
  precondition: 'run.startErrorPrecondition',
  unavailable: 'run.startErrorUnavailable',
  generic: 'run.startError',
}

interface SessionOptionRow {
  readonly key: string
  readonly optionId: string
  readonly title: string
  readonly meta: string | null
  readonly running: boolean
  readonly selected: boolean
  readonly disabled: boolean
  readonly onSelect: () => void
  readonly t: FactoryTranslate
}

function sessionOptionRow(row: SessionOptionRow) {
  return createElement(
    'button',
    {
      key: row.key,
      type: 'button',
      id: row.optionId,
      role: 'option',
      className: row.selected ? 'sf-session-option is-selected' : 'sf-session-option',
      'aria-selected': row.selected,
      disabled: row.disabled,
      onClick: row.onSelect,
    },
    createElement(
      'span',
      { className: 'sf-session-option-main' },
      createElement('span', { className: 'sf-session-option-title' }, row.title),
      row.running
        ? createElement('span', { className: 'sf-session-badge' }, row.t('run.sessionRunning'))
        : null,
    ),
    row.meta === null
      ? null
      : createElement('span', { className: 'sf-session-option-meta' }, row.meta),
  )
}

/**
 * New run dialog, opened from a work item's Run action.
 *
 * The prompt pre-fills from the work item description. The template choices
 * are the startable workflow catalog (Light is the default; Full is
 * available; legacy Plan/Light v3/Full v3 runs are not offered), approval is
 * Auto or Human (Auto is the default; Human waits at the plan gate), and the session
 * choice starts as a new session for this run (not remembered across openings).
 * `checkStartSupport` decides whether the current combination can start: an
 * unsupported choice shows its reason inline and disables Start, and the host
 * still rechecks it. Closing the dialog never touches the work item or any
 * DSH session.
 */
export function NewRunModal(props: NewRunModalProps) {
  const { workItem, t } = props
  const [prompt, setPrompt] = useState(workItem.description)
  const [templateId, setTemplateId] = useState<TemplateId>('light')
  const [approvalMode, setApprovalMode] = useState<RunApprovalMode>('auto')
  const [sessionChoice, setSessionChoice] = useState<RunSessionChoice>({ mode: 'new' })
  const [sessionQuery, setSessionQuery] = useState('')
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false)
  const [startFailure, setStartFailure] = useState<RunStartFailure | null>(null)
  const [starting, setStarting] = useState(false)
  const startingRef = useRef(false)
  const promptRef = useRef<HTMLTextAreaElement | null>(null)
  const sessionMenuRef = useRef<HTMLDivElement | null>(null)
  const sessionSearchRef = useRef<HTMLInputElement | null>(null)
  const sessionTriggerRef = useRef<HTMLButtonElement | null>(null)
  const sessionListRef = useRef<HTMLDivElement | null>(null)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const restoreSessionFocus = useRef(false)
  const menuWasOpen = useRef(false)
  const [agentSupport, setAgentSupport] = useState<PlanSupport | null>(null)
  const [supportLoading, setSupportLoading] = useState(props.loadAgentSupport !== undefined)
  const [supportError, setSupportError] = useState<string | null>(null)
  const [github, setGitHub] = useState<GitHubAvailability | null>(null)
  const [githubLoading, setGithubLoading] = useState(props.loadGitHub !== undefined)
  const [roleModels, setRoleModels] = useState<Readonly<Record<string, string>>>({})
  const [deliveryMode, setDeliveryMode] = useState<'local' | 'github-pr'>('local')
  const [draft, setDraft] = useState(false)

  const applyAgentSupport = (value: PlanSupport): void => {
    setAgentSupport(value)
    setSupportError(null)
    setSupportLoading(false)
  }

  const reloadAgentSupport = (): void => {
    const loader = props.loadAgentSupport

    if (loader === undefined) return

    setSupportLoading(true)
    setSupportError(null)

    void loader()
      .then(applyAgentSupport)
      .catch(() => {
        setSupportError(t('run.modelsError'))
        setSupportLoading(false)
      })
  }

  const setRoleModel = (role: string, value: string | undefined): void => {
    setRoleModels(current => {
      const next: Record<string, string> = {}

      for (const [key, model] of Object.entries(current)) {
        if (key !== role) next[key] = model
      }

      if (value !== undefined && value.length > 0) next[role] = value

      return next
    })
  }

  useEffect(() => {
    let active = true

    if (props.loadAgentSupport !== undefined) {
      void props
        .loadAgentSupport()
        .then(value => {
          if (active) applyAgentSupport(value)
        })
        .catch(() => {
          if (!active) return

          setSupportError(t('run.modelsError'))
          setSupportLoading(false)
        })
    }

    if (props.loadGitHub !== undefined) {
      void props
        .loadGitHub()
        .then(value => {
          if (!active) return

          setGitHub(value)
          setGithubLoading(false)
        })
        .catch(() => {
          if (!active) return

          setGitHub(null)
          setGithubLoading(false)
        })
    }

    return () => {
      active = false
    }
  }, [])

  const support = checkStartSupport({
    templateId,
    approvalMode,
    sessionMode: sessionChoice.mode,
  })

  const supportReason = support.ok ? null : t(startSupportReasonKey(support.code))
  const selectedTemplate = WORKFLOW_CATALOG.find(entry => entry.id === templateId) ?? null

  const templateStages =
    selectedTemplate !== null && selectedTemplate.executable ? selectedTemplate.stages : null

  const sessionOptions = dialogSessionOptions(props.sessionCatalog)
  const selectedSessionId = sessionChoice.mode === 'existing' ? sessionChoice.sessionId : null

  const selection =
    selectedSessionId === null
      ? null
      : checkSessionSelection(props.sessionCatalog, selectedSessionId)

  const selectedTitle =
    sessionChoice.mode === 'new'
      ? t('run.sessionNew')
      : selection?.summary?.displayTitle ?? sessionChoice.sessionId

  const selectedRunning =
    sessionChoice.mode === 'existing' && selection?.summary?.running === true

  const selectedInvalid = selection !== null && !selection.selectable
  const selectedAvailable = selection === null || selection.selectable
  const query = sessionQuery.trim().toLowerCase()

  const matchingOptions =
    query.length === 0
      ? sessionOptions
      : sessionOptions.filter(option => {
          const title = option.title.toLowerCase()
          const id = option.sessionId.toLowerCase()

          return title.includes(query) || id.includes(query)
        })

  const selectedInMatches =
    selectedSessionId !== null && matchingOptions.some(option => option.sessionId === selectedSessionId)

  const showPinnedSelection = selection !== null && !selectedInMatches
  const noMatches = sessionOptions.length > 0 && query.length > 0 && matchingOptions.length === 0

  const githubReady =
    github !== null &&
    github.gh.installed &&
    github.gh.authenticated &&
    github.repository !== null &&
    github.branch !== null &&
    github.branches.includes(github.branch)

  const deliveryBlockedReason = githubLoading
    ? t('run.modelsLoading')
    : github !== null && github.gh.installed === false
      ? github.gh.message ?? t('run.deliveryUnavailable')
      : github !== null && github.gh.authenticated === false
        ? github.gh.message ?? t('run.deliveryUnavailable')
        : github !== null && github.repository === null
          ? github.message ?? t('run.deliveryUnavailable')
          : t('run.deliveryUnavailable')

  const canStart =
    !starting &&
    prompt.trim().length > 0 &&
    support.ok &&
    selectedAvailable &&
    (deliveryMode === 'local' || githubReady)

  const workflowRoles: readonly {
    readonly id: string
    readonly labelKey: FactoryLocaleKey
  }[] = [
    { id: 'planner', labelKey: 'run.role.planner' },
    { id: 'reviewer', labelKey: 'run.role.reviewer' },
    { id: 'implementer', labelKey: 'run.role.implementer' },
  ]

  useEffect(() => {
    promptRef.current?.focus()
  }, [])

  const clearFailure = () => {
    setStartFailure(null)
  }

  const closeSessionMenu = (restoreFocus = false) => {
    if (restoreFocus) restoreSessionFocus.current = true

    setSessionMenuOpen(false)
    setSessionQuery('')
  }

  const toggleSessionMenu = () => {
    if (sessionMenuOpen) closeSessionMenu()
    else setSessionMenuOpen(true)
  }

  const chooseNewSession = () => {
    setSessionChoice({ mode: 'new' })
    clearFailure()
    closeSessionMenu(true)
  }

  const chooseSession = (sessionId: string) => {
    setSessionChoice({ mode: 'existing', sessionId })
    clearFailure()
    closeSessionMenu(true)
  }

  const requestClose = () => {
    if (startingRef.current) return

    props.onClose()
  }

  const start = async () => {
    const trimmed = prompt.trim()

    if (
      trimmed.length === 0 ||
      startingRef.current ||
      !support.ok ||
      !selectedAvailable ||
      (deliveryMode === 'github-pr' && !githubReady)
    ) {
      return
    }

    closeSessionMenu()
    startingRef.current = true
    setStartFailure(null)
    setStarting(true)

    let outcome: RunStartOutcome

    try {
      const roleModelPayload: Record<string, string> = {}

      for (const [role, model] of Object.entries(roleModels)) {
        if (model.length > 0) roleModelPayload[role] = model
      }

      const delivery =
        deliveryMode === 'github-pr' && github !== null && github.branch !== null
          ? { mode: 'github-pr' as const, draft, baseBranch: github.branch }
          : { mode: 'local' as const }

      outcome = await props.onStart({
        prompt: trimmed,
        templateId,
        approvalMode,
        session: sessionChoice,
        roleModels: roleModelPayload,
        delivery,
      })
    } catch {
      outcome = { ok: false, failure: 'unavailable' }
    }

    if (!outcome.ok) {
      startingRef.current = false
      setStartFailure(outcome.failure)
      setStarting(false)
    }
  }

  useEffect(() => {
    if (sessionMenuOpen) sessionSearchRef.current?.focus()
  }, [sessionMenuOpen])

  useEffect(() => {
    if (menuWasOpen.current && !sessionMenuOpen && restoreSessionFocus.current) {
      restoreSessionFocus.current = false
      sessionTriggerRef.current?.focus()
    }

    menuWasOpen.current = sessionMenuOpen
  }, [sessionMenuOpen])

  const moveSessionFocus = (direction: number | 'first' | 'last') => {
    const list = sessionListRef.current

    if (list === null) return

    const options = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="option"]:not([disabled])'))

    if (options.length === 0) return

    const active = document.activeElement
    const current = active instanceof HTMLButtonElement ? options.indexOf(active) : -1
    let next: number

    if (direction === 'first') next = 0
    else if (direction === 'last') next = options.length - 1
    else if (current === -1) next = direction > 0 ? 0 : options.length - 1
    else next = (current + direction + options.length) % options.length

    options[next]?.focus()
  }

  useEffect(() => {
    if (!sessionMenuOpen) return

    const onMouseDown = (event: MouseEvent) => {
      const menu = sessionMenuRef.current

      if (menu === null || !event.composedPath().includes(menu)) {
        setSessionMenuOpen(false)
        setSessionQuery('')
      }
    }

    document.addEventListener('mousedown', onMouseDown)

    return () => {
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [sessionMenuOpen])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()

        if (sessionMenuOpen) {
          closeSessionMenu(true)

          return
        }

        requestClose()

        return
      }

      if (event.key === 'Tab') {
        const root = modalRef.current

        if (root !== null) {
          const focusable = Array.from(
            root.querySelectorAll<HTMLElement>(
              'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          )

          if (focusable.length > 0) {
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            const active = document.activeElement

            if (first !== undefined && last !== undefined) {
              if (!event.shiftKey && active === last) {
                event.preventDefault()
                first.focus()
              } else if (event.shiftKey && (active === first || !root.contains(active))) {
                event.preventDefault()
                last.focus()
              } else if (!root.contains(active)) {
                event.preventDefault()
                first.focus()
              }
            }
          }
        }
      }

      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        void start()
      }
    }

    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  })

  return createElement(
    'div',
    {
      className: 'sf-modal-backdrop',
      onClick: event => {
        if (event.target === event.currentTarget) requestClose()
      },
    },
    createElement(
      'div',
      {
        className: 'sf-panel sf-modal',
        ref: modalRef,
        id: 'sf-new-run',
        role: 'dialog',
        'aria-modal': true,
        'aria-labelledby': 'sf-new-run-heading',
      },
      createElement(
        'header',
        { className: 'sf-modal-head' },
        createElement(
          'div',
          { className: 'sf-modal-head-copy' },
          createElement(
            'h2',
            { className: 'sf-modal-title', id: 'sf-new-run-heading' },
            t('run.newTitle'),
          ),
          createElement(
            'p',
            { className: 'sf-modal-sub' },
            createElement('span', { className: 'sf-mono' }, t('workItem.ref', { number: String(workItem.number) })),
            createElement('span', { className: 'sf-meta-sep', 'aria-hidden': true }, '·'),
            createElement('span', { className: 'sf-modal-sub-title' }, workItem.title),
          ),
        ),
        createElement(
          'div',
          { className: 'sf-modal-head-actions' },
          createElement(
            'button',
            {
              type: 'button',
              className: 'sf-modal-close',
              'aria-label': t('run.close'),
              disabled: starting,
              onClick: requestClose,
            },
            createElement(CloseIcon, { size: 14 }),
          ),
        ),
      ),
      createElement('p', { className: 'sf-field-help sf-modal-hint' }, t('run.newHint')),
      createElement(
        'div',
        { className: 'sf-form-stack' },
        createElement(
          'div',
          { className: 'sf-field' },
          createElement(
            'div',
            { className: 'sf-field-head' },
            createElement('label', { className: 'sf-field-label', htmlFor: 'sf-new-run-prompt' }, t('run.promptLabel')),
            createElement('span', { className: 'sf-field-hint' }, t('run.promptHint')),
          ),
          createElement('textarea', {
            id: 'sf-new-run-prompt',
            ref: promptRef,
            disabled: starting,
            className: 'sf-input sf-textarea',
            rows: 3,
            value: prompt,
            placeholder: t('run.promptPlaceholder'),
            onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
              setPrompt(event.target.value)
              clearFailure()
            },
          }),
        ),
        createElement(
          'section',
          { className: 'sf-field', 'aria-labelledby': 'sf-new-run-session-label' },
          createElement(
            'div',
            { className: 'sf-field-head' },
            createElement(
              'h3',
              { className: 'sf-field-label', id: 'sf-new-run-session-label' },
              t('run.sessionLabel'),
            ),
            createElement('span', { className: 'sf-field-hint' }, t('run.sessionHint')),
          ),
          createElement(
            'div',
            { className: 'sf-session-dropdown', ref: sessionMenuRef },
            createElement(
              'button',
              {
                type: 'button',
                id: 'sf-new-run-session-trigger',
                ref: sessionTriggerRef,
                className: `sf-session-trigger${sessionMenuOpen ? ' is-open' : ''}${
                  selectedInvalid ? ' is-invalid' : ''
                }`,
                'aria-haspopup': 'listbox',
                'aria-expanded': sessionMenuOpen,
                'aria-controls': sessionMenuOpen ? 'sf-new-run-session-list' : undefined,
                'aria-labelledby': 'sf-new-run-session-label sf-new-run-session-value',
                disabled: starting,
                onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
                  if (event.key === 'ArrowDown' && !sessionMenuOpen) {
                    event.preventDefault()
                    setSessionMenuOpen(true)
                  }
                },
                onClick: toggleSessionMenu,
              },
              createElement(
                'span',
                { className: 'sf-session-trigger-main' },
                createElement(
                  'span',
                  { id: 'sf-new-run-session-value', className: 'sf-session-trigger-value' },
                  selectedTitle,
                ),
                selectedRunning
                  ? createElement('span', { className: 'sf-session-badge' }, t('run.sessionRunning'))
                  : null,
              ),
              createElement(
                'span',
                { className: 'sf-session-trigger-chevron', 'aria-hidden': true },
                createElement(ChevronIcon, { size: 14 }),
              ),
            ),
            sessionMenuOpen
              ? createElement(
                  'div',
                  { className: 'sf-session-menu' },
                  sessionOptions.length === 0
                    ? null
                  : createElement('input', {
                        id: 'sf-new-run-session-search',
                        ref: sessionSearchRef,
                        className: 'sf-input sf-session-search',
                        type: 'search',
                        value: sessionQuery,
                        placeholder: t('run.sessionSearch'),
                        'aria-label': t('run.sessionSearchLabel'),
                        'aria-controls': 'sf-new-run-session-list',
                        autoComplete: 'off',
                        disabled: starting,
                        onChange: (event: ChangeEvent<HTMLInputElement>) => {
                          setSessionQuery(event.target.value)
                        },
                      }),
                  createElement(
                    'div',
                    {
                      className: 'sf-session-list',
                      id: 'sf-new-run-session-list',
                      role: 'listbox',
                      'aria-label': t('run.sessionLabel'),
                      ref: sessionListRef,
                      onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => {
                        if (event.key === 'ArrowDown') {
                          event.preventDefault()
                          moveSessionFocus(1)
                        } else if (event.key === 'ArrowUp') {
                          event.preventDefault()
                          moveSessionFocus(-1)
                        } else if (event.key === 'Home') {
                          event.preventDefault()
                          moveSessionFocus('first')
                        } else if (event.key === 'End') {
                          event.preventDefault()
                          moveSessionFocus('last')
                        }
                      },
                    },
                    sessionOptionRow({
                      key: 'new',
                      optionId: 'sf-session-option-new',
                      title: t('run.sessionNew'),
                      meta: null,
                      running: false,
                      selected: sessionChoice.mode === 'new',
                      disabled: starting,
                      onSelect: chooseNewSession,
                      t,
                    }),
                    showPinnedSelection && selection !== null
                      ? sessionOptionRow({
                          key: 'selected',
                          optionId: 'sf-session-option-selected',
                          title: selection.summary?.displayTitle ?? selection.sessionId,
                          meta:
                            selection.summary === null
                              ? null
                              : relativeAge(selection.summary.updatedAt, t),
                          running: selection.summary?.running ?? false,
                          selected: true,
                          disabled: starting || !selection.selectable,
                          onSelect: () => chooseSession(selection.sessionId),
                          t,
                        })
                      : null,
                    matchingOptions.map(option =>
                      sessionOptionRow({
                        key: option.sessionId,
                        optionId: `sf-session-option-${option.sessionId}`,
                        title: option.title,
                        meta: relativeAge(option.updatedAt, t),
                        running: option.running,
                        selected: option.sessionId === selectedSessionId,
                        disabled: starting || !option.selectable,
                        onSelect: () => chooseSession(option.sessionId),
                        t,
                      }),
                    ),
                  ),
                  sessionOptions.length === 0
                    ? createElement('p', { className: 'sf-session-menu-note' }, t('run.sessionNoExisting'))
                    : null,
                  noMatches
                    ? createElement('p', { className: 'sf-session-menu-note' }, t('run.sessionNoMatches'))
                    : null,
                )
              : null,
          ),
          sessionOptions.length === 0 && !sessionMenuOpen
            ? createElement('p', { className: 'sf-field-help' }, t('run.sessionNoExisting'))
            : null,
          createElement(
            'p',
            { className: 'sf-field-help' },
            t(sessionChoice.mode === 'new' ? 'run.sessionNewHint' : 'run.sessionExistingHint'),
          ),
          selection !== null && !selection.selectable
            ? createElement(
                'p',
                { className: 'sf-error', role: 'status' },
                t('run.sessionStale'),
              )
            : null,
        ),
        createElement(
          'section',
          { className: 'sf-field', 'aria-labelledby': 'sf-new-run-template-label' },
          createElement(
            'div',
            { className: 'sf-field-head' },
            createElement(
              'h3',
              { className: 'sf-field-label', id: 'sf-new-run-template-label' },
              t('run.templateLabel'),
            ),
          ),
          createElement(
            'div',
            {
              className: 'sf-template-options',
              role: 'group',
              'aria-labelledby': 'sf-new-run-template-label',
            },
            WORKFLOW_CATALOG.map(option =>
              createElement(
                'button',
                {
                  key: option.id,
                  type: 'button',
                  className: 'sf-template-option',
                  'aria-pressed': option.id === templateId,
                  disabled: starting,
                  onClick: () => {
                    clearFailure()
                    setTemplateId(option.id)
                  },
                },
                createElement('span', { className: 'sf-template-name' }, option.name),
                createElement(
                  'span',
                  { className: 'sf-template-meta' },
                  option.executable
                    ? t('run.stageCount', { count: String(option.stages.length) })
                    : t('run.templateUnavailable'),
                ),
                createElement(
                  'span',
                  { className: 'sf-template-check', 'aria-hidden': true },
                  createElement(CheckIcon, { size: 16 }),
                ),
              ),
            ),
          ),
          templateStages === null
            ? null
            : createElement(
                'div',
                { className: 'sf-stage-path', 'aria-live': 'polite' },
                templateStages.map((stage, index) =>
                  createElement(
                    'span',
                    { key: stage.id },
                    stage.name,
                    index < templateStages.length - 1
                      ? createElement('span', { className: 'sf-stage-path-arrow', 'aria-hidden': true }, ' ›')
                      : null,
                  ),
                ),
              ),
        ),
        createElement(
          'section',
          { className: 'sf-field', 'aria-labelledby': 'sf-new-run-approval-label' },
          createElement(
            'div',
            { className: 'sf-field-head' },
            createElement(
              'h3',
              { className: 'sf-field-label', id: 'sf-new-run-approval-label' },
              t('run.approvalLabel'),
            ),
          ),
          createElement(
            'div',
            {
              className: 'sf-segmented',
              role: 'group',
              'aria-labelledby': 'sf-new-run-approval-label',
            },
            APPROVAL_OPTIONS.map(option =>
              createElement(
                'button',
                {
                  key: option.id,
                  type: 'button',
                  className: 'sf-seg',
                  'aria-pressed': approvalMode === option.id,
                  disabled: starting,
                  onClick: () => {
                    clearFailure()
                    setApprovalMode(option.id)
                  },
                },
                createElement(
                  'span',
                  { className: 'sf-seg-check', 'aria-hidden': true },
                  createElement(CheckIcon, { size: 14 }),
                ),
                t(option.label),
              ),
            ),
          ),
          createElement(
            'p',
            { className: 'sf-field-help' },
            t(approvalMode === 'human' ? 'run.approvalHumanHint' : 'run.approvalAutoHint'),
          ),
        ),
        createElement(
          'section',
          { className: 'sf-field', 'aria-labelledby': 'sf-new-run-roles-label' },
          createElement(
            'div',
            { className: 'sf-field-head' },
            createElement(
              'h3',
              { className: 'sf-field-label', id: 'sf-new-run-roles-label' },
              t('run.rolesAndModels'),
            ),
          ),
          supportError !== null
            ? createElement(
                'div',
                { className: 'sf-plan-disapprove' },
                createElement('p', { className: 'sf-error', role: 'alert' }, supportError),
                createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'sf-btn sf-btn-secondary',
                    disabled: starting,
                    onClick: reloadAgentSupport,
                  },
                  t('run.modelsRetry'),
                ),
              )
            : supportLoading
              ? createElement('p', { className: 'sf-field-help', role: 'status' }, t('run.modelsLoading'))
              : agentSupport === null
                ? null
                : workflowRoles.map(role =>
                    createElement(ModelSelector, {
                      key: role.id,
                      id: `sf-new-run-role-${role.id}`,
                      label: t(role.labelKey),
                      value: roleModels[role.id],
                      models: agentSupport.models,
                      loading: false,
                      error: null,
                      disabled: starting,
                      onChange: value => setRoleModel(role.id, value),
                      onRetry: reloadAgentSupport,
                      t,
                    }),
                  ),
        ),
        createElement(
          'section',
          { className: 'sf-field', 'aria-labelledby': 'sf-new-run-delivery-label' },
          createElement(
            'div',
            { className: 'sf-field-head' },
            createElement(
              'h3',
              { className: 'sf-field-label', id: 'sf-new-run-delivery-label' },
              t('run.deliveryLabel'),
            ),
          ),
          createElement(
            'div',
            {
              className: 'sf-segmented',
              role: 'group',
              'aria-labelledby': 'sf-new-run-delivery-label',
            },
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-seg',
                'aria-pressed': deliveryMode === 'local',
                disabled: starting,
                onClick: () => {
                  clearFailure()
                  setDeliveryMode('local')
                },
              },
              createElement(
                'span',
                { className: 'sf-seg-check', 'aria-hidden': true },
                createElement(CheckIcon, { size: 14 }),
              ),
              t('run.deliveryLocal'),
            ),
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-seg',
                'aria-pressed': deliveryMode === 'github-pr',
                disabled: starting || !githubReady,
                onClick: () => {
                  clearFailure()
                  setDeliveryMode('github-pr')
                },
              },
              createElement(
                'span',
                { className: 'sf-seg-check', 'aria-hidden': true },
                createElement(CheckIcon, { size: 14 }),
              ),
              t('run.deliveryPr'),
            ),
          ),
          createElement(
            'p',
            { className: 'sf-field-help' },
            t(deliveryMode === 'local' ? 'run.deliveryLocalHint' : 'run.deliveryPrHint'),
          ),
          deliveryMode === 'github-pr' && githubReady
            ? createElement(
                'label',
                { className: 'sf-field-label sf-delivery-draft' },
                createElement('input', {
                  type: 'checkbox',
                  checked: draft,
                  disabled: starting,
                  onChange: (event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.checked),
                }),
                ` ${t('run.deliveryDraft')}`,
              )
            : githubReady
              ? null
              : createElement('p', { className: 'sf-field-help', role: 'status' }, deliveryBlockedReason),
        ),
      ),
      supportReason === null
        ? null
        : createElement(
            'p',
            { className: 'sf-error', role: 'status', id: 'sf-new-run-support' },
            supportReason,
          ),
      startFailure === null
        ? null
        : createElement(
            'p',
            { className: 'sf-error', role: 'alert' },
            t(START_FAILURE_KEYS[startFailure]),
          ),
      createElement(
        'footer',
        { className: 'sf-panel-foot' },
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-primary sf-btn-block',
            disabled: !canStart,
            'aria-describedby': supportReason === null ? undefined : 'sf-new-run-support',
            onClick: () => {
              void start()
            },
          },
          t('run.start'),
        ),
      ),
    ),
  )
}
