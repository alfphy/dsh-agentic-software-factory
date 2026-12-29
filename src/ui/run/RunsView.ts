import { createElement, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type {
  ReviewOutcome,
  RunDetailView,
  RunSummaryView,
  StageView,
} from '../../factory/execution/projection.ts'
import type {
  GateResult,
  PlanState,
  StageAttempt,
  StageAttemptState,
  TaskAttempt,
  TaskRecord,
} from '../../factory/execution/records.ts'
import type { PlanRoleProfile, TaskNode } from '../../factory/workflow/plan.ts'
import {
  DEFAULT_TASK_MAX_ATTEMPTS,
  DEFAULT_TASK_MAX_ATTEMPT_MS,
} from '../../factory/workflow/plan.ts'
import type { WorkItem } from '../../factory/work-item/index.ts'
import { workflowTemplateName } from '../../factory/workflow/catalog.ts'
import {
  FULL_TEMPLATE,
  FULL_TEMPLATE_V4,
  LIGHT_TEMPLATE,
  LIGHT_TEMPLATE_V4,
} from '../../factory/workflow/templates.ts'
import type { FactoryLocaleKey, FactoryTranslate } from '../locale.ts'
import { CheckIcon, RunsIcon } from '../shared/icons.ts'
import { relativeAge } from './relativeAge.ts'
import {
  attemptStateLabelKey,
  attemptStateTone,
  blockLabelKey,
  failureLabelKey,
  gateStatusLabelKey,
  gateStatusTone,
  gateTypeLabelKey,
  isCancellableRunState,
  shortDigest,
  stageStateLabelKey,
  stageStateTone,
  stateLabelKey,
  taskStateLabelKey,
  taskMergeLabelKey,
  taskStateTone,
  planApprovalLabelKey,
  planRoleViolation,
  planRoleViolationLabelKey,
  stateTone,
} from './runState.ts'
import { HostRunClientError } from './hostRunClient.ts'
import type { PlanDecisionInput, PlanModelsInput } from './hostRunClient.ts'
import { resolveRunSession, type SessionCatalogInput } from './sessionCatalog.ts'

/**
 * The Runs view over host-owned runs (plan sections 4.8 and 7).
 *
 * The browser renders only what the host read model reports: the list, the
 * selected run's detail, its root session, stage steps, attempt history with
 * failures and gate outcomes, and accepted artifacts. A failed refresh keeps
 * the last known good view; no absent response turns a run into a failure or a
 * completion. Browser-local v1 runs are never listed; the notice only says
 * they are preserved.
 */
export interface RunsViewProps {
  readonly workItems: readonly WorkItem[]
  readonly runs: readonly RunSummaryView[]
  readonly selectedRunId: string | null
  readonly detail: RunDetailView | null
  readonly loading: boolean
  /** True once a host list response for this workspace has been applied. */
  readonly loaded: boolean
  readonly detailLoading: boolean
  readonly unavailable: boolean
  readonly retrying: boolean
  readonly legacyRunCount: number
  /** Live session state for resolving the selected run's root session. */
  readonly sessionCatalog: SessionCatalogInput
  readonly onSelectRun: (runId: string) => void
  readonly onCancelRun: (runId: string) => Promise<void>
  /** Retry push/PR delivery for a completed GitHub-delivery run. */
  readonly onRetryDelivery: (runId: string) => Promise<void>
  /** Record one human plan decision (approve / request changes / reject). */
  readonly onDecidePlan: (
    runId: string,
    input: Omit<PlanDecisionInput, 'expectedRevision'>,
  ) => Promise<void>
  /** Update the pending plan's role→model mapping before approval. */
  readonly onSetPlanRoleModels: (
    runId: string,
    input: Omit<PlanModelsInput, 'expectedRevision'>,
  ) => Promise<void>
  /** Click-only DSH navigation for the root session; never automatic. */
  readonly onOpenSession: (sessionId: string) => void
  readonly onRetry: () => void
  readonly t: FactoryTranslate
}

const REVIEW_OUTCOME_KEYS: Record<ReviewOutcome, FactoryLocaleKey> = {
  pass: 'run.review.outcome.pass',
  needs_revision: 'run.review.outcome.needs_revision',
  failed: 'run.review.outcome.failed',
  pending: 'run.review.outcome.pending',
}

type RunTabId = 'overview' | 'tasks' | 'roles' | 'evidence'

const RUN_TABS: readonly { readonly id: RunTabId; readonly label: FactoryLocaleKey }[] = [
  { id: 'overview', label: 'run.tab.overview' },
  { id: 'tasks', label: 'run.tab.tasks' },
  { id: 'roles', label: 'run.tab.roles' },
  { id: 'evidence', label: 'run.tab.evidence' },
]

const ROLE_LABEL_KEYS = new Map<string, FactoryLocaleKey>([
  ['planner', 'run.role.planner'],
  ['reviewer', 'run.role.reviewer'],
  ['implementer', 'run.role.implementer'],
])

const DELIVERY_STATUS_KEYS = new Map<string, FactoryLocaleKey>([
  ['pending', 'run.deliveryStatus.pending'],
  ['succeeded', 'run.deliveryStatus.succeeded'],
  ['failed', 'run.deliveryStatus.failed'],
  ['skipped', 'run.deliveryStatus.skipped'],
])

function workflowTemplateFor(detail: RunDetailView) {
  if (detail.templateVersion >= 4) {
    return detail.templateId === 'full' ? FULL_TEMPLATE_V4 : LIGHT_TEMPLATE_V4
  }

  if (detail.templateVersion === 3) {
    return detail.templateId === 'full' ? FULL_TEMPLATE : LIGHT_TEMPLATE
  }

  return null
}

function templateName(templateId: string): string {
  return workflowTemplateName(templateId)
}

function reviewLabel(detail: RunDetailView, t: FactoryTranslate): string {
  if (detail.reviewRequired !== true) {
    return t(detail.templateId === 'light' ? 'run.review.notRequired' : 'run.review.notApplicable')
  }

  if (detail.reviewOutcome === null) return t('run.review.notRun')

  return t(REVIEW_OUTCOME_KEYS[detail.reviewOutcome])
}

function runFactsBlock(detail: RunDetailView, t: FactoryTranslate) {
  const facts: ReturnType<typeof createElement>[] = [
    createElement(
      'div',
      { className: 'sf-fact' },
      createElement('dt', null, t('run.templateLabel')),
      createElement('dd', null, templateName(detail.templateId)),
    ),
  ]

  if (detail.branch != null) {
    facts.push(
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.branch')),
        createElement('dd', { className: 'sf-mono' }, detail.branch),
      ),
    )
  }

  if (detail.baseCommit != null) {
    facts.push(
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.baseCommit')),
        createElement('dd', { className: 'sf-mono' }, shortDigest(detail.baseCommit)),
      ),
    )
  }

  if (detail.headCommit != null) {
    facts.push(
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.headCommit')),
        createElement('dd', { className: 'sf-mono' }, shortDigest(detail.headCommit)),
      ),
    )
  }

  if (detail.plan != null) {
    const plan = detail.plan

    facts.push(
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.plan.revision')),
        createElement('dd', null, String(plan.revision)),
      ),
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.plan.hash')),
        createElement('dd', { className: 'sf-mono' }, shortDigest(plan.planHash)),
      ),
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.plan.approval')),
        createElement(
          'dd',
          null,
          t(planApprovalLabelKey(plan)),
        ),
      ),
    )
  }

  facts.push(
    createElement(
      'div',
      { className: 'sf-fact' },
      createElement('dt', null, t('run.repairRounds')),
      createElement('dd', null, String(detail.repairRounds ?? 0)),
    ),
    createElement(
      'div',
      { className: 'sf-fact' },
      createElement('dt', null, t('run.review')),
      createElement('dd', null, reviewLabel(detail, t)),
    ),
  )

  return createElement(
    'section',
    { className: 'sf-run-facts', 'aria-label': t('run.facts') },
    createElement('h4', { className: 'sf-section-title' }, t('run.facts')),
    createElement('dl', { className: 'sf-facts' }, facts),
    (detail.verification ?? []).length === 0
      ? null
      : createElement(
          'div',
          { className: 'sf-verification' },
          createElement('h5', { className: 'sf-gates-title' }, t('run.verification')),
          createElement(
            'ul',
            { className: 'sf-verification-list' },
            (detail.verification ?? []).map(command =>
              createElement(
                'li',
                { key: command.id, className: 'sf-verification-command sf-mono' },
                `${command.id}: ${JSON.stringify(command.argv)}`,
              ),
            ),
          ),
        ),
  )
}

