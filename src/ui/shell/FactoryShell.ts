import { createElement, useEffect, useState, type ReactElement } from 'react'
import { isActiveRunState } from '../../factory/execution/records.ts'
import type { ProjectStore } from '../../factory/project/index.ts'
import { checkStartSupport } from '../../factory/workflow/catalog.ts'
import type { WorkItemDraft } from '../../factory/work-item/index.ts'
import type { FactorySlotProps } from '../contracts.ts'
import type { FactoryLocaleKey, FactoryTranslate } from '../locale.ts'
import { NewWorkItemModal } from '../work-item/NewWorkItemModal.ts'
import { useWorkItems } from '../work-item/useWorkItems.ts'
import { WorkItemsView } from '../work-item/WorkItemsView.ts'
import { ProjectSelector } from '../project/ProjectSelector.ts'
import { useProject } from '../project/useProject.ts'
import { useWorkspaceLink } from '../project/useWorkspaceLink.ts'
import { NewRunModal, type RunSetup, type RunStartOutcome } from '../run/NewRunModal.ts'
import { GitHubConnectionPanel } from '../github/GitHubConnectionPanel.ts'
import { RunsView } from '../run/RunsView.ts'
import { readLegacyRunCount } from '../run/legacyRunStorage.ts'
import { startFailureOf } from '../run/runStart.ts'
import type { SessionCatalogInput, SessionDialogInput } from '../run/sessionCatalog.ts'
import { useHostRuns } from '../run/useHostRuns.ts'
import type { StartRunInput } from '../run/hostRunClient.ts'
import { BrandIcon, FolderIcon, RunsIcon, WorkItemsIcon, type IconProps } from '../shared/icons.ts'
import { useWorkspaceStores } from '../workspace/useWorkspaceStores.ts'
import type { WorkspaceStores } from '../workspace/workspaceStores.ts'
import { factoryCss } from './styles.ts'

export interface FactoryShellProps extends FactorySlotProps {
  readonly store: ProjectStore
  readonly workspaceStores: WorkspaceStores
  /** Click-only DSH session navigation, supplied by the client entry. */
  readonly openSession: (sessionId: string) => void
  readonly t: FactoryTranslate
}

type FactoryViewId = 'work-items' | 'runs'

interface FactoryViewDefinition {
  readonly id: FactoryViewId
  readonly label: FactoryLocaleKey
  readonly lede: FactoryLocaleKey
  readonly Icon: (props: IconProps) => ReactElement
}

const FACTORY_VIEWS: Record<FactoryViewId, FactoryViewDefinition> = {
  'work-items': {
    id: 'work-items',
    label: 'nav.workItems',
    lede: 'view.workItemsLede',
    Icon: WorkItemsIcon,
  },
  runs: {
    id: 'runs',
    label: 'nav.runs',
    lede: 'view.runsLede',
    Icon: RunsIcon,
  },
}

const FACTORY_VIEW_ORDER: readonly FactoryViewDefinition[] = [
  FACTORY_VIEWS['work-items'],
  FACTORY_VIEWS.runs,
]

/**
 * The factory page: a top navigation bar (brand, Work Items/Runs navigation,
 * project selector) and the selected view.
 *
 * Work Items stay browser-local. Runs are host-owned: the page reads the
 * host run list/detail through the host client, polls only while a run is
 * active, and never schedules, advances, or stores a run itself. The linked
 * workspace's preserved browser-local v1 runs are only counted for a notice.
 */
