import { createElement, useRef, useState } from 'react'
import type { FactoryProject } from '../../factory/project/index.ts'
import type { RenderFactorySlot, WorkspacesHook } from '../contracts.ts'
import type { FactoryTranslate } from '../locale.ts'
import { ChevronIcon, FolderIcon } from '../shared/icons.ts'
import { useWorkspaceLink } from './useWorkspaceLink.ts'

export interface ProjectSelectorProps {
  readonly useWorkspaces: WorkspacesHook
  readonly renderFactorySlot: RenderFactorySlot
  readonly project: FactoryProject | null
  readonly t: FactoryTranslate
  readonly onConnect: (workspaceId: string) => void
}

/**
 * The project dropdown.
 *
 * The trigger is ours; the menu is DSH's own `workspace.picker` Factory, so
 * the list, "Add workspace…", directory flow, portal and dismissal stay in
 * sync with the rest of the UI. Picking a workspace only changes the factory's
 * project link; it does not open a session or move the host's navigation.
 */
export function ProjectSelector(props: ProjectSelectorProps) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const { selected, loading, missing } = useWorkspaceLink(props.useWorkspaces, props.project)

  const value =
    selected?.title ??
    (loading
      ? props.t('project.loading')
      : missing
        ? props.t('project.missing')
        : props.t('project.select'))

  return createElement(
    'div',
    { className: 'sf-select-wrap' },
    createElement(
      'button',
      {
        type: 'button',
        className: 'sf-select',
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        ref: anchorRef,
        onClick: () => setOpen(current => !current),
      },
      createElement(
        'span',
        { className: 'sf-select-mark', 'aria-hidden': true },
        createElement(FolderIcon, { size: 18 }),
      ),
      createElement(
        'span',
        { className: 'sf-select-copy' },
        createElement('span', { className: 'sf-select-label' }, props.t('project.label')),
        createElement('span', { className: 'sf-select-value' }, value),
      ),
      createElement(
        'span',
        { className: 'sf-select-chevron', 'aria-hidden': true },
        createElement(ChevronIcon, { size: 14 }),
      ),
    ),
    props.renderFactorySlot('workspace.picker', {
      open,
      anchorRef,
      selectedId: props.project?.workspaceId,
      onPick: workspaceId => {
        setOpen(false)
        props.onConnect(workspaceId)
      },
      onClose: () => setOpen(false),
    }),
  )
}