function statusPill(state: RunSummaryView['state'], t: FactoryTranslate) {
  return createElement('span', { className: `sf-status is-${stateTone(state)}` }, t(stateLabelKey(state)))
}

function stagePill(state: StageView['state'], t: FactoryTranslate) {
  return createElement(
    'span',
    { className: `sf-status is-${stageStateTone(state)}` },
    t(stageStateLabelKey(state)),
  )
}

function attemptPill(state: StageAttemptState, t: FactoryTranslate) {
  return createElement(
    'span',
    { className: `sf-status is-${attemptStateTone(state)}` },
    t(attemptStateLabelKey(state)),
  )
}

function workItemFor(run: RunSummaryView, workItems: readonly WorkItem[]): WorkItem | null {
  return workItems.find(workItem => workItem.id === run.workItemId) ?? null
}

function emptyView(t: FactoryTranslate) {
  return createElement(
    'div',
    { className: 'sf-empty' },
    createElement(
      'span',
      { className: 'sf-empty-mark', 'aria-hidden': true },
      createElement(RunsIcon, { size: 22 }),
    ),
    createElement(
      'div',
      { className: 'sf-empty-copy' },
      createElement('h2', { className: 'sf-empty-title' }, t('view.runsEmptyTitle')),
      createElement('p', { className: 'sf-empty-text' }, t('view.runsEmptyBody')),
    ),
  )
}

export function RunsView(props: RunsViewProps) {
  const { runs, t } = props

  const [stageSelection, setStageSelection] = useState<{
    readonly runId: string
    readonly stageId: string
  } | null>(null)

  const [cancelPending, setCancelPending] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const [tabSelection, setTabSelection] = useState<{
    readonly runId: string
    readonly tab: RunTabId
  } | null>(null)

  const [retryPending, setRetryPending] = useState(false)
  const [retryError, setRetryError] = useState<string | null>(null)

  const selectedRun = runs.find(run => run.id === props.selectedRunId) ?? runs[0] ?? null

  const selectedDetail =
    selectedRun !== null && props.detail !== null && props.detail.id === selectedRun.id
      ? props.detail
      : null

  // Stage selection belongs to one run: selecting Brief in run A must not
  // carry into run B even when the stage ids match.
  const selectedStageId =
    stageSelection !== null && stageSelection.runId === selectedRun?.id
      ? stageSelection.stageId
      : null

  const selectedStage = selectedStageFor(selectedDetail, selectedStageId)

  const defaultTab: RunTabId = selectedDetail?.state === 'awaiting_approval' ? 'tasks' : 'overview'

  const selectedTab: RunTabId =
    tabSelection !== null && tabSelection.runId === selectedRun?.id ? tabSelection.tab : defaultTab

  const cancelRun = (runId: string) => {
    if (cancelPending) return

    setCancelPending(true)
    setCancelError(null)

    void props
      .onCancelRun(runId)
      .catch((cause: unknown) => {
        setCancelError(
          t('run.cancelError', {
            message: cause instanceof Error ? cause.message : String(cause),
          }),
        )

        if (cause instanceof HostRunClientError && cause.code === 'stale-revision') {
          props.onRetry()
        }
      })
      .finally(() => setCancelPending(false))
  }

  const retryDelivery = (runId: string) => {
    if (retryPending) return

    setRetryPending(true)
    setRetryError(null)

    void props
      .onRetryDelivery(runId)
      .catch((cause: unknown) => {
        setRetryError(
          cause instanceof Error ? cause.message : String(cause),
        )
      })
      .finally(() => setRetryPending(false))
  }

  return createElement(
    'div',
    { className: 'sf-runs-view' },
    props.legacyRunCount > 0
      ? createElement(
          'p',
          { className: 'sf-note sf-legacy-notice', role: 'status' },
          t('run.legacyNotice'),
        )
      : null,
    props.unavailable
      ? createElement(
          'div',
          { className: 'sf-banner', role: 'status' },
          createElement(
            'span',
            null,
            t(props.retrying ? 'run.hostUnavailableRetrying' : 'run.hostUnavailable'),
          ),
          createElement(
            'button',
            { type: 'button', className: 'sf-btn sf-btn-secondary', onClick: props.onRetry },
            t('action.retry'),
          ),
        )
      : null,
    runs.length === 0
      ? props.loading
        ? createElement('p', { className: 'sf-note', role: 'status' }, t('run.loading'))
        : props.loaded
          ? emptyView(t)
          : createElement(
              'p',
              { className: 'sf-note', role: 'status' },
              t(props.unavailable ? 'run.hostUnavailable' : 'run.loading'),
            )
      : createElement(
          'div',
          { className: 'sf-layout' },
          createElement(
            'section',
            { className: 'sf-stack', 'aria-labelledby': 'sf-run-list-heading' },
            createElement(
              'h2',
              { className: 'sf-rail-heading', id: 'sf-run-list-heading' },
              t('run.listLabel'),
            ),
            runs.map(run => runCard(run, selectedRun?.id === run.id, props)),
          ),
          selectedRun === null
            ? null
            : runPanel(
                selectedRun,
                selectedDetail,
                selectedStage,
                stageId => setStageSelection({ runId: selectedRun.id, stageId }),
                cancelRun,
                cancelPending,
                cancelError,
                selectedTab,
                tab => setTabSelection({ runId: selectedRun.id, tab }),
                retryDelivery,
                retryPending,
                retryError,
                props,
              ),
        ),
  )
}