export function FactoryShell(props: FactoryShellProps) {
  const project = useProject(props.store)
  const workspaceLink = useWorkspaceLink(props.useWorkspaces, project)
  const workspace = useWorkspaceStores(props.workspaceStores)
  const workItems = useWorkItems(workspace.workItemStore)
  const sessions = props.useSessions(state => state)
  const [activeViewId, setActiveViewId] = useState<FactoryViewId>('work-items')
  const [selectedWorkItemId, setSelectedWorkItemId] = useState<string | null>(null)
  const [newWorkItemOpen, setNewWorkItemOpen] = useState(false)
  const [runDialogWorkItemId, setRunDialogWorkItemId] = useState<string | null>(null)
  const [githubPanelOpen, setGithubPanelOpen] = useState(false)
  const activeView = FACTORY_VIEWS[activeViewId]

  useEffect(() => {
    setSelectedWorkItemId(null)
    setNewWorkItemOpen(false)
    setRunDialogWorkItemId(null)
    setGithubPanelOpen(false)
  }, [workspace.workspaceId])

  const linked =
    project !== null &&
    workspaceLink.selected !== null &&
    workspace.workspaceId === project.workspaceId &&
    workspace.workItemStore !== null &&
    workspace.hostRunClient !== null

  const hostRuns = useHostRuns(
    linked ? workspace.hostRunClient : null,
    linked ? workspace.workspaceId : null,
  )

  const hostRunClient = workspace.hostRunClient
  const workspaceId = workspace.workspaceId

  const dialogWorkItem =
    runDialogWorkItemId === null
      ? null
      : workItems.find(workItem => workItem.id === runDialogWorkItemId) ?? null

  const dialogOpen = newWorkItemOpen || (linked && dialogWorkItem !== null)

  const legacyRunCount =
    linked && workspace.workspaceId !== null ? readLegacyRunCount(workspace.workspaceId) : 0

  const sessionCatalog: SessionCatalogInput = {
    workspace: workspaceLink.selected,
    archivedSessionIds: workspaceLink.archivedSessionIds,
    sessions,
  }

  // The dialog still lists live sessions, but no browser-local run can claim
  // one: runs are host-owned now.
  const sessionDialogInput: SessionDialogInput = { ...sessionCatalog, runs: [] }

  const openRunDialog = (workItemId: string) => {
    if (!linked) return

    if (hostRuns.runs.some(run => run.workItemId === workItemId && isActiveRunState(run.state))) {
      return
    }

    setSelectedWorkItemId(workItemId)
    setRunDialogWorkItemId(workItemId)
  }

  const createWorkItem = (draft: WorkItemDraft): boolean => {
    if (workspace.workItemStore === null) return false

    try {
      const workItem = workspace.workItemStore.add(draft)

      setSelectedWorkItemId(workItem.id)
      setNewWorkItemOpen(false)

      return true
    } catch {
      return false
    }
  }

  const startRun = async (workItemId: string, setup: RunSetup): Promise<RunStartOutcome> => {
    const support = checkStartSupport({
      templateId: setup.templateId,
      approvalMode: setup.approvalMode,
      sessionMode: setup.session.mode,
    })

    // Light/Full v4 accept automatic and human approval; Human waits at the
    // plan gate. Every run uses a new session. The dialog disables Start
    // otherwise; the host rechecks the same support rules.
    if (!support.ok) return { ok: false, failure: 'unavailable' }

    try {
      const workItem = workItems.find(item => item.id === workItemId) ?? null

      let startInput: StartRunInput = {
        workItemId,
        prompt: setup.prompt,
        templateId: setup.templateId,
        approvalMode: setup.approvalMode,
        session: { mode: 'new' },
      }

      if (Object.keys(setup.roleModels).length > 0) {
        startInput = { ...startInput, roleModels: setup.roleModels }
      }

      if (setup.delivery.mode === 'github-pr') {
        startInput = { ...startInput, delivery: setup.delivery }
      }

      if (setup.delivery.mode === 'github-pr' && workItem !== null) {
        startInput = { ...startInput, title: workItem.title }
      }

      await hostRuns.startRun(startInput)

      setRunDialogWorkItemId(null)
      setSelectedWorkItemId(workItemId)
      setActiveViewId('runs')

      return { ok: true }
    } catch (cause) {
      return { ok: false, failure: startFailureOf(cause) }
    }
  }

  let body: ReactElement

  const DocumentPortal = props.useDocumentPortal?.() ?? null

  const withPortal = (node: ReactElement): ReactElement =>
    DocumentPortal === null ? node : createElement(DocumentPortal, null, node)

  if (project === null) {
    body = emptyView(props.t)
  } else if (workspaceLink.loading) {
    body = loadingView(props.t)
  } else if (workspaceLink.missing) {
    body = missingView(props.t)
  } else if (!linked || workspace.workItemStore === null) {
    body = loadingView(props.t)
  } else if (activeViewId === 'work-items') {
    body = createElement(WorkItemsView, {
      workItems,
      runs: hostRuns.runs,
      hostLoading: hostRuns.loading,
      hostLoaded: hostRuns.loaded,
      hostUnavailable: hostRuns.unavailable,
      selectedWorkItemId,
      onSelectWorkItem: setSelectedWorkItemId,
      onRunWorkItem: openRunDialog,
      t: props.t,
    })
  } else {
    body = createElement(RunsView, {
      workItems,
      runs: hostRuns.runs,
      selectedRunId: hostRuns.selectedRunId,
      detail: hostRuns.detail,
      loading: hostRuns.loading,
      loaded: hostRuns.loaded,
      detailLoading: hostRuns.detailLoading,
      unavailable: hostRuns.unavailable,
      retrying: hostRuns.retrying,
      legacyRunCount,
      sessionCatalog,
      onSelectRun: hostRuns.selectRun,
      onCancelRun: runId => hostRuns.cancelRun(runId).then(() => undefined),
      onRetryDelivery: runId => hostRuns.retryDelivery(runId).then(() => undefined),
      onDecidePlan: (runId, input) => hostRuns.decidePlan(runId, input).then(() => undefined),
      onSetPlanRoleModels: (runId, input) =>
        hostRuns.setPlanRoleModels(runId, input).then(() => undefined),
      onOpenSession: props.openSession,
      onRetry: () => {
        void hostRuns.refresh()
      },
      t: props.t,
    })
  }

  return createElement(
    'div',
    { className: 'sf-root' },
    createElement('style', null, factoryCss),
    createElement(
      'div',
      { className: 'sf-shell', inert: dialogOpen ? true : undefined },
      createElement(
        'header',
        { className: 'sf-topbar' },
        createElement(
          'div',
          { className: 'sf-topbar-brand' },
          createElement(
            'span',
            { className: 'sf-brand-mark', 'aria-hidden': true },
            createElement(BrandIcon, { size: 24, active: true }),
          ),
          createElement('span', { className: 'sf-brand-name' }, props.t('title')),
        ),
        createElement(
          'nav',
          { className: 'sf-nav', 'aria-label': props.t('nav.label') },
          FACTORY_VIEW_ORDER.map(view =>
            createElement(
              'button',
              {
                key: view.id,
                type: 'button',
                className: activeViewId === view.id ? 'sf-nav-item is-active' : 'sf-nav-item',
                'aria-current': activeViewId === view.id ? 'page' : undefined,
                onClick: () => setActiveViewId(view.id),
              },
              createElement(
                'span',
                { className: 'sf-nav-icon', 'aria-hidden': true },
                createElement(view.Icon, { size: 18 }),
              ),
              createElement('span', { className: 'sf-nav-label' }, props.t(view.label)),
            ),
          ),
        ),
        createElement(
          'div',
          { className: 'sf-topbar-actions' },
          linked && hostRunClient !== null && workspaceId !== null
            ? createElement(
                'button',
                {
                  type: 'button',
                  className: 'sf-btn sf-btn-secondary',
                  onClick: () => setGithubPanelOpen(true),
                },
                props.t('github.open'),
              )
            : null,
          createElement(ProjectSelector, {
            useWorkspaces: props.useWorkspaces,
            renderFactorySlot: props.renderFactorySlot,
            project,
            t: props.t,
            onConnect: workspaceId => props.store.connect(workspaceId),
          }),
        ),
      ),
      createElement(
        'main',
        { className: 'sf-main' },
        createElement(
          'div',
          { className: 'sf-page' },
          createElement(
            'header',
            { className: 'sf-header' },
            createElement(
              'div',
              { className: 'sf-heading' },
              createElement('h1', { className: 'sf-title' }, props.t(activeView.label)),
              createElement('p', { className: 'sf-subtitle' }, props.t(activeView.lede)),
            ),
            linked && activeViewId === 'work-items'
              ? createElement(
                  'div',
                  { className: 'sf-header-actions' },
                  createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'sf-btn sf-btn-primary',
                      onClick: () => setNewWorkItemOpen(true),
                    },
                    props.t('workItem.new'),
                  ),
                )
              : null,
          ),
          createElement('section', { className: 'sf-body' }, body),
        ),
      ),
    ),
    linked && newWorkItemOpen
      ? withPortal(
          createElement(NewWorkItemModal, {
            t: props.t,
            onClose: () => setNewWorkItemOpen(false),
            onCreate: createWorkItem,
          }),
        )
      : null,
    linked && dialogWorkItem !== null
      ? withPortal(
          createElement(NewRunModal, {
            workItem: dialogWorkItem,
            t: props.t,
            onClose: () => setRunDialogWorkItemId(null),
            sessionCatalog: sessionDialogInput,
            loadAgentSupport:
              hostRunClient !== null && workspaceId !== null
                ? () => hostRunClient.agentSupport(workspaceId)
                : undefined,
            loadGitHub:
              hostRunClient !== null && workspaceId !== null
                ? () => hostRunClient.githubAvailability(workspaceId)
                : undefined,
            onStart: setup => startRun(dialogWorkItem.id, setup),
          }),
        )
      : null,
    githubPanelOpen && hostRunClient !== null && workspaceId !== null
      ? withPortal(
          createElement(GitHubConnectionPanel, {
            t: props.t,
            onClose: () => setGithubPanelOpen(false),
            workspaceId,
            workspaceTitle: workspaceLink.selected?.title ?? workspaceId,
            client: hostRunClient,
          }),
        )
      : null,
  )
}

