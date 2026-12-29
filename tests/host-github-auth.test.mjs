import test from 'node:test'
import assert from 'node:assert/strict'
import { AppError } from '../src/factory/app/errors.ts'
import { createGitHubApi } from '../src/host/github-api.ts'
import { createGitHubAuthService, withGitHubToken } from '../src/host/github-auth.ts'
import { createGitHubRepositoriesService } from '../src/host/github-repositories.ts'

const ACCOUNT = {
  id: 7,
  login: 'alice',
  name: 'Alice Example',
  avatar_url: 'https://avatars.example/alice.png',
}

function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

function emptyResponse(status) {
  return new Response(null, { status })
}

function makeApi(handler) {
  const calls = []

  const api = createGitHubApi({
    fetch: async (url, init) => {
      const headers = new Headers(init.headers)
      const body = init.body === undefined ? null : String(init.body)
      const request = { url, method: init.method, headers, body }

      calls.push(request)

      return handler(request)
    },
  })

  return { api, calls }
}

function makeCredentialStore(initial = null) {
  let record = initial

  return {
    get record() {
      return record
    },
    async read() {
      return record
    },
    async write(next) {
      record = next
    },
    async delete() {
      record = null
    },
  }
}

function makeScheduler() {
  const timers = []
  const scheduled = []

  const tick = () => new Promise(resolve => setImmediate(resolve))

  return {
    timers,
    scheduled,
    schedule(run, ms) {
      const timer = { run, ms, cancelled: false }

      timers.push(timer)
      scheduled.push(ms)

      return () => {
        timer.cancelled = true
      }
    },
    async runNext() {
      const timer = timers.find(candidate => !candidate.cancelled)

      if (timer === undefined) return

      timers.splice(timers.indexOf(timer), 1)
      timer.run()
      await tick()
    },
    async flush() {
      for (let guard = 0; guard < 40; guard += 1) {
        if (timers.every(candidate => candidate.cancelled)) return
        await this.runNext()
      }
    },
  }
}

function deviceCodeResponse() {
  return jsonResponse(200, {
    device_code: 'device-secret',
    user_code: 'ABCD-1234',
    verification_uri: 'https://github.com/login/device',
    expires_in: 900,
    interval: 1,
  })
}

function makeAuth(overrides = {}) {
  const scheduler = overrides.scheduler ?? makeScheduler()
  const credentials = overrides.credentials ?? makeCredentialStore()
  const { api, calls } = makeApi(overrides.handler)

  const auth = createGitHubAuthService({
    api,
    credentials,
    clientId: 'client-id',
    schedule: (run, ms) => scheduler.schedule(run, ms),
    now: overrides.now ?? (() => 1_000_000),
    defaultCloneParent: '/home/alice/GitHub',
  })

  return { auth, calls, credentials, scheduler }
}

test('device flow polls pending, slow_down, then stores the authorized token', async () => {
  let tokenCalls = 0

  const { auth, calls, credentials, scheduler } = makeAuth({
    handler: request => {
      if (request.url === 'https://github.com/login/device/code') return deviceCodeResponse()

      if (request.url === 'https://github.com/login/oauth/access_token') {
        tokenCalls += 1

        if (tokenCalls === 1) return jsonResponse(200, { error: 'authorization_pending' })

        if (tokenCalls === 2) return jsonResponse(200, { error: 'slow_down' })

        return jsonResponse(200, {
          access_token: 'gho_secret_token',
          token_type: 'bearer',
          scope: 'read:user,repo',
        })
      }

      if (request.url === 'https://api.github.com/user') {
        assert.equal(request.headers.get('authorization'), 'Bearer gho_secret_token')

        return jsonResponse(200, ACCOUNT, { 'x-oauth-scopes': 'read:user, repo' })
      }

      throw new Error(`unexpected request ${request.url}`)
    },
  })

  const flow = await auth.startDeviceFlow()

  assert.equal(flow.state, 'pending')
  assert.equal(flow.userCode, 'ABCD-1234')
  assert.equal(flow.verificationUri, 'https://github.com/login/device')
  assert.equal(flow.intervalSeconds, 1)
  assert.equal(JSON.stringify(flow).includes('device-secret'), false)
  assert.equal(calls[0].url, 'https://github.com/login/device/code')
  assert.equal(new URLSearchParams(calls[0].body).get('scope'), 'read:user repo')

  await scheduler.runNext()

  const afterPending = await auth.deviceFlowStatus(flow.flowId)

  assert.equal(afterPending.state, 'pending')

  await scheduler.runNext()

  const afterSlowDown = await auth.deviceFlowStatus(flow.flowId)

  assert.equal(afterSlowDown.state, 'pending')
  assert.equal(afterSlowDown.intervalSeconds, 6)
  assert.equal(scheduler.scheduled.at(-1), 6000)

  await scheduler.runNext()

  const authorized = await auth.deviceFlowStatus(flow.flowId)

  assert.equal(authorized.state, 'authorized')
  assert.equal(credentials.record.accessToken, 'gho_secret_token')
  assert.equal(credentials.record.source, 'oauth')
  assert.equal(credentials.record.account.login, 'alice')
  assert.deepEqual(credentials.record.scopes, ['read:user', 'repo'])

  const status = await auth.status()

  assert.equal(status.signedIn, true)
  assert.equal(status.account.login, 'alice')
  assert.equal(status.source, 'oauth')
  assert.equal(status.deviceFlowAvailable, true)
  assert.equal(status.defaultCloneParent, '/home/alice/GitHub')
  assert.equal(JSON.stringify(status).includes('gho_secret_token'), false)
  assert.equal(JSON.stringify(authorized).includes('gho_secret_token'), false)
})