function selectedStageFor(
  detail: RunDetailView | null,
  selectedStageId: string | null,
): StageView | null {
  if (detail === null) return null

  const explicit =
    selectedStageId === null
      ? undefined
      : detail.stages.find(stage => stage.id === selectedStageId)

  const active =
    detail.activeStageId === null
      ? undefined
      : detail.stages.find(stage => stage.id === detail.activeStageId)

  return explicit ?? active ?? detail.stages[0] ?? null
}

function runCard(run: RunSummaryView, selected: boolean, props: RunsViewProps) {
  const { t } = props
  const workItem = workItemFor(run, props.workItems)

  return createElement(
    'button',
    {
      key: run.id,
      type: 'button',
      className: selected ? 'sf-card sf-run-card is-selected' : 'sf-card sf-run-card',
      'aria-pressed': selected,
      onClick: () => props.onSelectRun(run.id),
    },
    createElement(
      'span',
      { className: 'sf-card-top' },
      createElement(
        'span',
        { className: 'sf-card-ref' },
        t('run.runRef', { number: String(run.number) }),
      ),
      statusPill(run.state, t),
    ),
    workItem === null
      ? createElement(
          'span',
          { className: 'sf-card-title-line' },
          createElement('span', { className: 'sf-card-title-text' }, t('workItem.unavailable')),
        )
      : createElement(
          'span',
          { className: 'sf-card-title-line' },
          createElement(
            'span',
            { className: 'sf-card-ref' },
            t('workItem.ref', { number: String(workItem.number) }),
          ),
          createElement('span', { className: 'sf-meta-sep', 'aria-hidden': true }, '|'),
          createElement('span', { className: 'sf-card-title-text' }, workItem.title),
        ),
    createElement(
      'span',
      { className: 'sf-card-meta' },
      createElement('span', null, templateName(run.templateId)),
      createElement('span', { className: 'sf-meta-sep', 'aria-hidden': true }, '·'),
      createElement('span', null, t('run.stageCount', { count: String(run.stageCount) })),
      createElement('span', { className: 'sf-meta-sep', 'aria-hidden': true }, '·'),
      createElement('span', null, relativeAge(run.createdAt, t)),
    ),
  )
}

function githubFactsBlock(
  detail: RunDetailView,
  retryPending: boolean,
  retryError: string | null,
  onRetryDelivery: () => void,
  t: FactoryTranslate,
) {
  const delivery = detail.delivery ?? null
  const github = detail.github ?? null

  if (delivery === null && github === null) return null

  const facts: ReturnType<typeof createElement>[] = []

  if (delivery !== null) {
    facts.push(
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.deliveryMode')),
        createElement(
          'dd',
          null,
          t(delivery.mode === 'github-pr' ? 'run.delivery.githubPr' : 'run.delivery.local'),
        ),
      ),
    )
  }

  const pullRequest = github?.pullRequest ?? null

  if (pullRequest !== null) {
    facts.push(
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.pullRequest')),
        createElement(
          'dd',
          null,
          createElement(
            'a',
            { href: pullRequest.url, target: '_blank', rel: 'noreferrer' },
            `#${String(pullRequest.number)} (${pullRequest.state})`,
          ),
        ),
      ),
    )
  }

  const deliveryState = github?.delivery ?? null

  if (deliveryState !== null) {
    const statusKey = DELIVERY_STATUS_KEYS.get(deliveryState.status)

    facts.push(
      createElement(
        'div',
        { className: 'sf-fact sf-fact-wrap' },
        createElement('dt', null, t('run.deliveryStatus')),
        createElement(
          'dd',
          null,
          `${statusKey === undefined ? deliveryState.status : t(statusKey)}${
            deliveryState.message === null ? '' : `: ${deliveryState.message}`
          }`,
        ),
      ),
    )
  }

  const canRetry =
    detail.state === 'completed' &&
    delivery?.mode === 'github-pr' &&
    deliveryState?.status === 'failed'

  return createElement(
    'section',
    { className: 'sf-run-facts', 'aria-label': t('run.deliveryLabel') },
    createElement('h4', { className: 'sf-section-title' }, t('run.deliveryLabel')),
    createElement('dl', { className: 'sf-facts' }, facts),
    canRetry
      ? createElement(
          'div',
          { className: 'sf-run-head-actions' },
          createElement(
            'button',
            {
              type: 'button',
              className: 'sf-btn sf-btn-secondary',
              disabled: retryPending,
              'aria-busy': retryPending,
              onClick: onRetryDelivery,
            },
            t('run.retryDelivery'),
          ),
        )
      : null,
    retryError === null
      ? null
      : createElement('p', { className: 'sf-error', role: 'alert' }, retryError),
  )
}

