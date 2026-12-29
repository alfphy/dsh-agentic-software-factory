/** Every visible string the factory UI asks the DSH locale service for. */
export type FactoryLocaleKey =
  | 'title'
  | 'nav.label'
  | 'nav.workItems'
  | 'nav.runs'
  | 'project.label'
  | 'project.select'
  | 'project.loading'
  | 'project.missing'
  | 'project.workspace'
  | 'project.emptyTitle'
  | 'project.emptyBody'
  | 'project.missingBody'
  | 'view.workItemsLede'
  | 'view.runsLede'
  | 'view.workItemsEmptyTitle'
  | 'view.workItemsEmptyBody'
  | 'view.runsEmptyTitle'
  | 'view.runsEmptyBody'
  | 'action.cancel'
  | 'action.close'
  | 'action.retry'
  | 'action.refresh'
  | 'workItem.new'
  | 'workItem.newHint'
  | 'workItem.titleLabel'
  | 'workItem.titlePlaceholder'
  | 'workItem.descriptionLabel'
  | 'workItem.descriptionPlaceholder'
  | 'workItem.requiredHint'
  | 'workItem.create'
  | 'workItem.createError'
  | 'workItem.detailLabel'
  | 'workItem.listLabel'
  | 'workItem.run'
  | 'workItem.runAgain'
  | 'workItem.runBlocked'
  | 'workItem.hostLoading'
  | 'workItem.hostUnavailable'
  | 'workItem.unavailable'
  | 'workItem.ref'
  | 'workItem.number'
  | 'workItem.template.label'
  | 'workItem.template.hint'
  | 'workItem.template.freeform'
  | 'workItem.template.freeformHint'
  | 'workItem.template.basic'
  | 'workItem.template.basicHint'
  | 'workItem.template.basicScaffold'
  | 'workItem.template.replaceConfirm'
  | 'workItem.template.replace'
  | 'workItem.template.keep'
  | 'run.listLabel'
  | 'run.panelLabel'
  | 'run.pipeline'
  | 'run.pipelineLabel'
  | 'run.pipelineComplete'
  | 'run.stageCount'
  | 'run.stagePosition'
  | 'run.stageDetails'
  | 'run.stageOutput'
  | 'run.rootSession'
  | 'run.runRef'
  | 'run.cancel'
  | 'run.newTitle'
  | 'run.newHint'
  | 'run.close'
  | 'run.promptLabel'
  | 'run.promptHint'
  | 'run.promptPlaceholder'
  | 'run.sessionLabel'
  | 'run.sessionHint'
  | 'run.sessionNew'
  | 'run.sessionNewHint'
  | 'run.sessionExistingHint'
  | 'run.sessionSearch'
  | 'run.sessionSearchLabel'
  | 'run.sessionNoExisting'
  | 'run.sessionNoMatches'
  | 'run.sessionRunning'
  | 'run.sessionStale'
  | 'run.sessionPending'
  | 'run.sessionUnavailable'
  | 'run.sessionOpen'
  | 'run.templateLabel'
  | 'run.approvalLabel'
  | 'run.approvalAuto'
  | 'run.approvalHuman'
  | 'run.approvalAutoHint'
  | 'run.approvalHumanHint'
  | 'run.start'
  | 'run.startError'
  | 'run.startErrorStale'
  | 'run.startErrorConflict'
  | 'run.startErrorPrecondition'
  | 'run.startErrorUnavailable'
  | 'run.unsupportedTemplate'
  | 'run.unsupportedApproval'
  | 'run.unsupportedSession'
  | 'run.templateUnavailable'
  | 'run.stageAria'
  | 'run.stageState.queued'
  | 'run.stageState.running'
  | 'run.stageState.passed'
  | 'run.stageState.failed'
  | 'run.stageState.blocked'
  | 'run.stageState.cancelled'
  | 'run.attempts'
  | 'run.attempt'
  | 'run.noAttempts'
  | 'run.attemptState.queued'
  | 'run.attemptState.running'
  | 'run.attemptState.passed'
  | 'run.attemptState.failed'
  | 'run.attemptState.needs_revision'
  | 'run.attemptState.blocked'
  | 'run.attemptState.cancelled'
  | 'run.gateOutcomes'
  | 'run.gatePass'
  | 'run.gateFail'
  | 'run.gateType.artifact'
  | 'run.gateType.command'
  | 'run.failure.invalidResult'
  | 'run.failure.gateFailed'
  | 'run.failure.executionFailed'
  | 'run.failure.executionTimeout'
  | 'run.failure.producerFailed'
  | 'run.failure.producerNeedsInput'
  | 'run.failure.producerBlocked'
  | 'run.failure.needsRevision'
  | 'run.failure.interrupted'
  | 'run.failure.cancelled'
  | 'run.block.attemptLimit'
  | 'run.block.stageTimeLimit'
  | 'run.block.capabilityUnavailable'
  | 'run.block.rootUnavailable'
  | 'run.block.repairLimit'
  | 'run.block.invalidState'
  | 'run.block.planInvalid'
  | 'run.block.planRevisionLimit'
  | 'run.block.taskAttemptLimit'
  | 'run.block.taskFailed'
  | 'run.block.mergeFailed'
  | 'run.artifacts'
  | 'run.noArtifacts'
  | 'run.artifactHash'
  | 'run.artifactBytes'
  | 'run.bytes'
  | 'run.facts'
  | 'run.branch'
  | 'run.baseCommit'
  | 'run.headCommit'
  | 'run.repairRounds'
  | 'run.review'
  | 'run.review.outcome.pass'
  | 'run.review.outcome.needs_revision'
  | 'run.review.outcome.failed'
  | 'run.review.outcome.pending'
  | 'run.review.notRequired'
  | 'run.review.notApplicable'
  | 'run.review.notRun'
  | 'run.verification'
  | 'run.artifactSuperseded'
  | 'run.taskState.pending'
  | 'run.taskState.ready'
  | 'run.taskState.running'
  | 'run.taskState.passed'
  | 'run.taskState.failed'
  | 'run.taskState.blocked'
  | 'run.taskState.cancelled'
  | 'run.plan.title'
  | 'run.plan.revision'
  | 'run.plan.hash'
  | 'run.plan.approval'
  | 'run.plan.approved'
  | 'run.plan.approvedAuto'
  | 'run.plan.pending'
  | 'run.plan.changesRequested'
  | 'run.plan.rejected'
  | 'run.plan.notApproved'
  | 'run.plan.tasksPreview'
  | 'run.plan.role'
  | 'run.plan.dependencies'
  | 'run.plan.none'
  | 'run.plan.writeScope'
  | 'run.plan.checks'
  | 'run.plan.acceptance'
  | 'run.plan.description'
  | 'run.plan.limits'
  | 'run.plan.edges'
  | 'run.plan.approve'
  | 'run.plan.disapprove'
  | 'run.plan.disapproveHint'
  | 'run.plan.reasonLabel'
  | 'run.plan.reasonPlaceholder'
  | 'run.plan.requestChanges'
  | 'run.plan.cancelRun'
  | 'run.plan.back'
  | 'run.plan.roles'
  | 'run.plan.model'
  | 'run.plan.roleDetails'
  | 'run.plan.preset'
  | 'run.plan.capability'
  | 'run.plan.instructions'
  | 'run.plan.invalid'
  | 'run.plan.roleReason.missingModel'
  | 'run.plan.roleReason.unsupportedModel'
  | 'run.plan.roleReason.missingPreset'
  | 'run.plan.roleReason.capabilityMismatch'
  | 'run.plan.error'
  | 'run.plan.tasksProgress'
  | 'run.plan.taskAttempts'
  | 'run.plan.taskAttempt'
  | 'run.plan.mergeState'
  | 'run.plan.merge.none'
  | 'run.plan.merge.pending'
  | 'run.plan.merge.merging'
  | 'run.plan.merge.merged'
  | 'run.plan.commit'
  | 'run.plan.attemptDuration'
  | 'run.plan.attemptSummary'
  | 'run.plan.childSession'
  | 'run.plan.duration'
  | 'run.plan.awaitingHint'
  | 'run.plan.tokens'
  | 'run.state.queued'
  | 'run.state.running'
  | 'run.state.awaiting_approval'
  | 'run.state.awaiting_decision'
  | 'run.state.blocked'
  | 'run.state.completed'
  | 'run.state.failed'
  | 'run.state.cancelled'
  | 'run.loading'
  | 'run.cancelError'
  | 'run.legacyNotice'
  | 'run.hostUnavailable'
  | 'run.hostUnavailableRetrying'
  | 'run.age.justNow'
  | 'run.age.minutes'
  | 'run.age.hours'
  | 'run.age.days'
  | 'run.retryDelivery'
  | 'run.deliveryMode'
  | 'run.deliveryStatus'
  | 'run.pullRequest'
  | 'run.delivery.local'
  | 'run.delivery.githubPr'
  | 'run.deliveryStatus.pending'
  | 'run.deliveryStatus.succeeded'
  | 'run.deliveryStatus.failed'
  | 'run.deliveryStatus.skipped'
  | 'run.tab.overview'
  | 'run.tab.tasks'
  | 'run.tab.roles'
  | 'run.tab.evidence'
  | 'run.rolesAndModels'
  | 'run.workflowRoles'
  | 'run.taskRoles'
  | 'run.roleStages'
  | 'run.roleUsedBy'
  | 'run.role.planner'
  | 'run.role.reviewer'
  | 'run.role.implementer'
  | 'run.modelDefault'
  | 'run.modelsLoading'
  | 'run.modelsError'
  | 'run.modelsRetry'
  | 'run.deliveryLabel'
  | 'run.deliveryLocal'
  | 'run.deliveryLocalHint'
  | 'run.deliveryPr'
  | 'run.deliveryPrHint'
  | 'run.deliveryDraft'
  | 'run.deliveryUnavailable'
  | 'github.open'
  | 'github.title'
  | 'github.account'
  | 'github.repository'
  | 'github.baseBranch'
  | 'github.unavailable'
  | 'github.signInPrompt'
  | 'github.signInWithGitHub'
  | 'github.usePat'
  | 'github.patLabel'
  | 'github.patPlaceholder'
  | 'github.patHint'
  | 'github.saveToken'
  | 'github.back'
  | 'github.codeInstructions'
  | 'github.copy'
  | 'github.copied'
  | 'github.openGitHub'
  | 'github.waiting'
  | 'github.codeExpiry'
  | 'github.disconnect'
  | 'github.disconnectConfirm'
  | 'github.project'
  | 'github.notConnected'
  | 'github.chooseRepository'
  | 'github.cloneRepository'
  | 'github.changeRepository'
  | 'github.unlink'
  | 'github.unlinkedNotice'
  | 'github.pickerTitle'
  | 'github.searchPlaceholder'
  | 'github.loadMore'
  | 'github.createNewRepository'
  | 'github.connectSelected'
  | 'github.private'
  | 'github.public'
  | 'github.push'
  | 'github.read'
  | 'github.readOnlyWarning'
  | 'github.newRepoName'
  | 'github.newRepoDescription'
  | 'github.newRepoVisibility'
  | 'github.newRepoPrivate'
  | 'github.newRepoPublic'
  | 'github.createRepository'
  | 'github.initializeGit'
  | 'github.initializeGitHint'
  | 'github.replaceOrigin'
  | 'github.replaceOriginHint'
  | 'github.notGitHint'
  | 'github.cloneTitle'
  | 'github.cloneParent'
  | 'github.cloneFolder'
  | 'github.cloneStart'
  | 'github.cloneRunning'
  | 'github.cloneSucceeded'
  | 'github.cloneFailed'
  | 'github.cloneInterrupted'
  | 'github.cloneSelectWorkspace'
  | 'github.cloneDirectory'
  | 'github.cloneParentHint'
  | 'github.linked'
  | 'github.noRepositories'
  | 'github.archived'
  | 'github.copyFailed'
  | 'github.gitRoot'