test('device flow reports denied, expired, cancel, and a dropped flow after restart', async () => {
  const denied = makeAuth({
    handler: request => {
      if (request.url === 'https://github.com/login/device/code') return deviceCodeResponse()

      return jsonResponse(200, { error: 'access_denied' })
    },
  })

  const deniedFlow = await denied.auth.startDeviceFlow()

  await denied.scheduler.flush()

  assert.equal((await denied.auth.deviceFlowStatus(deniedFlow.flowId)).state, 'denied')

  const expired = makeAuth({
    handler: request => {
      if (request.url === 'https://github.com/login/device/code') return deviceCodeResponse()

      return jsonResponse(200, { error: 'expired_token' })
    },
  })

  const expiredFlow = await expired.auth.startDeviceFlow()

  await expired.scheduler.flush()

  assert.equal((await expired.auth.deviceFlowStatus(expiredFlow.flowId)).state, 'expired')

  const cancelled = makeAuth({
    handler: request => {
      if (request.url === 'https://github.com/login/device/code') return deviceCodeResponse()

      return jsonResponse(200, { error: 'authorization_pending' })
    },
  })

  const cancelledFlow = await cancelled.auth.startDeviceFlow()
  const cancelledState = await cancelled.auth.cancelDeviceFlow(cancelledFlow.flowId)

  assert.equal(cancelledState.state, 'cancelled')
  assert.equal(
    cancelled.calls.filter(call => call.url === 'https://github.com/login/oauth/access_token')
      .length,
    0,
  )

  const restarted = createGitHubAuthService({
    api: makeApi(() => deviceCodeResponse()).api,
    credentials: makeCredentialStore(),
    clientId: 'client-id',
    schedule: () => () => {},
  })

  await assert.rejects(
    restarted.deviceFlowStatus(cancelledFlow.flowId),
    error => error instanceof AppError && error.code === 'github-flow-not-found',
  )
})

test('device flow expires against the host clock and refuses when no client id is configured', async () => {
  let current = 1_000_000

  const { auth, scheduler } = makeAuth({
    now: () => current,
    handler: request => {
      if (request.url === 'https://github.com/login/device/code') return deviceCodeResponse()

      return jsonResponse(200, { error: 'authorization_pending' })
    },
  })

  const flow = await auth.startDeviceFlow()

  current += 901_000
  await scheduler.runNext()

  assert.equal((await auth.deviceFlowStatus(flow.flowId)).state, 'expired')

  const unconfigured = createGitHubAuthService({
    api: makeApi(() => deviceCodeResponse()).api,
    credentials: makeCredentialStore(),
    clientId: null,
  })

  assert.equal((await unconfigured.status()).deviceFlowAvailable, false)
  await assert.rejects(
    unconfigured.startDeviceFlow(),
    error => error instanceof AppError && error.code === 'github-device-flow-unavailable',
  )
})