function rolesBlock(detail: RunDetailView, t: FactoryTranslate) {
  const template = workflowTemplateFor(detail)
  const workflowCards: ReturnType<typeof createElement>[] = []

  if (template !== null) {
    for (const role of template.roles) {
      const labelKey = ROLE_LABEL_KEYS.get(role.id)
      const label = labelKey === undefined ? role.id : t(labelKey)
      const stageNames: string[] = []

      for (const stage of template.stages) {
        if (stage.role === role.id) stageNames.push(stage.name)
      }

      const model = detail.agentModels?.[role.id]

      workflowCards.push(
        createElement(
          'li',
          { key: role.id, className: 'sf-plan-role' },
          createElement('div', { className: 'sf-plan-role-row' }, createElement('span', { className: 'sf-plan-role-name' }, label)),
          createElement(
            'dl',
            { className: 'sf-facts' },
            createElement(
              'div',
              { className: 'sf-fact' },
              createElement('dt', null, t('run.roleStages')),
              createElement('dd', null, stageNames.length === 0 ? '—' : stageNames.join(', ')),
            ),
            createElement(
              'div',
              { className: 'sf-fact' },
              createElement('dt', null, t('run.plan.preset')),
              createElement('dd', { className: 'sf-mono' }, role.preset),
            ),
            createElement(
              'div',
              { className: 'sf-fact' },
              createElement('dt', null, t('run.plan.model')),
              createElement(
                'dd',
                { className: 'sf-mono' },
                model === undefined ? t('run.modelDefault') : modelLabel(detail, model) || model,
              ),
            ),
          ),
          createElement(
            'details',
            { className: 'sf-plan-role-details' },
            createElement('summary', null, t('run.plan.instructions')),
            createElement('pre', { className: 'sf-plan-instructions-body' }, role.instructions),
          ),
        ),
      )
    }
  }

  const plan = detail.plan
  const planRoles = plan?.graph.roles ?? []

  const modelKeys = new Set(
    (detail.planSupport?.models ?? []).map(model => `${model.provider}/${model.model}`),
  )

  const taskCards: ReturnType<typeof createElement>[] = []

  for (const role of planRoles) {
    const usedBy: string[] = []

    if (plan !== null && plan !== undefined) {
      for (const node of plan.graph.tasks) {
        if (node.role === role.id) usedBy.push(node.id)
      }
    }

    const model = plan?.roleModels[role.id]
    const violation = planRoleViolation(role, model, detail.planSupport, modelKeys)

    taskCards.push(
      createElement(
        'li',
        { key: role.id, className: 'sf-plan-role' },
        createElement(
          'div',
          { className: 'sf-plan-role-row' },
          createElement('span', { className: 'sf-plan-role-name' }, `${role.name} (${role.id})`),
        ),
        createElement(
          'dl',
          { className: 'sf-facts' },
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.roleUsedBy')),
            createElement('dd', { className: 'sf-mono' }, usedBy.length === 0 ? '—' : usedBy.join(', ')),
          ),
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.plan.capability')),
            createElement('dd', { className: 'sf-mono' }, role.capability),
          ),
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.plan.model')),
            createElement(
              'dd',
              { className: 'sf-mono' },
              model === undefined ? t('run.modelDefault') : modelLabel(detail, model) || model,
            ),
          ),
        ),
        violation === null
          ? null
          : createElement(
              'p',
              { className: 'sf-error', role: 'status' },
              t(planRoleViolationLabelKey(violation)),
            ),
        createElement(
          'details',
          { className: 'sf-plan-role-details' },
          createElement('summary', null, t('run.plan.instructions')),
          createElement('pre', { className: 'sf-plan-instructions-body' }, role.instructions),
        ),
      ),
    )
  }

  return createElement(
    'section',
    { className: 'sf-run-facts', 'aria-label': t('run.rolesAndModels') },
    createElement('h4', { className: 'sf-section-title' }, t('run.workflowRoles')),
    createElement('ul', { className: 'sf-plan-role-list' }, workflowCards),
    createElement('h4', { className: 'sf-section-title' }, t('run.taskRoles')),
    planRoles.length === 0
      ? createElement('p', { className: 'sf-hint' }, t('run.plan.none'))
      : createElement('ul', { className: 'sf-plan-role-list' }, taskCards),
  )
}

function runPanel(
  run: RunSummaryView,
  detail: RunDetailView | null,
  stage: StageView | null,
  onSelectStage: (stageId: string) => void,
  onCancel: (runId: string) => void,
  cancelPending: boolean,
  cancelError: string | null,
  selectedTab: RunTabId,
  onSelectTab: (tab: RunTabId) => void,
  onRetryDelivery: (runId: string) => void,
  retryPending: boolean,
  retryError: string | null,
  props: RunsViewProps,
) {
  const { t } = props
  const workItem = workItemFor(run, props.workItems)
  const blocked = detail?.blocked ?? run.blocked

  return createElement(
    'article',
    { className: 'sf-panel sf-run-panel', 'aria-label': t('run.panelLabel') },
    createElement(
      'header',
      { className: 'sf-run-head' },
      createElement(
        'div',
        { className: 'sf-run-head-copy' },
        createElement(
          'p',
          { className: 'sf-kicker sf-mono' },
          t('run.runRef', { number: String(run.number) }),
        ),
        createElement(
          'h2',
          { className: 'sf-run-heading' },
          workItem === null
            ? t('workItem.unavailable')
            : `${t('workItem.ref', { number: String(workItem.number) })} · ${workItem.title}`,
        ),
      ),
      createElement(
        'div',
        { className: 'sf-run-head-actions' },
        statusPill(run.state, t),
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-secondary',
            onClick: props.onRetry,
          },
          t('action.refresh'),
        ),
        isCancellableRunState(run.state)
          ? createElement(
              'button',
              {
                type: 'button',
                className: 'sf-btn sf-btn-secondary',
                disabled: cancelPending,
                'aria-busy': cancelPending,
                onClick: () => onCancel(run.id),
              },
              t('run.cancel'),
            )
          : null,
      ),
    ),
    cancelError === null
      ? null
      : createElement('p', { className: 'sf-error', role: 'alert' }, cancelError),
    blocked === null
      ? null
      : createElement(
          'div',
          { className: 'sf-blocked', role: 'status' },
          createElement(
            'span',
            { className: 'sf-status is-blocked' },
            t(blockLabelKey(blocked.code)),
          ),
          createElement('span', { className: 'sf-blocked-message' }, blocked.message),
        ),
    detail === null
      ? props.detailLoading
        ? createElement('p', { className: 'sf-note' }, t('run.loading'))
        : null
      : createElement(
          'div',
          { className: 'sf-run-detail' },
          createElement(
            'div',
            { className: 'sf-tabs', role: 'tablist', 'aria-label': t('run.panelLabel') },
            RUN_TABS.map(tab =>
              createElement(
                'button',
                {
                  key: tab.id,
                  type: 'button',
                  role: 'tab',
                  'aria-selected': selectedTab === tab.id,
                  className: selectedTab === tab.id ? 'sf-tab is-selected' : 'sf-tab',
                  onClick: () => onSelectTab(tab.id),
                },
                t(tab.label),
              ),
            ),
          ),
          selectedTab === 'overview'
            ? [
                sessionFact(detail, props.sessionCatalog, props.onOpenSession, t),
                runFactsBlock(detail, t),
                githubFactsBlock(detail, retryPending, retryError, () => onRetryDelivery(run.id), t),
                pipelineBlock(detail, stage, onSelectStage, t),
                stage === null ? null : stageInspector(detail, stage, t),
                artifactsBlock(detail, t),
              ]
            : selectedTab === 'tasks'
              ? [
                  detail.state === 'awaiting_approval' && detail.plan != null
                    ? createElement(planApprovalPanel, {
                        run,
                        detail,
                        t,
                        onDecidePlan: props.onDecidePlan,
                        onSetPlanRoleModels: props.onSetPlanRoleModels,
                      })
                    : null,
                  planTasksBlock(detail, t),
                ]
              : selectedTab === 'roles'
                ? [rolesBlock(detail, t)]
                : [
                    artifactsBlock(detail, t),
                    stage === null ? null : stageInspector(detail, stage, t),
                  ],
        ),
  )
}