function loadingView(t: FactoryTranslate) {
  return createElement(
    'div',
    { className: 'sf-panel sf-panel-state', role: 'status' },
    createElement(
      'div',
      { className: 'sf-panel-title-block' },
      createElement('span', { className: 'sf-panel-label' }, t('project.workspace')),
      createElement('h2', { className: 'sf-panel-title' }, t('project.loading')),
    ),
  )
}

function missingView(t: FactoryTranslate) {
  return createElement(
    'div',
    { className: 'sf-panel sf-panel-state' },
    createElement(
      'div',
      { className: 'sf-panel-title-block' },
      createElement('span', { className: 'sf-panel-label' }, t('project.workspace')),
      createElement('h2', { className: 'sf-panel-title' }, t('project.missing')),
    ),
    createElement('p', { className: 'sf-panel-text' }, t('project.missingBody')),
  )
}

function emptyView(t: FactoryTranslate) {
  return createElement(
    'div',
    { className: 'sf-empty' },
    createElement(
      'span',
      { className: 'sf-empty-mark', 'aria-hidden': true },
      createElement(FolderIcon, { size: 22 }),
    ),
    createElement(
      'div',
      { className: 'sf-empty-copy' },
      createElement('h2', { className: 'sf-empty-title' }, t('project.emptyTitle')),
      createElement('p', { className: 'sf-empty-text' }, t('project.emptyBody')),
    ),
  )
}