test('PAT sign-in validates, stores, rejects invalid tokens, and disconnect removes it', async () => {
  const credentials = makeCredentialStore()

  const { api } = makeApi(request => {
    if (request.url === 'https://api.github.com/user') {
      if (request.headers.get('authorization') !== 'Bearer good-pat') {
        return jsonResponse(401, { message: 'Bad credentials' })
      }

      return jsonResponse(200, ACCOUNT, { 'x-oauth-scopes': 'repo' })
    }

    throw new Error(`unexpected request ${request.url}`)
  })

  const auth = createGitHubAuthService({
    api,
    credentials,
    clientId: null,
  })

  const status = await auth.signInWithPat('good-pat')

  assert.equal(status.signedIn, true)
  assert.equal(status.source, 'pat')
  assert.deepEqual(status.scopes, ['repo'])
  assert.equal(credentials.record.accessToken, 'good-pat')
  assert.equal(JSON.stringify(status).includes('good-pat'), false)

  await assert.rejects(
    auth.signInWithPat('bad-pat'),
    error => error instanceof AppError && error.code === 'github-auth-required',
  )
  assert.equal(credentials.record.accessToken, 'good-pat')

  const disconnected = await auth.disconnect()

  assert.equal(disconnected.signedIn, false)
  assert.equal(credentials.record, null)
})

test('a 401 from an API call invalidates the stored credential and asks to reconnect', async () => {
  const credentials = makeCredentialStore({
    accessToken: 'expired-token',
    tokenType: 'bearer',
    host: 'github.com',
    account: { id: 7, login: 'alice', name: null, avatarUrl: null },
    scopes: null,
    source: 'oauth',
    obtainedAt: 1,
  })

  const { api } = makeApi(() => jsonResponse(401, { message: 'Bad credentials' }))
  const auth = createGitHubAuthService({ api, credentials, clientId: 'client-id' })

  await assert.rejects(
    withGitHubToken(auth, token => api.request({ method: 'GET', url: 'https://api.github.com/user', token })),
    error => error instanceof AppError && error.code === 'github-auth-required',
  )
  assert.equal(credentials.record, null)
  assert.equal((await auth.status()).signedIn, false)
})

test('repository listing maps pagination, visibility, and push permission', async () => {
  const credentials = makeCredentialStore({
    accessToken: 'token',
    tokenType: 'bearer',
    host: 'github.com',
    account: { id: 7, login: 'alice', name: null, avatarUrl: null },
    scopes: ['repo'],
    source: 'oauth',
    obtainedAt: 1,
  })

  const { api, calls } = makeApi(request => {
    if (request.url.includes('/user/repos')) {
      return jsonResponse(
        200,
        [
          {
            id: 1,
            name: 'private-app',
            full_name: 'alice/private-app',
            owner: { login: 'alice' },
            private: true,
            default_branch: 'main',
            html_url: 'https://github.com/alice/private-app',
            archived: false,
            permissions: { push: true },
          },
          {
            id: 2,
            name: 'readonly-app',
            full_name: 'alice/readonly-app',
            owner: { login: 'alice' },
            private: false,
            default_branch: 'trunk',
            html_url: 'https://github.com/alice/readonly-app',
            permissions: { push: false },
          },
        ],
        { link: '<https://api.github.com/user/repos?page=3>; rel="next"' },
      )
    }

    throw new Error(`unexpected request ${request.url}`)
  })

  const auth = createGitHubAuthService({ api, credentials, clientId: 'client-id' })
  const repositories = createGitHubRepositoriesService({ api, auth })
  const page = await repositories.list(2)

  assert.equal(page.page, 2)
  assert.equal(page.hasMore, true)
  assert.equal(page.repositories.length, 2)
  assert.equal(page.repositories[0].private, true)
  assert.equal(page.repositories[0].canPush, true)
  assert.equal(page.repositories[1].private, false)
  assert.equal(page.repositories[1].canPush, false)
  assert.equal(page.repositories[1].defaultBranch, 'trunk')
  assert.match(calls[0].url, /per_page=100&page=2$/)
  assert.equal(JSON.stringify(page).includes('token'), false)
})