function sessionFact(
  detail: RunDetailView,
  catalog: SessionCatalogInput,
  onOpenSession: (sessionId: string) => void,
  t: FactoryTranslate,
) {
  const resolution = resolveRunSession(catalog, detail)

  const title =
    resolution.kind === 'pending-new'
      ? t('run.sessionPending')
      : resolution.kind === 'live'
        ? resolution.title
        : t('run.sessionUnavailable')

  const sessionId = resolution.kind === 'pending-new' ? null : resolution.sessionId

  return createElement(
    'section',
    { className: 'sf-session-fact', 'aria-label': t('run.rootSession') },
    createElement(
      'div',
      { className: 'sf-session-fact-copy' },
      createElement('span', { className: 'sf-session-fact-label' }, t('run.rootSession')),
      createElement(
        'span',
        {
          className:
            resolution.kind === 'unavailable'
              ? 'sf-session-fact-title is-unavailable'
              : 'sf-session-fact-title',
        },
        title,
      ),
      sessionId === null
        ? null
        : createElement('span', { className: 'sf-session-fact-id sf-mono' }, sessionId),
    ),
    resolution.kind === 'live'
      ? createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-secondary sf-session-open',
            onClick: () => onOpenSession(resolution.sessionId),
          },
          t('run.sessionOpen'),
        )
      : null,
  )
}

function pipelineBlock(
  detail: RunDetailView,
  stage: StageView | null,
  onSelectStage: (stageId: string) => void,
  t: FactoryTranslate,
) {
  return createElement(
    'section',
    { className: 'sf-pipeline-block', 'aria-label': t('run.pipelineLabel') },
    createElement(
      'div',
      { className: 'sf-block-head' },
      createElement('h3', { className: 'sf-block-title' }, t('run.pipeline')),
      createElement(
        'span',
        { className: 'sf-block-meta' },
        t('run.pipelineComplete', {
          done: String(detail.passedStageCount),
          total: String(detail.stageCount),
        }),
      ),
    ),
    createElement(
      'div',
      { className: 'sf-pipeline', role: 'group', 'aria-label': t('run.pipelineLabel') },
      detail.stages.map(stageEntry =>
        createElement(
          'button',
          {
            key: stageEntry.id,
            type: 'button',
            className: `sf-stage-step is-${stageStateTone(stageEntry.state)}`,
            'aria-pressed': stage !== null && stageEntry.id === stage.id,
            'aria-label': t('run.stageAria', {
              name: stageEntry.name,
              state: t(stageStateLabelKey(stageEntry.state)),
            }),
            onClick: () => onSelectStage(stageEntry.id),
          },
          createElement(
            'span',
            { className: 'sf-step-mark', 'aria-hidden': true },
            stageEntry.state === 'passed' ? createElement(CheckIcon, { size: 10 }) : null,
          ),
          createElement('span', null, stageEntry.name),
        ),
      ),
    ),
  )
}

function stageInspector(detail: RunDetailView, stage: StageView, t: FactoryTranslate) {
  const index = detail.stages.findIndex(entry => entry.id === stage.id)
  const attempts = detail.attempts.filter(attempt => attempt.stageId === stage.id)

  return createElement(
    'section',
    { className: 'sf-stage-area', 'aria-label': t('run.stageDetails') },
    createElement(
      'header',
      { className: 'sf-stage-head' },
      createElement(
        'div',
        { className: 'sf-stage-head-copy' },
        createElement(
          'p',
          { className: 'sf-kicker' },
          t('run.stagePosition', {
            index: String(index + 1),
            total: String(detail.stageCount),
          }),
        ),
        createElement('h3', { className: 'sf-stage-title' }, stage.name),
      ),
      stagePill(stage.state, t),
    ),
    createElement('p', { className: 'sf-stage-desc' }, stage.description),
    createElement(
      'dl',
      { className: 'sf-facts' },
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.stageOutput')),
        createElement('dd', { className: 'sf-mono' }, stage.output),
      ),
      createElement(
        'div',
        { className: 'sf-fact' },
        createElement('dt', null, t('run.attempts')),
        createElement('dd', null, String(stage.attemptCount)),
      ),
    ),
    createElement(
      'section',
      { className: 'sf-attempts', 'aria-label': t('run.attempts') },
      createElement('h4', { className: 'sf-section-title' }, t('run.attempts')),
      attempts.length === 0
        ? createElement('p', { className: 'sf-hint' }, t('run.noAttempts'))
        : attempts.map(attempt => attemptCard(attempt, t)),
    ),
  )
}

function attemptCard(attempt: StageAttempt, t: FactoryTranslate) {
  return createElement(
    'article',
    { key: attempt.id, className: 'sf-attempt' },
    createElement(
      'div',
      { className: 'sf-attempt-head' },
      createElement(
        'span',
        { className: 'sf-attempt-ref sf-mono' },
        t('run.attempt', { number: String(attempt.number) }),
      ),
      attemptPill(attempt.state, t),
    ),
    attempt.failure === null
      ? null
      : createElement(
          'p',
          { className: 'sf-error sf-attempt-failure' },
          createElement(
            'span',
            { className: 'sf-failure-code' },
            t(failureLabelKey(attempt.failure.code)),
          ),
          createElement('span', null, attempt.failure.message),
        ),
    attempt.gateResults.length === 0
      ? null
      : createElement(
          'div',
          { className: 'sf-gates' },
          createElement('h5', { className: 'sf-gates-title' }, t('run.gateOutcomes')),
          attempt.gateResults.map(gate => gateRow(gate, t)),
        ),
  )
}

