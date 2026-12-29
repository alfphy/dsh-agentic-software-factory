import test from 'node:test'
import assert from 'node:assert/strict'
import { HostRunClientError } from '../src/ui/run/hostRunClient.ts'
import { startFailureOf, startSupportReasonKey } from '../src/ui/run/runStart.ts'

test('start failures fold typed host errors into stale, conflict, unavailable, or generic', () => {
  const cases = [
    ['stale-revision', 'stale'],
    ['active-run-conflict', 'conflict'],
    ['invalid-input', 'generic'],
    ['invalid-json', 'generic'],
    ['network', 'unavailable'],
    ['invalid-response', 'unavailable'],
    ['aborted', 'unavailable'],
    ['unsupported-template', 'unavailable'],
    ['unsupported-approval', 'unavailable'],
    ['unsupported-session', 'unavailable'],
    ['capability-unavailable', 'precondition'],
    ['workspace-not-git', 'precondition'],
    ['workspace-dirty', 'precondition'],
    ['verification-config-missing', 'precondition'],
    ['verification-config-invalid', 'precondition'],
    ['worktree-unavailable', 'precondition'],
    ['forbidden', 'unavailable'],
    ['workspace-not-found', 'unavailable'],
    ['run-not-found', 'unavailable'],
    ['artifact-not-found', 'unavailable'],
    ['not-found', 'unavailable'],
    ['internal', 'unavailable'],
  ]

  for (const [code, failure] of cases) {
    assert.equal(startFailureOf(new HostRunClientError(code, 'refused')), failure, code)
  }

  assert.equal(startFailureOf(new TypeError('fetch failed')), 'unavailable')
  assert.equal(startFailureOf(new Error('unexpected')), 'unavailable')
  assert.equal(startFailureOf('boom'), 'unavailable')
  assert.equal(startFailureOf(null), 'unavailable')
  assert.equal(startFailureOf(undefined), 'unavailable')
})

test('each unsupported start code names its inline locale reason', () => {
  assert.equal(startSupportReasonKey('unsupported-template'), 'run.unsupportedTemplate')
  assert.equal(startSupportReasonKey('unsupported-approval'), 'run.unsupportedApproval')
  assert.equal(startSupportReasonKey('unsupported-session'), 'run.unsupportedSession')
})
