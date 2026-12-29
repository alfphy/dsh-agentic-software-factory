import { createElement } from 'react'
import type { RunSummaryView } from '../../factory/execution/projection.ts'
import { isActiveRunState } from '../../factory/execution/records.ts'
import type { WorkItem } from '../../factory/work-item/index.ts'
import type { FactoryTranslate } from '../locale.ts'
import { WorkItemsIcon } from '../shared/icons.ts'
import { stateLabelKey } from '../run/runState.ts'

export interface WorkItemsViewProps {
  readonly workItems: readonly WorkItem[]
  /** Host run summaries for the linked workspace, newest first. */
  readonly runs: readonly RunSummaryView[]
  readonly hostLoading: boolean
  readonly hostLoaded: boolean
  readonly hostUnavailable: boolean
  readonly selectedWorkItemId: string | null
  readonly onSelectWorkItem: (workItemId: string) => void
  readonly onRunWorkItem: (workItemId: string) => void
  readonly t: FactoryTranslate
}

/** The newest host run for a work item that still blocks starting another. */
function activeRunFor(runs: readonly RunSummaryView[], workItemId: string): RunSummaryView | null {
  return runs.find(run => run.workItemId === workItemId && isActiveRunState(run.state)) ?? null
}

/**
 * The Work Items view: the work-item list on the left and the selected work
 * item on the right. The detail shows only its title, description, and the Run
 * action; execution configuration lives in the New run dialog.
 */
export function WorkItemsView(props: WorkItemsViewProps) {
  const { workItems, t } = props

  if (workItems.length === 0) {
    return createElement(
      'div',
      { className: 'sf-empty' },
      createElement(
        'span',
        { className: 'sf-empty-mark', 'aria-hidden': true },
        createElement(WorkItemsIcon, { size: 22 }),
      ),
      createElement(
        'div',
        { className: 'sf-empty-copy' },
        createElement('h2', { className: 'sf-empty-title' }, t('view.workItemsEmptyTitle')),
        createElement('p', { className: 'sf-empty-text' }, t('view.workItemsEmptyBody')),
      ),
    )
  }

  const selected =
    workItems.find(workItem => workItem.id === props.selectedWorkItemId) ?? workItems[0] ?? null

  return createElement(
    'div',
    { className: 'sf-layout' },
    createElement(
      'section',
      { className: 'sf-stack', 'aria-label': t('workItem.listLabel') },
      workItems.map(workItem =>
        createElement(
          'button',
          {
            key: workItem.id,
            type: 'button',
            className:
              workItem.id === selected?.id
                ? 'sf-card sf-work-item-card is-selected'
                : 'sf-card sf-work-item-card',
            'aria-pressed': workItem.id === selected?.id,
            onClick: () => props.onSelectWorkItem(workItem.id),
          },
          createElement(
            'span',
            { className: 'sf-card-ref' },
            t('workItem.number', { number: String(workItem.number) }),
          ),
          createElement('span', { className: 'sf-card-title' }, workItem.title),
          createElement('span', { className: 'sf-card-desc' }, workItem.description),
        ),
      ),
    ),
    selected === null ? null : workItemDetail(selected, props),
  )
}

function workItemDetail(workItem: WorkItem, props: WorkItemsViewProps) {
  const { runs, t } = props
  const activeRun = activeRunFor(runs, workItem.id)
  const hasRuns = runs.some(run => run.workItemId === workItem.id)
  const label = t(hasRuns ? 'workItem.runAgain' : 'workItem.run')
  const hostReady = props.hostLoaded && !props.hostUnavailable && !props.hostLoading

  return createElement(
    'article',
    { className: 'sf-panel sf-work-item-panel', 'aria-label': t('workItem.detailLabel') },
    createElement(
      'header',
      { className: 'sf-detail-head' },
      createElement(
        'p',
        { className: 'sf-kicker sf-mono' },
        t('workItem.ref', { number: String(workItem.number) }),
      ),
      createElement('h2', { className: 'sf-detail-title' }, workItem.title),
    ),
    createElement(
      'div',
      { className: 'sf-detail-body' },
      createElement('p', { className: 'sf-work-item-desc' }, workItem.description),
    ),
    createElement(
      'footer',
      { className: 'sf-panel-foot' },
      createElement(
        'button',
        {
          type: 'button',
          className: 'sf-btn sf-btn-primary sf-btn-block',
          disabled: activeRun !== null || !hostReady,
          'aria-haspopup': activeRun === null && hostReady ? 'dialog' : undefined,
          'aria-controls': activeRun === null && hostReady ? 'sf-new-run' : undefined,
          onClick: () => props.onRunWorkItem(workItem.id),
        },
        label,
      ),
      activeRun !== null
        ? createElement(
            'p',
            { className: 'sf-hint' },
            t('workItem.runBlocked', {
              number: String(activeRun.number),
              state: t(stateLabelKey(activeRun.state)),
            }),
          )
        : hostReady
          ? null
          : createElement(
              'p',
              { className: 'sf-hint', role: 'status' },
              t(props.hostUnavailable ? 'workItem.hostUnavailable' : 'workItem.hostLoading'),
            ),
    ),
  )
}