function gateRow(gate: GateResult, t: FactoryTranslate) {
  return createElement(
    'div',
    { key: gate.gateId, className: 'sf-gate' },
    createElement(
      'div',
      { className: 'sf-gate-head' },
      createElement('span', { className: 'sf-gate-id sf-mono' }, gate.gateId),
      createElement('span', { className: 'sf-gate-type' }, t(gateTypeLabelKey(gate.type))),
      createElement(
        'span',
        { className: `sf-status is-${gateStatusTone(gate.status)}` },
        t(gateStatusLabelKey(gate.status)),
      ),
    ),
    gate.reasons.length === 0
      ? null
      : createElement(
          'ul',
          { className: 'sf-gate-reasons' },
          gate.reasons.map((reason, index) => createElement('li', { key: String(index) }, reason)),
        ),
  )
}

function artifactsBlock(detail: RunDetailView, t: FactoryTranslate) {
  return createElement(
    'section',
    { className: 'sf-artifacts', 'aria-label': t('run.artifacts') },
    createElement('h4', { className: 'sf-section-title' }, t('run.artifacts')),
    detail.artifacts.length === 0
      ? createElement('p', { className: 'sf-hint' }, t('run.noArtifacts'))
      : createElement(
          'ul',
          { className: 'sf-artifact-list' },
          detail.artifacts.map(artifact =>
            createElement(
              'li',
              {
                key: `${artifact.id}:${artifact.attemptId}:${artifact.acceptedAt}`,
                className: 'sf-artifact',
              },
              createElement('span', { className: 'sf-artifact-name sf-mono' }, artifact.name),
              artifact.superseded === true
                ? createElement(
                    'span',
                    { className: 'sf-status is-cancelled sf-artifact-superseded' },
                    t('run.artifactSuperseded'),
                  )
                : null,
              createElement(
                'dl',
                { className: 'sf-artifact-facts' },
                createElement(
                  'div',
                  { className: 'sf-fact' },
                  createElement('dt', null, t('run.artifactHash')),
                  createElement('dd', { className: 'sf-mono' }, shortDigest(artifact.sha256)),
                ),
                createElement(
                  'div',
                  { className: 'sf-fact' },
                  createElement('dt', null, t('run.artifactBytes')),
                  createElement(
                    'dd',
                    null,
                    t('run.bytes', { count: String(artifact.bytes) }),
                  ),
                ),
              ),
            ),
          ),
        ),
  )
}

interface PlanApprovalPanelProps {
  readonly run: RunSummaryView
  readonly detail: RunDetailView
  readonly t: FactoryTranslate
  readonly onDecidePlan: (
    runId: string,
    input: Omit<PlanDecisionInput, 'expectedRevision'>,
  ) => Promise<void>
  readonly onSetPlanRoleModels: (
    runId: string,
    input: Omit<PlanModelsInput, 'expectedRevision'>,
  ) => Promise<void>
}

function roleOf(plan: PlanState, roleId: string): PlanRoleProfile | null {
  return plan.graph.roles.find(role => role.id === roleId) ?? null
}

function modelLabel(detail: RunDetailView, key: string | undefined): string {
  if (key === undefined) return ''
  const option = detail.planSupport?.models.find(model => `${model.provider}/${model.model}` === key)

  return option === undefined ? key : option.name !== undefined ? `${option.name} (${key})` : key
}