export type FactoryTranslate = (key: FactoryLocaleKey, params?: Readonly<Record<string, string>>) => string

export const FACTORY_LOCALE_MESSAGES: Record<'en' | 'zh', Record<FactoryLocaleKey, string>> = {
  en: {
    title: 'Software Factory',
    'nav.label': 'Software Factory views',
    'nav.workItems': 'Work Items',
    'nav.runs': 'Runs',
    'project.label': 'Project',
    'project.select': 'Select a project',
    'project.loading': 'Loading workspace…',
    'project.missing': 'Workspace unavailable',
    'project.workspace': 'Workspace',
    'project.emptyTitle': 'Connect a project',
    'project.emptyBody':
      'Choose a DSH workspace to give this factory a place to work. Its sessions and changes stay in that workspace.',
    'project.missingBody':
      'The linked DSH workspace is no longer available. Choose another project to reconnect the factory.',
    'view.workItemsLede': 'Select a work item to read it or start a run.',
    'view.runsLede': 'Inspect an attempt, stage by stage.',
    'view.workItemsEmptyTitle': 'No work items yet',
    'view.workItemsEmptyBody': 'Create a work item to describe the work. Runs start from the work item detail.',
    'view.runsEmptyTitle': 'No runs yet',
    'view.runsEmptyBody': 'Start a run from a work item to inspect its pipeline here.',
    'action.cancel': 'Cancel',
    'action.close': 'Close',
    'action.retry': 'Retry',
    'action.refresh': 'Refresh',
    'workItem.new': 'New Work Item',
    'workItem.newHint': 'Describe the work. Run configuration belongs to the run.',
    'workItem.titleLabel': 'Title',
    'workItem.titlePlaceholder': 'Short summary of the work',
    'workItem.descriptionLabel': 'Description',
    'workItem.descriptionPlaceholder': 'What should be done? Add context and acceptance criteria.',
    'workItem.requiredHint': 'Title and description are required.',
    'workItem.create': 'Create Work Item',
    'workItem.createError': 'The work item could not be created. Check the required fields.',
    'workItem.detailLabel': 'Selected work item',
    'workItem.listLabel': 'Work Items',
    'workItem.run': 'Run',
    'workItem.runAgain': 'Run again',
    'workItem.runBlocked': 'Run #{number} is {state}. Cancel it before running this work item again.',
    'workItem.hostLoading': 'Loading this workspace’s runs…',
    'workItem.hostUnavailable': 'Host unavailable. Runs cannot be checked; refresh before starting.',
    'workItem.unavailable': 'Work Item unavailable',
    'workItem.ref': 'Work Item #{number}',
    'workItem.number': '#{number}',
    'workItem.template.label': 'Prompt template',
    'workItem.template.hint': 'The template only adds structure to Description. You can edit it freely.',
    'workItem.template.freeform': 'Free-form',
    'workItem.template.freeformHint': 'Write the whole description yourself.',
    'workItem.template.basic': 'Basic',
    'workItem.template.basicHint': 'Adds Overview, Requirements, and Constraints headings.',
    'workItem.template.basicScaffold': '## Overview\n\n## Requirements\n- \n\n## Constraints\n- ',
    'workItem.template.replaceConfirm': 'Replace the current description with this template?',
    'workItem.template.replace': 'Replace description',
    'workItem.template.keep': 'Keep current text',
    'run.listLabel': 'Run list',
    'run.panelLabel': 'Selected run',
    'run.pipeline': 'Pipeline',
    'run.pipelineLabel': 'Run stages',
    'run.pipelineComplete': '{done} of {total} complete',
    'run.stageCount': '{count} stages',
    'run.stagePosition': 'Stage {index} of {total}',
    'run.stageDetails': 'Stage details',
    'run.stageOutput': 'Output',
    'run.runRef': 'Run #{number}',
    'run.cancel': 'Cancel run',
    'run.newTitle': 'New run',
    'run.newHint':
      'Starting creates a host run with this prompt, template, approval mode, and a new session.',
    'run.close': 'Close new run',
    'run.promptLabel': 'Prompt',
    'run.promptHint': 'Editable for this run',
    'run.promptPlaceholder': 'Describe what this run should do…',
    'run.sessionLabel': 'Session',
    'run.rootSession': 'Captain session',
    'run.sessionHint': 'Choose where this run executes',
    'run.sessionNew': 'New session for this run',
    'run.sessionNewHint':
      'A clean conversation in the workspace. The session is created when the run starts executing.',
    'run.sessionExistingHint':
      'Continues this conversation. Its existing history stays; the run prompt is added to it.',
    'run.sessionSearch': 'Search sessions by title or ID',
    'run.sessionSearchLabel': 'Search existing sessions',
    'run.sessionNoExisting': 'No existing sessions in this workspace.',
    'run.sessionNoMatches': 'No sessions match this search.',
    'run.sessionRunning': 'Running',
    'run.sessionStale': 'Session no longer available',
    'run.sessionPending': 'New session — created when the run starts',
    'run.sessionUnavailable': 'Session unavailable',
    'run.sessionOpen': 'Open session',
    'run.templateLabel': 'Workflow template',
    'run.approvalLabel': 'Approval mode',
    'run.approvalAuto': 'Auto (agent)',
    'run.approvalHuman': 'Human',
    'run.approvalAutoHint':
      'Stage outputs proceed without a human gate. Irreversible actions still need you.',
    'run.approvalHumanHint': 'Human approval waits at the plan gate before the Implement stage starts.',
    'run.start': 'Start run',
    'run.startError': 'The run could not be started. Check the work item and try again.',
    'run.startErrorStale': 'The host refused the start because the runs changed. Refresh and try again.',
    'run.startErrorConflict':
      'This work item already has an active run. Wait for it or cancel it, then try again.',
    'run.startErrorPrecondition':
      'The run could not be started because the workspace or host is not ready. Check git and the workspace path, and fix .factory/config.json if it is invalid.',
    'run.startErrorUnavailable': 'The host could not start this run right now. Refresh and try again.',
    'run.unsupportedTemplate': 'Only the Light and Full templates can start in this version.',
    'run.unsupportedApproval': 'Approval mode must be automatic or human.',
    'run.unsupportedSession': 'Runs must use a new session in this version.',
    'run.templateUnavailable': 'Unavailable in this version',
    'run.stageAria': '{name} — {state}',
    'run.stageState.queued': 'Queued',
    'run.stageState.running': 'Running',
    'run.stageState.passed': 'Passed',
    'run.stageState.failed': 'Failed',
    'run.stageState.blocked': 'Blocked',
    'run.stageState.cancelled': 'Cancelled',
    'run.attempts': 'Attempts',
    'run.attempt': 'Attempt {number}',
    'run.noAttempts': 'No attempts yet.',
    'run.attemptState.queued': 'Queued',
    'run.attemptState.running': 'Running',
    'run.attemptState.passed': 'Passed',
    'run.attemptState.failed': 'Failed',
    'run.attemptState.needs_revision': 'Needs revision',
    'run.attemptState.blocked': 'Blocked',
    'run.attemptState.cancelled': 'Cancelled',
    'run.gateOutcomes': 'Gate outcomes',
    'run.gatePass': 'Pass',
    'run.gateFail': 'Fail',
    'run.gateType.artifact': 'Artifact gate',
    'run.gateType.command': 'Command gate',
    'run.failure.invalidResult': 'Invalid result',
    'run.failure.gateFailed': 'Gate failed',
    'run.failure.executionFailed': 'Execution failed',
    'run.failure.executionTimeout': 'Execution timed out',
    'run.failure.producerFailed': 'Producer failed',
    'run.failure.producerNeedsInput': 'Producer needs input',
    'run.failure.producerBlocked': 'Producer blocked',
    'run.failure.needsRevision': 'Revision requested',
    'run.failure.interrupted': 'Interrupted',
    'run.failure.cancelled': 'Cancelled',
    'run.block.attemptLimit': 'Attempt limit reached',
    'run.block.stageTimeLimit': 'Stage time limit reached',
    'run.block.capabilityUnavailable': 'Capability unavailable',
    'run.block.rootUnavailable': 'Captain session unavailable',
    'run.block.repairLimit': 'Repair-round limit reached',
    'run.block.invalidState': 'Invalid state',
    'run.block.planInvalid': 'Plan revision invalid',
    'run.block.planRevisionLimit': 'Plan revision limit reached',
    'run.block.taskAttemptLimit': 'Task attempt limit reached',
    'run.block.taskFailed': 'A task failed',
    'run.block.mergeFailed': 'Integration failed',
    'run.artifacts': 'Accepted artifacts',
    'run.noArtifacts': 'No accepted artifacts yet.',
    'run.artifactHash': 'SHA-256',
    'run.artifactBytes': 'Size',
    'run.bytes': '{count} bytes',
    'run.facts': 'Run facts',
    'run.branch': 'Retained branch',
    'run.baseCommit': 'Base commit',
    'run.headCommit': 'Implementation commit',
    'run.repairRounds': 'Repair rounds',
    'run.review': 'Independent review',
    'run.review.outcome.pass': 'Passed',
    'run.review.outcome.needs_revision': 'Needs revision',
    'run.review.outcome.failed': 'Failed',
    'run.review.outcome.pending': 'Pending',
    'run.review.notRequired': 'None — Light has no independent review by design.',
    'run.review.notApplicable': 'None — this legacy run has no independent review.',
    'run.review.notRun': 'Not yet reviewed',
    'run.verification': 'Verification commands',
    'run.artifactSuperseded': 'Superseded',
    'run.taskState.pending': 'Pending',
    'run.taskState.ready': 'Ready',
    'run.taskState.running': 'Running',
    'run.taskState.passed': 'Passed',
    'run.taskState.failed': 'Failed',
    'run.taskState.blocked': 'Blocked',
    'run.taskState.cancelled': 'Cancelled',
    'run.plan.title': 'Plan approval',
    'run.plan.revision': 'Plan revision',
    'run.plan.hash': 'Plan hash',
    'run.plan.approval': 'Plan approval',
    'run.plan.approved': 'Approved',
    'run.plan.approvedAuto': 'Approved automatically',
    'run.plan.pending': 'Waiting for a human decision',
    'run.plan.changesRequested': 'Changes requested; the planner is revising',
    'run.plan.rejected': 'Rejected',
    'run.plan.notApproved': 'Not approved',
    'run.plan.tasksPreview': 'Tasks preview',
    'run.plan.role': 'Role',
    'run.plan.dependencies': 'Dependencies',
    'run.plan.none': 'None',
    'run.plan.writeScope': 'Write scope',
    'run.plan.checks': 'Checks',
    'run.plan.acceptance': 'Acceptance',
    'run.plan.description': 'Description',
    'run.plan.limits': 'Limits',
    'run.plan.edges': 'Dependency edges',
    'run.plan.approve': 'Approve',
    'run.plan.disapprove': 'Disapprove',
    'run.plan.disapproveHint': 'Explain what must change, then request a revision or cancel the run.',
    'run.plan.reasonLabel': 'Reason',
    'run.plan.reasonPlaceholder': 'What should change in the plan?',
    'run.plan.requestChanges': 'Request changes',
    'run.plan.cancelRun': 'Cancel run',
    'run.plan.back': 'Back',
    'run.plan.roles': 'Agent roles',
    'run.plan.model': 'Model',
    'run.plan.roleDetails': 'Role details',
    'run.plan.preset': 'Preset',
    'run.plan.capability': 'Capability',
    'run.plan.instructions': 'Instructions',
    'run.plan.invalid': 'This plan cannot be approved: a role has no supported model or preset.',
    'run.plan.roleReason.missingModel': 'No model selected for this role.',
    'run.plan.roleReason.unsupportedModel': 'The selected model is not supported by the host.',
    'run.plan.roleReason.missingPreset': 'The role preset is unavailable on the host.',
    'run.plan.roleReason.capabilityMismatch': 'The role preset cannot satisfy the role capability.',
    'run.plan.error': 'The plan action failed: {message}',
    'run.plan.tasksProgress': 'Task progress',
    'run.plan.taskAttempts': 'Task attempts',
    'run.plan.taskAttempt': 'Attempt {number}',
    'run.plan.mergeState': 'Integration',
    'run.plan.merge.none': 'Not integrated',
    'run.plan.merge.pending': 'Integration pending',
    'run.plan.merge.merging': 'Integrating',
    'run.plan.merge.merged': 'Integrated',
    'run.plan.commit': 'Commit',
    'run.plan.attemptDuration': '{seconds}s',
    'run.plan.attemptSummary': 'Summary',
    'run.plan.childSession': 'Child session',
    'run.plan.duration': '{seconds}s',
    'run.plan.awaitingHint': 'No task or subagent starts until you approve this plan revision.',
    'run.plan.tokens': 'tokens',
    'run.state.queued': 'Queued',
    'run.state.running': 'Running',
    'run.state.awaiting_approval': 'Awaiting approval',
    'run.state.awaiting_decision': 'Awaiting decision',
    'run.state.blocked': 'Blocked',
    'run.state.completed': 'Completed',
    'run.state.failed': 'Failed',
    'run.state.cancelled': 'Cancelled',
    'run.loading': 'Loading runs…',
    'run.cancelError': 'The run could not be cancelled: {message}',
    'run.legacyNotice':
      'Earlier browser-local runs are preserved in this browser but are not shown or executed.',
    'run.hostUnavailable': 'Host unavailable. Runs could not be refreshed.',
    'run.hostUnavailableRetrying': 'Host unavailable — retrying…',
    'run.age.justNow': 'just now',
    'run.age.minutes': '{count}m ago',
    'run.age.hours': '{count}h ago',
    'run.age.days': '{count}d ago',
    'run.retryDelivery': 'Retry delivery',
    'run.deliveryMode': 'Delivery',
    'run.deliveryStatus': 'Delivery status',
    'run.pullRequest': 'Pull request',
    'run.delivery.local': 'Local branch',
    'run.delivery.githubPr': 'GitHub pull request',
    'run.deliveryStatus.pending': 'Pending',
    'run.deliveryStatus.succeeded': 'Delivered',
    'run.deliveryStatus.failed': 'Delivery failed',
    'run.deliveryStatus.skipped': 'Skipped',
    'run.tab.overview': 'Overview',
    'run.tab.tasks': 'Tasks',
    'run.tab.roles': 'Roles',
    'run.tab.evidence': 'Evidence',
    'run.rolesAndModels': 'Roles and models',
    'run.workflowRoles': 'Workflow roles',
    'run.taskRoles': 'Plan task roles',
    'run.roleStages': 'Stages',
    'run.roleUsedBy': 'Used by',
    'run.role.planner': 'Planner',
    'run.role.reviewer': 'Reviewer',
    'run.role.implementer': 'Implementer',
    'run.modelDefault': 'Use host default',
    'run.modelsLoading': 'Loading models…',
    'run.modelsError': 'The model catalog could not be loaded.',
    'run.modelsRetry': 'Retry',
    'run.deliveryLabel': 'Delivery',
    'run.deliveryLocal': 'Local branch (safe fast-forward publish)',
    'run.deliveryLocalHint': 'Publish the retained branch into the starting branch when it is a safe fast-forward.',
    'run.deliveryPr': 'GitHub pull request',
    'run.deliveryPrHint': 'Push the retained branch and open or update a pull request. Requires a clean start.',
    'run.deliveryDraft': 'Open as draft',
    'run.deliveryUnavailable': 'GitHub is unavailable for this workspace.',
    'github.open': 'GitHub',
    'github.title': 'GitHub',
    'github.account': 'Account',
    'github.repository': 'Repository',
    'github.baseBranch': 'Base branch',
    'github.unavailable': 'GitHub is unavailable for this workspace.',
    'github.signInPrompt': 'Sign in to list and connect repositories.',
    'github.signInWithGitHub': 'Sign in with GitHub',
    'github.usePat': 'Use a personal access token instead',
    'github.patLabel': 'Personal access token',
    'github.patPlaceholder': 'ghp_… or github_pat_…',
    'github.patHint':
      'The token is sent once and validated; it is never shown again. Classic tokens need the repo scope.',
    'github.saveToken': 'Save token',
    'github.back': 'Back',
    'github.codeInstructions': 'Enter this code at github.com/login/device',
    'github.copy': 'Copy',
    'github.copied': 'Copied',
    'github.openGitHub': 'Open GitHub',
    'github.waiting': 'Waiting for you to authorize…',
    'github.codeExpiry': 'Code expires at {time}',
    'github.disconnect': 'Disconnect',
    'github.disconnectConfirm': 'Disconnect this GitHub account? Stored project links stay.',
    'github.project': 'Project',
    'github.notConnected': 'Not connected',
    'github.chooseRepository': 'Choose repository…',
    'github.cloneRepository': 'Clone a repository…',
    'github.changeRepository': 'Change repository',
    'github.unlink': 'Unlink',
    'github.unlinkedNotice': 'Unlinked. The git remote was left untouched.',
    'github.pickerTitle': 'Choose repository',
    'github.searchPlaceholder': 'Search repositories',
    'github.loadMore': 'Load more',
    'github.createNewRepository': 'Create new repository',
    'github.connectSelected': 'Connect selected',
    'github.private': 'private',
    'github.public': 'public',
    'github.push': 'push',
    'github.read': 'read',
    'github.readOnlyWarning': 'This repository is read-only for this account; runs cannot deliver to it.',
    'github.newRepoName': 'Repository name',
    'github.newRepoDescription': 'Description (optional)',
    'github.newRepoVisibility': 'Visibility',
    'github.newRepoPrivate': 'Private',
    'github.newRepoPublic': 'Public',
    'github.createRepository': 'Create repository',
    'github.initializeGit': 'Initialize git repository',
    'github.initializeGitHint':
      'The workspace is not a git repository. Initializing runs git init -b main; nothing is pushed.',
    'github.replaceOrigin': 'Replace origin',
    'github.replaceOriginHint':
      'origin points to {current}. Replacing it with {target} changes only this remote.',
    'github.notGitHint':
      'This workspace is not a git repository. Initialize one when connecting, or clone the repository instead.',
    'github.cloneTitle': 'Clone a repository',
    'github.cloneParent': 'Parent folder',
    'github.cloneFolder': 'Folder name',
    'github.cloneStart': 'Start clone',
    'github.cloneRunning': 'Cloning…',
    'github.cloneSucceeded': 'Clone finished.',
    'github.cloneFailed': 'Clone failed: {message}',
    'github.cloneInterrupted': 'The clone was interrupted.',
    'github.cloneSelectWorkspace':
      'Select the workspace "{title}" in the workspace picker to use it.',
    'github.cloneDirectory': 'Destination',
    'github.cloneParentHint':
      'The repository is cloned into a new folder and registered as a new workspace.',
    'github.linked': 'Connected to {repo}',
    'github.noRepositories': 'No repositories found.',
    'github.archived': 'archived',
    'github.copyFailed': 'The code could not be copied. Select it and copy manually.',
    'github.gitRoot': 'Git repository root',
  },
  zh: {
    title: 'Software Factory',
    'nav.label': 'Software Factory 视图',
    'nav.workItems': '工作项',
    'nav.runs': '运行',
    'project.label': '项目',
    'project.select': '选择项目',
    'project.loading': '正在加载工作区…',
    'project.missing': '工作区不可用',
    'project.workspace': '工作区',
    'project.emptyTitle': '连接项目',
    'project.emptyBody':
      '选择一个 DSH 工作区，为这个软件工厂提供工作目录。它的会话和改动都会留在该工作区中。',
    'project.missingBody': '已关联的 DSH 工作区不存在了。请选择其他项目重新连接软件工厂。',
    'view.workItemsLede': '选择一个工作项以查看内容，或开始一次运行。',
    'view.runsLede': '逐个阶段查看每一次尝试。',
    'view.workItemsEmptyTitle': '暂无工作项',
    'view.workItemsEmptyBody': '创建一个工作项来描述要做的工作。运行从工作项详情开始。',
    'view.runsEmptyTitle': '暂无运行',
    'view.runsEmptyBody': '从工作项开始一次运行，即可在这里查看它的流水线。',
    'action.cancel': '取消',
    'action.close': '关闭',
    'action.retry': '重试',
    'action.refresh': '刷新',
    'workItem.new': '新建工作项',
    'workItem.newHint': '描述要做的工作。运行配置属于运行本身。',
    'workItem.titleLabel': '标题',
    'workItem.titlePlaceholder': '简要概括要做的工作',
    'workItem.descriptionLabel': '描述',
    'workItem.descriptionPlaceholder': '需要完成什么？请补充背景和验收标准。',
    'workItem.requiredHint': '标题和描述为必填项。',
    'workItem.create': '创建工作项',
    'workItem.createError': '无法创建工作项。请检查必填字段。',
    'workItem.detailLabel': '选中的工作项',
    'workItem.listLabel': '工作项',
    'workItem.run': '运行',
    'workItem.runAgain': '再次运行',
    'workItem.runBlocked': '运行 #{number} 当前为{state}。请先取消它，再重新运行此工作项。',
    'workItem.hostLoading': '正在加载此工作区的运行…',
    'workItem.hostUnavailable': '宿主不可用，无法检查运行；请刷新后再开始。',
    'workItem.unavailable': '工作项不可用',
    'workItem.ref': '工作项 #{number}',
    'workItem.number': '#{number}',
    'workItem.template.label': '提示词模板',
    'workItem.template.hint': '模板只为描述添加结构，插入后仍可自由编辑。',
    'workItem.template.freeform': '自由填写',
    'workItem.template.freeformHint': '由你完整撰写描述。',
    'workItem.template.basic': '基础模板',
    'workItem.template.basicHint': '插入概述、需求与约束标题。',
    'workItem.template.basicScaffold': '## 概述\n\n## 需求\n- \n\n## 约束\n- ',
    'workItem.template.replaceConfirm': '要用此模板替换当前描述吗？',
    'workItem.template.replace': '替换描述',
    'workItem.template.keep': '保留当前文本',
    'run.listLabel': '运行列表',
    'run.panelLabel': '选中的运行',
    'run.pipeline': '流水线',
    'run.pipelineLabel': '运行阶段',
    'run.pipelineComplete': '已完成 {done} / {total}',
    'run.stageCount': '{count} 个阶段',
    'run.stagePosition': '第 {index} 阶段，共 {total} 个',
    'run.stageDetails': '阶段详情',
    'run.stageOutput': '产出',
    'run.runRef': '运行 #{number}',
    'run.cancel': '取消运行',
    'run.newTitle': '新建运行',
    'run.newHint': '开始后会在宿主上创建一次运行，使用此提示词、模板、审批模式和新会话。',
    'run.close': '关闭新建运行',
    'run.promptLabel': '提示词',
    'run.promptHint': '仅用于此次运行，可编辑',
    'run.promptPlaceholder': '描述这次运行要做什么…',
    'run.sessionLabel': '会话',
    'run.rootSession': '队长会话',
    'run.sessionHint': '选择此次运行的执行位置',
    'run.sessionNew': '为此运行新建会话',
    'run.sessionNewHint': '在工作区中开启一段全新的对话。会话会在运行开始执行时创建。',
    'run.sessionExistingHint': '继续这段对话，保留已有历史；运行的提示词会追加到其中。',
    'run.sessionSearch': '按标题或 ID 搜索会话',
    'run.sessionSearchLabel': '搜索现有会话',
    'run.sessionNoExisting': '此工作区中没有现有会话。',
    'run.sessionNoMatches': '没有匹配此搜索的会话。',
    'run.sessionRunning': '运行中',
    'run.sessionStale': '会话已不可用',
    'run.sessionPending': '新会话——运行开始时创建',
    'run.sessionUnavailable': '会话不可用',
    'run.sessionOpen': '打开会话',
    'run.templateLabel': '工作流模板',
    'run.approvalLabel': '审批模式',
    'run.approvalAuto': '自动（代理）',
    'run.approvalHuman': '人工',
    'run.approvalAutoHint': '阶段产出无需人工审批即可继续；不可逆操作仍需你确认。',
    'run.approvalHumanHint': '人工审批会在计划关卡等待你批准后才开始 Implement 阶段。',
    'run.start': '开始运行',
    'run.startError': '无法开始运行。请检查工作项后重试。',
    'run.startErrorStale': '运行数据已变化，宿主拒绝了此次启动。请刷新后重试。',
    'run.startErrorConflict': '该工作项已有进行中的运行。请等待其结束或取消后再试。',
    'run.startErrorPrecondition':
      '无法开始运行，因为工作区或宿主尚未就绪。请检查 git 与工作区路径，并在 .factory/config.json 无效时修正它。',
    'run.startErrorUnavailable': '宿主暂时无法启动此次运行。请刷新后重试。',
    'run.unsupportedTemplate': '当前版本只能启动 Light 和 Full 模板。',
    'run.unsupportedApproval': '审批模式只能是自动或人工。',
    'run.unsupportedSession': '当前版本只能使用新会话运行。',
    'run.templateUnavailable': '当前版本不可用',
    'run.stageAria': '{name} — {state}',
    'run.stageState.queued': '排队中',
    'run.stageState.running': '运行中',
    'run.stageState.passed': '已通过',
    'run.stageState.failed': '失败',
    'run.stageState.blocked': '已阻塞',
    'run.stageState.cancelled': '已取消',
    'run.attempts': '尝试记录',
    'run.attempt': '第 {number} 次尝试',
    'run.noAttempts': '暂无尝试。',
    'run.attemptState.queued': '排队中',
    'run.attemptState.running': '运行中',
    'run.attemptState.passed': '已通过',
    'run.attemptState.failed': '失败',
    'run.attemptState.needs_revision': '需要修改',
    'run.attemptState.blocked': '已阻塞',
    'run.attemptState.cancelled': '已取消',
    'run.gateOutcomes': '关卡结果',
    'run.gatePass': '通过',
    'run.gateFail': '未通过',
    'run.gateType.artifact': '产物关卡',
    'run.gateType.command': '命令关卡',
    'run.failure.invalidResult': '结果无效',
    'run.failure.gateFailed': '关卡未通过',
    'run.failure.executionFailed': '执行失败',
    'run.failure.executionTimeout': '执行超时',
    'run.failure.producerFailed': '生成方失败',
    'run.failure.producerNeedsInput': '生成方需要输入',
    'run.failure.producerBlocked': '生成方已阻塞',
    'run.failure.needsRevision': '已请求修改',
    'run.failure.interrupted': '已中断',
    'run.failure.cancelled': '已取消',
    'run.block.attemptLimit': '达到尝试次数上限',
    'run.block.stageTimeLimit': '达到阶段时限',
    'run.block.capabilityUnavailable': '能力不可用',
    'run.block.rootUnavailable': '队长会话不可用',
    'run.block.repairLimit': '达到修复轮次上限',
    'run.block.invalidState': '状态无效',
    'run.block.planInvalid': '计划修订无效',
    'run.block.planRevisionLimit': '达到计划修订上限',
    'run.block.taskAttemptLimit': '达到任务尝试上限',
    'run.block.taskFailed': '有任务失败',
    'run.block.mergeFailed': '集成失败',
    'run.artifacts': '已接受的产物',
    'run.noArtifacts': '暂无已接受的产物。',
    'run.artifactHash': 'SHA-256',
    'run.artifactBytes': '大小',
    'run.bytes': '{count} 字节',
    'run.facts': '运行信息',
    'run.branch': '保留分支',
    'run.baseCommit': '基础提交',
    'run.headCommit': '实现提交',
    'run.repairRounds': '修复轮次',
    'run.review': '独立评审',
    'run.review.outcome.pass': '通过',
    'run.review.outcome.needs_revision': '需要修改',
    'run.review.outcome.failed': '失败',
    'run.review.outcome.pending': '等待中',
    'run.review.notRequired': '无——Light 模板按定义不含独立评审。',
    'run.review.notApplicable': '无——此旧版运行没有独立评审。',
    'run.review.notRun': '尚未评审',
    'run.verification': '验证命令',
    'run.artifactSuperseded': '已被取代',
    'run.taskState.pending': '待处理',
    'run.taskState.ready': '就绪',
    'run.taskState.running': '运行中',
    'run.taskState.passed': '已通过',
    'run.taskState.failed': '失败',
    'run.taskState.blocked': '已阻塞',
    'run.taskState.cancelled': '已取消',
    'run.plan.title': '计划审批',
    'run.plan.revision': '计划修订',
    'run.plan.hash': '计划哈希',
    'run.plan.approval': '计划审批',
    'run.plan.approved': '已批准',
    'run.plan.approvedAuto': '已自动批准',
    'run.plan.pending': '等待人工决定',
    'run.plan.changesRequested': '已请求修改，规划者正在修订',
    'run.plan.rejected': '已拒绝',
    'run.plan.notApproved': '未批准',
    'run.plan.tasksPreview': '任务预览',
    'run.plan.role': '角色',
    'run.plan.dependencies': '依赖',
    'run.plan.none': '无',
    'run.plan.writeScope': '写入范围',
    'run.plan.checks': '检查',
    'run.plan.acceptance': '验收',
    'run.plan.description': '描述',
    'run.plan.limits': '限制',
    'run.plan.edges': '依赖关系',
    'run.plan.approve': '批准',
    'run.plan.disapprove': '不批准',
    'run.plan.disapproveHint': '说明需要修改的内容，然后请求修订或取消本次运行。',
    'run.plan.reasonLabel': '原因',
    'run.plan.reasonPlaceholder': '计划需要如何修改？',
    'run.plan.requestChanges': '请求修改',
    'run.plan.cancelRun': '取消运行',
    'run.plan.back': '返回',
    'run.plan.roles': '代理角色',
    'run.plan.model': '模型',
    'run.plan.roleDetails': '角色详情',
    'run.plan.preset': '预设',
    'run.plan.capability': '能力',
    'run.plan.instructions': '指令',
    'run.plan.invalid': '该计划无法批准：有角色没有受支持的模型或预设。',
    'run.plan.roleReason.missingModel': '此角色未选择模型。',
    'run.plan.roleReason.unsupportedModel': '所选模型不受宿主支持。',
    'run.plan.roleReason.missingPreset': '此角色预设在该宿主上不可用。',
    'run.plan.roleReason.capabilityMismatch': '此角色预设无法满足该角色所需能力。',
    'run.plan.error': '计划操作失败：{message}',
    'run.plan.tasksProgress': '任务进度',
    'run.plan.taskAttempts': '任务尝试',
    'run.plan.taskAttempt': '第 {number} 次尝试',
    'run.plan.mergeState': '集成',
    'run.plan.merge.none': '未集成',
    'run.plan.merge.pending': '等待集成',
    'run.plan.merge.merging': '正在集成',
    'run.plan.merge.merged': '已集成',
    'run.plan.commit': '提交',
    'run.plan.attemptDuration': '{seconds} 秒',
    'run.plan.attemptSummary': '摘要',
    'run.plan.childSession': '子会话',
    'run.plan.duration': '{seconds} 秒',
    'run.plan.awaitingHint': '在你批准此计划修订之前，不会启动任何任务或子代理。',
    'run.plan.tokens': 'tokens',
    'run.state.queued': '排队中',
    'run.state.running': '运行中',
    'run.state.awaiting_approval': '等待审批',
    'run.state.awaiting_decision': '等待决定',
    'run.state.blocked': '已阻塞',
    'run.state.completed': '已完成',
    'run.state.failed': '失败',
    'run.state.cancelled': '已取消',
    'run.loading': '正在加载运行…',
    'run.cancelError': '无法取消运行：{message}',
    'run.legacyNotice': '此前保存在浏览器本地的运行仍保留在此浏览器中，但不会显示或执行。',
    'run.hostUnavailable': '宿主不可用，无法刷新运行。',
    'run.hostUnavailableRetrying': '宿主不可用——正在重试…',
    'run.age.justNow': '刚刚',
    'run.age.minutes': '{count} 分钟前',
    'run.age.hours': '{count} 小时前',
    'run.age.days': '{count} 天前',
    'run.retryDelivery': '重试交付',
    'run.deliveryMode': '交付方式',
    'run.deliveryStatus': '交付状态',
    'run.pullRequest': '拉取请求',
    'run.delivery.local': '本地分支',
    'run.delivery.githubPr': 'GitHub 拉取请求',
    'run.deliveryStatus.pending': '等待中',
    'run.deliveryStatus.succeeded': '已交付',
    'run.deliveryStatus.failed': '交付失败',
    'run.deliveryStatus.skipped': '已跳过',
    'run.tab.overview': '概览',
    'run.tab.tasks': '任务',
    'run.tab.roles': '角色',
    'run.tab.evidence': '证据',
    'run.rolesAndModels': '角色与模型',
    'run.workflowRoles': '工作流角色',
    'run.taskRoles': '计划任务角色',
    'run.roleStages': '阶段',
    'run.roleUsedBy': '使用任务',
    'run.role.planner': '规划者',
    'run.role.reviewer': '评审者',
    'run.role.implementer': '实现者',
    'run.modelDefault': '使用宿主默认',
    'run.modelsLoading': '正在加载模型…',
    'run.modelsError': '无法加载模型目录。',
    'run.modelsRetry': '重试',
    'run.deliveryLabel': '交付',
    'run.deliveryLocal': '本地分支（安全快进发布）',
    'run.deliveryLocalHint': '当保留分支可以安全快进时，将其发布到起始分支。',
    'run.deliveryPr': 'GitHub 拉取请求',
    'run.deliveryPrHint': '推送保留分支并创建或更新拉取请求。需要干净的工作区。',
    'run.deliveryDraft': '作为草稿打开',
    'run.deliveryUnavailable': '此工作区无法使用 GitHub。',
    'github.open': 'GitHub',
    'github.title': 'GitHub',
    'github.account': '账号',
    'github.repository': '仓库',
    'github.baseBranch': '基础分支',
    'github.unavailable': '此工作区无法使用 GitHub。',
    'github.signInPrompt': '登录后即可列出并连接仓库。',
    'github.signInWithGitHub': '使用 GitHub 登录',
    'github.usePat': '改用个人访问令牌',
    'github.patLabel': '个人访问令牌',
    'github.patPlaceholder': 'ghp_… 或 github_pat_…',
    'github.patHint': '令牌只发送一次并校验，之后不再显示。经典令牌需要 repo 权限范围。',
    'github.saveToken': '保存令牌',
    'github.back': '返回',
    'github.codeInstructions': '在 github.com/login/device 输入此代码',
    'github.copy': '复制',
    'github.copied': '已复制',
    'github.openGitHub': '打开 GitHub',
    'github.waiting': '等待你授权…',
    'github.codeExpiry': '代码将于 {time} 过期',
    'github.disconnect': '断开连接',
    'github.disconnectConfirm': '断开此 GitHub 账号？已保存的项目连接会保留。',
    'github.project': '项目',
    'github.notConnected': '未连接',
    'github.chooseRepository': '选择仓库…',
    'github.cloneRepository': '克隆仓库…',
    'github.changeRepository': '更换仓库',
    'github.unlink': '取消关联',
    'github.unlinkedNotice': '已取消关联。git 远程仓库保持不变。',
    'github.pickerTitle': '选择仓库',
    'github.searchPlaceholder': '搜索仓库',
    'github.loadMore': '加载更多',
    'github.createNewRepository': '新建仓库',
    'github.connectSelected': '连接所选',
    'github.private': '私有',
    'github.public': '公开',
    'github.push': '可推送',
    'github.read': '只读',
    'github.readOnlyWarning': '此账号对该仓库只有只读权限；运行无法交付到该仓库。',
    'github.newRepoName': '仓库名称',
    'github.newRepoDescription': '描述（可选）',
    'github.newRepoVisibility': '可见性',
    'github.newRepoPrivate': '私有',
    'github.newRepoPublic': '公开',
    'github.createRepository': '创建仓库',
    'github.initializeGit': '初始化 git 仓库',
    'github.initializeGitHint': '工作区不是 git 仓库。初始化会运行 git init -b main，不会推送任何内容。',
    'github.replaceOrigin': '替换 origin',
    'github.replaceOriginHint': 'origin 当前指向 {current}。将其替换为 {target} 只会修改这个远程仓库。',
    'github.notGitHint': '此工作区不是 git 仓库。连接时可初始化一个，或改为克隆该仓库。',
    'github.cloneTitle': '克隆仓库',
    'github.cloneParent': '父目录',
    'github.cloneFolder': '文件夹名称',
    'github.cloneStart': '开始克隆',
    'github.cloneRunning': '正在克隆…',
    'github.cloneSucceeded': '克隆完成。',
    'github.cloneFailed': '克隆失败：{message}',
    'github.cloneInterrupted': '克隆已中断。',
    'github.cloneSelectWorkspace': '请在工作区选择器中选择“{title}”以使用它。',
    'github.cloneDirectory': '目标位置',
    'github.cloneParentHint': '仓库会克隆到新文件夹并注册为新工作区。',
    'github.linked': '已连接到 {repo}',
    'github.noRepositories': '没有找到仓库。',
    'github.archived': '已归档',
    'github.copyFailed': '无法复制代码，请手动选择并复制。',
    'github.gitRoot': 'Git 仓库根目录',
  },
}
