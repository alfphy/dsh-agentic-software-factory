/** Client half of the plugin bundle: locale, slots and the factory page. */
import { createElement } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: each import pulls the Context merge that supplies the service
// this plugin consumes (`ctx.slots`, `ctx.locale`) and the `main` /
// `sidebar.panellist` SlotMap entries.
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

import { createProjectStore } from './factory/project/index.ts'
import type { FactorySlotProps, SessionsHook, WorkspacesHook } from './ui/contracts.ts'
import { createBrowserWorkItemRepository } from './ui/work-item/browserWorkItemRepository.ts'
import { FACTORY_LOCALE_MESSAGES, type FactoryTranslate } from './ui/locale.ts'
import { createBrowserProjectRepository } from './ui/project/browserProjectRepository.ts'
import { createHostRunClient } from './ui/run/hostRunClient.ts'
import { FactoryShell } from './ui/shell/FactoryShell.ts'
import { BrandIcon } from './ui/shared/icons.ts'
import { createWorkspaceStores } from './ui/workspace/workspaceStores.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Existing DSH Workspace UI capability; the factory only opens a session on click. */
    uiWorkspace: {
      openSession(sessionId: string): void
    }
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'dsh-agentic-software-factory': string
  }

  interface GlobalStandardProps {
    /** Workspace snapshot hook synthesized by the renderer's standard kit. */
    useWorkspaces: WorkspacesHook
    /** Live session list hook synthesized by the renderer's standard kit. */
    useSessions: SessionsHook
  }
}

export const inject = ['slots', 'locale', 'uiWorkspace']

const NS = 'dsh-agentic-software-factory'
const PANEL_ID = 'software-factory'

export function apply(ctx: ClientContext): void {
  ctx.effect(
    () => ctx.locale.register(NS, FACTORY_LOCALE_MESSAGES),
    'dsh-agentic-software-factory: locale',
  )
  const t: FactoryTranslate = ctx.locale.bind(NS)
  const projectStore = createProjectStore(createBrowserProjectRepository())
  // Runs are host-owned; the browser never stores or advances them. The work
  // item store stays browser-local.
  const hostRunClient = createHostRunClient()

  const workspaceStores = createWorkspaceStores(projectStore, {
    workItems: createBrowserWorkItemRepository,
    hostRunClient: () => hostRunClient,
  })

  function Page(props: FactorySlotProps) {
    return createElement(FactoryShell, {
      store: projectStore,
      workspaceStores,
      t,
      useWorkspaces: props.useWorkspaces,
      useSessions: props.useSessions,
      openSession: sessionId => ctx.uiWorkspace.openSession(sessionId),
      renderFactorySlot: props.renderFactorySlot,
      useDocumentPortal: props.useDocumentPortal,
    })
  }

  ctx.slots.inject('main', () =>
    ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, Page),
  )

  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      { name: 'sidebar.panellist', id: PANEL_ID, order: 30, label: () => t('title'), locale: NS },
      BrandIcon,
    ),
  )
}