function planApprovalPanel(props: PlanApprovalPanelProps) {
  const { run, detail, t } = props
  const [reason, setReason] = useState('')
  const [disapproveOpen, setDisapproveOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reasonRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (disapproveOpen) reasonRef.current?.focus()
  }, [disapproveOpen])

  const plan = detail.plan

  if (plan === null || plan.requestId === null) return null

  const request = {
    requestId: plan.requestId,
    planRevision: plan.revision,
    planHash: plan.planHash,
  }

  const models = detail.planSupport?.models ?? []
  const modelKeys = new Set(models.map(model => `${model.provider}/${model.model}`))
  const usedRoleIds = new Set(plan.graph.tasks.map(node => node.role))
  const roles = plan.graph.roles.filter(role => usedRoleIds.has(role.id))

  const violationFor = (role: PlanRoleProfile) =>
    planRoleViolation(role, plan.roleModels[role.id], detail.planSupport, modelKeys)

  const invalidRoles = roles.filter(role => violationFor(role) !== null)

  const canApprove = models.length > 0 && invalidRoles.length === 0
  const trimmedReason = reason.trim()

  const act = (work: () => Promise<void>) => {
    if (pending) return

    setPending(true)
    setError(null)

    void work()
      .catch((cause: unknown) => {
        setError(
          t('run.plan.error', {
            message: cause instanceof Error ? cause.message : String(cause),
          }),
        )
      })
      .finally(() => setPending(false))
  }

  const approve = () => {
    act(() => props.onDecidePlan(run.id, { ...request, outcome: 'approve' }))
  }

  const requestChanges = () => {
    act(() => {
      if (trimmedReason.length === 0) return Promise.resolve()

      return props.onDecidePlan(run.id, {
        ...request,
        outcome: 'request_changes',
        message: trimmedReason,
      })
    })
  }

  const cancelRun = () => {
    act(() => {
      if (trimmedReason.length === 0) return Promise.resolve()

      return props.onDecidePlan(run.id, {
        ...request,
        outcome: 'reject',
        message: trimmedReason,
      })
    })
  }

  const setModel = (roleId: string, value: string) => {
    if (pending) return

    act(() =>
      props.onSetPlanRoleModels(run.id, {
        ...request,
        roleModels: { ...plan.roleModels, [roleId]: value },
      }),
    )
  }

  const taskItems = plan.graph.tasks.map((node: TaskNode) => {
    const role = roleOf(plan, node.role)
    const record = detail.tasks.find(task => task.id === node.id) ?? null

    const limits = {
      attempts: node.limits?.maxAttempts ?? DEFAULT_TASK_MAX_ATTEMPTS,
      ms: node.limits?.maxAttemptMs ?? DEFAULT_TASK_MAX_ATTEMPT_MS,
    }

    return createElement(
      'li',
      { key: node.id, className: 'sf-attempt sf-plan-task' },
      createElement(
        'div',
        { className: 'sf-attempt-head' },
        createElement(
          'span',
          { className: 'sf-attempt-ref sf-mono' },
          `${node.id} · ${node.title}`,
        ),
        record === null
          ? null
          : createElement(
              'span',
              { className: `sf-status is-${taskStateTone(record.state)}` },
              t(taskStateLabelKey(record.state)),
            ),
      ),
      createElement(
        'dl',
        { className: 'sf-facts' },
        createElement(
          'div',
          { className: 'sf-fact sf-fact-wrap' },
          createElement('dt', null, t('run.plan.description')),
          createElement('dd', { title: node.description }, node.description),
        ),
        createElement(
          'div',
          { className: 'sf-fact' },
          createElement('dt', null, t('run.plan.role')),
          createElement('dd', null, role === null ? node.role : role.name),
        ),
        createElement(
          'div',
          { className: 'sf-fact' },
          createElement('dt', null, t('run.plan.dependencies')),
          createElement(
            'dd',
            { className: 'sf-mono', title: node.dependsOn.join(', ') },
            node.dependsOn.length === 0 ? t('run.plan.none') : node.dependsOn.join(', '),
          ),
        ),
        createElement(
          'div',
          { className: 'sf-fact' },
          createElement('dt', null, t('run.plan.writeScope')),
          createElement(
            'dd',
            { className: 'sf-mono', title: node.writeScope.join(', ') },
            node.writeScope.length === 0 ? t('run.plan.none') : node.writeScope.join(', '),
          ),
        ),
        createElement(
          'div',
          { className: 'sf-fact' },
          createElement('dt', null, t('run.plan.checks')),
          createElement(
            'dd',
            { className: 'sf-mono', title: node.checks.join(', ') },
            node.checks.length === 0 ? t('run.plan.none') : node.checks.join(', '),
          ),
        ),
        createElement(
          'div',
          { className: 'sf-fact' },
          createElement('dt', null, t('run.plan.limits')),
          createElement(
            'dd',
            { className: 'sf-mono' },
            `${String(limits.attempts)} × ${String(limits.ms)} ms`,
          ),
        ),
      ),
      node.acceptance.length === 0
        ? null
        : createElement(
            'div',
            { className: 'sf-plan-acceptance' },
            createElement('span', { className: 'sf-gates-title' }, t('run.plan.acceptance')),
            createElement(
              'ul',
              { className: 'sf-gate-reasons' },
              node.acceptance.map((item, index) => createElement('li', { key: String(index) }, item)),
            ),
          ),
    )
  })

  const edges = plan.graph.tasks.flatMap(node =>
    node.dependsOn.map(dependency => `${dependency} → ${node.id}`),
  )

  const roleRows = roles.map(role => {
    const selected = plan.roleModels[role.id] ?? ''
    const selectedSupported = modelKeys.has(selected)
    const violation = violationFor(role)

    const options = models.map(model => {
      const key = `${model.provider}/${model.model}`

      return createElement(
        'option',
        { key, value: key },
        model.name !== undefined ? `${model.name} (${key})` : key,
      )
    })

    return createElement(
      'li',
      { key: role.id, className: 'sf-plan-role' },
      createElement(
        'div',
        { className: 'sf-plan-role-row' },
        createElement(
          'span',
          { className: 'sf-plan-role-name' },
          role.name,
        ),
        createElement(
          'label',
          { className: 'sf-plan-model' },
          createElement('span', { className: 'sf-hint' }, t('run.plan.model')),
          createElement(
            'select',
            {
              className: 'sf-select',
              value: selected,
              // Keep the focused control enabled during the round-trip so
              // keyboard focus is not dropped; setModel ignores edits while
              // a request is pending.
              disabled: models.length === 0,
              'aria-label': `${t('run.plan.model')}: ${role.name}`,
              'aria-busy': pending,
              onChange: (event: ChangeEvent<HTMLSelectElement>) => setModel(role.id, event.target.value),
            },
            selectedSupported
              ? null
              : createElement('option', { value: selected }, modelLabel(detail, selected) || '—'),
            options,
          ),
        ),
      ),
      violation === null
        ? null
        : createElement(
            'p',
            { className: 'sf-error sf-plan-role-error', role: 'status' },
            `${role.name}: ${t(planRoleViolationLabelKey(violation))}`,
          ),
      createElement(
        'details',
        { className: 'sf-plan-role-details' },
        createElement('summary', null, t('run.plan.roleDetails')),
        createElement('p', { className: 'sf-hint' }, role.description),
        createElement(
          'dl',
          { className: 'sf-facts' },
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.plan.preset')),
            createElement('dd', { className: 'sf-mono' }, role.preset),
          ),
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.plan.capability')),
            createElement('dd', { className: 'sf-mono' }, role.capability),
          ),
        ),
        createElement(
          'div',
          { className: 'sf-plan-instructions' },
          createElement('span', { className: 'sf-gates-title' }, t('run.plan.instructions')),
          createElement('pre', { className: 'sf-plan-instructions-body' }, role.instructions),
        ),
      ),
    )
  })

  return createElement(
    'section',
    { className: 'sf-plan-approval', 'aria-label': t('run.plan.title') },
    createElement(
      'header',
      { className: 'sf-block-head' },
      createElement('h3', { className: 'sf-block-title' }, t('run.plan.title')),
      createElement(
        'span',
        { className: 'sf-block-meta sf-mono' },
        `v${String(plan.revision)} · ${shortDigest(plan.planHash)}`,
      ),
    ),
    createElement('p', { className: 'sf-field-help' }, t('run.plan.awaitingHint')),
    createElement(
      'div',
      { className: 'sf-plan-tasks' },
      createElement('h4', { className: 'sf-section-title' }, t('run.plan.tasksPreview')),
      createElement('ul', { className: 'sf-attempts' }, taskItems),
      edges.length === 0
        ? null
        : createElement(
            'div',
            { className: 'sf-plan-edges' },
            createElement('span', { className: 'sf-gates-title' }, t('run.plan.edges')),
            createElement(
              'span',
              { className: 'sf-mono' },
              edges.join(' · '),
            ),
          ),
    ),
    createElement(
      'div',
      { className: 'sf-run-head-actions sf-plan-actions' },
      createElement(
        'button',
        {
          type: 'button',
          className: 'sf-btn sf-btn-primary',
          disabled: pending || !canApprove,
          onClick: approve,
        },
        t('run.plan.approve'),
      ),
      createElement(
        'button',
        {
          type: 'button',
          className: 'sf-btn sf-btn-secondary',
          disabled: pending || disapproveOpen,
          'aria-expanded': disapproveOpen,
          onClick: () => setDisapproveOpen(true),
        },
        t('run.plan.disapprove'),
      ),
    ),
    canApprove
      ? null
      : createElement('p', { className: 'sf-error', role: 'status' }, t('run.plan.invalid')),
    disapproveOpen
      ? createElement(
          'div',
          { className: 'sf-plan-disapprove' },
          createElement('p', { className: 'sf-hint' }, t('run.plan.disapproveHint')),
          createElement(
            'label',
            { className: 'sf-field-label', htmlFor: `sf-plan-reason-${run.id}` },
            t('run.plan.reasonLabel'),
          ),
          createElement('textarea', {
            id: `sf-plan-reason-${run.id}`,
            ref: reasonRef,
            className: 'sf-textarea',
            value: reason,
            placeholder: t('run.plan.reasonPlaceholder'),
            onChange: (event: ChangeEvent<HTMLTextAreaElement>) => setReason(event.target.value),
          }),
          createElement(
            'div',
            { className: 'sf-run-head-actions' },
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-btn sf-btn-primary',
                disabled: pending || trimmedReason.length === 0,
                onClick: requestChanges,
              },
              t('run.plan.requestChanges'),
            ),
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-btn sf-btn-secondary',
                disabled: pending || trimmedReason.length === 0,
                onClick: cancelRun,
              },
              t('run.plan.cancelRun'),
            ),
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-btn sf-btn-secondary',
                disabled: pending,
                onClick: () => setDisapproveOpen(false),
              },
              t('run.plan.back'),
            ),
          ),
        )
      : null,
    error === null
      ? null
      : createElement('p', { className: 'sf-error', role: 'alert' }, error),
    createElement(
      'div',
      { className: 'sf-plan-roles' },
      createElement('h4', { className: 'sf-section-title' }, t('run.plan.roles')),
      createElement('ul', { className: 'sf-plan-role-list' }, roleRows),
    ),
  )
}

