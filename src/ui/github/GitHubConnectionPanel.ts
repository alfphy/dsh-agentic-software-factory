import { createElement, useEffect, useState } from 'react'
import type {
  GitHubAuthStatus,
  GitHubCloneJobView,
  GitHubConnectionView,
  GitHubDeviceFlowView,
  GitHubRepositoryView,
} from '../../factory/app/github.ts'
import type { FactoryTranslate } from '../locale.ts'
import { CloseIcon } from '../shared/icons.ts'
import { isHostRunClientError, type HostRunClient } from '../run/hostRunClient.ts'

export type GitHubPanelClient = Pick<
  HostRunClient,
  | 'githubAuthStatus'
  | 'startGitHubDeviceFlow'
  | 'githubDeviceFlowStatus'
  | 'cancelGitHubDeviceFlow'
  | 'signInGitHubPat'
  | 'disconnectGitHub'
  | 'listGitHubRepositories'
  | 'createGitHubRepository'
  | 'githubConnection'
  | 'connectGitHub'
  | 'unlinkGitHub'
  | 'startGitHubClone'
  | 'githubCloneJob'
>

export interface GitHubConnectionPanelProps {
  readonly t: FactoryTranslate
  readonly onClose: () => void
  readonly workspaceId: string
  readonly workspaceTitle: string
  readonly client: GitHubPanelClient
}