test('repository listing surfaces rate limits, not-found, and repository creation 422 errors', async () => {
  const credentials = makeCredentialStore({
    accessToken: 'token',
    tokenType: 'bearer',
    host: 'github.com',
    account: { id: 7, login: 'alice', name: null, avatarUrl: null },
    scopes: ['repo'],
    source: 'pat',
    obtainedAt: 1,
  })

  const { api } = makeApi(request => {
    if (request.url === 'https://api.github.com/user/repos' && request.method === 'POST') {
      return jsonResponse(422, { message: 'Repository creation failed.' })
    }

    if (request.url.includes('/user/repos')) {
      return jsonResponse(403, { message: 'API rate limit exceeded' }, {
        'x-ratelimit-remaining': '0',
        'retry-after': '30',
      })
    }

    if (request.url.includes('/repos/alice/missing')) return jsonResponse(404, { message: 'Not Found' })

    throw new Error(`unexpected request ${request.url}`)
  })

  const auth = createGitHubAuthService({ api, credentials, clientId: 'client-id' })
  const repositories = createGitHubRepositoriesService({ api, auth })

  await assert.rejects(
    repositories.list(1),
    error => error instanceof AppError && error.code === 'github-rate-limited' && /30/.test(error.message),
  )
  await assert.rejects(
    repositories.get('alice', 'missing'),
    error => error instanceof AppError && error.code === 'github-repo-not-found',
  )
  await assert.rejects(
    repositories.create({ name: 'new-repo', private: true }),
    error =>
      error instanceof AppError &&
      error.code === 'invalid-input' &&
      error.field === 'name' &&
      /creation failed/.test(error.message),
  )
})

test('repository creation sends the personal payload with auto_init off', async () => {
  const credentials = makeCredentialStore({
    accessToken: 'token',
    tokenType: 'bearer',
    host: 'github.com',
    account: { id: 7, login: 'alice', name: null, avatarUrl: null },
    scopes: ['repo'],
    source: 'pat',
    obtainedAt: 1,
  })

  const { api, calls } = makeApi(request => {
    if (request.url === 'https://api.github.com/user/repos' && request.method === 'POST') {
      return jsonResponse(201, {
        id: 9,
        name: 'new-repo',
        full_name: 'alice/new-repo',
        owner: { login: 'alice' },
        private: true,
        default_branch: 'main',
        html_url: 'https://github.com/alice/new-repo',
        permissions: { push: true },
      })
    }

    throw new Error(`unexpected request ${request.url}`)
  })

  const auth = createGitHubAuthService({ api, credentials, clientId: 'client-id' })
  const repositories = createGitHubRepositoriesService({ api, auth })

  const created = await repositories.create({
    name: 'new-repo',
    description: 'A new repository',
    private: true,
  })

  assert.equal(created.fullName, 'alice/new-repo')
  assert.equal(created.canPush, true)
  assert.deepEqual(JSON.parse(calls[0].body), {
    name: 'new-repo',
    private: true,
    auto_init: false,
    description: 'A new repository',
  })
})

test('a network failure becomes a typed unavailable error without a token', async () => {
  const credentials = makeCredentialStore({
    accessToken: 'network-secret',
    tokenType: 'bearer',
    host: 'github.com',
    account: { id: 7, login: 'alice', name: null, avatarUrl: null },
    scopes: null,
    source: 'oauth',
    obtainedAt: 1,
  })

  const api = createGitHubApi({
    fetch: async () => {
      throw new TypeError('fetch failed')
    },
  })

  const auth = createGitHubAuthService({ api, credentials, clientId: 'client-id' })

  await assert.rejects(
    withGitHubToken(auth, token => api.request({ method: 'GET', url: 'https://api.github.com/user', token })),
    error =>
      error instanceof AppError &&
      error.code === 'github-unavailable' &&
      JSON.stringify(error.message).includes('network-secret') === false,
  )
})

test('a 204/empty body is accepted as null data by the API client', async () => {
  const calls = []

  const api = createGitHubApi({
    fetch: async (url, init) => {
      calls.push({ url, method: init.method })

      return emptyResponse(204)
    },
  })

  const response = await api.request({ method: 'GET', url: 'https://api.github.com/user' })

  assert.equal(response.status, 204)
  assert.equal(response.data, null)
  assert.equal(calls.length, 1)
})