function planTasksBlock(detail: RunDetailView, t: FactoryTranslate) {
  if (detail.plan == null || (detail.tasks ?? []).length === 0) return null

  const plan = detail.plan

  return createElement(
    'section',
    { className: 'sf-plan-progress', 'aria-label': t('run.plan.tasksProgress') },
    createElement('h4', { className: 'sf-section-title' }, t('run.plan.tasksProgress')),
    (detail.tasks ?? []).map((task: TaskRecord) => {
      const node = plan.graph.tasks.find(candidate => candidate.id === task.id)
      const role = roleOf(plan, node?.role ?? '')

      const attempts: readonly TaskAttempt[] = (detail.taskAttempts ?? []).filter(
        attempt => attempt.taskId === task.id,
      )

      return createElement(
        'article',
        { key: task.id, className: 'sf-attempt sf-plan-progress-task' },
        createElement(
          'div',
          { className: 'sf-attempt-head' },
          createElement(
            'span',
            { className: 'sf-attempt-ref sf-mono' },
            node === undefined ? task.id : `${task.id} · ${node.title}`,
          ),
          createElement(
            'span',
            { className: `sf-status is-${taskStateTone(task.state)}` },
            t(taskStateLabelKey(task.state)),
          ),
        ),
        createElement(
          'dl',
          { className: 'sf-facts' },
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.plan.role')),
            createElement('dd', null, role === null ? '—' : role.name),
          ),
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.plan.model')),
            createElement(
              'dd',
              { className: 'sf-mono' },
              modelLabel(detail, node === undefined ? undefined : plan.roleModels[node.role]) || '—',
            ),
          ),
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.plan.mergeState')),
            createElement(
              'dd',
              { className: 'sf-mono', title: task.merge.commitId ?? undefined },
              t(taskMergeLabelKey(task.merge.state)),
            ),
          ),
          createElement(
            'div',
            { className: 'sf-fact' },
            createElement('dt', null, t('run.plan.commit')),
            createElement(
              'dd',
              { className: 'sf-mono' },
              task.acceptedCommitId === null ? '—' : shortDigest(task.acceptedCommitId),
            ),
          ),
          task.branch === null
            ? null
            : createElement(
                'div',
                { className: 'sf-fact' },
                createElement('dt', null, t('run.branch')),
                createElement('dd', { className: 'sf-mono' }, task.branch),
              ),
        ),
        task.feedback === null
          ? null
          : createElement('p', { className: 'sf-hint sf-plan-task-feedback' }, task.feedback),
        attempts.length === 0
          ? null
          : createElement(
              'div',
              { className: 'sf-plan-task-attempts' },
              createElement('span', { className: 'sf-gates-title' }, t('run.plan.taskAttempts')),
              attempts.map(attempt =>
                createElement(
                  'div',
                  { key: attempt.id, className: 'sf-attempt' },
                  createElement(
                    'div',
                    { className: 'sf-attempt-head' },
                    createElement(
                      'span',
                      { className: 'sf-attempt-ref sf-mono' },
                      t('run.plan.taskAttempt', { number: String(attempt.number) }),
                    ),
                    attemptPill(attempt.state, t),
                  ),
                  createElement(
                    'p',
                    { className: 'sf-hint' },
                    `${roleOf(plan, attempt.roleId)?.name ?? attempt.roleId} · ${
                      modelLabel(detail, attempt.model) || attempt.model
                    } · ${t('run.plan.duration', {
                      seconds: String(Math.max(0, Math.round(attempt.durationMs / 1000))),
                    })}${
                      attempt.usage === null || attempt.usage === undefined
                        ? ''
                        : ` · ${String(attempt.usage.inputTokens)}/${String(attempt.usage.outputTokens)} ${t('run.plan.tokens')}`
                    }`,
                  ),
                  attempt.summary === null || attempt.summary.length === 0
                    ? null
                    : createElement(
                        'p',
                        { className: 'sf-hint' },
                        `${t('run.plan.attemptSummary')}: ${attempt.summary}`,
                      ),
                  attempt.commitId === null
                    ? null
                    : createElement(
                        'p',
                        { className: 'sf-hint sf-mono' },
                        `${t('run.plan.commit')}: ${shortDigest(attempt.commitId)}`,
                      ),
                  attempt.childSessionId === null
                    ? null
                    : createElement(
                        'p',
                        { className: 'sf-hint sf-mono' },
                        `${t('run.plan.childSession')}: ${attempt.childSessionId}`,
                      ),
                  attempt.gateResults.length === 0
                    ? null
                    : createElement(
                        'div',
                        { className: 'sf-gates' },
                        createElement('h5', { className: 'sf-gates-title' }, t('run.gateOutcomes')),
                        attempt.gateResults.map(gate => gateRow(gate, t)),
                      ),
                  attempt.failure === null
                    ? null
                    : createElement(
                        'p',
                        { className: 'sf-error sf-attempt-failure' },
                        createElement(
                          'span',
                          { className: 'sf-failure-code' },
                          t(failureLabelKey(attempt.failure.code)),
                        ),
                        createElement('span', null, attempt.failure.message),
                      ),
                ),
              ),
            ),
      )
    }),
  )
}