type PanelView = 'summary' | 'pat' | 'device' | 'picker' | 'clone'

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function formatExpiry(timestamp: number): string {
  const date = new Date(timestamp)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${hours}:${minutes}`
}

/**
 * Single-user GitHub panel: account sign-in (device flow or PAT), repository
 * picker/create, connect/unlink, and clone. The host owns every token; the
 * panel only reads account and repository metadata.
 */
export function GitHubConnectionPanel(props: GitHubConnectionPanelProps) {
  const { t, client, workspaceId } = props
  const [auth, setAuth] = useState<GitHubAuthStatus | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [connection, setConnection] = useState<GitHubConnectionView | null>(null)
  const [connectionLoading, setConnectionLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [view, setView] = useState<PanelView>('summary')
  const [busy, setBusy] = useState(false)
  const [flow, setFlow] = useState<GitHubDeviceFlowView | null>(null)
  const [pat, setPat] = useState('')
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [repos, setRepos] = useState<readonly GitHubRepositoryView[]>([])
  const [repoQuery, setRepoQuery] = useState('')
  const [repoPage, setRepoPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [reposLoading, setReposLoading] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newPrivate, setNewPrivate] = useState(true)
  const [createError, setCreateError] = useState<string | null>(null)
  const [pendingInit, setPendingInit] = useState<GitHubRepositoryView | null>(null)
  const [pendingReplace, setPendingReplace] = useState<GitHubRepositoryView | null>(null)
  const [cloneRepo, setCloneRepo] = useState<GitHubRepositoryView | null>(null)
  const [cloneParent, setCloneParent] = useState('')
  const [cloneFolder, setCloneFolder] = useState('')
  const [cloneJob, setCloneJob] = useState<GitHubCloneJobView | null>(null)
  const [cloneError, setCloneError] = useState<string | null>(null)

  const loadAuth = async (): Promise<void> => {
    try {
      const next = await client.githubAuthStatus()
      setAuth(next)
      setAuthLoading(false)
    } catch (cause) {
      setError(errorMessage(cause))
      setAuthLoading(false)
    }
  }

  const loadConnection = async (): Promise<void> => {
    try {
      setConnection(await client.githubConnection(workspaceId))
      setConnectionLoading(false)
    } catch (cause) {
      setError(errorMessage(cause))
      setConnectionLoading(false)
    }
  }

  const loadRepos = async (page: number, append: boolean): Promise<void> => {
    setReposLoading(true)
    setError(null)

    try {
      const result = await client.listGitHubRepositories(page)
      setRepos(current =>
        append ? [...current, ...result.repositories.filter(item => !current.some(seen => seen.id === item.id))] : result.repositories,
      )
      setRepoPage(result.page)
      setHasMore(result.hasMore)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setReposLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false

    setAuthLoading(true)
    void client
      .githubAuthStatus()
      .then(next => {
        if (cancelled) return
        setAuth(next)
        setAuthLoading(false)
      })
      .catch(cause => {
        if (cancelled) return
        setError(errorMessage(cause))
        setAuthLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [client, workspaceId])

  useEffect(() => {
    let cancelled = false

    if (auth?.signedIn !== true) {
      setConnection(null)
      setConnectionLoading(false)

      return () => {
        cancelled = true
      }
    }

    setConnectionLoading(true)
    void client
      .githubConnection(workspaceId)
      .then(next => {
        if (cancelled) return
        setConnection(next)
        setConnectionLoading(false)
      })
      .catch(cause => {
        if (cancelled) return
        setError(errorMessage(cause))
        setConnectionLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [auth?.signedIn, client, workspaceId])

  useEffect(() => {
    if (view !== 'device' || flow === null || flow.state !== 'pending') return

    const timer = setTimeout(() => {
      void client
        .githubDeviceFlowStatus(flow.flowId)
        .then(next => {
          setFlow(next)

          if (next.state === 'authorized') {
            setView('summary')
            setFlow(null)
            void loadAuth()
          } else if (next.message !== null) {
            setError(next.message)
          }
        })
        .catch(cause => setError(errorMessage(cause)))
    }, 2000)

    return () => {
      clearTimeout(timer)
    }
  }, [view, flow, client])

  useEffect(() => {
    if (cloneJob === null || cloneJob.state !== 'running') return

    const timer = setTimeout(() => {
      void client
        .githubCloneJob(cloneJob.jobId)
        .then(next => {
          setCloneJob(next)

          if (next.state === 'succeeded') {
            setNotice(t('github.cloneSelectWorkspace', { title: next.workspaceTitle }))
          }
        })
        .catch(cause => setCloneError(errorMessage(cause)))
    }, 1000)

    return () => {
      clearTimeout(timer)
    }
  }, [cloneJob, client, t])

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
  }, [])

  const startDeviceFlow = async (): Promise<void> => {
    setBusy(true)
    setError(null)

    try {
      const next = await client.startGitHubDeviceFlow()
      setFlow(next)
      setView('device')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const cancelDeviceFlow = async (): Promise<void> => {
    if (flow === null) return

    try {
      await client.cancelGitHubDeviceFlow(flow.flowId)
    } catch (cause) {
      setError(errorMessage(cause))
    }

    setFlow(null)
    setView('summary')
  }

  const signInWithPat = async (): Promise<void> => {
    const token = pat

    setPat('')
    setBusy(true)
    setError(null)

    try {
      setAuth(await client.signInGitHubPat(token))
      setView('summary')
      setConnectionLoading(true)
      void loadConnection()
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    setConfirmDisconnect(false)

    try {
      setAuth(await client.disconnectGitHub())
      setConnection(null)
      setView('summary')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const openPicker = (): void => {
    setView('picker')
    setError(null)
    setNotice(null)
    setSelected(null)
    setPendingInit(null)
    setPendingReplace(null)
    setShowCreate(false)
    setRepoQuery('')
    void loadRepos(1, false)
  }

  const selectedRepo = repos.find(repo => repo.fullName === selected) ?? null

  const connect = async (
    repo: GitHubRepositoryView,
    flags: { readonly replaceRemote?: boolean; readonly initGit?: boolean } = {},
  ): Promise<void> => {
    setBusy(true)
    setError(null)
    setPendingInit(null)
    setPendingReplace(null)

    try {
      const next = await client.connectGitHub(workspaceId, {
        owner: repo.owner,
        repo: repo.name,
        replaceRemote: flags.replaceRemote,
        initGit: flags.initGit,
      })

      setConnection(next)
      setView('summary')
      setNotice(t('github.linked', { repo: next.link?.repository.fullName ?? repo.fullName }))
    } catch (cause) {
      if (cause instanceof Error && isHostRunClientError(cause)) {
        if (cause.code === 'github-not-git-repo') {
          setPendingInit(repo)

          return
        }

        if (cause.code === 'github-remote-conflict') {
          setPendingReplace(repo)

          return
        }
      }

      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const createRepository = async (): Promise<void> => {
    setBusy(true)
    setCreateError(null)

    try {
      const created = await client.createGitHubRepository({
        name: newName,
        description: newDescription.trim().length > 0 ? newDescription : undefined,
        private: newPrivate,
      })

      setRepos(current => [created, ...current.filter(repo => repo.id !== created.id)])
      setSelected(created.fullName)
      setShowCreate(false)
      setNewName('')
      setNewDescription('')
      setNewPrivate(true)
    } catch (cause) {
      setCreateError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const unlink = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    setNotice(null)

    try {
      setConnection(await client.unlinkGitHub(workspaceId))
      setNotice(t('github.unlinkedNotice'))
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const openClone = (repo: GitHubRepositoryView): void => {
    setCloneRepo(repo)
    setCloneParent(auth?.defaultCloneParent ?? '')
    setCloneFolder(repo.name)
    setCloneJob(null)
    setCloneError(null)
    setNotice(null)
    setView('clone')
  }

  const startClone = async (): Promise<void> => {
    if (cloneRepo === null) return

    setBusy(true)
    setCloneError(null)
    setNotice(null)

    try {
      const job = await client.startGitHubClone({
        owner: cloneRepo.owner,
        repo: cloneRepo.name,
        parentDirectory: cloneParent.trim(),
        directoryName: cloneFolder.trim().length > 0 ? cloneFolder.trim() : undefined,
      })

      setCloneJob(job)
    } catch (cause) {
      setCloneError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const copyCode = async (): Promise<void> => {
    if (flow === null || flow.userCode === null) return

    try {
      await navigator.clipboard.writeText(flow.userCode)
      setNotice(t('github.copied'))
    } catch {
      setError(t('github.copyFailed'))
    }
  }

  const filteredRepos =
    repoQuery.trim().length === 0
      ? repos
      : repos.filter(repo => repo.fullName.toLowerCase().includes(repoQuery.trim().toLowerCase()))

  const renderError = () =>
    error === null ? null : createElement('p', { className: 'sf-error', role: 'alert' }, error)

  const renderNotice = () =>
    notice === null
      ? null
      : createElement('p', { className: 'sf-note', role: 'status' }, notice)

  const renderPat = () =>
    createElement(
      'form',
      {
        className: 'sf-field',
        onSubmit: event => {
          event.preventDefault()

          if (!busy) void signInWithPat()
        },
      },
      createElement(
        'label',
        { className: 'sf-field-label', htmlFor: 'sf-github-pat' },
        t('github.patLabel'),
      ),
      createElement('input', {
        id: 'sf-github-pat',
        className: 'sf-input',
        type: 'password',
        autoComplete: 'off',
        value: pat,
        placeholder: t('github.patPlaceholder'),
        onChange: event => setPat(event.target.value),
      }),
      createElement('p', { className: 'sf-field-help' }, t('github.patHint')),
      createElement(
        'div',
        { className: 'sf-panel-foot' },
        createElement(
          'button',
          { type: 'submit', className: 'sf-btn sf-btn-primary', disabled: busy || pat.trim().length === 0 },
          t('github.saveToken'),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-secondary',
            onClick: () => {
              setPat('')
              setView('summary')
            },
          },
          t('github.back'),
        ),
      ),
    )

  const renderDevice = () => {
    if (flow === null) return null

    return createElement(
      'div',
      { className: 'sf-field' },
      createElement('p', { className: 'sf-field-help' }, t('github.codeInstructions')),
      createElement(
        'div',
        { className: 'sf-github-code' },
        createElement('code', null, flow.userCode),
        createElement(
          'button',
          { type: 'button', className: 'sf-btn sf-btn-secondary', onClick: () => void copyCode() },
          t('github.copy'),
        ),
        createElement(
          'a',
          {
            className: 'sf-btn sf-btn-secondary',
            href: flow.verificationUri,
            target: '_blank',
            rel: 'noreferrer',
          },
          t('github.openGitHub'),
        ),
      ),
      flow.expiresAt === null
        ? null
        : createElement(
            'p',
            { className: 'sf-field-help' },
            t('github.codeExpiry', { time: formatExpiry(flow.expiresAt) }),
          ),
      flow.state === 'pending'
        ? createElement('p', { className: 'sf-note', role: 'status' }, t('github.waiting'))
        : null,
      createElement(
        'div',
        { className: 'sf-panel-foot' },
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-secondary',
            onClick: () => void cancelDeviceFlow(),
          },
          t('action.cancel'),
        ),
      ),
    )
  }

  const renderPicker = () =>
    createElement(
      'div',
      { className: 'sf-field' },
      connection !== null && connection.git.nested && connection.git.repositoryRoot !== null
        ? createElement(
            'p',
            { className: 'sf-field-help' },
            `${t('github.gitRoot')}: ${connection.git.repositoryRoot}`,
          )
        : null,
      createElement(
        'input',
        {
          className: 'sf-input',
          type: 'search',
          value: repoQuery,
          placeholder: t('github.searchPlaceholder'),
          'aria-label': t('github.searchPlaceholder'),
          onChange: event => setRepoQuery(event.target.value),
        },
      ),
      reposLoading && repos.length === 0
        ? createElement('p', { className: 'sf-note', role: 'status' }, t('run.modelsLoading'))
        : createElement(
            'div',
            { className: 'sf-github-list', role: 'radiogroup', 'aria-label': t('github.pickerTitle') },
            filteredRepos.length === 0
              ? createElement('p', { className: 'sf-note' }, t('github.noRepositories'))
              : filteredRepos.map(repo =>
                  createElement(
                    'label',
                    {
                      key: repo.id,
                      className:
                        selected === repo.fullName ? 'sf-github-row is-selected' : 'sf-github-row',
                    },
                    createElement('input', {
                      type: 'radio',
                      name: 'sf-github-repo',
                      checked: selected === repo.fullName,
                      onChange: () => {
                        setSelected(repo.fullName)
                        setPendingInit(null)
                        setPendingReplace(null)
                      },
                    }),
                    createElement(
                      'span',
                      { className: 'sf-github-row-main' },
                      createElement('span', { className: 'sf-mono' }, repo.fullName),
                      createElement(
                        'span',
                        { className: 'sf-github-row-meta' },
                        `${repo.private ? t('github.private') : t('github.public')} · ${
                          repo.canPush ? t('github.push') : t('github.read')
                        }${repo.archived ? ` · ${t('github.archived')}` : ''}`,
                      ),
                    ),
                  ),
                ),
          ),
      hasMore
        ? createElement(
            'button',
            {
              type: 'button',
              className: 'sf-btn sf-btn-secondary',
              disabled: reposLoading,
              onClick: () => void loadRepos(repoPage + 1, true),
            },
            t('github.loadMore'),
          )
        : null,
      selectedRepo !== null && !selectedRepo.canPush
        ? createElement('p', { className: 'sf-field-help' }, t('github.readOnlyWarning'))
        : null,
      showCreate
        ? createElement(
            'div',
            { className: 'sf-github-create' },
            createElement(
              'label',
              { className: 'sf-field-label', htmlFor: 'sf-github-new-name' },
              t('github.newRepoName'),
            ),
            createElement('input', {
              id: 'sf-github-new-name',
              className: 'sf-input',
              value: newName,
              autoComplete: 'off',
              onChange: event => setNewName(event.target.value),
            }),
            createElement(
              'label',
              { className: 'sf-field-label', htmlFor: 'sf-github-new-description' },
              t('github.newRepoDescription'),
            ),
            createElement('input', {
              id: 'sf-github-new-description',
              className: 'sf-input',
              value: newDescription,
              autoComplete: 'off',
              onChange: event => setNewDescription(event.target.value),
            }),
            createElement(
              'label',
              { className: 'sf-field-label', htmlFor: 'sf-github-new-visibility' },
              t('github.newRepoVisibility'),
            ),
            createElement(
              'select',
              {
                id: 'sf-github-new-visibility',
                className: 'sf-input',
                value: newPrivate ? 'private' : 'public',
                onChange: event => {
                  // SAFETY: this handler is attached directly to the select below.
                  const value = (event.currentTarget as HTMLSelectElement).value
                  setNewPrivate(value === 'private')
                },
              },
              createElement('option', { value: 'private' }, t('github.newRepoPrivate')),
              createElement('option', { value: 'public' }, t('github.newRepoPublic')),
            ),
            createError === null
              ? null
              : createElement('p', { className: 'sf-error', role: 'alert' }, createError),
            createElement(
              'div',
              { className: 'sf-panel-foot' },
              createElement(
                'button',
                {
                  type: 'button',
                  className: 'sf-btn sf-btn-primary',
                  disabled: busy || newName.trim().length === 0,
                  onClick: () => void createRepository(),
                },
                t('github.createRepository'),
              ),
              createElement(
                'button',
                {
                  type: 'button',
                  className: 'sf-btn sf-btn-secondary',
                  onClick: () => setShowCreate(false),
                },
                t('action.cancel'),
              ),
            ),
          )
        : createElement(
            'button',
            {
              type: 'button',
              className: 'sf-btn sf-btn-secondary',
              onClick: () => setShowCreate(true),
            },
            t('github.createNewRepository'),
          ),
      pendingInit !== null
        ? createElement(
            'div',
            { className: 'sf-github-confirm' },
            createElement('p', { className: 'sf-field-help' }, t('github.initializeGitHint')),
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-btn sf-btn-primary',
                disabled: busy,
                onClick: () => void connect(pendingInit, { initGit: true }),
              },
              t('github.initializeGit'),
            ),
          )
        : null,
      pendingReplace !== null
        ? createElement(
            'div',
            { className: 'sf-github-confirm' },
            createElement(
              'p',
              { className: 'sf-field-help' },
              t('github.replaceOriginHint', {
                current: connection?.git.originUrl ?? '',
                target: `https://github.com/${pendingReplace.fullName}.git`,
              }),
            ),
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-btn sf-btn-primary',
                disabled: busy,
                onClick: () => void connect(pendingReplace, { replaceRemote: true }),
              },
              t('github.replaceOrigin'),
            ),
          )
        : null,
      createElement(
        'div',
        { className: 'sf-panel-foot' },
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-primary',
            disabled: busy || selectedRepo === null,
            onClick: () => {
              if (selectedRepo !== null) void connect(selectedRepo)
            },
          },
          t('github.connectSelected'),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-secondary',
            disabled: busy || selectedRepo === null,
            onClick: () => {
              if (selectedRepo !== null) openClone(selectedRepo)
            },
          },
          t('github.cloneRepository'),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-secondary',
            onClick: () => setView('summary'),
          },
          t('github.back'),
        ),
      ),
    )

  const renderClone = () => {
    if (cloneRepo === null) return null

    const destination =
      cloneParent.trim().length === 0
        ? ''
        : `${cloneParent.trim().replace(/[\\/]+$/, '')}/${cloneFolder.trim().length === 0 ? cloneRepo.name : cloneFolder.trim()}`

    return createElement(
      'div',
      { className: 'sf-field' },
      createElement('p', { className: 'sf-mono' }, cloneRepo.fullName),
      createElement(
        'label',
        { className: 'sf-field-label', htmlFor: 'sf-github-clone-parent' },
        t('github.cloneParent'),
      ),
      createElement('input', {
        id: 'sf-github-clone-parent',
        className: 'sf-input',
        value: cloneParent,
        autoComplete: 'off',
        onChange: event => setCloneParent(event.target.value),
      }),
      createElement(
        'label',
        { className: 'sf-field-label', htmlFor: 'sf-github-clone-folder' },
        t('github.cloneFolder'),
      ),
      createElement('input', {
        id: 'sf-github-clone-folder',
        className: 'sf-input',
        value: cloneFolder,
        autoComplete: 'off',
        onChange: event => setCloneFolder(event.target.value),
      }),
      destination.length === 0
        ? null
        : createElement(
            'p',
            { className: 'sf-field-help' },
            `${t('github.cloneDirectory')}: ${destination}`,
          ),
      createElement('p', { className: 'sf-field-help' }, t('github.cloneParentHint')),
      cloneError === null
        ? null
        : createElement('p', { className: 'sf-error', role: 'alert' }, cloneError),
      cloneJob === null
        ? null
        : cloneJob.state === 'running'
          ? createElement('p', { className: 'sf-note', role: 'status' }, t('github.cloneRunning'))
          : cloneJob.state === 'succeeded'
            ? createElement('p', { className: 'sf-note', role: 'status' }, t('github.cloneSucceeded'))
            : cloneJob.state === 'interrupted'
              ? createElement('p', { className: 'sf-error', role: 'alert' }, t('github.cloneInterrupted'))
              : createElement(
                  'p',
                  { className: 'sf-error', role: 'alert' },
                  t('github.cloneFailed', { message: cloneJob.error ?? '' }),
                ),
      createElement(
        'div',
        { className: 'sf-panel-foot' },
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-primary',
            disabled:
              busy ||
              cloneParent.trim().length === 0 ||
              (cloneJob !== null && cloneJob.state === 'running'),
            onClick: () => void startClone(),
          },
          t('github.cloneStart'),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-btn sf-btn-secondary',
            onClick: () => setView('summary'),
          },
          t('github.back'),
        ),
      ),
    )
  }

  const renderConnection = () => {
    if (connectionLoading) {
      return createElement('p', { className: 'sf-note', role: 'status' }, t('run.modelsLoading'))
    }

    if (connection === null) return null

    const link = connection.link

    return createElement(
      'div',
      { className: 'sf-field' },
      createElement(
        'div',
        { className: 'sf-facts' },
        connection.git.nested && connection.git.repositoryRoot !== null
          ? createElement(
              'div',
              { className: 'sf-fact sf-fact-wrap' },
              createElement('dt', null, t('github.gitRoot')),
              createElement('dd', { className: 'sf-mono' }, connection.git.repositoryRoot),
            )
          : null,
        createElement(
          'div',
          { className: 'sf-fact' },
          createElement('dt', null, t('github.project')),
          createElement('dd', null, props.workspaceTitle),
        ),
        createElement(
          'div',
          { className: 'sf-fact' },
          createElement('dt', null, t('github.repository')),
          createElement(
            'dd',
            { className: 'sf-mono' },
            link === null ? t('github.notConnected') : link.repository.fullName,
          ),
        ),
        link === null
          ? null
          : createElement(
              'div',
              { className: 'sf-fact' },
              createElement('dt', null, t('github.baseBranch')),
              createElement('dd', { className: 'sf-mono' }, link.repository.defaultBranch),
            ),
      ),
      connection.requiresInit ? createElement('p', { className: 'sf-field-help' }, t('github.notGitHint')) : null,
      connection.requiresReplaceRemote && link !== null
        ? createElement(
            'p',
            { className: 'sf-field-help' },
            t('github.replaceOriginHint', {
              current: connection.git.originUrl ?? '',
              target: link.remote.url,
            }),
          )
        : null,
      createElement(
        'div',
        { className: 'sf-panel-foot' },
        link === null
          ? [
              createElement(
                'button',
                {
                  key: 'choose',
                  type: 'button',
                  className: 'sf-btn sf-btn-primary',
                  onClick: openPicker,
                },
                t('github.chooseRepository'),
              ),
              createElement(
                'button',
                {
                  key: 'clone',
                  type: 'button',
                  className: 'sf-btn sf-btn-secondary',
                  onClick: openPicker,
                },
                t('github.cloneRepository'),
              ),
            ]
          : [
              createElement(
                'button',
                {
                  key: 'change',
                  type: 'button',
                  className: 'sf-btn sf-btn-secondary',
                  onClick: openPicker,
                },
                t('github.changeRepository'),
              ),
              createElement(
                'button',
                {
                  key: 'unlink',
                  type: 'button',
                  className: 'sf-btn sf-btn-secondary',
                  disabled: busy,
                  onClick: () => void unlink(),
                },
                t('github.unlink'),
              ),
            ],
      ),
    )
  }

  const renderSummary = () => {
    if (authLoading) {
      return createElement('p', { className: 'sf-note', role: 'status' }, t('run.modelsLoading'))
    }

    if (auth === null) return null

    if (!auth.signedIn) {
      return createElement(
        'div',
        { className: 'sf-field' },
        createElement('p', { className: 'sf-field-help' }, t('github.signInPrompt')),
        createElement(
          'div',
          { className: 'sf-panel-foot' },
          auth.deviceFlowAvailable
            ? createElement(
                'button',
                {
                  type: 'button',
                  className: 'sf-btn sf-btn-primary',
                  disabled: busy,
                  onClick: () => void startDeviceFlow(),
                },
                t('github.signInWithGitHub'),
              )
            : null,
          createElement(
            'button',
            {
              type: 'button',
              className: 'sf-btn sf-btn-secondary',
              onClick: () => setView('pat'),
            },
            t('github.usePat'),
          ),
        ),
      )
    }

    return createElement(
      'div',
      { className: 'sf-field' },
      createElement(
        'div',
        { className: 'sf-facts' },
        createElement(
          'div',
          { className: 'sf-fact' },
          createElement('dt', null, t('github.account')),
          createElement(
            'dd',
            { className: 'sf-mono' },
            auth.account === null ? '—' : `@${auth.account.login}`,
          ),
        ),
      ),
      confirmDisconnect
        ? createElement(
            'div',
            { className: 'sf-github-confirm' },
            createElement('p', { className: 'sf-field-help' }, t('github.disconnectConfirm')),
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-btn sf-btn-primary',
                disabled: busy,
                onClick: () => void disconnect(),
              },
              t('github.disconnect'),
            ),
            createElement(
              'button',
              {
                type: 'button',
                className: 'sf-btn sf-btn-secondary',
                onClick: () => setConfirmDisconnect(false),
              },
              t('action.cancel'),
            ),
          )
        : createElement(
            'button',
            {
              type: 'button',
              className: 'sf-btn sf-btn-secondary',
              onClick: () => setConfirmDisconnect(true),
            },
            t('github.disconnect'),
          ),
      renderConnection(),
    )
  }

  const titleKey =
    view === 'picker'
      ? 'github.pickerTitle'
      : view === 'clone'
        ? 'github.cloneTitle'
        : 'github.title'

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
        role: 'dialog',
        'aria-modal': true,
        'aria-labelledby': 'sf-github-panel-heading',
      },
      createElement(
        'header',
        { className: 'sf-modal-head' },
        createElement(
          'div',
          { className: 'sf-modal-head-copy' },
          createElement(
            'h2',
            { className: 'sf-modal-title', id: 'sf-github-panel-heading' },
            t(titleKey),
          ),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'sf-modal-close',
            'aria-label': t('action.close'),
            onClick: props.onClose,
          },
          createElement(CloseIcon, { size: 14 }),
        ),
      ),
      renderError(),
      renderNotice(),
      view === 'pat'
        ? renderPat()
        : view === 'device'
          ? renderDevice()
          : view === 'picker'
            ? renderPicker()
            : view === 'clone'
              ? renderClone()
              : renderSummary(),
    ),
  )
}
