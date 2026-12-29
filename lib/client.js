window.__ModuleLoader__.load({ id: 'dsh-agentic-software-factory', factory(require) {
  var module = { exports: {} };
  var exports = module.exports;

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
let react = require("react");
// src/factory/project/model.ts
/** Build the factory link for a DSH workspace id. */
function factoryProjectForWorkspace(workspaceId) {
	const id = workspaceId.trim();
	if (id.length === 0) throw new RangeError("A factory project requires a non-empty workspaceId");
	return { workspaceId: id };
}
// src/factory/project/store.ts
function normalizeProject(project) {
	if (project === null) return null;
	const workspaceId = project.workspaceId.trim();
	return workspaceId.length > 0 ? { workspaceId } : null;
}
function createProjectStore(repository) {
	let loaded = null;
	try {
		loaded = normalizeProject(repository.load());
	} catch {
		loaded = null;
	}
	let current = loaded;
	let snapshot = { project: current };
	const listeners = /* @__PURE__ */ new Set();
	const publish = (next) => {
		if (next?.workspaceId === current?.workspaceId) return;
		current = next;
		snapshot = { project: current };
		try {
			repository.save(current);
		} catch {}
		for (const listener of Array.from(listeners)) listener();
	};
	return {
		getSnapshot: () => snapshot,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		connect: (workspaceId) => {
			const id = workspaceId.trim();
			if (id.length === 0) return;
			publish(factoryProjectForWorkspace(id));
		},
		disconnect: () => publish(null)
	};
}
// src/ui/shared/browserStorage.ts
/**
* Browser-local storage access for the factory's browser repositories.
*
* Returns null when no browser storage is reachable, so callers can keep
* working in memory.
*/
function browserLocalStorage() {
	try {
		if (typeof window === "undefined") return null;
		return window.localStorage ?? null;
	} catch {
		return null;
	}
}
// src/ui/shared/legacyRecords.ts
/** `issue-<n>` ids become `work-item-<n>`; any other legacy prefix is renamed too. */
function legacyWorkItemId(id) {
	return id.startsWith("issue-") ? `work-item-${id.slice(6)}` : id;
}
/** Translate one stored work-item record from the legacy issues array. */
function legacyWorkItemRecord(record) {
	try {
		const id = record.id.trim();
		if (id.length === 0 || !id.startsWith("issue-")) return record;
		return {
			...record,
			id: legacyWorkItemId(id)
		};
	} catch {
		return record;
	}
}
// src/ui/work-item/browserWorkItemRepository.ts
const FACTORY_WORK_ITEM_STORAGE_PREFIX = "dsh-agentic-software-factory.work-items";
const FACTORY_LEGACY_ISSUE_STORAGE_PREFIX = "dsh-agentic-software-factory.issues";
/** Work items are stored per linked DSH workspace. */
function workItemStorageKey(workspaceId) {
	return `${FACTORY_WORK_ITEM_STORAGE_PREFIX}.${workspaceId}`;
}
/** Pre-rename storage location, read once when the work-item key is absent. */
function legacyIssueStorageKey(workspaceId) {
	return `${FACTORY_LEGACY_ISSUE_STORAGE_PREFIX}.${workspaceId}`;
}
function parseRecords(raw) {
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
/**
* Browser-local adapter for a workspace's work items.
*
* Reads the work-item key first. Only when that key has never been written does
* it fall back to the legacy issues key, translating ids to the Work Item
* vocabulary. Saving writes the new key and removes the legacy one.
*/
function createBrowserWorkItemRepository(workspaceId) {
	const id = workspaceId.trim();
	if (id.length === 0) throw new RangeError("A work item repository requires a non-empty workspaceId");
	const storageKey = workItemStorageKey(id);
	const legacyKey = legacyIssueStorageKey(id);
	return {
		load() {
			try {
				const storage = browserLocalStorage();
				if (storage === null) return [];
				const current = storage.getItem(storageKey);
				const legacy = storage.getItem(legacyKey);
				if (current !== null) {
					const parsed = parseRecords(current);
					if (parsed !== null && parsed.length > 0) return parsed;
				}
				if (legacy === null) return [];
				return (parseRecords(legacy) ?? []).map(legacyWorkItemRecord);
			} catch {
				return [];
			}
		},
		save(workItems) {
			try {
				const storage = browserLocalStorage();
				if (storage === null) return;
				storage.setItem(storageKey, JSON.stringify(workItems));
				storage.removeItem(legacyKey);
			} catch {}
		}
	};
}
// src/ui/locale.ts
const FACTORY_LOCALE_MESSAGES = {
	en: {
		title: "Software Factory",
		"nav.label": "Software Factory views",
		"nav.workItems": "Work Items",
		"nav.runs": "Runs",
		"project.label": "Project",
		"project.select": "Select a project",
		"project.loading": "Loading workspace…",
		"project.missing": "Workspace unavailable",
		"project.workspace": "Workspace",
		"project.emptyTitle": "Connect a project",
		"project.emptyBody": "Choose a DSH workspace to give this factory a place to work. Its sessions and changes stay in that workspace.",
		"project.missingBody": "The linked DSH workspace is no longer available. Choose another project to reconnect the factory.",
		"view.workItemsLede": "Select a work item to read it or start a run.",
		"view.runsLede": "Inspect an attempt, stage by stage.",
		"view.workItemsEmptyTitle": "No work items yet",
		"view.workItemsEmptyBody": "Create a work item to describe the work. Runs start from the work item detail.",
		"view.runsEmptyTitle": "No runs yet",
		"view.runsEmptyBody": "Start a run from a work item to inspect its pipeline here.",
		"action.cancel": "Cancel",
		"action.close": "Close",
		"action.retry": "Retry",
		"action.refresh": "Refresh",
		"workItem.new": "New Work Item",
		"workItem.newHint": "Describe the work. Run configuration belongs to the run.",
		"workItem.titleLabel": "Title",
		"workItem.titlePlaceholder": "Short summary of the work",
		"workItem.descriptionLabel": "Description",
		"workItem.descriptionPlaceholder": "What should be done? Add context and acceptance criteria.",
		"workItem.requiredHint": "Title and description are required.",
		"workItem.create": "Create Work Item",
		"workItem.createError": "The work item could not be created. Check the required fields.",
		"workItem.detailLabel": "Selected work item",
		"workItem.listLabel": "Work Items",
		"workItem.run": "Run",
		"workItem.runAgain": "Run again",
		"workItem.runBlocked": "Run #{number} is {state}. Cancel it before running this work item again.",
		"workItem.hostLoading": "Loading this workspace’s runs…",
		"workItem.hostUnavailable": "Host unavailable. Runs cannot be checked; refresh before starting.",
		"workItem.unavailable": "Work Item unavailable",
		"workItem.ref": "Work Item #{number}",
		"workItem.number": "#{number}",
		"workItem.template.label": "Prompt template",
		"workItem.template.hint": "The template only adds structure to Description. You can edit it freely.",
		"workItem.template.freeform": "Free-form",
		"workItem.template.freeformHint": "Write the whole description yourself.",
		"workItem.template.basic": "Basic",
		"workItem.template.basicHint": "Adds Overview, Requirements, and Constraints headings.",
		"workItem.template.basicScaffold": "## Overview\n\n## Requirements\n- \n\n## Constraints\n- ",
		"workItem.template.replaceConfirm": "Replace the current description with this template?",
		"workItem.template.replace": "Replace description",
		"workItem.template.keep": "Keep current text",
		"run.listLabel": "Run list",
		"run.panelLabel": "Selected run",
		"run.pipeline": "Pipeline",
		"run.pipelineLabel": "Run stages",
		"run.pipelineComplete": "{done} of {total} complete",
		"run.stageCount": "{count} stages",
		"run.stagePosition": "Stage {index} of {total}",
		"run.stageDetails": "Stage details",
		"run.stageOutput": "Output",
		"run.runRef": "Run #{number}",
		"run.cancel": "Cancel run",
		"run.newTitle": "New run",
		"run.newHint": "Starting creates a host run with this prompt, template, approval mode, and a new session.",
		"run.close": "Close new run",
		"run.promptLabel": "Prompt",
		"run.promptHint": "Editable for this run",
		"run.promptPlaceholder": "Describe what this run should do…",
		"run.sessionLabel": "Session",
		"run.rootSession": "Captain session",
		"run.sessionHint": "Choose where this run executes",
		"run.sessionNew": "New session for this run",
		"run.sessionNewHint": "A clean conversation in the workspace. The session is created when the run starts executing.",
		"run.sessionExistingHint": "Continues this conversation. Its existing history stays; the run prompt is added to it.",
		"run.sessionSearch": "Search sessions by title or ID",
		"run.sessionSearchLabel": "Search existing sessions",
		"run.sessionNoExisting": "No existing sessions in this workspace.",
		"run.sessionNoMatches": "No sessions match this search.",
		"run.sessionRunning": "Running",
		"run.sessionStale": "Session no longer available",
		"run.sessionPending": "New session — created when the run starts",
		"run.sessionUnavailable": "Session unavailable",
		"run.sessionOpen": "Open session",
		"run.templateLabel": "Workflow template",
		"run.approvalLabel": "Approval mode",
		"run.approvalAuto": "Auto (agent)",
		"run.approvalHuman": "Human",
		"run.approvalAutoHint": "Stage outputs proceed without a human gate. Irreversible actions still need you.",
		"run.approvalHumanHint": "Human approval waits at the plan gate before the Implement stage starts.",
		"run.start": "Start run",
		"run.startError": "The run could not be started. Check the work item and try again.",
		"run.startErrorStale": "The host refused the start because the runs changed. Refresh and try again.",
		"run.startErrorConflict": "This work item already has an active run. Wait for it or cancel it, then try again.",
		"run.startErrorPrecondition": "The run could not be started because the workspace or host is not ready. Check git and the workspace path, and fix .factory/config.json if it is invalid.",
		"run.startErrorUnavailable": "The host could not start this run right now. Refresh and try again.",
		"run.unsupportedTemplate": "Only the Light and Full templates can start in this version.",
		"run.unsupportedApproval": "Approval mode must be automatic or human.",
		"run.unsupportedSession": "Runs must use a new session in this version.",
		"run.templateUnavailable": "Unavailable in this version",
		"run.stageAria": "{name} — {state}",
		"run.stageState.queued": "Queued",
		"run.stageState.running": "Running",
		"run.stageState.passed": "Passed",
		"run.stageState.failed": "Failed",
		"run.stageState.blocked": "Blocked",
		"run.stageState.cancelled": "Cancelled",
		"run.attempts": "Attempts",
		"run.attempt": "Attempt {number}",
		"run.noAttempts": "No attempts yet.",
		"run.attemptState.queued": "Queued",
		"run.attemptState.running": "Running",
		"run.attemptState.passed": "Passed",
		"run.attemptState.failed": "Failed",
		"run.attemptState.needs_revision": "Needs revision",
		"run.attemptState.blocked": "Blocked",
		"run.attemptState.cancelled": "Cancelled",
		"run.gateOutcomes": "Gate outcomes",
		"run.gatePass": "Pass",
		"run.gateFail": "Fail",
		"run.gateType.artifact": "Artifact gate",
		"run.gateType.command": "Command gate",
		"run.failure.invalidResult": "Invalid result",
		"run.failure.gateFailed": "Gate failed",
		"run.failure.executionFailed": "Execution failed",
		"run.failure.executionTimeout": "Execution timed out",
		"run.failure.producerFailed": "Producer failed",
		"run.failure.producerNeedsInput": "Producer needs input",
		"run.failure.producerBlocked": "Producer blocked",
		"run.failure.needsRevision": "Revision requested",
		"run.failure.interrupted": "Interrupted",
		"run.failure.cancelled": "Cancelled",
		"run.block.attemptLimit": "Attempt limit reached",
		"run.block.stageTimeLimit": "Stage time limit reached",
		"run.block.capabilityUnavailable": "Capability unavailable",
		"run.block.rootUnavailable": "Captain session unavailable",
		"run.block.repairLimit": "Repair-round limit reached",
		"run.block.invalidState": "Invalid state",
		"run.block.planInvalid": "Plan revision invalid",
		"run.block.planRevisionLimit": "Plan revision limit reached",
		"run.block.taskAttemptLimit": "Task attempt limit reached",
		"run.block.taskFailed": "A task failed",
		"run.block.mergeFailed": "Integration failed",
		"run.artifacts": "Accepted artifacts",
		"run.noArtifacts": "No accepted artifacts yet.",
		"run.artifactHash": "SHA-256",
		"run.artifactBytes": "Size",
		"run.bytes": "{count} bytes",
		"run.facts": "Run facts",
		"run.branch": "Retained branch",
		"run.baseCommit": "Base commit",
		"run.headCommit": "Implementation commit",
		"run.repairRounds": "Repair rounds",
		"run.review": "Independent review",
		"run.review.outcome.pass": "Passed",
		"run.review.outcome.needs_revision": "Needs revision",
		"run.review.outcome.failed": "Failed",
		"run.review.outcome.pending": "Pending",
		"run.review.notRequired": "None — Light has no independent review by design.",
		"run.review.notApplicable": "None — this legacy run has no independent review.",
		"run.review.notRun": "Not yet reviewed",
		"run.verification": "Verification commands",
		"run.artifactSuperseded": "Superseded",
		"run.taskState.pending": "Pending",
		"run.taskState.ready": "Ready",
		"run.taskState.running": "Running",
		"run.taskState.passed": "Passed",
		"run.taskState.failed": "Failed",
		"run.taskState.blocked": "Blocked",
		"run.taskState.cancelled": "Cancelled",
		"run.plan.title": "Plan approval",
		"run.plan.revision": "Plan revision",
		"run.plan.hash": "Plan hash",
		"run.plan.approval": "Plan approval",
		"run.plan.approved": "Approved",
		"run.plan.approvedAuto": "Approved automatically",
		"run.plan.pending": "Waiting for a human decision",
		"run.plan.changesRequested": "Changes requested; the planner is revising",
		"run.plan.rejected": "Rejected",
		"run.plan.notApproved": "Not approved",
		"run.plan.tasksPreview": "Tasks preview",
		"run.plan.role": "Role",
		"run.plan.dependencies": "Dependencies",
		"run.plan.none": "None",
		"run.plan.writeScope": "Write scope",
		"run.plan.checks": "Checks",
		"run.plan.acceptance": "Acceptance",
		"run.plan.description": "Description",
		"run.plan.limits": "Limits",
		"run.plan.edges": "Dependency edges",
		"run.plan.approve": "Approve",
		"run.plan.disapprove": "Disapprove",
		"run.plan.disapproveHint": "Explain what must change, then request a revision or cancel the run.",
		"run.plan.reasonLabel": "Reason",
		"run.plan.reasonPlaceholder": "What should change in the plan?",
		"run.plan.requestChanges": "Request changes",
		"run.plan.cancelRun": "Cancel run",
		"run.plan.back": "Back",
		"run.plan.roles": "Agent roles",
		"run.plan.model": "Model",
		"run.plan.roleDetails": "Role details",
		"run.plan.preset": "Preset",
		"run.plan.capability": "Capability",
		"run.plan.instructions": "Instructions",
		"run.plan.invalid": "This plan cannot be approved: a role has no supported model or preset.",
		"run.plan.roleReason.missingModel": "No model selected for this role.",
		"run.plan.roleReason.unsupportedModel": "The selected model is not supported by the host.",
		"run.plan.roleReason.missingPreset": "The role preset is unavailable on the host.",
		"run.plan.roleReason.capabilityMismatch": "The role preset cannot satisfy the role capability.",
		"run.plan.error": "The plan action failed: {message}",
		"run.plan.tasksProgress": "Task progress",
		"run.plan.taskAttempts": "Task attempts",
		"run.plan.taskAttempt": "Attempt {number}",
		"run.plan.mergeState": "Integration",
		"run.plan.merge.none": "Not integrated",
		"run.plan.merge.pending": "Integration pending",
		"run.plan.merge.merging": "Integrating",
		"run.plan.merge.merged": "Integrated",
		"run.plan.commit": "Commit",
		"run.plan.attemptDuration": "{seconds}s",
		"run.plan.attemptSummary": "Summary",
		"run.plan.childSession": "Child session",
		"run.plan.duration": "{seconds}s",
		"run.plan.awaitingHint": "No task or subagent starts until you approve this plan revision.",
		"run.plan.tokens": "tokens",
		"run.state.queued": "Queued",
		"run.state.running": "Running",
		"run.state.awaiting_approval": "Awaiting approval",
		"run.state.awaiting_decision": "Awaiting decision",
		"run.state.blocked": "Blocked",
		"run.state.completed": "Completed",
		"run.state.failed": "Failed",
		"run.state.cancelled": "Cancelled",
		"run.loading": "Loading runs…",
		"run.cancelError": "The run could not be cancelled: {message}",
		"run.legacyNotice": "Earlier browser-local runs are preserved in this browser but are not shown or executed.",
		"run.hostUnavailable": "Host unavailable. Runs could not be refreshed.",
		"run.hostUnavailableRetrying": "Host unavailable — retrying…",
		"run.age.justNow": "just now",
		"run.age.minutes": "{count}m ago",
		"run.age.hours": "{count}h ago",
		"run.age.days": "{count}d ago",
		"run.retryDelivery": "Retry delivery",
		"run.deliveryMode": "Delivery",
		"run.deliveryStatus": "Delivery status",
		"run.pullRequest": "Pull request",
		"run.delivery.local": "Local branch",
		"run.delivery.githubPr": "GitHub pull request",
		"run.deliveryStatus.pending": "Pending",
		"run.deliveryStatus.succeeded": "Delivered",
		"run.deliveryStatus.failed": "Delivery failed",
		"run.deliveryStatus.skipped": "Skipped",
		"run.tab.overview": "Overview",
		"run.tab.tasks": "Tasks",
		"run.tab.roles": "Roles",
		"run.tab.evidence": "Evidence",
		"run.rolesAndModels": "Roles and models",
		"run.workflowRoles": "Workflow roles",
		"run.taskRoles": "Plan task roles",
		"run.roleStages": "Stages",
		"run.roleUsedBy": "Used by",
		"run.role.planner": "Planner",
		"run.role.reviewer": "Reviewer",
		"run.role.implementer": "Implementer",
		"run.modelDefault": "Use host default",
		"run.modelsLoading": "Loading models…",
		"run.modelsError": "The model catalog could not be loaded.",
		"run.modelsRetry": "Retry",
		"run.deliveryLabel": "Delivery",
		"run.deliveryLocal": "Local branch (safe fast-forward publish)",
		"run.deliveryLocalHint": "Publish the retained branch into the starting branch when it is a safe fast-forward.",
		"run.deliveryPr": "GitHub pull request",
		"run.deliveryPrHint": "Push the retained branch and open or update a pull request. Requires a clean start.",
		"run.deliveryDraft": "Open as draft",
		"run.deliveryUnavailable": "GitHub is unavailable for this workspace.",
		"github.open": "GitHub",
		"github.title": "GitHub",
		"github.account": "Account",
		"github.repository": "Repository",
		"github.baseBranch": "Base branch",
		"github.unavailable": "GitHub is unavailable for this workspace.",
		"github.signInPrompt": "Sign in to list and connect repositories.",
		"github.signInWithGitHub": "Sign in with GitHub",
		"github.usePat": "Use a personal access token instead",
		"github.patLabel": "Personal access token",
		"github.patPlaceholder": "ghp_… or github_pat_…",
		"github.patHint": "The token is sent once and validated; it is never shown again. Classic tokens need the repo scope.",
		"github.saveToken": "Save token",
		"github.back": "Back",
		"github.codeInstructions": "Enter this code at github.com/login/device",
		"github.copy": "Copy",
		"github.copied": "Copied",
		"github.openGitHub": "Open GitHub",
		"github.waiting": "Waiting for you to authorize…",
		"github.codeExpiry": "Code expires at {time}",
		"github.disconnect": "Disconnect",
		"github.disconnectConfirm": "Disconnect this GitHub account? Stored project links stay.",
		"github.project": "Project",
		"github.notConnected": "Not connected",
		"github.chooseRepository": "Choose repository…",
		"github.cloneRepository": "Clone a repository…",
		"github.changeRepository": "Change repository",
		"github.unlink": "Unlink",
		"github.unlinkedNotice": "Unlinked. The git remote was left untouched.",
		"github.pickerTitle": "Choose repository",
		"github.searchPlaceholder": "Search repositories",
		"github.loadMore": "Load more",
		"github.createNewRepository": "Create new repository",
		"github.connectSelected": "Connect selected",
		"github.private": "private",
		"github.public": "public",
		"github.push": "push",
		"github.read": "read",
		"github.readOnlyWarning": "This repository is read-only for this account; runs cannot deliver to it.",
		"github.newRepoName": "Repository name",
		"github.newRepoDescription": "Description (optional)",
		"github.newRepoVisibility": "Visibility",
		"github.newRepoPrivate": "Private",
		"github.newRepoPublic": "Public",
		"github.createRepository": "Create repository",
		"github.initializeGit": "Initialize git repository",
		"github.initializeGitHint": "The workspace is not a git repository. Initializing runs git init -b main; nothing is pushed.",
		"github.replaceOrigin": "Replace origin",
		"github.replaceOriginHint": "origin points to {current}. Replacing it with {target} changes only this remote.",
		"github.notGitHint": "This workspace is not a git repository. Initialize one when connecting, or clone the repository instead.",
		"github.cloneTitle": "Clone a repository",
		"github.cloneParent": "Parent folder",
		"github.cloneFolder": "Folder name",
		"github.cloneStart": "Start clone",
		"github.cloneRunning": "Cloning…",
		"github.cloneSucceeded": "Clone finished.",
		"github.cloneFailed": "Clone failed: {message}",
		"github.cloneInterrupted": "The clone was interrupted.",
		"github.cloneSelectWorkspace": "Select the workspace \"{title}\" in the workspace picker to use it.",
		"github.cloneDirectory": "Destination",
		"github.cloneParentHint": "The repository is cloned into a new folder and registered as a new workspace.",
		"github.linked": "Connected to {repo}",
		"github.noRepositories": "No repositories found.",
		"github.archived": "archived",
		"github.copyFailed": "The code could not be copied. Select it and copy manually.",
		"github.gitRoot": "Git repository root"
	},
	zh: {
		title: "Software Factory",
		"nav.label": "Software Factory 视图",
		"nav.workItems": "工作项",
		"nav.runs": "运行",
		"project.label": "项目",
		"project.select": "选择项目",
		"project.loading": "正在加载工作区…",
		"project.missing": "工作区不可用",
		"project.workspace": "工作区",
		"project.emptyTitle": "连接项目",
		"project.emptyBody": "选择一个 DSH 工作区，为这个软件工厂提供工作目录。它的会话和改动都会留在该工作区中。",
		"project.missingBody": "已关联的 DSH 工作区不存在了。请选择其他项目重新连接软件工厂。",
		"view.workItemsLede": "选择一个工作项以查看内容，或开始一次运行。",
		"view.runsLede": "逐个阶段查看每一次尝试。",
		"view.workItemsEmptyTitle": "暂无工作项",
		"view.workItemsEmptyBody": "创建一个工作项来描述要做的工作。运行从工作项详情开始。",
		"view.runsEmptyTitle": "暂无运行",
		"view.runsEmptyBody": "从工作项开始一次运行，即可在这里查看它的流水线。",
		"action.cancel": "取消",
		"action.close": "关闭",
		"action.retry": "重试",
		"action.refresh": "刷新",
		"workItem.new": "新建工作项",
		"workItem.newHint": "描述要做的工作。运行配置属于运行本身。",
		"workItem.titleLabel": "标题",
		"workItem.titlePlaceholder": "简要概括要做的工作",
		"workItem.descriptionLabel": "描述",
		"workItem.descriptionPlaceholder": "需要完成什么？请补充背景和验收标准。",
		"workItem.requiredHint": "标题和描述为必填项。",
		"workItem.create": "创建工作项",
		"workItem.createError": "无法创建工作项。请检查必填字段。",
		"workItem.detailLabel": "选中的工作项",
		"workItem.listLabel": "工作项",
		"workItem.run": "运行",
		"workItem.runAgain": "再次运行",
		"workItem.runBlocked": "运行 #{number} 当前为{state}。请先取消它，再重新运行此工作项。",
		"workItem.hostLoading": "正在加载此工作区的运行…",
		"workItem.hostUnavailable": "宿主不可用，无法检查运行；请刷新后再开始。",
		"workItem.unavailable": "工作项不可用",
		"workItem.ref": "工作项 #{number}",
		"workItem.number": "#{number}",
		"workItem.template.label": "提示词模板",
		"workItem.template.hint": "模板只为描述添加结构，插入后仍可自由编辑。",
		"workItem.template.freeform": "自由填写",
		"workItem.template.freeformHint": "由你完整撰写描述。",
		"workItem.template.basic": "基础模板",
		"workItem.template.basicHint": "插入概述、需求与约束标题。",
		"workItem.template.basicScaffold": "## 概述\n\n## 需求\n- \n\n## 约束\n- ",
		"workItem.template.replaceConfirm": "要用此模板替换当前描述吗？",
		"workItem.template.replace": "替换描述",
		"workItem.template.keep": "保留当前文本",
		"run.listLabel": "运行列表",
		"run.panelLabel": "选中的运行",
		"run.pipeline": "流水线",
		"run.pipelineLabel": "运行阶段",
		"run.pipelineComplete": "已完成 {done} / {total}",
		"run.stageCount": "{count} 个阶段",
		"run.stagePosition": "第 {index} 阶段，共 {total} 个",
		"run.stageDetails": "阶段详情",
		"run.stageOutput": "产出",
		"run.runRef": "运行 #{number}",
		"run.cancel": "取消运行",
		"run.newTitle": "新建运行",
		"run.newHint": "开始后会在宿主上创建一次运行，使用此提示词、模板、审批模式和新会话。",
		"run.close": "关闭新建运行",
		"run.promptLabel": "提示词",
		"run.promptHint": "仅用于此次运行，可编辑",
		"run.promptPlaceholder": "描述这次运行要做什么…",
		"run.sessionLabel": "会话",
		"run.rootSession": "队长会话",
		"run.sessionHint": "选择此次运行的执行位置",
		"run.sessionNew": "为此运行新建会话",
		"run.sessionNewHint": "在工作区中开启一段全新的对话。会话会在运行开始执行时创建。",
		"run.sessionExistingHint": "继续这段对话，保留已有历史；运行的提示词会追加到其中。",
		"run.sessionSearch": "按标题或 ID 搜索会话",
		"run.sessionSearchLabel": "搜索现有会话",
		"run.sessionNoExisting": "此工作区中没有现有会话。",
		"run.sessionNoMatches": "没有匹配此搜索的会话。",
		"run.sessionRunning": "运行中",
		"run.sessionStale": "会话已不可用",
		"run.sessionPending": "新会话——运行开始时创建",
		"run.sessionUnavailable": "会话不可用",
		"run.sessionOpen": "打开会话",
		"run.templateLabel": "工作流模板",
		"run.approvalLabel": "审批模式",
		"run.approvalAuto": "自动（代理）",
		"run.approvalHuman": "人工",
		"run.approvalAutoHint": "阶段产出无需人工审批即可继续；不可逆操作仍需你确认。",
		"run.approvalHumanHint": "人工审批会在计划关卡等待你批准后才开始 Implement 阶段。",
		"run.start": "开始运行",
		"run.startError": "无法开始运行。请检查工作项后重试。",
		"run.startErrorStale": "运行数据已变化，宿主拒绝了此次启动。请刷新后重试。",
		"run.startErrorConflict": "该工作项已有进行中的运行。请等待其结束或取消后再试。",
		"run.startErrorPrecondition": "无法开始运行，因为工作区或宿主尚未就绪。请检查 git 与工作区路径，并在 .factory/config.json 无效时修正它。",
		"run.startErrorUnavailable": "宿主暂时无法启动此次运行。请刷新后重试。",
		"run.unsupportedTemplate": "当前版本只能启动 Light 和 Full 模板。",
		"run.unsupportedApproval": "审批模式只能是自动或人工。",
		"run.unsupportedSession": "当前版本只能使用新会话运行。",
		"run.templateUnavailable": "当前版本不可用",
		"run.stageAria": "{name} — {state}",
		"run.stageState.queued": "排队中",
		"run.stageState.running": "运行中",
		"run.stageState.passed": "已通过",
		"run.stageState.failed": "失败",
		"run.stageState.blocked": "已阻塞",
		"run.stageState.cancelled": "已取消",
		"run.attempts": "尝试记录",
		"run.attempt": "第 {number} 次尝试",
		"run.noAttempts": "暂无尝试。",
		"run.attemptState.queued": "排队中",
		"run.attemptState.running": "运行中",
		"run.attemptState.passed": "已通过",
		"run.attemptState.failed": "失败",
		"run.attemptState.needs_revision": "需要修改",
		"run.attemptState.blocked": "已阻塞",
		"run.attemptState.cancelled": "已取消",
		"run.gateOutcomes": "关卡结果",
		"run.gatePass": "通过",
		"run.gateFail": "未通过",
		"run.gateType.artifact": "产物关卡",
		"run.gateType.command": "命令关卡",
		"run.failure.invalidResult": "结果无效",
		"run.failure.gateFailed": "关卡未通过",
		"run.failure.executionFailed": "执行失败",
		"run.failure.executionTimeout": "执行超时",
		"run.failure.producerFailed": "生成方失败",
		"run.failure.producerNeedsInput": "生成方需要输入",
		"run.failure.producerBlocked": "生成方已阻塞",
		"run.failure.needsRevision": "已请求修改",
		"run.failure.interrupted": "已中断",
		"run.failure.cancelled": "已取消",
		"run.block.attemptLimit": "达到尝试次数上限",
		"run.block.stageTimeLimit": "达到阶段时限",
		"run.block.capabilityUnavailable": "能力不可用",
		"run.block.rootUnavailable": "队长会话不可用",
		"run.block.repairLimit": "达到修复轮次上限",
		"run.block.invalidState": "状态无效",
		"run.block.planInvalid": "计划修订无效",
		"run.block.planRevisionLimit": "达到计划修订上限",
		"run.block.taskAttemptLimit": "达到任务尝试上限",
		"run.block.taskFailed": "有任务失败",
		"run.block.mergeFailed": "集成失败",
		"run.artifacts": "已接受的产物",
		"run.noArtifacts": "暂无已接受的产物。",
		"run.artifactHash": "SHA-256",
		"run.artifactBytes": "大小",
		"run.bytes": "{count} 字节",
		"run.facts": "运行信息",
		"run.branch": "保留分支",
		"run.baseCommit": "基础提交",
		"run.headCommit": "实现提交",
		"run.repairRounds": "修复轮次",
		"run.review": "独立评审",
		"run.review.outcome.pass": "通过",
		"run.review.outcome.needs_revision": "需要修改",
		"run.review.outcome.failed": "失败",
		"run.review.outcome.pending": "等待中",
		"run.review.notRequired": "无——Light 模板按定义不含独立评审。",
		"run.review.notApplicable": "无——此旧版运行没有独立评审。",
		"run.review.notRun": "尚未评审",
		"run.verification": "验证命令",
		"run.artifactSuperseded": "已被取代",
		"run.taskState.pending": "待处理",
		"run.taskState.ready": "就绪",
		"run.taskState.running": "运行中",
		"run.taskState.passed": "已通过",
		"run.taskState.failed": "失败",
		"run.taskState.blocked": "已阻塞",
		"run.taskState.cancelled": "已取消",
		"run.plan.title": "计划审批",
		"run.plan.revision": "计划修订",
		"run.plan.hash": "计划哈希",
		"run.plan.approval": "计划审批",
		"run.plan.approved": "已批准",
		"run.plan.approvedAuto": "已自动批准",
		"run.plan.pending": "等待人工决定",
		"run.plan.changesRequested": "已请求修改，规划者正在修订",
		"run.plan.rejected": "已拒绝",
		"run.plan.notApproved": "未批准",
		"run.plan.tasksPreview": "任务预览",
		"run.plan.role": "角色",
		"run.plan.dependencies": "依赖",
		"run.plan.none": "无",
		"run.plan.writeScope": "写入范围",
		"run.plan.checks": "检查",
		"run.plan.acceptance": "验收",
		"run.plan.description": "描述",
		"run.plan.limits": "限制",
		"run.plan.edges": "依赖关系",
		"run.plan.approve": "批准",
		"run.plan.disapprove": "不批准",
		"run.plan.disapproveHint": "说明需要修改的内容，然后请求修订或取消本次运行。",
		"run.plan.reasonLabel": "原因",
		"run.plan.reasonPlaceholder": "计划需要如何修改？",
		"run.plan.requestChanges": "请求修改",
		"run.plan.cancelRun": "取消运行",
		"run.plan.back": "返回",
		"run.plan.roles": "代理角色",
		"run.plan.model": "模型",
		"run.plan.roleDetails": "角色详情",
		"run.plan.preset": "预设",
		"run.plan.capability": "能力",
		"run.plan.instructions": "指令",
		"run.plan.invalid": "该计划无法批准：有角色没有受支持的模型或预设。",
		"run.plan.roleReason.missingModel": "此角色未选择模型。",
		"run.plan.roleReason.unsupportedModel": "所选模型不受宿主支持。",
		"run.plan.roleReason.missingPreset": "此角色预设在该宿主上不可用。",
		"run.plan.roleReason.capabilityMismatch": "此角色预设无法满足该角色所需能力。",
		"run.plan.error": "计划操作失败：{message}",
		"run.plan.tasksProgress": "任务进度",
		"run.plan.taskAttempts": "任务尝试",
		"run.plan.taskAttempt": "第 {number} 次尝试",
		"run.plan.mergeState": "集成",
		"run.plan.merge.none": "未集成",
		"run.plan.merge.pending": "等待集成",
		"run.plan.merge.merging": "正在集成",
		"run.plan.merge.merged": "已集成",
		"run.plan.commit": "提交",
		"run.plan.attemptDuration": "{seconds} 秒",
		"run.plan.attemptSummary": "摘要",
		"run.plan.childSession": "子会话",
		"run.plan.duration": "{seconds} 秒",
		"run.plan.awaitingHint": "在你批准此计划修订之前，不会启动任何任务或子代理。",
		"run.plan.tokens": "tokens",
		"run.state.queued": "排队中",
		"run.state.running": "运行中",
		"run.state.awaiting_approval": "等待审批",
		"run.state.awaiting_decision": "等待决定",
		"run.state.blocked": "已阻塞",
		"run.state.completed": "已完成",
		"run.state.failed": "失败",
		"run.state.cancelled": "已取消",
		"run.loading": "正在加载运行…",
		"run.cancelError": "无法取消运行：{message}",
		"run.legacyNotice": "此前保存在浏览器本地的运行仍保留在此浏览器中，但不会显示或执行。",
		"run.hostUnavailable": "宿主不可用，无法刷新运行。",
		"run.hostUnavailableRetrying": "宿主不可用——正在重试…",
		"run.age.justNow": "刚刚",
		"run.age.minutes": "{count} 分钟前",
		"run.age.hours": "{count} 小时前",
		"run.age.days": "{count} 天前",
		"run.retryDelivery": "重试交付",
		"run.deliveryMode": "交付方式",
		"run.deliveryStatus": "交付状态",
		"run.pullRequest": "拉取请求",
		"run.delivery.local": "本地分支",
		"run.delivery.githubPr": "GitHub 拉取请求",
		"run.deliveryStatus.pending": "等待中",
		"run.deliveryStatus.succeeded": "已交付",
		"run.deliveryStatus.failed": "交付失败",
		"run.deliveryStatus.skipped": "已跳过",
		"run.tab.overview": "概览",
		"run.tab.tasks": "任务",
		"run.tab.roles": "角色",
		"run.tab.evidence": "证据",
		"run.rolesAndModels": "角色与模型",
		"run.workflowRoles": "工作流角色",
		"run.taskRoles": "计划任务角色",
		"run.roleStages": "阶段",
		"run.roleUsedBy": "使用任务",
		"run.role.planner": "规划者",
		"run.role.reviewer": "评审者",
		"run.role.implementer": "实现者",
		"run.modelDefault": "使用宿主默认",
		"run.modelsLoading": "正在加载模型…",
		"run.modelsError": "无法加载模型目录。",
		"run.modelsRetry": "重试",
		"run.deliveryLabel": "交付",
		"run.deliveryLocal": "本地分支（安全快进发布）",
		"run.deliveryLocalHint": "当保留分支可以安全快进时，将其发布到起始分支。",
		"run.deliveryPr": "GitHub 拉取请求",
		"run.deliveryPrHint": "推送保留分支并创建或更新拉取请求。需要干净的工作区。",
		"run.deliveryDraft": "作为草稿打开",
		"run.deliveryUnavailable": "此工作区无法使用 GitHub。",
		"github.open": "GitHub",
		"github.title": "GitHub",
		"github.account": "账号",
		"github.repository": "仓库",
		"github.baseBranch": "基础分支",
		"github.unavailable": "此工作区无法使用 GitHub。",
		"github.signInPrompt": "登录后即可列出并连接仓库。",
		"github.signInWithGitHub": "使用 GitHub 登录",
		"github.usePat": "改用个人访问令牌",
		"github.patLabel": "个人访问令牌",
		"github.patPlaceholder": "ghp_… 或 github_pat_…",
		"github.patHint": "令牌只发送一次并校验，之后不再显示。经典令牌需要 repo 权限范围。",
		"github.saveToken": "保存令牌",
		"github.back": "返回",
		"github.codeInstructions": "在 github.com/login/device 输入此代码",
		"github.copy": "复制",
		"github.copied": "已复制",
		"github.openGitHub": "打开 GitHub",
		"github.waiting": "等待你授权…",
		"github.codeExpiry": "代码将于 {time} 过期",
		"github.disconnect": "断开连接",
		"github.disconnectConfirm": "断开此 GitHub 账号？已保存的项目连接会保留。",
		"github.project": "项目",
		"github.notConnected": "未连接",
		"github.chooseRepository": "选择仓库…",
		"github.cloneRepository": "克隆仓库…",
		"github.changeRepository": "更换仓库",
		"github.unlink": "取消关联",
		"github.unlinkedNotice": "已取消关联。git 远程仓库保持不变。",
		"github.pickerTitle": "选择仓库",
		"github.searchPlaceholder": "搜索仓库",
		"github.loadMore": "加载更多",
		"github.createNewRepository": "新建仓库",
		"github.connectSelected": "连接所选",
		"github.private": "私有",
		"github.public": "公开",
		"github.push": "可推送",
		"github.read": "只读",
		"github.readOnlyWarning": "此账号对该仓库只有只读权限；运行无法交付到该仓库。",
		"github.newRepoName": "仓库名称",
		"github.newRepoDescription": "描述（可选）",
		"github.newRepoVisibility": "可见性",
		"github.newRepoPrivate": "私有",
		"github.newRepoPublic": "公开",
		"github.createRepository": "创建仓库",
		"github.initializeGit": "初始化 git 仓库",
		"github.initializeGitHint": "工作区不是 git 仓库。初始化会运行 git init -b main，不会推送任何内容。",
		"github.replaceOrigin": "替换 origin",
		"github.replaceOriginHint": "origin 当前指向 {current}。将其替换为 {target} 只会修改这个远程仓库。",
		"github.notGitHint": "此工作区不是 git 仓库。连接时可初始化一个，或改为克隆该仓库。",
		"github.cloneTitle": "克隆仓库",
		"github.cloneParent": "父目录",
		"github.cloneFolder": "文件夹名称",
		"github.cloneStart": "开始克隆",
		"github.cloneRunning": "正在克隆…",
		"github.cloneSucceeded": "克隆完成。",
		"github.cloneFailed": "克隆失败：{message}",
		"github.cloneInterrupted": "克隆已中断。",
		"github.cloneSelectWorkspace": "请在工作区选择器中选择“{title}”以使用它。",
		"github.cloneDirectory": "目标位置",
		"github.cloneParentHint": "仓库会克隆到新文件夹并注册为新工作区。",
		"github.linked": "已连接到 {repo}",
		"github.noRepositories": "没有找到仓库。",
		"github.archived": "已归档",
		"github.copyFailed": "无法复制代码，请手动选择并复制。",
		"github.gitRoot": "Git 仓库根目录"
	}
};
// src/ui/project/browserProjectRepository.ts
const FACTORY_PROJECT_STORAGE_KEY = "dsh-agentic-software-factory.project";
/**
* Browser-local adapter for the project link.
*
* Only the workspace id is stored; title and path always come from DSH's
* workspace snapshot. This adapter is deliberately behind the
* `ProjectRepository` port so the host can own the link later.
*/
function createBrowserProjectRepository(storageKey = FACTORY_PROJECT_STORAGE_KEY) {
	return {
		load() {
			try {
				const workspaceId = (browserLocalStorage()?.getItem(storageKey) ?? "").trim();
				return workspaceId.length > 0 ? factoryProjectForWorkspace(workspaceId) : null;
			} catch {
				return null;
			}
		},
		save(project) {
			try {
				const storage = browserLocalStorage();
				if (storage === null) return;
				if (project === null) storage.removeItem(storageKey);
				else storage.setItem(storageKey, project.workspaceId);
			} catch {}
		}
	};
}
const ROUTE_ERROR_CODES = /* @__PURE__ */ new Set([
	"invalid-input",
	"invalid-json",
	"unsupported-template",
	"unsupported-session",
	"unsupported-approval",
	"capability-unavailable",
	"workspace-not-git",
	"workspace-dirty",
	"verification-config-missing",
	"verification-config-invalid",
	"worktree-unavailable",
	"github-preflight",
	"github-unavailable",
	"github-auth-required",
	"github-insufficient-permission",
	"github-repo-not-found",
	"github-remote-conflict",
	"github-not-git-repo",
	"github-clone-destination-exists",
	"github-clone-failed",
	"github-rate-limited",
	"github-flow-expired",
	"github-flow-denied",
	"github-device-flow-unavailable",
	"github-credential-store-unavailable",
	"github-flow-not-found",
	"active-run-conflict",
	"stale-revision",
	"stale-plan",
	"workspace-not-found",
	"run-not-found",
	"artifact-not-found",
	"forbidden",
	"not-found",
	"internal"
]);
var HostRunClientError = class extends Error {
	code;
	/** HTTP status when a response arrived; null for transport failures. */
	status;
	/** Request field named by an `invalid-input` envelope, when the host sent one. */
	field;
	constructor(code, message, options = {}) {
		super(message, { cause: options.cause });
		this.name = "HostRunClientError";
		this.code = code;
		this.status = options.status ?? null;
		this.field = options.field ?? null;
	}
};
function isHostRunClientError(value) {
	return value instanceof HostRunClientError;
}
function isStringValue(value) {
	return Object.prototype.toString.call(value) === "[object String]";
}
function isNumberValue(value) {
	return Object.prototype.toString.call(value) === "[object Number]";
}
function isBooleanValue(value) {
	return Object.prototype.toString.call(value) === "[object Boolean]";
}
function isRouteErrorCode(code) {
	return code !== null && code !== void 0 && ROUTE_ERROR_CODES.has(code);
}
function invalidResponse(status, detail) {
	return new HostRunClientError("invalid-response", `The factory host returned an unexpected response (HTTP ${status}): ${detail}.`, { status });
}
function transportError(cause, signal) {
	if (signal?.aborted === true) return new HostRunClientError("aborted", "The host request was aborted.", { cause });
	return new HostRunClientError("network", "The factory host could not be reached.", { cause });
}
/** Parse a JSON response body without claiming it has any particular shape. */
function parseJsonBody(text) {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}
function parseErrorResponse(status, text) {
	const envelope = parseJsonBody(text)?.error;
	if (envelope !== void 0 && envelope !== null) {
		const code = envelope.code;
		const message = envelope.message;
		if (isRouteErrorCode(code) && isStringValue(message)) return new HostRunClientError(code, message, {
			status,
			field: isStringValue(envelope.field) ? envelope.field : null
		});
	}
	return invalidResponse(status, "the error envelope was missing or malformed");
}
async function performFetch(fetchImpl, url, init, signal) {
	try {
		return await fetchImpl(url, init);
	} catch (cause) {
		throw transportError(cause, signal);
	}
}
async function requestText(fetchImpl, url, init, signal) {
	const response = await performFetch(fetchImpl, url, init, signal);
	let text;
	try {
		text = await response.text();
	} catch (cause) {
		throw transportError(cause, signal);
	}
	return {
		ok: response.ok,
		status: response.status,
		text
	};
}
function requestInit(method, accept, signal, body) {
	const init = {
		method,
		credentials: "same-origin",
		cache: "no-store",
		headers: body === void 0 ? { Accept: accept } : {
			Accept: accept,
			"Content-Type": "application/json"
		}
	};
	if (signal !== void 0) init.signal = signal;
	if (body !== void 0) init.body = body;
	return init;
}
/** Build the client. The default fetch is resolved at request time (same origin). */
function createHostRunClient(options = {}) {
	const basePath = (options.basePath ?? "/software-factory").replace(/\/+$/, "");
	const fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
	const route = (workspaceId, suffix) => `${basePath}/workspaces/${encodeURIComponent(workspaceId)}${suffix}`;
	const runRoute = (workspaceId, runId, suffix = "") => route(workspaceId, `/runs/${encodeURIComponent(runId)}${suffix}`);
	return {
		async listRuns(workspaceId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, route(workspaceId, "/runs"), requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null) throw invalidResponse(response.status, "the body was not JSON");
			const runs = body.runs;
			if (runs === void 0 || runs === null || !Array.isArray(runs)) throw invalidResponse(response.status, "the body did not carry a runs array");
			return runs;
		},
		async getRun(workspaceId, runId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, runRoute(workspaceId, runId), requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.run === void 0 || body.run === null) throw invalidResponse(response.status, "the body did not carry a run");
			return body.run;
		},
		async startRun(workspaceId, input, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, route(workspaceId, "/runs"), requestInit("POST", "application/json", signal, JSON.stringify(input)), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.run === void 0 || body.run === null) throw invalidResponse(response.status, "the body did not carry a run");
			return body.run;
		},
		async cancelRun(workspaceId, runId, input, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, runRoute(workspaceId, runId, "/cancel"), requestInit("POST", "application/json", signal, JSON.stringify(input)), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.run === void 0 || body.run === null) throw invalidResponse(response.status, "the body did not carry a run");
			return body.run;
		},
		async decidePlan(workspaceId, runId, input, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, runRoute(workspaceId, runId, "/plan-decision"), requestInit("POST", "application/json", signal, JSON.stringify(input)), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.run === void 0 || body.run === null) throw invalidResponse(response.status, "the body did not carry a run");
			return body.run;
		},
		async setPlanRoleModels(workspaceId, runId, input, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, runRoute(workspaceId, runId, "/plan-models"), requestInit("POST", "application/json", signal, JSON.stringify(input)), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.run === void 0 || body.run === null) throw invalidResponse(response.status, "the body did not carry a run");
			return body.run;
		},
		async agentSupport(workspaceId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, route(workspaceId, "/agent-support"), requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.agentSupport === void 0 || body.agentSupport === null) throw invalidResponse(response.status, "the body did not carry agent support");
			return body.agentSupport;
		},
		async githubAvailability(workspaceId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, route(workspaceId, "/github"), requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.github === void 0 || body.github === null) throw invalidResponse(response.status, "the body did not carry GitHub availability");
			return body.github;
		},
		async githubAuthStatus(requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/auth`, requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.auth === void 0 || body.auth === null) throw invalidResponse(response.status, "the body did not carry GitHub auth status");
			return body.auth;
		},
		async startGitHubDeviceFlow(requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/auth/device`, requestInit("POST", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.flow === void 0 || body.flow === null) throw invalidResponse(response.status, "the body did not carry a device flow");
			return body.flow;
		},
		async githubDeviceFlowStatus(flowId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/auth/device/${encodeURIComponent(flowId)}`, requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.flow === void 0 || body.flow === null) throw invalidResponse(response.status, "the body did not carry a device flow");
			return body.flow;
		},
		async cancelGitHubDeviceFlow(flowId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/auth/device/${encodeURIComponent(flowId)}/cancel`, requestInit("POST", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.flow === void 0 || body.flow === null) throw invalidResponse(response.status, "the body did not carry a device flow");
			return body.flow;
		},
		async signInGitHubPat(token, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/auth/pat`, requestInit("POST", "application/json", signal, JSON.stringify({ token })), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.auth === void 0 || body.auth === null) throw invalidResponse(response.status, "the body did not carry GitHub auth status");
			return body.auth;
		},
		async disconnectGitHub(requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/auth/disconnect`, requestInit("POST", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.auth === void 0 || body.auth === null) throw invalidResponse(response.status, "the body did not carry GitHub auth status");
			return body.auth;
		},
		async listGitHubRepositories(page, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/repos?page=${encodeURIComponent(String(page))}`, requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.repositories === void 0 || body.repositories === null || !Array.isArray(body.repositories) || !isNumberValue(body.page) || !isBooleanValue(body.hasMore)) throw invalidResponse(response.status, "the body did not carry a repository page");
			return {
				repositories: body.repositories,
				page: body.page,
				hasMore: body.hasMore
			};
		},
		async createGitHubRepository(input, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/repos`, requestInit("POST", "application/json", signal, JSON.stringify(input)), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.repository === void 0 || body.repository === null) throw invalidResponse(response.status, "the body did not carry a repository");
			return body.repository;
		},
		async githubConnection(workspaceId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, route(workspaceId, "/github/connection"), requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.connection === void 0 || body.connection === null) throw invalidResponse(response.status, "the body did not carry a repository connection");
			return body.connection;
		},
		async connectGitHub(workspaceId, input, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, route(workspaceId, "/github/connection"), requestInit("PUT", "application/json", signal, JSON.stringify(input)), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.connection === void 0 || body.connection === null) throw invalidResponse(response.status, "the body did not carry a repository connection");
			return body.connection;
		},
		async unlinkGitHub(workspaceId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, route(workspaceId, "/github/connection"), requestInit("DELETE", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.connection === void 0 || body.connection === null) throw invalidResponse(response.status, "the body did not carry a repository connection");
			return body.connection;
		},
		async startGitHubClone(input, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/clones`, requestInit("POST", "application/json", signal, JSON.stringify(input)), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.job === void 0 || body.job === null) throw invalidResponse(response.status, "the body did not carry a clone job");
			return body.job;
		},
		async githubCloneJob(jobId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, `${basePath}/github/clones/${encodeURIComponent(jobId)}`, requestInit("GET", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.job === void 0 || body.job === null) throw invalidResponse(response.status, "the body did not carry a clone job");
			return body.job;
		},
		async retryDelivery(workspaceId, runId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, runRoute(workspaceId, runId, "/delivery"), requestInit("POST", "application/json", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			const body = parseJsonBody(response.text);
			if (body === null || body.run === void 0 || body.run === null) throw invalidResponse(response.status, "the body did not carry a run");
			return body.run;
		},
		async readArtifact(workspaceId, runId, artifactId, requestOptions) {
			const signal = requestOptions?.signal;
			const response = await requestText(fetchImpl, runRoute(workspaceId, runId, `/artifacts/${encodeURIComponent(artifactId)}`), requestInit("GET", "text/markdown", signal), signal);
			if (!response.ok) throw parseErrorResponse(response.status, response.text);
			return response.text;
		}
	};
}
// src/factory/execution/records.ts
/**
* Active for conflict, polling, and cancellation purposes while queued,
* running, or waiting for a human plan decision.
*/
function isActiveRunState$1(state) {
	return state === "queued" || state === "running" || state === "awaiting_approval";
}
// src/factory/workflow/plan.ts
/** Default per-task attempt wall clock. */
const DEFAULT_TASK_MAX_ATTEMPT_MS = 9e5;
/**
* Paths task workers may never write. Test files are allowed only when the
* approved task scope explicitly includes them (enforced by writeScope).
*/
const PROTECTED_TASK_PATHS = Object.freeze([
	".factory/config.json",
	".factory/project.json",
	".github/workflows",
	".gitlab-ci.yml",
	".circleci"
]);
// src/factory/workflow/templates.ts
/** Maximum accepted UTF-8 size of any Plan artifact. */
const PLAN_ARTIFACT_MAX_BYTES = 65536;
/** Maximum accepted UTF-8 size of any v3 Markdown artifact. */
const V3_ARTIFACT_MAX_BYTES = 65536;
/** Evidence budget for the engine-captured implementation diff. Oversized diffs are bounded with a notice. */
const IMPLEMENT_DIFF_MAX_BYTES = 262144;
/** Registered DSH preset used by the implementer role. */
const IMPLEMENTER_PRESET_ID = "software-factory-implementer";
/** Registered DSH preset used by the read-only reviewer role. */
const REVIEWER_PRESET_ID = "software-factory-reviewer";
const PLANNER_ROLE = {
	id: "planner",
	preset: "software-factory-planner",
	instructions: "You are the Software Factory planner. Produce reviewable planning documents from the work item prompt and the accepted inputs. Follow the requested output schema exactly. You have no file or command tools. Never claim that a tool ran or a file was written. If the task cannot be completed from the information given, return producerStatus \"needs_input\" or \"blocked\" with a concrete reason instead of inventing artifacts."
};
const IMPLEMENTER_ROLE = {
	id: "implementer",
	preset: IMPLEMENTER_PRESET_ID,
	instructions: "You are the Software Factory implementer. You are the only role that may change code. Your working directory is an isolated git worktree on the run branch, never the main working tree. Implement the work item prompt in that worktree and write or update the tests the project verification commands require. Use the accepted planning artifacts (brief, requirements, design) and any committed plan files in the worktree as the specification. Do not commit, amend, merge, rebase, push, or switch branches: the engine commits the worktree and captures the diff itself. When the implementation and its tests are complete, return the structured result with producerStatus \"completed\" and the implementation.md output summarizing what changed and how it was verified. If the work cannot be completed, return \"needs_input\", \"blocked\", or \"failed\" with a concrete reason instead of claiming success."
};
const REVIEWER_ROLE = {
	id: "reviewer",
	preset: REVIEWER_PRESET_ID,
	instructions: "You are the independent Software Factory reviewer. You have read-only file and search access to the run worktree and cannot write, edit, run commands, change git state, or delegate. Review the implementation commit against the work item prompt, the accepted planning artifacts, and any committed plan files in the worktree. Read the implementation notes, the captured diff, and the engine-produced test report from the accepted input artifacts. Return the structured result with producerStatus \"completed\", the review.md output, and decision \"pass\" when the change satisfies the specification, or \"needs_revision\" with concrete, bounded findings when it does not. Never claim that a tool ran when it did not; never invent a diff or test result that is not in the accepted inputs."
};
function artifactGate(stageId, artifact, checks) {
	return {
		id: `${stageId}.output`,
		type: "artifact",
		required: true,
		artifact,
		checks
	};
}
const BRIEF_GATE = artifactGate("brief", "brief.md", {
	nonEmpty: true,
	maxBytes: PLAN_ARTIFACT_MAX_BYTES,
	minChars: 300,
	requiredSections: [
		{
			heading: "Problem",
			minChars: 80
		},
		{
			heading: "Goals",
			minChars: 80
		},
		{
			heading: "Constraints",
			minChars: 40
		},
		{
			heading: "Success Criteria",
			minChars: 40
		}
	]
});
const REQUIREMENT_GATE = artifactGate("requirement", "requirements.md", {
	nonEmpty: true,
	maxBytes: PLAN_ARTIFACT_MAX_BYTES,
	minChars: 400,
	requiredSections: [
		{
			heading: "Functional Requirements",
			minChars: 100
		},
		{
			heading: "Non-functional Requirements",
			minChars: 60
		},
		{
			heading: "Acceptance Criteria",
			minChars: 80
		},
		{
			heading: "Open Questions",
			minChars: 20
		}
	]
});
const DESIGN_GATE = artifactGate("design", "design.md", {
	nonEmpty: true,
	maxBytes: PLAN_ARTIFACT_MAX_BYTES,
	minChars: 600,
	requiredSections: [
		{
			heading: "Context",
			minChars: 60
		},
		{
			heading: "Proposed Design",
			minChars: 160
		},
		{
			heading: "Components and Interfaces",
			minChars: 120
		},
		{
			heading: "Data and State",
			minChars: 60
		},
		{
			heading: "Risks",
			minChars: 60
		},
		{
			heading: "Validation Plan",
			minChars: 80
		}
	]
});
const STAGE_BRIEF$1 = {
	id: "brief",
	name: "Brief",
	description: "Frame the ask: the problem, goals, constraints, and a testable definition of done.",
	kind: "agent",
	pattern: "single",
	role: "planner",
	inputs: [],
	outputs: [{
		name: "brief.md",
		format: "markdown",
		required: true
	}],
	gates: [BRIEF_GATE],
	onPass: "requirement",
	retry: {
		maxAttempts: 3,
		backoffMs: [2e3, 8e3]
	},
	limits: {
		maxAttemptMs: 6e5,
		maxStageMs: 18e5
	},
	isolation: { mode: "readOnly" }
};
const STAGE_REQUIREMENT$1 = {
	id: "requirement",
	name: "Requirement",
	description: "Turn the brief into explicit requirements, acceptance criteria, and open questions.",
	kind: "agent",
	pattern: "single",
	role: "planner",
	inputs: ["brief.md"],
	outputs: [{
		name: "requirements.md",
		format: "markdown",
		required: true
	}],
	gates: [REQUIREMENT_GATE],
	onPass: "design",
	retry: {
		maxAttempts: 3,
		backoffMs: [2e3, 8e3]
	},
	limits: {
		maxAttemptMs: 6e5,
		maxStageMs: 18e5
	},
	isolation: { mode: "readOnly" }
};
const STAGE_DESIGN$1 = {
	id: "design",
	name: "Design",
	description: "Shape the solution: context, components and interfaces, data and state, risks, and validation.",
	kind: "agent",
	pattern: "single",
	role: "planner",
	inputs: ["brief.md", "requirements.md"],
	outputs: [{
		name: "design.md",
		format: "markdown",
		required: true
	}],
	gates: [DESIGN_GATE],
	onPass: null,
	retry: {
		maxAttempts: 3,
		backoffMs: [2e3, 8e3]
	},
	limits: {
		maxAttemptMs: 6e5,
		maxStageMs: 18e5
	},
	isolation: { mode: "readOnly" }
};
const BRIEF_OUTPUT = {
	name: "brief.md",
	format: "markdown",
	required: true
};
const REQUIREMENT_OUTPUT = {
	name: "requirements.md",
	format: "markdown",
	required: true
};
const DESIGN_OUTPUT = {
	name: "design.md",
	format: "markdown",
	required: true
};
/** One v3 planning stage: the planner produces an accepted Markdown artifact. */
function planningStage(id, name, description, inputs, output, gate, onPass) {
	return {
		id,
		name,
		description,
		kind: "agent",
		pattern: "single",
		role: "planner",
		inputs,
		outputs: [output],
		captures: [],
		gates: [gate],
		onPass,
		retry: {
			maxAttempts: 3,
			backoffMs: [2e3, 8e3]
		},
		limits: {
			maxAttemptMs: 6e5,
			maxStageMs: 18e5
		},
		isolation: { mode: "readOnly" },
		producer: "agent",
		review: null,
		repair: null
	};
}
function stageBrief(onPass) {
	return planningStage("brief", "Brief", "Frame the ask: the problem, goals, constraints, and a testable definition of done.", [], BRIEF_OUTPUT, BRIEF_GATE, onPass);
}
function stageRequirement(onPass) {
	return planningStage("requirement", "Requirement", "Turn the brief into explicit requirements, acceptance criteria, and open questions.", ["brief.md"], REQUIREMENT_OUTPUT, REQUIREMENT_GATE, onPass);
}
function stageDesign(onPass) {
	return planningStage("design", "Design", "Shape the solution: context, components and interfaces, data and state, risks, and validation.", ["brief.md", "requirements.md"], DESIGN_OUTPUT, DESIGN_GATE, onPass);
}
const IMPLEMENT_OUTPUT = {
	name: "implementation.md",
	format: "markdown",
	required: true
};
const TEST_OUTPUT = {
	name: "test-report.md",
	format: "markdown",
	required: true
};
const REVIEW_OUTPUT = {
	name: "review.md",
	format: "markdown",
	required: true
};
const DELIVER_OUTPUT = {
	name: "delivery.md",
	format: "markdown",
	required: true
};
const IMPLEMENT_DIFF_CAPTURE = {
	name: "implement.diff",
	kind: "git-diff",
	format: "text",
	maxBytes: IMPLEMENT_DIFF_MAX_BYTES
};
const IMPLEMENT_GATE = artifactGate("implement", "implementation.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
const TEST_GATE = artifactGate("test", "test-report.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
const REVIEW_GATE = artifactGate("review", "review.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
const DELIVER_GATE = artifactGate("deliver", "delivery.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
const IMPLEMENT_REPAIR_LIMIT = {
	targetStageId: "implement",
	maxRounds: 2
};
function stageImplement(inputs) {
	return {
		id: "implement",
		name: "Implement",
		description: "Implement the work item in the isolated run worktree and write the tests the verification commands need.",
		kind: "agent",
		pattern: "single",
		role: "implementer",
		inputs,
		outputs: [IMPLEMENT_OUTPUT],
		captures: [IMPLEMENT_DIFF_CAPTURE],
		gates: [IMPLEMENT_GATE],
		onPass: "test",
		retry: {
			maxAttempts: 3,
			backoffMs: [2e3, 8e3]
		},
		limits: {
			maxAttemptMs: 9e5,
			maxStageMs: 27e5
		},
		isolation: { mode: "workspace" },
		producer: "agent",
		review: null,
		repair: null
	};
}
function stageTest(onPass) {
	return {
		id: "test",
		name: "Test",
		description: "Run the snapshotted project verification commands in the run worktree and record their evidence.",
		kind: "checks",
		pattern: "single",
		role: null,
		inputs: ["implement.diff"],
		outputs: [TEST_OUTPUT],
		captures: [],
		gates: [TEST_GATE],
		onPass,
		retry: {
			maxAttempts: 2,
			backoffMs: [2e3]
		},
		limits: {
			maxAttemptMs: 12e5,
			maxStageMs: 24e5
		},
		isolation: { mode: "readOnly" },
		producer: "engine",
		review: null,
		repair: IMPLEMENT_REPAIR_LIMIT
	};
}
function stageReview() {
	return {
		id: "review",
		name: "Review",
		description: "Independently review the implementation diff, implementation notes, and test report against the specification.",
		kind: "agent",
		pattern: "single",
		role: "reviewer",
		inputs: [
			"brief.md",
			"requirements.md",
			"design.md",
			"implementation.md",
			"implement.diff",
			"test-report.md"
		],
		outputs: [REVIEW_OUTPUT],
		captures: [],
		gates: [REVIEW_GATE],
		onPass: "deliver",
		retry: {
			maxAttempts: 2,
			backoffMs: [2e3]
		},
		limits: {
			maxAttemptMs: 6e5,
			maxStageMs: 12e5
		},
		isolation: { mode: "readOnly" },
		producer: "agent",
		review: { decisions: ["pass", "needs_revision"] },
		repair: IMPLEMENT_REPAIR_LIMIT
	};
}
function deliverStage(templateId) {
	return {
		id: "deliver",
		name: "Deliver",
		description: "Summarize the retained branch, commits, verification evidence, and accepted artifacts for hand-off.",
		kind: "report",
		pattern: "single",
		role: null,
		inputs: templateId === "full" ? [
			"implementation.md",
			"implement.diff",
			"test-report.md",
			"review.md"
		] : [
			"implementation.md",
			"implement.diff",
			"test-report.md"
		],
		outputs: [DELIVER_OUTPUT],
		captures: [],
		gates: [DELIVER_GATE],
		onPass: null,
		retry: {
			maxAttempts: 2,
			backoffMs: [2e3]
		},
		limits: {
			maxAttemptMs: 12e4,
			maxStageMs: 24e4
		},
		isolation: { mode: "readOnly" },
		producer: "engine",
		review: null,
		repair: null
	};
}
/** Deep-freeze every level of a v2 or v3 template so callers cannot mutate it. */
function freezeStage(stage) {
	Object.freeze(stage.retry.backoffMs);
	Object.freeze(stage.retry);
	Object.freeze(stage.limits);
	Object.freeze(stage.isolation);
	Object.freeze(stage.inputs);
	for (const output of stage.outputs) Object.freeze(output);
	Object.freeze(stage.outputs);
	for (const gate of stage.gates) {
		if (gate.type === "artifact") {
			for (const section of gate.checks.requiredSections) Object.freeze(section);
			Object.freeze(gate.checks.requiredSections);
			Object.freeze(gate.checks);
		} else Object.freeze(gate.argv);
		Object.freeze(gate);
	}
	Object.freeze(stage.gates);
	if ("captures" in stage) {
		for (const capture of stage.captures) Object.freeze(capture);
		Object.freeze(stage.captures);
	}
	if ("review" in stage && stage.review !== null && stage.review !== void 0) {
		Object.freeze(stage.review.decisions);
		Object.freeze(stage.review);
	}
	if ("repair" in stage && stage.repair !== null && stage.repair !== void 0) Object.freeze(stage.repair);
	if ("graph" in stage && stage.graph !== null && stage.graph !== void 0) {
		Object.freeze(stage.graph.protectedPaths);
		Object.freeze(stage.graph);
	}
	if ("plan" in stage && stage.plan !== null && stage.plan !== void 0) Object.freeze(stage.plan);
	Object.freeze(stage);
}
function freezeTemplate(template) {
	for (const role of template.roles) Object.freeze(role);
	for (const stage of template.stages) freezeStage(stage);
	Object.freeze(template.roles);
	Object.freeze(template.completion);
	Object.freeze(template.stages);
	return Object.freeze(template);
}
freezeTemplate({
	id: "plan",
	version: 2,
	name: "Plan",
	description: "Turn a work item prompt into reviewable planning documents: a brief, requirements, and a design.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "design",
		artifact: "design.md"
	},
	roles: [PLANNER_ROLE],
	stages: [
		STAGE_BRIEF$1,
		STAGE_REQUIREMENT$1,
		STAGE_DESIGN$1
	]
});
/** Light v3: Brief → Implement → Test → Deliver, all against an isolated worktree. */
const LIGHT_TEMPLATE = freezeTemplate({
	id: "light",
	version: 3,
	name: "Light",
	description: "Frame the change in a brief, implement it in an isolated git worktree, run the project verification commands, and deliver the retained branch.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "deliver",
		artifact: "delivery.md"
	},
	roles: [PLANNER_ROLE, IMPLEMENTER_ROLE],
	stages: [
		stageBrief("implement"),
		stageImplement(["brief.md"]),
		stageTest("deliver"),
		deliverStage("light")
	]
});
const PLAN_STAGE_GATE = artifactGate("plan", "plan.md", {
	nonEmpty: true,
	maxBytes: V3_ARTIFACT_MAX_BYTES,
	minChars: 1,
	requiredSections: []
});
/** Task-graph Implement contract shared by Light v4 and Full v4. */
const TASK_GRAPH_CONTRACT = {
	maxConcurrency: 2,
	maxAttempts: 3,
	maxAttemptMs: DEFAULT_TASK_MAX_ATTEMPT_MS,
	protectedPaths: [...PROTECTED_TASK_PATHS]
};
/** v4 Plan stage: the planner returns plan.md plus the structured task graph. */
function stagePlan(inputs, onPass) {
	return {
		id: "plan",
		name: "Plan",
		description: "Decompose the accepted planning artifacts into an approvable task graph: task nodes, dependencies, write scopes, acceptance, checks, and Implement task role profiles.",
		kind: "agent",
		pattern: "single",
		role: "planner",
		inputs,
		outputs: [{
			name: "plan.md",
			format: "markdown",
			required: true
		}],
		captures: [],
		gates: [PLAN_STAGE_GATE],
		onPass,
		retry: {
			maxAttempts: 3,
			backoffMs: [2e3, 8e3]
		},
		limits: {
			maxAttemptMs: 6e5,
			maxStageMs: 18e5
		},
		isolation: { mode: "readOnly" },
		producer: "agent",
		review: null,
		repair: null,
		plan: { producesGraph: true },
		graph: null
	};
}
/**
* v4 Implement stage: an agent stage whose graph contract makes the engine
* schedule one fresh subagent per task attempt instead of a single child.
*/
function stageGraphImplement(inputs) {
	return {
		...stageImplement(inputs),
		description: "Execute the approved task graph: one fresh subagent per ready task attempt in its own worktree, then merge and retest on the run branch.",
		graph: TASK_GRAPH_CONTRACT,
		plan: null
	};
}
function stageTestV4(onPass) {
	return {
		...stageTest(onPass),
		plan: null,
		graph: null
	};
}
function stageBriefV4(onPass) {
	return {
		...stageBrief(onPass),
		plan: null,
		graph: null
	};
}
function stageRequirementV4(onPass) {
	return {
		...stageRequirement(onPass),
		plan: null,
		graph: null
	};
}
function stageDesignV4(onPass) {
	return {
		...stageDesign(onPass),
		plan: null,
		graph: null
	};
}
function stageReviewV4() {
	return {
		...stageReview(),
		plan: null,
		graph: null
	};
}
function stageDeliverV4(templateId) {
	return {
		...deliverStage(templateId),
		plan: null,
		graph: null
	};
}
/** Full v3: Brief → Requirement → Design → Implement → Test → Review → Deliver. */
const FULL_TEMPLATE = freezeTemplate({
	id: "full",
	version: 3,
	name: "Full",
	description: "Frame the change in a brief, requirements, and design, implement it in an isolated git worktree, run verification, independently review the diff, and deliver the retained branch.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "deliver",
		artifact: "delivery.md"
	},
	roles: [
		PLANNER_ROLE,
		IMPLEMENTER_ROLE,
		REVIEWER_ROLE
	],
	stages: [
		stageBrief("requirement"),
		stageRequirement("design"),
		stageDesign("implement"),
		stageImplement([
			"brief.md",
			"requirements.md",
			"design.md"
		]),
		stageTest("review"),
		stageReview(),
		deliverStage("full")
	]
});
/**
* Light v4: Brief → Plan → Implement (task graph) → Test → Deliver.
* The Implement stage executes an approved task graph; it has no reviewer.
*/
const LIGHT_TEMPLATE_V4 = freezeTemplate({
	id: "light",
	version: 4,
	name: "Light",
	description: "Frame the change in a brief, decompose it into an approved task graph, implement it in isolated task worktrees, run the project verification commands, and deliver the retained branch.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "deliver",
		artifact: "delivery.md"
	},
	roles: [PLANNER_ROLE, IMPLEMENTER_ROLE],
	stages: [
		stageBriefV4("plan"),
		stagePlan(["brief.md"], "implement"),
		stageGraphImplement(["brief.md", "plan.md"]),
		stageTestV4("deliver"),
		stageDeliverV4("light")
	]
});
/**
* Full v4: Brief → Requirement → Design → Plan → Implement (task graph) →
* Test → Review → Deliver. The Review stage keeps its own `reviewer` role;
* the Implement task graph never inherits it implicitly.
*/
const FULL_TEMPLATE_V4 = freezeTemplate({
	id: "full",
	version: 4,
	name: "Full",
	description: "Frame the change in a brief, requirements, and design, decompose it into an approved task graph, implement it in isolated task worktrees, run verification, independently review the diff, and deliver the retained branch.",
	executable: true,
	entryStageId: "brief",
	completion: {
		stageId: "deliver",
		artifact: "delivery.md"
	},
	roles: [
		PLANNER_ROLE,
		IMPLEMENTER_ROLE,
		REVIEWER_ROLE
	],
	stages: [
		stageBriefV4("requirement"),
		stageRequirementV4("design"),
		stageDesignV4("plan"),
		stagePlan([
			"brief.md",
			"requirements.md",
			"design.md"
		], "implement"),
		stageGraphImplement([
			"brief.md",
			"requirements.md",
			"design.md",
			"plan.md"
		]),
		stageTestV4("review"),
		stageReviewV4(),
		stageDeliverV4("full")
	]
});
// src/factory/workflow/catalog.ts
/**
* The startable workflow catalog. Light and Full are the only templates a new
* run may start with; Light is listed first because it is the default choice.
*/
const WORKFLOW_CATALOG = Object.freeze([LIGHT_TEMPLATE_V4, FULL_TEMPLATE_V4]);
/**
* The Plan template's runs stay recoverable, so its entry is preserved for
* display and name resolution only. It is never offered for a new run.
*/
const LEGACY_PLAN_ENTRY = Object.freeze({
	id: "plan",
	version: 2,
	name: "Plan",
	description: "Legacy planning template; preserved for recovering existing Plan v2 runs.",
	executable: false,
	reasonCode: "legacy-runs-only",
	reason: "The Plan template is no longer startable. Planning happens in a DSH session; existing Plan runs remain recoverable."
});
/** Light v3 stays executable for existing runs, but is not startable. */
const LEGACY_LIGHT_ENTRY = Object.freeze({
	id: "light",
	version: 3,
	name: "Light",
	description: "Legacy Light v3 template; preserved for recovering existing Light v3 runs.",
	executable: false,
	reasonCode: "legacy-runs-only",
	reason: "Light v3 is no longer startable; existing Light v3 runs remain recoverable."
});
/** Full v3 stays executable for existing runs, but is not startable. */
const LEGACY_FULL_ENTRY = Object.freeze({
	id: "full",
	version: 3,
	name: "Full",
	description: "Legacy Full v3 template; preserved for recovering existing Full v3 runs.",
	executable: false,
	reasonCode: "legacy-runs-only",
	reason: "Full v3 is no longer startable; existing Full v3 runs remain recoverable."
});
/** Catalog rows (startable first, then legacy) for display-only lookups. */
const WORKFLOW_DISPLAY_CATALOG = Object.freeze([
	...WORKFLOW_CATALOG,
	LEGACY_PLAN_ENTRY,
	LEGACY_LIGHT_ENTRY,
	LEGACY_FULL_ENTRY
]);
/** Display name for any template id, including legacy Plan runs. */
function workflowTemplateName(templateId) {
	return WORKFLOW_DISPLAY_CATALOG.find((candidate) => candidate.id === templateId)?.name ?? templateId;
}
/**
* Decide whether a start request is supported. The UI and the host call the
* same function; the host never trusts the UI's verdict.
*
* Precedence: template, then approval mode, then session mode. Only the
* startable Light/Full v4 templates are accepted with `auto` or `human`; the
* preserved v2/v3 templates are refused with `unsupported-template`.
*/
function checkStartSupport(input) {
	const entry = WORKFLOW_DISPLAY_CATALOG.find((candidate) => candidate.id === input.templateId);
	if (entry === void 0) return {
		ok: false,
		code: "unsupported-template",
		message: `Unknown workflow template "${input.templateId}".`
	};
	if (!entry.executable) return {
		ok: false,
		code: "unsupported-template",
		message: entry.reason
	};
	if (input.approvalMode !== "auto" && input.approvalMode !== "human") return {
		ok: false,
		code: "unsupported-approval",
		message: `Approval mode "${input.approvalMode}" is not supported; use "auto" or "human".`
	};
	if (input.sessionMode !== "new") return {
		ok: false,
		code: "unsupported-session",
		message: `Session mode "${input.sessionMode}" is not supported; only a new session ("new") is supported.`
	};
	return { ok: true };
}
// src/factory/work-item/model.ts
var WorkItemValidationError = class extends RangeError {
	field;
	constructor(field, message) {
		super(message);
		this.name = "WorkItemValidationError";
		this.field = field;
	}
};
function workItemDraftErrors(draft) {
	return {
		title: draft.title.trim().length === 0,
		description: draft.description.trim().length === 0
	};
}
/** Trim and validate the two user-entered Work Item fields. */
function workItemInputFromDraft(draft) {
	const title = draft.title.trim();
	const description = draft.description.trim();
	if (title.length === 0) throw new WorkItemValidationError("title", "A work item needs a title");
	if (description.length === 0) throw new WorkItemValidationError("description", "A work item needs a description");
	return {
		title,
		description
	};
}
function workItemIdForNumber(number) {
	return `work-item-${number}`;
}
/** Build a new Work Item with a workspace-local number from a validated draft. */
function createWorkItem(number, createdAt, draft) {
	if (!Number.isInteger(number) || number < 1) throw new RangeError("A work item number must be a positive integer");
	if (!Number.isFinite(createdAt)) throw new RangeError("A work item needs a finite createdAt");
	const input = workItemInputFromDraft(draft);
	return {
		id: workItemIdForNumber(number),
		number,
		title: input.title,
		description: input.description,
		createdAt
	};
}
/** Normalize a stored Work Item, returning null when its fields are unusable. */
function normalizeStoredWorkItem(workItem) {
	try {
		const id = workItem.id.trim();
		const number = workItem.number;
		const createdAt = workItem.createdAt;
		const title = workItem.title.trim();
		const description = workItem.description.trim();
		if (id.length === 0 || title.length === 0 || description.length === 0) return null;
		const canonical = /^work-item-(\d+)$/.exec(id);
		if (canonical !== null && Number(canonical[1]) !== number) return null;
		if (!Number.isInteger(number) || number < 1) return null;
		if (!Number.isFinite(createdAt)) return null;
		const base = {
			id,
			number,
			title,
			description,
			createdAt
		};
		const rawIssue = workItem.githubIssue;
		const githubIssue = rawIssue === void 0 || rawIssue === null ? "" : String(rawIssue).trim();
		return githubIssue.length === 0 ? base : {
			...base,
			githubIssue
		};
	} catch {
		return null;
	}
}
// src/factory/work-item/store.ts
function nextWorkItemNumber(workItems) {
	let highest = 0;
	for (const workItem of workItems) if (workItem.number > highest) highest = workItem.number;
	return highest + 1;
}
function createWorkItemStore(repository, options = {}) {
	const now = options.now ?? Date.now;
	let loaded = [];
	try {
		loaded = repository.load();
	} catch {
		loaded = [];
	}
	const initial = [];
	const seenIds = /* @__PURE__ */ new Set();
	for (const entry of loaded) {
		const workItem = normalizeStoredWorkItem(entry);
		if (workItem === null || seenIds.has(workItem.id)) continue;
		seenIds.add(workItem.id);
		initial.push(workItem);
	}
	initial.sort((left, right) => right.number - left.number);
	let current = initial;
	let snapshot = { workItems: current };
	const listeners = /* @__PURE__ */ new Set();
	const publish = (next) => {
		current = next;
		snapshot = { workItems: current };
		try {
			repository.save(current);
		} catch {}
		for (const listener of Array.from(listeners)) listener();
	};
	return {
		getSnapshot: () => snapshot,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		add: (draft) => {
			const workItem = createWorkItem(nextWorkItemNumber(current), now(), draft);
			publish([workItem, ...current]);
			return workItem;
		}
	};
}
// src/ui/shared/icons.ts
const iconStyle = { display: "block" };
/** The plugin mark: a small factory over a baseline. */
function BrandIcon(props) {
	const size = props.size ?? 20;
	const active = props.active === true;
	return (0, react.createElement)("svg", {
		xmlns: "http://www.w3.org/2000/svg",
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: active ? 1.9 : 1.5,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": true,
		focusable: "false",
		style: iconStyle
	}, (0, react.createElement)("path", { d: "M2.5 20h19" }), (0, react.createElement)("path", { d: "M4 20V10l4.5 2.5V10L13 12.5V7h5v13" }), (0, react.createElement)("path", { d: "M15.5 7V4.5h2.5V7" }), (0, react.createElement)("circle", {
		cx: 7.5,
		cy: 16,
		r: .9,
		fill: "currentColor",
		stroke: "none"
	}), (0, react.createElement)("circle", {
		cx: 11,
		cy: 16,
		r: .9,
		fill: "currentColor",
		stroke: "none"
	}), (0, react.createElement)("circle", {
		cx: 14.5,
		cy: 16,
		r: .9,
		fill: "currentColor",
		stroke: "none"
	}));
}
function sizeOf(props) {
	return props.size ?? 16;
}
function FolderIcon(props) {
	const size = sizeOf(props);
	return (0, react.createElement)("svg", {
		xmlns: "http://www.w3.org/2000/svg",
		width: size,
		height: size,
		viewBox: "0 0 20 20",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.5,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": true,
		focusable: "false",
		style: iconStyle
	}, (0, react.createElement)("path", { d: "M2.75 6.25A1.75 1.75 0 0 1 4.5 4.5h3.6l1.6 1.75h5.8a1.75 1.75 0 0 1 1.75 1.75v5.5a1.75 1.75 0 0 1-1.75 1.75h-11A1.75 1.75 0 0 1 2.75 13.5Z" }));
}
function ChevronIcon(props) {
	const size = sizeOf(props);
	return (0, react.createElement)("svg", {
		xmlns: "http://www.w3.org/2000/svg",
		width: size,
		height: size,
		viewBox: "0 0 12 12",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.5,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": true,
		focusable: "false",
		style: iconStyle
	}, (0, react.createElement)("path", { d: "M3 4.5 6 7.5 9 4.5" }));
}
function WorkItemsIcon(props) {
	const size = sizeOf(props);
	return (0, react.createElement)("svg", {
		xmlns: "http://www.w3.org/2000/svg",
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.6,
		strokeLinecap: "round",
		"aria-hidden": true,
		focusable: "false",
		style: iconStyle
	}, (0, react.createElement)("path", { d: "M9 6h11M9 12h11M9 18h11" }), (0, react.createElement)("circle", {
		cx: 4,
		cy: 6,
		r: 1,
		fill: "currentColor",
		stroke: "none"
	}), (0, react.createElement)("circle", {
		cx: 4,
		cy: 12,
		r: 1,
		fill: "currentColor",
		stroke: "none"
	}), (0, react.createElement)("circle", {
		cx: 4,
		cy: 18,
		r: 1,
		fill: "currentColor",
		stroke: "none"
	}));
}
function RunsIcon(props) {
	const size = sizeOf(props);
	return (0, react.createElement)("svg", {
		xmlns: "http://www.w3.org/2000/svg",
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.6,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": true,
		focusable: "false",
		style: iconStyle
	}, (0, react.createElement)("circle", {
		cx: 12,
		cy: 12,
		r: 9
	}), (0, react.createElement)("path", { d: "m10 8.5 5 3.5-5 3.5z" }));
}
function CheckIcon(props) {
	const size = sizeOf(props);
	return (0, react.createElement)("svg", {
		xmlns: "http://www.w3.org/2000/svg",
		width: size,
		height: size,
		viewBox: "0 0 12 12",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.5,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": true,
		focusable: "false",
		style: iconStyle
	}, (0, react.createElement)("path", { d: "m2.4 6.2 2.3 2.2 4.9-4.8" }));
}
function CloseIcon(props) {
	const size = sizeOf(props);
	return (0, react.createElement)("svg", {
		xmlns: "http://www.w3.org/2000/svg",
		width: size,
		height: size,
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.5,
		strokeLinecap: "round",
		"aria-hidden": true,
		focusable: "false",
		style: iconStyle
	}, (0, react.createElement)("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }));
}
// src/ui/work-item/promptTemplates.ts
const FREE_FORM_TEMPLATE = Object.freeze({
	id: "freeform",
	labelKey: "workItem.template.freeform",
	descriptionKey: "workItem.template.freeformHint",
	scaffoldKey: null
});
const BASIC_TEMPLATE = Object.freeze({
	id: "basic",
	labelKey: "workItem.template.basic",
	descriptionKey: "workItem.template.basicHint",
	scaffoldKey: "workItem.template.basicScaffold"
});
const PROMPT_TEMPLATES = Object.freeze([FREE_FORM_TEMPLATE, BASIC_TEMPLATE]);
function promptTemplateById(id) {
	return id === "basic" ? BASIC_TEMPLATE : FREE_FORM_TEMPLATE;
}
/** Build the editable scaffold for a template in the current UI locale. */
function promptScaffold(id, t) {
	const { scaffoldKey } = promptTemplateById(id);
	return scaffoldKey === null ? null : t(scaffoldKey);
}
// src/ui/work-item/NewWorkItemModal.ts
/**
* Modal form for a new work item. Only title and description are collected;
* the prompt template is an authoring aid that writes text into Description
* and is never stored. Run setup is chosen later, in the New run dialog.
*/
function NewWorkItemModal(props) {
	const [title, setTitle] = (0, react.useState)("");
	const [description, setDescription] = (0, react.useState)("");
	const [templateId, setTemplateId] = (0, react.useState)("freeform");
	const [pendingTemplate, setPendingTemplate] = (0, react.useState)(null);
	const [failed, setFailed] = (0, react.useState)(false);
	const titleRef = (0, react.useRef)(null);
	const descriptionRef = (0, react.useRef)(null);
	const errors = workItemDraftErrors({
		title,
		description
	});
	const canCreate = !errors.title && !errors.description;
	const template = promptTemplateById(templateId);
	(0, react.useEffect)(() => {
		titleRef.current?.focus();
	}, []);
	(0, react.useEffect)(() => {
		const onKeyDown = (event) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			props.onClose();
		};
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
		};
	});
	const chooseTemplate = (nextId) => {
		setFailed(false);
		if (nextId === "freeform") {
			setTemplateId("freeform");
			setPendingTemplate(null);
			return;
		}
		const scaffold = promptScaffold(nextId, props.t);
		if (scaffold === null) {
			setTemplateId(nextId);
			setPendingTemplate(null);
			return;
		}
		if (description.length === 0) {
			setDescription(scaffold);
			setTemplateId(nextId);
			setPendingTemplate(null);
			descriptionRef.current?.focus();
			return;
		}
		if (description === scaffold) {
			setTemplateId(nextId);
			setPendingTemplate(null);
			return;
		}
		setPendingTemplate(nextId);
	};
	const replaceDescription = () => {
		if (pendingTemplate === null) return;
		const scaffold = promptScaffold(pendingTemplate, props.t);
		if (scaffold !== null) setDescription(scaffold);
		setTemplateId(pendingTemplate);
		setPendingTemplate(null);
		setFailed(false);
		descriptionRef.current?.focus();
	};
	const keepDescription = () => {
		setPendingTemplate(null);
	};
	const submit = (event) => {
		event.preventDefault();
		if (!canCreate) return;
		if (!props.onCreate({
			title,
			description
		})) setFailed(true);
	};
	return (0, react.createElement)("div", {
		className: "sf-modal-backdrop",
		onClick: (event) => {
			if (event.target === event.currentTarget) props.onClose();
		}
	}, (0, react.createElement)("div", {
		className: "sf-panel sf-modal sf-modal-sm",
		id: "sf-new-work-item",
		role: "dialog",
		"aria-modal": true,
		"aria-labelledby": "sf-new-work-item-heading"
	}, (0, react.createElement)("header", { className: "sf-modal-head" }, (0, react.createElement)("div", null, (0, react.createElement)("h2", {
		className: "sf-modal-title",
		id: "sf-new-work-item-heading"
	}, props.t("workItem.new")), (0, react.createElement)("p", { className: "sf-modal-sub" }, props.t("workItem.newHint"))), (0, react.createElement)("button", {
		type: "button",
		className: "sf-modal-close",
		"aria-label": props.t("action.close"),
		onClick: props.onClose
	}, (0, react.createElement)(CloseIcon, { size: 14 }))), (0, react.createElement)("form", {
		className: "sf-form-stack",
		onSubmit: submit,
		noValidate: true
	}, (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: "sf-new-work-item-title"
	}, props.t("workItem.titleLabel")), (0, react.createElement)("input", {
		id: "sf-new-work-item-title",
		ref: titleRef,
		className: "sf-input",
		type: "text",
		value: title,
		required: true,
		autoComplete: "off",
		placeholder: props.t("workItem.titlePlaceholder"),
		onChange: (event) => {
			setTitle(event.target.value);
			setFailed(false);
		}
	})), (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: "sf-new-work-item-template"
	}, props.t("workItem.template.label")), (0, react.createElement)("select", {
		id: "sf-new-work-item-template",
		className: "sf-input",
		value: templateId,
		onChange: (event) => {
			chooseTemplate(event.target.value === "basic" ? "basic" : "freeform");
		}
	}, PROMPT_TEMPLATES.map((option) => (0, react.createElement)("option", {
		key: option.id,
		value: option.id
	}, props.t(option.labelKey)))), (0, react.createElement)("p", { className: "sf-field-help" }, props.t(template.descriptionKey))), (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: "sf-new-work-item-description"
	}, props.t("workItem.descriptionLabel")), (0, react.createElement)("textarea", {
		id: "sf-new-work-item-description",
		ref: descriptionRef,
		className: "sf-input sf-textarea",
		rows: 4,
		value: description,
		required: true,
		placeholder: props.t("workItem.descriptionPlaceholder"),
		onChange: (event) => {
			setDescription(event.target.value);
			setFailed(false);
		}
	}), pendingTemplate === null ? null : (0, react.createElement)("div", {
		className: "sf-template-confirm",
		role: "status"
	}, (0, react.createElement)("p", { className: "sf-template-confirm-text" }, props.t("workItem.template.replaceConfirm")), (0, react.createElement)("div", { className: "sf-template-confirm-actions" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: keepDescription
	}, props.t("workItem.template.keep")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary",
		onClick: replaceDescription
	}, props.t("workItem.template.replace"))))), (0, react.createElement)("p", { className: "sf-field-help" }, props.t("workItem.requiredHint")), (0, react.createElement)("p", { className: "sf-field-help" }, props.t("workItem.template.hint")), failed ? (0, react.createElement)("p", { className: "sf-error" }, props.t("workItem.createError")) : null, (0, react.createElement)("footer", { className: "sf-panel-foot sf-modal-foot" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: props.onClose
	}, props.t("action.cancel")), (0, react.createElement)("button", {
		type: "submit",
		className: "sf-btn sf-btn-primary",
		disabled: !canCreate
	}, props.t("workItem.create"))))));
}
// src/ui/work-item/useWorkItems.ts
const EMPTY_SNAPSHOT = { workItems: [] };
function subscribeNothing() {
	return () => {};
}
function emptyWorkItemSnapshot() {
	return EMPTY_SNAPSHOT;
}
/** View-model binding: the linked workspace's work items, or an empty list. */
function useWorkItems(store) {
	return (0, react.useSyncExternalStore)(store?.subscribe ?? subscribeNothing, store?.getSnapshot ?? emptyWorkItemSnapshot, store?.getSnapshot ?? emptyWorkItemSnapshot).workItems;
}
// src/ui/run/runState.ts
const STATE_TONES = {
	queued: "queued",
	running: "running",
	awaiting_approval: "awaiting",
	awaiting_decision: "awaiting",
	blocked: "blocked",
	completed: "done",
	failed: "failed",
	cancelled: "cancelled"
};
const STATE_LABEL_KEYS = {
	queued: "run.state.queued",
	running: "run.state.running",
	awaiting_approval: "run.state.awaiting_approval",
	awaiting_decision: "run.state.awaiting_decision",
	blocked: "run.state.blocked",
	completed: "run.state.completed",
	failed: "run.state.failed",
	cancelled: "run.state.cancelled"
};
function stateTone(state) {
	return STATE_TONES[state];
}
function stateLabelKey(state) {
	return STATE_LABEL_KEYS[state];
}
/**
* M1 offers Cancel for queued, running, and blocked runs. A blocked run never
* auto-retries, so cancelling is its only way out; terminal and waiting states
* do not offer the action.
*/
function isCancellableRunState(state) {
	return state === "queued" || state === "running" || state === "blocked" || state === "awaiting_approval";
}
const STAGE_STATE_TONES = {
	queued: "queued",
	running: "running",
	passed: "done",
	failed: "failed",
	blocked: "blocked",
	cancelled: "cancelled"
};
const STAGE_LABEL_KEYS = {
	queued: "run.stageState.queued",
	running: "run.stageState.running",
	passed: "run.stageState.passed",
	failed: "run.stageState.failed",
	blocked: "run.stageState.blocked",
	cancelled: "run.stageState.cancelled"
};
function stageStateTone(state) {
	return STAGE_STATE_TONES[state];
}
function stageStateLabelKey(state) {
	return STAGE_LABEL_KEYS[state];
}
const ATTEMPT_STATE_TONES = {
	queued: "queued",
	running: "running",
	passed: "done",
	failed: "failed",
	needs_revision: "failed",
	blocked: "blocked",
	cancelled: "cancelled"
};
const ATTEMPT_LABEL_KEYS = {
	queued: "run.attemptState.queued",
	running: "run.attemptState.running",
	passed: "run.attemptState.passed",
	failed: "run.attemptState.failed",
	needs_revision: "run.attemptState.needs_revision",
	blocked: "run.attemptState.blocked",
	cancelled: "run.attemptState.cancelled"
};
function attemptStateTone(state) {
	return ATTEMPT_STATE_TONES[state];
}
function attemptStateLabelKey(state) {
	return ATTEMPT_LABEL_KEYS[state];
}
const GATE_STATUS_TONES = {
	pass: "done",
	fail: "failed"
};
const GATE_STATUS_LABEL_KEYS = {
	pass: "run.gatePass",
	fail: "run.gateFail"
};
function gateStatusTone(status) {
	return GATE_STATUS_TONES[status];
}
function gateStatusLabelKey(status) {
	return GATE_STATUS_LABEL_KEYS[status];
}
const GATE_TYPE_LABEL_KEYS = {
	artifact: "run.gateType.artifact",
	command: "run.gateType.command"
};
function gateTypeLabelKey(type) {
	return GATE_TYPE_LABEL_KEYS[type];
}
const FAILURE_LABEL_KEYS = {
	"invalid-result": "run.failure.invalidResult",
	"gate-failed": "run.failure.gateFailed",
	"execution-failed": "run.failure.executionFailed",
	"execution-timeout": "run.failure.executionTimeout",
	"producer-failed": "run.failure.producerFailed",
	"producer-needs-input": "run.failure.producerNeedsInput",
	"producer-blocked": "run.failure.producerBlocked",
	"needs-revision": "run.failure.needsRevision",
	interrupted: "run.failure.interrupted",
	cancelled: "run.failure.cancelled"
};
function failureLabelKey(code) {
	return FAILURE_LABEL_KEYS[code];
}
/**
* Block reasons reuse the attempt-failure label when the code is shared, and
* add labels for the block-only codes (limits, capability, root, state).
*/
const BLOCK_LABEL_KEYS = {
	"invalid-result": FAILURE_LABEL_KEYS["invalid-result"],
	"gate-failed": FAILURE_LABEL_KEYS["gate-failed"],
	"execution-failed": FAILURE_LABEL_KEYS["execution-failed"],
	"execution-timeout": FAILURE_LABEL_KEYS["execution-timeout"],
	"producer-failed": FAILURE_LABEL_KEYS["producer-failed"],
	"producer-needs-input": FAILURE_LABEL_KEYS["producer-needs-input"],
	"producer-blocked": FAILURE_LABEL_KEYS["producer-blocked"],
	"needs-revision": FAILURE_LABEL_KEYS["needs-revision"],
	interrupted: FAILURE_LABEL_KEYS.interrupted,
	cancelled: FAILURE_LABEL_KEYS.cancelled,
	"attempt-limit": "run.block.attemptLimit",
	"stage-time-limit": "run.block.stageTimeLimit",
	"capability-unavailable": "run.block.capabilityUnavailable",
	"root-unavailable": "run.block.rootUnavailable",
	"repair-limit": "run.block.repairLimit",
	"invalid-state": "run.block.invalidState",
	"plan-invalid": "run.block.planInvalid",
	"plan-revision-limit": "run.block.planRevisionLimit",
	"task-attempt-limit": "run.block.taskAttemptLimit",
	"task-failed": "run.block.taskFailed",
	"merge-failed": "run.block.mergeFailed"
};
function blockLabelKey(code) {
	return BLOCK_LABEL_KEYS[code];
}
const TASK_STATE_KEYS = {
	pending: "run.taskState.pending",
	ready: "run.taskState.ready",
	running: "run.taskState.running",
	passed: "run.taskState.passed",
	failed: "run.taskState.failed",
	blocked: "run.taskState.blocked",
	cancelled: "run.taskState.cancelled"
};
function taskStateLabelKey(state) {
	return TASK_STATE_KEYS[state];
}
function taskStateTone(state) {
	switch (state) {
		case "running":
		case "ready": return "running";
		case "passed": return "done";
		case "failed": return "failed";
		case "blocked": return "blocked";
		case "cancelled": return "cancelled";
		default: return "queued";
	}
}
const TASK_MERGE_LABEL_KEYS = {
	none: "run.plan.merge.none",
	pending: "run.plan.merge.pending",
	merging: "run.plan.merge.merging",
	merged: "run.plan.merge.merged"
};
function taskMergeLabelKey(state) {
	return TASK_MERGE_LABEL_KEYS[state];
}
/**
* Label for the plan approval fact. An open request means a human decision is
* pending; once a request-changes or rejection decision clears `requestId`, the
* fact must not keep claiming that a decision is still awaited.
*/
function planApprovalLabelKey(plan) {
	if (plan.requestId !== null) return "run.plan.pending";
	if (plan.approvedAt !== null) return plan.approvalSource === "auto" ? "run.plan.approvedAuto" : "run.plan.approved";
	const last = plan.decisions.at(-1);
	if (last?.outcome === "request_changes") return "run.plan.changesRequested";
	if (last?.outcome === "reject") return "run.plan.rejected";
	return "run.plan.notApproved";
}
/** Why a task role blocks approval, or null when it is valid. */
function planRoleViolation(role, selectedModel, support, modelKeys) {
	if (selectedModel === void 0) return "missingModel";
	if (!modelKeys.has(selectedModel)) return "unsupportedModel";
	const preset = support?.presets.find((candidate) => candidate.preset === role.preset);
	if (preset === void 0) return "missingPreset";
	if (preset.capability !== role.capability) return "capabilityMismatch";
	return null;
}
function planRoleViolationLabelKey(violation) {
	switch (violation) {
		case "missingModel": return "run.plan.roleReason.missingModel";
		case "unsupportedModel": return "run.plan.roleReason.unsupportedModel";
		case "missingPreset": return "run.plan.roleReason.missingPreset";
		case "capabilityMismatch": return "run.plan.roleReason.capabilityMismatch";
	}
}
/** Short display form of a content hash: the first 8 hex characters. */
function shortDigest(sha256) {
	return sha256.slice(0, 8);
}
// src/ui/work-item/WorkItemsView.ts
/** The newest host run for a work item that still blocks starting another. */
function activeRunFor(runs, workItemId) {
	return runs.find((run) => run.workItemId === workItemId && isActiveRunState$1(run.state)) ?? null;
}
/**
* The Work Items view: the work-item list on the left and the selected work
* item on the right. The detail shows only its title, description, and the Run
* action; execution configuration lives in the New run dialog.
*/
function WorkItemsView(props) {
	const { workItems, t } = props;
	if (workItems.length === 0) return (0, react.createElement)("div", { className: "sf-empty" }, (0, react.createElement)("span", {
		className: "sf-empty-mark",
		"aria-hidden": true
	}, (0, react.createElement)(WorkItemsIcon, { size: 22 })), (0, react.createElement)("div", { className: "sf-empty-copy" }, (0, react.createElement)("h2", { className: "sf-empty-title" }, t("view.workItemsEmptyTitle")), (0, react.createElement)("p", { className: "sf-empty-text" }, t("view.workItemsEmptyBody"))));
	const selected = workItems.find((workItem) => workItem.id === props.selectedWorkItemId) ?? workItems[0] ?? null;
	return (0, react.createElement)("div", { className: "sf-layout" }, (0, react.createElement)("section", {
		className: "sf-stack",
		"aria-label": t("workItem.listLabel")
	}, workItems.map((workItem) => (0, react.createElement)("button", {
		key: workItem.id,
		type: "button",
		className: workItem.id === selected?.id ? "sf-card sf-work-item-card is-selected" : "sf-card sf-work-item-card",
		"aria-pressed": workItem.id === selected?.id,
		onClick: () => props.onSelectWorkItem(workItem.id)
	}, (0, react.createElement)("span", { className: "sf-card-ref" }, t("workItem.number", { number: String(workItem.number) })), (0, react.createElement)("span", { className: "sf-card-title" }, workItem.title), (0, react.createElement)("span", { className: "sf-card-desc" }, workItem.description)))), selected === null ? null : workItemDetail(selected, props));
}
function workItemDetail(workItem, props) {
	const { runs, t } = props;
	const activeRun = activeRunFor(runs, workItem.id);
	const label = t(runs.some((run) => run.workItemId === workItem.id) ? "workItem.runAgain" : "workItem.run");
	const hostReady = props.hostLoaded && !props.hostUnavailable && !props.hostLoading;
	return (0, react.createElement)("article", {
		className: "sf-panel sf-work-item-panel",
		"aria-label": t("workItem.detailLabel")
	}, (0, react.createElement)("header", { className: "sf-detail-head" }, (0, react.createElement)("p", { className: "sf-kicker sf-mono" }, t("workItem.ref", { number: String(workItem.number) })), (0, react.createElement)("h2", { className: "sf-detail-title" }, workItem.title)), (0, react.createElement)("div", { className: "sf-detail-body" }, (0, react.createElement)("p", { className: "sf-work-item-desc" }, workItem.description)), (0, react.createElement)("footer", { className: "sf-panel-foot" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary sf-btn-block",
		disabled: activeRun !== null || !hostReady,
		"aria-haspopup": activeRun === null && hostReady ? "dialog" : void 0,
		"aria-controls": activeRun === null && hostReady ? "sf-new-run" : void 0,
		onClick: () => props.onRunWorkItem(workItem.id)
	}, label), activeRun !== null ? (0, react.createElement)("p", { className: "sf-hint" }, t("workItem.runBlocked", {
		number: String(activeRun.number),
		state: t(stateLabelKey(activeRun.state))
	})) : hostReady ? null : (0, react.createElement)("p", {
		className: "sf-hint",
		role: "status"
	}, t(props.hostUnavailable ? "workItem.hostUnavailable" : "workItem.hostLoading"))));
}
// src/ui/project/useWorkspaceLink.ts
/**
* View-model binding between the factory's project link and DSH's workspace
* snapshot. The link stores only an id; title and path are resolved live here.
*/
function useWorkspaceLink(useWorkspaces, project) {
	const snapshot = useWorkspaces((state) => state);
	const workspaceId = project?.workspaceId ?? null;
	const selected = workspaceId === null ? null : snapshot.items.find((item) => item.workspaceId === workspaceId) ?? null;
	return {
		selected,
		loading: workspaceId !== null && snapshot.phase !== "ready",
		missing: workspaceId !== null && snapshot.phase === "ready" && selected === null,
		sessionIds: selected?.sessionIds ?? [],
		archivedSessionIds: snapshot.archivedSessionIds
	};
}
// src/ui/project/ProjectSelector.ts
/**
* The project dropdown.
*
* The trigger is ours; the menu is DSH's own `workspace.picker` Factory, so
* the list, "Add workspace…", directory flow, portal and dismissal stay in
* sync with the rest of the UI. Picking a workspace only changes the factory's
* project link; it does not open a session or move the host's navigation.
*/
function ProjectSelector(props) {
	const [open, setOpen] = (0, react.useState)(false);
	const anchorRef = (0, react.useRef)(null);
	const { selected, loading, missing } = useWorkspaceLink(props.useWorkspaces, props.project);
	const value = selected?.title ?? (loading ? props.t("project.loading") : missing ? props.t("project.missing") : props.t("project.select"));
	return (0, react.createElement)("div", { className: "sf-select-wrap" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-select",
		"aria-haspopup": "menu",
		"aria-expanded": open,
		ref: anchorRef,
		onClick: () => setOpen((current) => !current)
	}, (0, react.createElement)("span", {
		className: "sf-select-mark",
		"aria-hidden": true
	}, (0, react.createElement)(FolderIcon, { size: 18 })), (0, react.createElement)("span", { className: "sf-select-copy" }, (0, react.createElement)("span", { className: "sf-select-label" }, props.t("project.label")), (0, react.createElement)("span", { className: "sf-select-value" }, value)), (0, react.createElement)("span", {
		className: "sf-select-chevron",
		"aria-hidden": true
	}, (0, react.createElement)(ChevronIcon, { size: 14 }))), props.renderFactorySlot("workspace.picker", {
		open,
		anchorRef,
		selectedId: props.project?.workspaceId,
		onPick: (workspaceId) => {
			setOpen(false);
			props.onConnect(workspaceId);
		},
		onClose: () => setOpen(false)
	}));
}
// src/ui/project/useProject.ts
/** View-model binding: the connected factory project, or null. */
function useProject(store) {
	return (0, react.useSyncExternalStore)(store.subscribe, store.getSnapshot, store.getSnapshot).project;
}
// src/ui/shared/ModelSelector.ts
function modelKey(option) {
	return `${option.provider}/${option.model}`;
}
function optionLabel(option) {
	const key = modelKey(option);
	return option.name === void 0 ? key : `${option.name} (${key})`;
}
/**
* Shared agent model selector. Uses a native select so keyboard and form
* semantics work, groups options by provider, keeps an unsupported current
* value visible, and exposes loading/error/retry states.
*/
function ModelSelector(props) {
	const { id, label, value, models, loading, error, disabled, onChange, onRetry, t } = props;
	const providers = /* @__PURE__ */ new Map();
	const keys = /* @__PURE__ */ new Set();
	for (const option of models) {
		const key = modelKey(option);
		keys.add(key);
		const group = providers.get(option.provider);
		if (group === void 0) providers.set(option.provider, [option]);
		else group.push(option);
	}
	const unsupported = value !== void 0 && !keys.has(value);
	const groups = [];
	for (const [provider, options] of providers) groups.push((0, react.createElement)("optgroup", {
		key: provider,
		label: provider
	}, options.map((option) => (0, react.createElement)("option", {
		key: modelKey(option),
		value: modelKey(option)
	}, optionLabel(option)))));
	return (0, react.createElement)("div", { className: "sf-field sf-model-selector" }, (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: id
	}, label), loading ? (0, react.createElement)("p", {
		className: "sf-field-help",
		role: "status"
	}, t("run.modelsLoading")) : error !== null ? (0, react.createElement)("div", { className: "sf-plan-disapprove" }, (0, react.createElement)("p", {
		className: "sf-error",
		role: "alert"
	}, error || t("run.modelsError")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: onRetry
	}, t("run.modelsRetry"))) : (0, react.createElement)("select", {
		id,
		className: "sf-input",
		value: value ?? "",
		disabled: disabled === true,
		"aria-busy": loading,
		onChange: (event) => {
			onChange(event.target.value === "" ? void 0 : event.target.value);
		}
	}, (0, react.createElement)("option", { value: "" }, t("run.modelDefault")), unsupported ? (0, react.createElement)("option", {
		key: "unsupported",
		value
	}, `${value} — unsupported`) : null, groups));
}
// src/ui/run/relativeAge.ts
/** Human-readable age for a run timestamp or a live session's last update. */
function relativeAge(timestamp, t) {
	const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 6e4));
	if (minutes < 1) return t("run.age.justNow");
	if (minutes < 60) return t("run.age.minutes", { count: String(minutes) });
	const hours = Math.round(minutes / 60);
	if (hours < 24) return t("run.age.hours", { count: String(hours) });
	return t("run.age.days", { count: String(Math.round(hours / 24)) });
}
// src/ui/run/runStart.ts
/** Light/Full preflight refusals that a workspace/config edit must resolve. */
const PRECONDITION_CODES = /* @__PURE__ */ new Set([
	"capability-unavailable",
	"workspace-not-git",
	"workspace-dirty",
	"verification-config-missing",
	"verification-config-invalid",
	"worktree-unavailable",
	"github-preflight",
	"github-unavailable"
]);
function startFailureOf(cause) {
	if (!(cause instanceof HostRunClientError)) return "unavailable";
	if (cause.code === "stale-revision") return "stale";
	if (cause.code === "active-run-conflict") return "conflict";
	if (cause.code === "invalid-input" || cause.code === "invalid-json") return "generic";
	if (PRECONDITION_CODES.has(cause.code)) return "precondition";
	return "unavailable";
}
const SUPPORT_REASON_KEYS = {
	"unsupported-template": "run.unsupportedTemplate",
	"unsupported-approval": "run.unsupportedApproval",
	"unsupported-session": "run.unsupportedSession"
};
/** Locale key for the inline reason behind an unsupported start combination. */
function startSupportReasonKey(code) {
	return SUPPORT_REASON_KEYS[code];
}
// src/factory/run/model.ts
/** Active means queued, running, or awaiting approval. */
function isActiveRunState(state) {
	return state === "queued" || state === "running" || state === "awaiting_approval";
}
function isActiveRun(run) {
	return isActiveRunState(run.state);
}
/**
* The active run holding a session, if any.
*
* A materialized `new` run holds its session like an `existing` run; terminal
* runs hold nothing, so cancelling or completing a run releases the session.
*/
function activeRunForSession(runs, sessionId) {
	for (const run of runs) if (run.session.mainSessionId === sessionId && isActiveRun(run)) return run;
	return null;
}
// src/factory/run/templates.ts
const STAGE_BRIEF = {
	id: "brief",
	name: "Brief",
	description: "Frame the ask: the problem, scope, constraints, and a testable definition of done.",
	output: "brief.md"
};
const STAGE_REQUIREMENT = {
	id: "requirement",
	name: "Requirement",
	description: "Turn the brief into explicit requirements, acceptance checks, and edge cases.",
	output: "requirements.md"
};
const STAGE_DESIGN = {
	id: "design",
	name: "Design",
	description: "Shape the solution: interfaces, data flow, file plan, and test strategy.",
	output: "design.md"
};
const STAGE_IMPLEMENT = {
	id: "implement",
	name: "Implement",
	description: "Build the change in isolated tasks, then hand back a reviewable diff and implementation notes.",
	output: "implement.diff"
};
const STAGE_REVIEW = {
	id: "review",
	name: "Review",
	description: "Review the diff against the requirements and design; reopen a repair round when needed.",
	output: "review.md"
};
const STAGE_TEST = {
	id: "test",
	name: "Test",
	description: "Run the agreed verification commands and record evidence for every acceptance check.",
	output: "test-report.md"
};
const STAGE_DELIVER = {
	id: "deliver",
	name: "Deliver",
	description: "Summarize the change, attach the final diff and evidence, and prepare the hand-off.",
	output: "delivery.md"
};
function defineTemplate(id, name, stages) {
	return Object.freeze({
		id,
		name,
		stages: Object.freeze(stages.map((stage) => Object.freeze(stage)))
	});
}
Object.freeze([
	defineTemplate("full", "Full", [
		STAGE_BRIEF,
		STAGE_REQUIREMENT,
		STAGE_DESIGN,
		STAGE_IMPLEMENT,
		STAGE_REVIEW,
		STAGE_TEST,
		STAGE_DELIVER
	]),
	defineTemplate("light", "Light", [
		STAGE_BRIEF,
		STAGE_IMPLEMENT,
		STAGE_TEST,
		STAGE_DELIVER
	]),
	defineTemplate("plan", "Plan", [
		STAGE_BRIEF,
		STAGE_REQUIREMENT,
		STAGE_DESIGN
	])
]);
// src/ui/run/sessionCatalog.ts
/**
* The session's live row, or null when the host list has no matching row.
*
* `byId` may carry retained subagent fallbacks outside the host list, so the
* row must also be named by `ids` and must match the requested id.
*/
function liveSummary(sessions, sessionId) {
	if (!sessions.ids.includes(sessionId)) return null;
	const row = sessions.byId[sessionId];
	if (row === void 0 || row.id !== sessionId) return null;
	return row;
}
function isArchived(input, sessionId) {
	return input.archivedSessionIds.includes(sessionId);
}
function belongsToWorkspace(input, sessionId) {
	return input.workspace !== null && input.workspace.sessionIds.includes(sessionId);
}
function isChild(summary) {
	return (summary.parentId ?? "") !== "";
}
/**
* Sessions the New run dialog may offer for the linked workspace, newest first.
*
* Membership, archive, blank, child, live-row, and active-run claim filters all
* apply. Running sessions remain listed but carry `selectable: false`.
*/
function dialogSessionOptions(input) {
	if (input.workspace === null) return [];
	const options = [];
	for (const sessionId of input.workspace.sessionIds) {
		const summary = liveSummary(input.sessions, sessionId);
		if (summary === null) continue;
		if (isArchived(input, sessionId)) continue;
		if (summary.blank) continue;
		if (isChild(summary)) continue;
		if (activeRunForSession(input.runs, sessionId) !== null) continue;
		options.push({
			sessionId,
			title: summary.displayTitle,
			updatedAt: summary.updatedAt,
			running: summary.running,
			selectable: !summary.running
		});
	}
	options.sort((left, right) => right.updatedAt - left.updatedAt);
	return options;
}
/**
* Check a currently selected session against live DSH and factory state.
*
* The caller keeps the selected id visible even when this says it can no
* longer be started. The reason separates busy states (`running`, `claimed`)
* from unusable ones (`missing`, `archived`, `blank`, `child`,
* `other-workspace`).
*/
function checkSessionSelection(input, sessionId) {
	const summary = liveSummary(input.sessions, sessionId);
	const claimed = activeRunForSession(input.runs, sessionId);
	let reason;
	if (!belongsToWorkspace(input, sessionId)) reason = "other-workspace";
	else if (isArchived(input, sessionId)) reason = "archived";
	else if (summary === null) reason = "missing";
	else if (summary.blank) reason = "blank";
	else if (isChild(summary)) reason = "child";
	else if (claimed !== null) reason = "claimed";
	else if (summary.running) reason = "running";
	else reason = "available";
	return {
		sessionId,
		reason,
		selectable: reason === "available",
		summary,
		claimedByRunId: claimed === null ? null : claimed.id
	};
}
/**
* Resolve what the Runs page shows for one run's session binding.
*
* Only workspace membership, archival, and a live host row matter here. The
* dialog's idle, claim, blank, and child filters deliberately do not apply: a
* Run's own session may be running or claimed by that Run and must still show
* its title and be openable.
*
* A `new` binding without a materialized id (including legacy records with no
* session at all) is pending creation. Every other binding is live only while
* DSH still lists its session in the linked workspace.
*/
function resolveRunSession(input, run) {
	const binding = run?.session;
	const sessionId = binding?.mainSessionId ?? null;
	if (sessionId === null) {
		if (binding === void 0 || binding.mode === "new") return { kind: "pending-new" };
		return {
			kind: "unavailable",
			sessionId: null
		};
	}
	const summary = liveSummary(input.sessions, sessionId);
	if (summary === null || !belongsToWorkspace(input, sessionId) || isArchived(input, sessionId)) return {
		kind: "unavailable",
		sessionId
	};
	return {
		kind: "live",
		sessionId,
		title: summary.displayTitle,
		running: summary.running,
		updatedAt: summary.updatedAt
	};
}
// src/ui/run/NewRunModal.ts
const APPROVAL_OPTIONS = [{
	id: "auto",
	label: "run.approvalAuto"
}, {
	id: "human",
	label: "run.approvalHuman"
}];
const START_FAILURE_KEYS = {
	stale: "run.startErrorStale",
	conflict: "run.startErrorConflict",
	precondition: "run.startErrorPrecondition",
	unavailable: "run.startErrorUnavailable",
	generic: "run.startError"
};
function sessionOptionRow(row) {
	return (0, react.createElement)("button", {
		key: row.key,
		type: "button",
		id: row.optionId,
		role: "option",
		className: row.selected ? "sf-session-option is-selected" : "sf-session-option",
		"aria-selected": row.selected,
		disabled: row.disabled,
		onClick: row.onSelect
	}, (0, react.createElement)("span", { className: "sf-session-option-main" }, (0, react.createElement)("span", { className: "sf-session-option-title" }, row.title), row.running ? (0, react.createElement)("span", { className: "sf-session-badge" }, row.t("run.sessionRunning")) : null), row.meta === null ? null : (0, react.createElement)("span", { className: "sf-session-option-meta" }, row.meta));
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
function NewRunModal(props) {
	const { workItem, t } = props;
	const [prompt, setPrompt] = (0, react.useState)(workItem.description);
	const [templateId, setTemplateId] = (0, react.useState)("light");
	const [approvalMode, setApprovalMode] = (0, react.useState)("auto");
	const [sessionChoice, setSessionChoice] = (0, react.useState)({ mode: "new" });
	const [sessionQuery, setSessionQuery] = (0, react.useState)("");
	const [sessionMenuOpen, setSessionMenuOpen] = (0, react.useState)(false);
	const [startFailure, setStartFailure] = (0, react.useState)(null);
	const [starting, setStarting] = (0, react.useState)(false);
	const startingRef = (0, react.useRef)(false);
	const promptRef = (0, react.useRef)(null);
	const sessionMenuRef = (0, react.useRef)(null);
	const sessionSearchRef = (0, react.useRef)(null);
	const sessionTriggerRef = (0, react.useRef)(null);
	const sessionListRef = (0, react.useRef)(null);
	const modalRef = (0, react.useRef)(null);
	const restoreSessionFocus = (0, react.useRef)(false);
	const menuWasOpen = (0, react.useRef)(false);
	const [agentSupport, setAgentSupport] = (0, react.useState)(null);
	const [supportLoading, setSupportLoading] = (0, react.useState)(props.loadAgentSupport !== void 0);
	const [supportError, setSupportError] = (0, react.useState)(null);
	const [github, setGitHub] = (0, react.useState)(null);
	const [githubLoading, setGithubLoading] = (0, react.useState)(props.loadGitHub !== void 0);
	const [roleModels, setRoleModels] = (0, react.useState)({});
	const [deliveryMode, setDeliveryMode] = (0, react.useState)("local");
	const [draft, setDraft] = (0, react.useState)(false);
	const applyAgentSupport = (value) => {
		setAgentSupport(value);
		setSupportError(null);
		setSupportLoading(false);
	};
	const reloadAgentSupport = () => {
		const loader = props.loadAgentSupport;
		if (loader === void 0) return;
		setSupportLoading(true);
		setSupportError(null);
		loader().then(applyAgentSupport).catch(() => {
			setSupportError(t("run.modelsError"));
			setSupportLoading(false);
		});
	};
	const setRoleModel = (role, value) => {
		setRoleModels((current) => {
			const next = {};
			for (const [key, model] of Object.entries(current)) if (key !== role) next[key] = model;
			if (value !== void 0 && value.length > 0) next[role] = value;
			return next;
		});
	};
	(0, react.useEffect)(() => {
		let active = true;
		if (props.loadAgentSupport !== void 0) props.loadAgentSupport().then((value) => {
			if (active) applyAgentSupport(value);
		}).catch(() => {
			if (!active) return;
			setSupportError(t("run.modelsError"));
			setSupportLoading(false);
		});
		if (props.loadGitHub !== void 0) props.loadGitHub().then((value) => {
			if (!active) return;
			setGitHub(value);
			setGithubLoading(false);
		}).catch(() => {
			if (!active) return;
			setGitHub(null);
			setGithubLoading(false);
		});
		return () => {
			active = false;
		};
	}, []);
	const support = checkStartSupport({
		templateId,
		approvalMode,
		sessionMode: sessionChoice.mode
	});
	const supportReason = support.ok ? null : t(startSupportReasonKey(support.code));
	const selectedTemplate = WORKFLOW_CATALOG.find((entry) => entry.id === templateId) ?? null;
	const templateStages = selectedTemplate !== null && selectedTemplate.executable ? selectedTemplate.stages : null;
	const sessionOptions = dialogSessionOptions(props.sessionCatalog);
	const selectedSessionId = sessionChoice.mode === "existing" ? sessionChoice.sessionId : null;
	const selection = selectedSessionId === null ? null : checkSessionSelection(props.sessionCatalog, selectedSessionId);
	const selectedTitle = sessionChoice.mode === "new" ? t("run.sessionNew") : selection?.summary?.displayTitle ?? sessionChoice.sessionId;
	const selectedRunning = sessionChoice.mode === "existing" && selection?.summary?.running === true;
	const selectedInvalid = selection !== null && !selection.selectable;
	const selectedAvailable = selection === null || selection.selectable;
	const query = sessionQuery.trim().toLowerCase();
	const matchingOptions = query.length === 0 ? sessionOptions : sessionOptions.filter((option) => {
		const title = option.title.toLowerCase();
		const id = option.sessionId.toLowerCase();
		return title.includes(query) || id.includes(query);
	});
	const selectedInMatches = selectedSessionId !== null && matchingOptions.some((option) => option.sessionId === selectedSessionId);
	const showPinnedSelection = selection !== null && !selectedInMatches;
	const noMatches = sessionOptions.length > 0 && query.length > 0 && matchingOptions.length === 0;
	const githubReady = github !== null && github.gh.installed && github.gh.authenticated && github.repository !== null && github.branch !== null && github.branches.includes(github.branch);
	const deliveryBlockedReason = githubLoading ? t("run.modelsLoading") : github !== null && github.gh.installed === false ? github.gh.message ?? t("run.deliveryUnavailable") : github !== null && github.gh.authenticated === false ? github.gh.message ?? t("run.deliveryUnavailable") : github !== null && github.repository === null ? github.message ?? t("run.deliveryUnavailable") : t("run.deliveryUnavailable");
	const canStart = !starting && prompt.trim().length > 0 && support.ok && selectedAvailable && (deliveryMode === "local" || githubReady);
	const workflowRoles = [
		{
			id: "planner",
			labelKey: "run.role.planner"
		},
		{
			id: "reviewer",
			labelKey: "run.role.reviewer"
		},
		{
			id: "implementer",
			labelKey: "run.role.implementer"
		}
	];
	(0, react.useEffect)(() => {
		promptRef.current?.focus();
	}, []);
	const clearFailure = () => {
		setStartFailure(null);
	};
	const closeSessionMenu = (restoreFocus = false) => {
		if (restoreFocus) restoreSessionFocus.current = true;
		setSessionMenuOpen(false);
		setSessionQuery("");
	};
	const toggleSessionMenu = () => {
		if (sessionMenuOpen) closeSessionMenu();
		else setSessionMenuOpen(true);
	};
	const chooseNewSession = () => {
		setSessionChoice({ mode: "new" });
		clearFailure();
		closeSessionMenu(true);
	};
	const chooseSession = (sessionId) => {
		setSessionChoice({
			mode: "existing",
			sessionId
		});
		clearFailure();
		closeSessionMenu(true);
	};
	const requestClose = () => {
		if (startingRef.current) return;
		props.onClose();
	};
	const start = async () => {
		const trimmed = prompt.trim();
		if (trimmed.length === 0 || startingRef.current || !support.ok || !selectedAvailable || deliveryMode === "github-pr" && !githubReady) return;
		closeSessionMenu();
		startingRef.current = true;
		setStartFailure(null);
		setStarting(true);
		let outcome;
		try {
			const roleModelPayload = {};
			for (const [role, model] of Object.entries(roleModels)) if (model.length > 0) roleModelPayload[role] = model;
			const delivery = deliveryMode === "github-pr" && github !== null && github.branch !== null ? {
				mode: "github-pr",
				draft,
				baseBranch: github.branch
			} : { mode: "local" };
			outcome = await props.onStart({
				prompt: trimmed,
				templateId,
				approvalMode,
				session: sessionChoice,
				roleModels: roleModelPayload,
				delivery
			});
		} catch {
			outcome = {
				ok: false,
				failure: "unavailable"
			};
		}
		if (!outcome.ok) {
			startingRef.current = false;
			setStartFailure(outcome.failure);
			setStarting(false);
		}
	};
	(0, react.useEffect)(() => {
		if (sessionMenuOpen) sessionSearchRef.current?.focus();
	}, [sessionMenuOpen]);
	(0, react.useEffect)(() => {
		if (menuWasOpen.current && !sessionMenuOpen && restoreSessionFocus.current) {
			restoreSessionFocus.current = false;
			sessionTriggerRef.current?.focus();
		}
		menuWasOpen.current = sessionMenuOpen;
	}, [sessionMenuOpen]);
	const moveSessionFocus = (direction) => {
		const list = sessionListRef.current;
		if (list === null) return;
		const options = Array.from(list.querySelectorAll("[role=\"option\"]:not([disabled])"));
		if (options.length === 0) return;
		const active = document.activeElement;
		const current = active instanceof HTMLButtonElement ? options.indexOf(active) : -1;
		let next;
		if (direction === "first") next = 0;
		else if (direction === "last") next = options.length - 1;
		else if (current === -1) next = direction > 0 ? 0 : options.length - 1;
		else next = (current + direction + options.length) % options.length;
		options[next]?.focus();
	};
	(0, react.useEffect)(() => {
		if (!sessionMenuOpen) return;
		const onMouseDown = (event) => {
			const menu = sessionMenuRef.current;
			if (menu === null || !event.composedPath().includes(menu)) {
				setSessionMenuOpen(false);
				setSessionQuery("");
			}
		};
		document.addEventListener("mousedown", onMouseDown);
		return () => {
			document.removeEventListener("mousedown", onMouseDown);
		};
	}, [sessionMenuOpen]);
	(0, react.useEffect)(() => {
		const onKeyDown = (event) => {
			if (event.key === "Escape") {
				event.preventDefault();
				if (sessionMenuOpen) {
					closeSessionMenu(true);
					return;
				}
				requestClose();
				return;
			}
			if (event.key === "Tab") {
				const root = modalRef.current;
				if (root !== null) {
					const focusable = Array.from(root.querySelectorAll("button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex=\"-1\"])"));
					if (focusable.length > 0) {
						const first = focusable[0];
						const last = focusable[focusable.length - 1];
						const active = document.activeElement;
						if (first !== void 0 && last !== void 0) {
							if (!event.shiftKey && active === last) {
								event.preventDefault();
								first.focus();
							} else if (event.shiftKey && (active === first || !root.contains(active))) {
								event.preventDefault();
								last.focus();
							} else if (!root.contains(active)) {
								event.preventDefault();
								first.focus();
							}
						}
					}
				}
			}
			if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
				event.preventDefault();
				start();
			}
		};
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
		};
	});
	return (0, react.createElement)("div", {
		className: "sf-modal-backdrop",
		onClick: (event) => {
			if (event.target === event.currentTarget) requestClose();
		}
	}, (0, react.createElement)("div", {
		className: "sf-panel sf-modal",
		ref: modalRef,
		id: "sf-new-run",
		role: "dialog",
		"aria-modal": true,
		"aria-labelledby": "sf-new-run-heading"
	}, (0, react.createElement)("header", { className: "sf-modal-head" }, (0, react.createElement)("div", { className: "sf-modal-head-copy" }, (0, react.createElement)("h2", {
		className: "sf-modal-title",
		id: "sf-new-run-heading"
	}, t("run.newTitle")), (0, react.createElement)("p", { className: "sf-modal-sub" }, (0, react.createElement)("span", { className: "sf-mono" }, t("workItem.ref", { number: String(workItem.number) })), (0, react.createElement)("span", {
		className: "sf-meta-sep",
		"aria-hidden": true
	}, "·"), (0, react.createElement)("span", { className: "sf-modal-sub-title" }, workItem.title))), (0, react.createElement)("div", { className: "sf-modal-head-actions" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-modal-close",
		"aria-label": t("run.close"),
		disabled: starting,
		onClick: requestClose
	}, (0, react.createElement)(CloseIcon, { size: 14 })))), (0, react.createElement)("p", { className: "sf-field-help sf-modal-hint" }, t("run.newHint")), (0, react.createElement)("div", { className: "sf-form-stack" }, (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("div", { className: "sf-field-head" }, (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: "sf-new-run-prompt"
	}, t("run.promptLabel")), (0, react.createElement)("span", { className: "sf-field-hint" }, t("run.promptHint"))), (0, react.createElement)("textarea", {
		id: "sf-new-run-prompt",
		ref: promptRef,
		disabled: starting,
		className: "sf-input sf-textarea",
		rows: 3,
		value: prompt,
		placeholder: t("run.promptPlaceholder"),
		onChange: (event) => {
			setPrompt(event.target.value);
			clearFailure();
		}
	})), (0, react.createElement)("section", {
		className: "sf-field",
		"aria-labelledby": "sf-new-run-session-label"
	}, (0, react.createElement)("div", { className: "sf-field-head" }, (0, react.createElement)("h3", {
		className: "sf-field-label",
		id: "sf-new-run-session-label"
	}, t("run.sessionLabel")), (0, react.createElement)("span", { className: "sf-field-hint" }, t("run.sessionHint"))), (0, react.createElement)("div", {
		className: "sf-session-dropdown",
		ref: sessionMenuRef
	}, (0, react.createElement)("button", {
		type: "button",
		id: "sf-new-run-session-trigger",
		ref: sessionTriggerRef,
		className: `sf-session-trigger${sessionMenuOpen ? " is-open" : ""}${selectedInvalid ? " is-invalid" : ""}`,
		"aria-haspopup": "listbox",
		"aria-expanded": sessionMenuOpen,
		"aria-controls": sessionMenuOpen ? "sf-new-run-session-list" : void 0,
		"aria-labelledby": "sf-new-run-session-label sf-new-run-session-value",
		disabled: starting,
		onKeyDown: (event) => {
			if (event.key === "ArrowDown" && !sessionMenuOpen) {
				event.preventDefault();
				setSessionMenuOpen(true);
			}
		},
		onClick: toggleSessionMenu
	}, (0, react.createElement)("span", { className: "sf-session-trigger-main" }, (0, react.createElement)("span", {
		id: "sf-new-run-session-value",
		className: "sf-session-trigger-value"
	}, selectedTitle), selectedRunning ? (0, react.createElement)("span", { className: "sf-session-badge" }, t("run.sessionRunning")) : null), (0, react.createElement)("span", {
		className: "sf-session-trigger-chevron",
		"aria-hidden": true
	}, (0, react.createElement)(ChevronIcon, { size: 14 }))), sessionMenuOpen ? (0, react.createElement)("div", { className: "sf-session-menu" }, sessionOptions.length === 0 ? null : (0, react.createElement)("input", {
		id: "sf-new-run-session-search",
		ref: sessionSearchRef,
		className: "sf-input sf-session-search",
		type: "search",
		value: sessionQuery,
		placeholder: t("run.sessionSearch"),
		"aria-label": t("run.sessionSearchLabel"),
		"aria-controls": "sf-new-run-session-list",
		autoComplete: "off",
		disabled: starting,
		onChange: (event) => {
			setSessionQuery(event.target.value);
		}
	}), (0, react.createElement)("div", {
		className: "sf-session-list",
		id: "sf-new-run-session-list",
		role: "listbox",
		"aria-label": t("run.sessionLabel"),
		ref: sessionListRef,
		onKeyDown: (event) => {
			if (event.key === "ArrowDown") {
				event.preventDefault();
				moveSessionFocus(1);
			} else if (event.key === "ArrowUp") {
				event.preventDefault();
				moveSessionFocus(-1);
			} else if (event.key === "Home") {
				event.preventDefault();
				moveSessionFocus("first");
			} else if (event.key === "End") {
				event.preventDefault();
				moveSessionFocus("last");
			}
		}
	}, sessionOptionRow({
		key: "new",
		optionId: "sf-session-option-new",
		title: t("run.sessionNew"),
		meta: null,
		running: false,
		selected: sessionChoice.mode === "new",
		disabled: starting,
		onSelect: chooseNewSession,
		t
	}), showPinnedSelection && selection !== null ? sessionOptionRow({
		key: "selected",
		optionId: "sf-session-option-selected",
		title: selection.summary?.displayTitle ?? selection.sessionId,
		meta: selection.summary === null ? null : relativeAge(selection.summary.updatedAt, t),
		running: selection.summary?.running ?? false,
		selected: true,
		disabled: starting || !selection.selectable,
		onSelect: () => chooseSession(selection.sessionId),
		t
	}) : null, matchingOptions.map((option) => sessionOptionRow({
		key: option.sessionId,
		optionId: `sf-session-option-${option.sessionId}`,
		title: option.title,
		meta: relativeAge(option.updatedAt, t),
		running: option.running,
		selected: option.sessionId === selectedSessionId,
		disabled: starting || !option.selectable,
		onSelect: () => chooseSession(option.sessionId),
		t
	}))), sessionOptions.length === 0 ? (0, react.createElement)("p", { className: "sf-session-menu-note" }, t("run.sessionNoExisting")) : null, noMatches ? (0, react.createElement)("p", { className: "sf-session-menu-note" }, t("run.sessionNoMatches")) : null) : null), sessionOptions.length === 0 && !sessionMenuOpen ? (0, react.createElement)("p", { className: "sf-field-help" }, t("run.sessionNoExisting")) : null, (0, react.createElement)("p", { className: "sf-field-help" }, t(sessionChoice.mode === "new" ? "run.sessionNewHint" : "run.sessionExistingHint")), selection !== null && !selection.selectable ? (0, react.createElement)("p", {
		className: "sf-error",
		role: "status"
	}, t("run.sessionStale")) : null), (0, react.createElement)("section", {
		className: "sf-field",
		"aria-labelledby": "sf-new-run-template-label"
	}, (0, react.createElement)("div", { className: "sf-field-head" }, (0, react.createElement)("h3", {
		className: "sf-field-label",
		id: "sf-new-run-template-label"
	}, t("run.templateLabel"))), (0, react.createElement)("div", {
		className: "sf-template-options",
		role: "group",
		"aria-labelledby": "sf-new-run-template-label"
	}, WORKFLOW_CATALOG.map((option) => (0, react.createElement)("button", {
		key: option.id,
		type: "button",
		className: "sf-template-option",
		"aria-pressed": option.id === templateId,
		disabled: starting,
		onClick: () => {
			clearFailure();
			setTemplateId(option.id);
		}
	}, (0, react.createElement)("span", { className: "sf-template-name" }, option.name), (0, react.createElement)("span", { className: "sf-template-meta" }, option.executable ? t("run.stageCount", { count: String(option.stages.length) }) : t("run.templateUnavailable")), (0, react.createElement)("span", {
		className: "sf-template-check",
		"aria-hidden": true
	}, (0, react.createElement)(CheckIcon, { size: 16 }))))), templateStages === null ? null : (0, react.createElement)("div", {
		className: "sf-stage-path",
		"aria-live": "polite"
	}, templateStages.map((stage, index) => (0, react.createElement)("span", { key: stage.id }, stage.name, index < templateStages.length - 1 ? (0, react.createElement)("span", {
		className: "sf-stage-path-arrow",
		"aria-hidden": true
	}, " ›") : null)))), (0, react.createElement)("section", {
		className: "sf-field",
		"aria-labelledby": "sf-new-run-approval-label"
	}, (0, react.createElement)("div", { className: "sf-field-head" }, (0, react.createElement)("h3", {
		className: "sf-field-label",
		id: "sf-new-run-approval-label"
	}, t("run.approvalLabel"))), (0, react.createElement)("div", {
		className: "sf-segmented",
		role: "group",
		"aria-labelledby": "sf-new-run-approval-label"
	}, APPROVAL_OPTIONS.map((option) => (0, react.createElement)("button", {
		key: option.id,
		type: "button",
		className: "sf-seg",
		"aria-pressed": approvalMode === option.id,
		disabled: starting,
		onClick: () => {
			clearFailure();
			setApprovalMode(option.id);
		}
	}, (0, react.createElement)("span", {
		className: "sf-seg-check",
		"aria-hidden": true
	}, (0, react.createElement)(CheckIcon, { size: 14 })), t(option.label)))), (0, react.createElement)("p", { className: "sf-field-help" }, t(approvalMode === "human" ? "run.approvalHumanHint" : "run.approvalAutoHint"))), (0, react.createElement)("section", {
		className: "sf-field",
		"aria-labelledby": "sf-new-run-roles-label"
	}, (0, react.createElement)("div", { className: "sf-field-head" }, (0, react.createElement)("h3", {
		className: "sf-field-label",
		id: "sf-new-run-roles-label"
	}, t("run.rolesAndModels"))), supportError !== null ? (0, react.createElement)("div", { className: "sf-plan-disapprove" }, (0, react.createElement)("p", {
		className: "sf-error",
		role: "alert"
	}, supportError), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		disabled: starting,
		onClick: reloadAgentSupport
	}, t("run.modelsRetry"))) : supportLoading ? (0, react.createElement)("p", {
		className: "sf-field-help",
		role: "status"
	}, t("run.modelsLoading")) : agentSupport === null ? null : workflowRoles.map((role) => (0, react.createElement)(ModelSelector, {
		key: role.id,
		id: `sf-new-run-role-${role.id}`,
		label: t(role.labelKey),
		value: roleModels[role.id],
		models: agentSupport.models,
		loading: false,
		error: null,
		disabled: starting,
		onChange: (value) => setRoleModel(role.id, value),
		onRetry: reloadAgentSupport,
		t
	}))), (0, react.createElement)("section", {
		className: "sf-field",
		"aria-labelledby": "sf-new-run-delivery-label"
	}, (0, react.createElement)("div", { className: "sf-field-head" }, (0, react.createElement)("h3", {
		className: "sf-field-label",
		id: "sf-new-run-delivery-label"
	}, t("run.deliveryLabel"))), (0, react.createElement)("div", {
		className: "sf-segmented",
		role: "group",
		"aria-labelledby": "sf-new-run-delivery-label"
	}, (0, react.createElement)("button", {
		type: "button",
		className: "sf-seg",
		"aria-pressed": deliveryMode === "local",
		disabled: starting,
		onClick: () => {
			clearFailure();
			setDeliveryMode("local");
		}
	}, (0, react.createElement)("span", {
		className: "sf-seg-check",
		"aria-hidden": true
	}, (0, react.createElement)(CheckIcon, { size: 14 })), t("run.deliveryLocal")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-seg",
		"aria-pressed": deliveryMode === "github-pr",
		disabled: starting || !githubReady,
		onClick: () => {
			clearFailure();
			setDeliveryMode("github-pr");
		}
	}, (0, react.createElement)("span", {
		className: "sf-seg-check",
		"aria-hidden": true
	}, (0, react.createElement)(CheckIcon, { size: 14 })), t("run.deliveryPr"))), (0, react.createElement)("p", { className: "sf-field-help" }, t(deliveryMode === "local" ? "run.deliveryLocalHint" : "run.deliveryPrHint")), deliveryMode === "github-pr" && githubReady ? (0, react.createElement)("label", { className: "sf-field-label sf-delivery-draft" }, (0, react.createElement)("input", {
		type: "checkbox",
		checked: draft,
		disabled: starting,
		onChange: (event) => setDraft(event.target.checked)
	}), ` ${t("run.deliveryDraft")}`) : githubReady ? null : (0, react.createElement)("p", {
		className: "sf-field-help",
		role: "status"
	}, deliveryBlockedReason))), supportReason === null ? null : (0, react.createElement)("p", {
		className: "sf-error",
		role: "status",
		id: "sf-new-run-support"
	}, supportReason), startFailure === null ? null : (0, react.createElement)("p", {
		className: "sf-error",
		role: "alert"
	}, t(START_FAILURE_KEYS[startFailure])), (0, react.createElement)("footer", { className: "sf-panel-foot" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary sf-btn-block",
		disabled: !canStart,
		"aria-describedby": supportReason === null ? void 0 : "sf-new-run-support",
		onClick: () => {
			start();
		}
	}, t("run.start")))));
}
// src/ui/github/GitHubConnectionPanel.ts
function errorMessage(cause) {
	return cause instanceof Error ? cause.message : String(cause);
}
function formatExpiry(timestamp) {
	const date = new Date(timestamp);
	return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
/**
* Single-user GitHub panel: account sign-in (device flow or PAT), repository
* picker/create, connect/unlink, and clone. The host owns every token; the
* panel only reads account and repository metadata.
*/
function GitHubConnectionPanel(props) {
	const { t, client, workspaceId } = props;
	const [auth, setAuth] = (0, react.useState)(null);
	const [authLoading, setAuthLoading] = (0, react.useState)(true);
	const [connection, setConnection] = (0, react.useState)(null);
	const [connectionLoading, setConnectionLoading] = (0, react.useState)(true);
	const [error, setError] = (0, react.useState)(null);
	const [notice, setNotice] = (0, react.useState)(null);
	const [view, setView] = (0, react.useState)("summary");
	const [busy, setBusy] = (0, react.useState)(false);
	const [flow, setFlow] = (0, react.useState)(null);
	const [pat, setPat] = (0, react.useState)("");
	const [confirmDisconnect, setConfirmDisconnect] = (0, react.useState)(false);
	const [repos, setRepos] = (0, react.useState)([]);
	const [repoQuery, setRepoQuery] = (0, react.useState)("");
	const [repoPage, setRepoPage] = (0, react.useState)(1);
	const [hasMore, setHasMore] = (0, react.useState)(false);
	const [reposLoading, setReposLoading] = (0, react.useState)(false);
	const [selected, setSelected] = (0, react.useState)(null);
	const [showCreate, setShowCreate] = (0, react.useState)(false);
	const [newName, setNewName] = (0, react.useState)("");
	const [newDescription, setNewDescription] = (0, react.useState)("");
	const [newPrivate, setNewPrivate] = (0, react.useState)(true);
	const [createError, setCreateError] = (0, react.useState)(null);
	const [pendingInit, setPendingInit] = (0, react.useState)(null);
	const [pendingReplace, setPendingReplace] = (0, react.useState)(null);
	const [cloneRepo, setCloneRepo] = (0, react.useState)(null);
	const [cloneParent, setCloneParent] = (0, react.useState)("");
	const [cloneFolder, setCloneFolder] = (0, react.useState)("");
	const [cloneJob, setCloneJob] = (0, react.useState)(null);
	const [cloneError, setCloneError] = (0, react.useState)(null);
	const loadAuth = async () => {
		try {
			const next = await client.githubAuthStatus();
			setAuth(next);
			setAuthLoading(false);
		} catch (cause) {
			setError(errorMessage(cause));
			setAuthLoading(false);
		}
	};
	const loadConnection = async () => {
		try {
			setConnection(await client.githubConnection(workspaceId));
			setConnectionLoading(false);
		} catch (cause) {
			setError(errorMessage(cause));
			setConnectionLoading(false);
		}
	};
	const loadRepos = async (page, append) => {
		setReposLoading(true);
		setError(null);
		try {
			const result = await client.listGitHubRepositories(page);
			setRepos((current) => append ? [...current, ...result.repositories.filter((item) => !current.some((seen) => seen.id === item.id))] : result.repositories);
			setRepoPage(result.page);
			setHasMore(result.hasMore);
		} catch (cause) {
			setError(errorMessage(cause));
		} finally {
			setReposLoading(false);
		}
	};
	(0, react.useEffect)(() => {
		let cancelled = false;
		setAuthLoading(true);
		client.githubAuthStatus().then((next) => {
			if (cancelled) return;
			setAuth(next);
			setAuthLoading(false);
		}).catch((cause) => {
			if (cancelled) return;
			setError(errorMessage(cause));
			setAuthLoading(false);
		});
		return () => {
			cancelled = true;
		};
	}, [client, workspaceId]);
	(0, react.useEffect)(() => {
		let cancelled = false;
		if (auth?.signedIn !== true) {
			setConnection(null);
			setConnectionLoading(false);
			return () => {
				cancelled = true;
			};
		}
		setConnectionLoading(true);
		client.githubConnection(workspaceId).then((next) => {
			if (cancelled) return;
			setConnection(next);
			setConnectionLoading(false);
		}).catch((cause) => {
			if (cancelled) return;
			setError(errorMessage(cause));
			setConnectionLoading(false);
		});
		return () => {
			cancelled = true;
		};
	}, [
		auth?.signedIn,
		client,
		workspaceId
	]);
	(0, react.useEffect)(() => {
		if (view !== "device" || flow === null || flow.state !== "pending") return;
		const timer = setTimeout(() => {
			client.githubDeviceFlowStatus(flow.flowId).then((next) => {
				setFlow(next);
				if (next.state === "authorized") {
					setView("summary");
					setFlow(null);
					loadAuth();
				} else if (next.message !== null) setError(next.message);
			}).catch((cause) => setError(errorMessage(cause)));
		}, 2e3);
		return () => {
			clearTimeout(timer);
		};
	}, [
		view,
		flow,
		client
	]);
	(0, react.useEffect)(() => {
		if (cloneJob === null || cloneJob.state !== "running") return;
		const timer = setTimeout(() => {
			client.githubCloneJob(cloneJob.jobId).then((next) => {
				setCloneJob(next);
				if (next.state === "succeeded") setNotice(t("github.cloneSelectWorkspace", { title: next.workspaceTitle }));
			}).catch((cause) => setCloneError(errorMessage(cause)));
		}, 1e3);
		return () => {
			clearTimeout(timer);
		};
	}, [
		cloneJob,
		client,
		t
	]);
	(0, react.useEffect)(() => {
		const onKeyDown = (event) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			props.onClose();
		};
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
		};
	}, []);
	const startDeviceFlow = async () => {
		setBusy(true);
		setError(null);
		try {
			const next = await client.startGitHubDeviceFlow();
			setFlow(next);
			setView("device");
		} catch (cause) {
			setError(errorMessage(cause));
		} finally {
			setBusy(false);
		}
	};
	const cancelDeviceFlow = async () => {
		if (flow === null) return;
		try {
			await client.cancelGitHubDeviceFlow(flow.flowId);
		} catch (cause) {
			setError(errorMessage(cause));
		}
		setFlow(null);
		setView("summary");
	};
	const signInWithPat = async () => {
		const token = pat;
		setPat("");
		setBusy(true);
		setError(null);
		try {
			setAuth(await client.signInGitHubPat(token));
			setView("summary");
			setConnectionLoading(true);
			loadConnection();
		} catch (cause) {
			setError(errorMessage(cause));
		} finally {
			setBusy(false);
		}
	};
	const disconnect = async () => {
		setBusy(true);
		setError(null);
		setConfirmDisconnect(false);
		try {
			setAuth(await client.disconnectGitHub());
			setConnection(null);
			setView("summary");
		} catch (cause) {
			setError(errorMessage(cause));
		} finally {
			setBusy(false);
		}
	};
	const openPicker = () => {
		setView("picker");
		setError(null);
		setNotice(null);
		setSelected(null);
		setPendingInit(null);
		setPendingReplace(null);
		setShowCreate(false);
		setRepoQuery("");
		loadRepos(1, false);
	};
	const selectedRepo = repos.find((repo) => repo.fullName === selected) ?? null;
	const connect = async (repo, flags = {}) => {
		setBusy(true);
		setError(null);
		setPendingInit(null);
		setPendingReplace(null);
		try {
			const next = await client.connectGitHub(workspaceId, {
				owner: repo.owner,
				repo: repo.name,
				replaceRemote: flags.replaceRemote,
				initGit: flags.initGit
			});
			setConnection(next);
			setView("summary");
			setNotice(t("github.linked", { repo: next.link?.repository.fullName ?? repo.fullName }));
		} catch (cause) {
			if (cause instanceof Error && isHostRunClientError(cause)) {
				if (cause.code === "github-not-git-repo") {
					setPendingInit(repo);
					return;
				}
				if (cause.code === "github-remote-conflict") {
					setPendingReplace(repo);
					return;
				}
			}
			setError(errorMessage(cause));
		} finally {
			setBusy(false);
		}
	};
	const createRepository = async () => {
		setBusy(true);
		setCreateError(null);
		try {
			const created = await client.createGitHubRepository({
				name: newName,
				description: newDescription.trim().length > 0 ? newDescription : void 0,
				private: newPrivate
			});
			setRepos((current) => [created, ...current.filter((repo) => repo.id !== created.id)]);
			setSelected(created.fullName);
			setShowCreate(false);
			setNewName("");
			setNewDescription("");
			setNewPrivate(true);
		} catch (cause) {
			setCreateError(errorMessage(cause));
		} finally {
			setBusy(false);
		}
	};
	const unlink = async () => {
		setBusy(true);
		setError(null);
		setNotice(null);
		try {
			setConnection(await client.unlinkGitHub(workspaceId));
			setNotice(t("github.unlinkedNotice"));
		} catch (cause) {
			setError(errorMessage(cause));
		} finally {
			setBusy(false);
		}
	};
	const openClone = (repo) => {
		setCloneRepo(repo);
		setCloneParent(auth?.defaultCloneParent ?? "");
		setCloneFolder(repo.name);
		setCloneJob(null);
		setCloneError(null);
		setNotice(null);
		setView("clone");
	};
	const startClone = async () => {
		if (cloneRepo === null) return;
		setBusy(true);
		setCloneError(null);
		setNotice(null);
		try {
			const job = await client.startGitHubClone({
				owner: cloneRepo.owner,
				repo: cloneRepo.name,
				parentDirectory: cloneParent.trim(),
				directoryName: cloneFolder.trim().length > 0 ? cloneFolder.trim() : void 0
			});
			setCloneJob(job);
		} catch (cause) {
			setCloneError(errorMessage(cause));
		} finally {
			setBusy(false);
		}
	};
	const copyCode = async () => {
		if (flow === null || flow.userCode === null) return;
		try {
			await navigator.clipboard.writeText(flow.userCode);
			setNotice(t("github.copied"));
		} catch {
			setError(t("github.copyFailed"));
		}
	};
	const filteredRepos = repoQuery.trim().length === 0 ? repos : repos.filter((repo) => repo.fullName.toLowerCase().includes(repoQuery.trim().toLowerCase()));
	const renderError = () => error === null ? null : (0, react.createElement)("p", {
		className: "sf-error",
		role: "alert"
	}, error);
	const renderNotice = () => notice === null ? null : (0, react.createElement)("p", {
		className: "sf-note",
		role: "status"
	}, notice);
	const renderPat = () => (0, react.createElement)("form", {
		className: "sf-field",
		onSubmit: (event) => {
			event.preventDefault();
			if (!busy) signInWithPat();
		}
	}, (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: "sf-github-pat"
	}, t("github.patLabel")), (0, react.createElement)("input", {
		id: "sf-github-pat",
		className: "sf-input",
		type: "password",
		autoComplete: "off",
		value: pat,
		placeholder: t("github.patPlaceholder"),
		onChange: (event) => setPat(event.target.value)
	}), (0, react.createElement)("p", { className: "sf-field-help" }, t("github.patHint")), (0, react.createElement)("div", { className: "sf-panel-foot" }, (0, react.createElement)("button", {
		type: "submit",
		className: "sf-btn sf-btn-primary",
		disabled: busy || pat.trim().length === 0
	}, t("github.saveToken")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: () => {
			setPat("");
			setView("summary");
		}
	}, t("github.back"))));
	const renderDevice = () => {
		if (flow === null) return null;
		return (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("p", { className: "sf-field-help" }, t("github.codeInstructions")), (0, react.createElement)("div", { className: "sf-github-code" }, (0, react.createElement)("code", null, flow.userCode), (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-secondary",
			onClick: () => void copyCode()
		}, t("github.copy")), (0, react.createElement)("a", {
			className: "sf-btn sf-btn-secondary",
			href: flow.verificationUri,
			target: "_blank",
			rel: "noreferrer"
		}, t("github.openGitHub"))), flow.expiresAt === null ? null : (0, react.createElement)("p", { className: "sf-field-help" }, t("github.codeExpiry", { time: formatExpiry(flow.expiresAt) })), flow.state === "pending" ? (0, react.createElement)("p", {
			className: "sf-note",
			role: "status"
		}, t("github.waiting")) : null, (0, react.createElement)("div", { className: "sf-panel-foot" }, (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-secondary",
			onClick: () => void cancelDeviceFlow()
		}, t("action.cancel"))));
	};
	const renderPicker = () => (0, react.createElement)("div", { className: "sf-field" }, connection !== null && connection.git.nested && connection.git.repositoryRoot !== null ? (0, react.createElement)("p", { className: "sf-field-help" }, `${t("github.gitRoot")}: ${connection.git.repositoryRoot}`) : null, (0, react.createElement)("input", {
		className: "sf-input",
		type: "search",
		value: repoQuery,
		placeholder: t("github.searchPlaceholder"),
		"aria-label": t("github.searchPlaceholder"),
		onChange: (event) => setRepoQuery(event.target.value)
	}), reposLoading && repos.length === 0 ? (0, react.createElement)("p", {
		className: "sf-note",
		role: "status"
	}, t("run.modelsLoading")) : (0, react.createElement)("div", {
		className: "sf-github-list",
		role: "radiogroup",
		"aria-label": t("github.pickerTitle")
	}, filteredRepos.length === 0 ? (0, react.createElement)("p", { className: "sf-note" }, t("github.noRepositories")) : filteredRepos.map((repo) => (0, react.createElement)("label", {
		key: repo.id,
		className: selected === repo.fullName ? "sf-github-row is-selected" : "sf-github-row"
	}, (0, react.createElement)("input", {
		type: "radio",
		name: "sf-github-repo",
		checked: selected === repo.fullName,
		onChange: () => {
			setSelected(repo.fullName);
			setPendingInit(null);
			setPendingReplace(null);
		}
	}), (0, react.createElement)("span", { className: "sf-github-row-main" }, (0, react.createElement)("span", { className: "sf-mono" }, repo.fullName), (0, react.createElement)("span", { className: "sf-github-row-meta" }, `${repo.private ? t("github.private") : t("github.public")} · ${repo.canPush ? t("github.push") : t("github.read")}${repo.archived ? ` · ${t("github.archived")}` : ""}`))))), hasMore ? (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		disabled: reposLoading,
		onClick: () => void loadRepos(repoPage + 1, true)
	}, t("github.loadMore")) : null, selectedRepo !== null && !selectedRepo.canPush ? (0, react.createElement)("p", { className: "sf-field-help" }, t("github.readOnlyWarning")) : null, showCreate ? (0, react.createElement)("div", { className: "sf-github-create" }, (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: "sf-github-new-name"
	}, t("github.newRepoName")), (0, react.createElement)("input", {
		id: "sf-github-new-name",
		className: "sf-input",
		value: newName,
		autoComplete: "off",
		onChange: (event) => setNewName(event.target.value)
	}), (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: "sf-github-new-description"
	}, t("github.newRepoDescription")), (0, react.createElement)("input", {
		id: "sf-github-new-description",
		className: "sf-input",
		value: newDescription,
		autoComplete: "off",
		onChange: (event) => setNewDescription(event.target.value)
	}), (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: "sf-github-new-visibility"
	}, t("github.newRepoVisibility")), (0, react.createElement)("select", {
		id: "sf-github-new-visibility",
		className: "sf-input",
		value: newPrivate ? "private" : "public",
		onChange: (event) => {
			const value = event.currentTarget.value;
			setNewPrivate(value === "private");
		}
	}, (0, react.createElement)("option", { value: "private" }, t("github.newRepoPrivate")), (0, react.createElement)("option", { value: "public" }, t("github.newRepoPublic"))), createError === null ? null : (0, react.createElement)("p", {
		className: "sf-error",
		role: "alert"
	}, createError), (0, react.createElement)("div", { className: "sf-panel-foot" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary",
		disabled: busy || newName.trim().length === 0,
		onClick: () => void createRepository()
	}, t("github.createRepository")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: () => setShowCreate(false)
	}, t("action.cancel")))) : (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: () => setShowCreate(true)
	}, t("github.createNewRepository")), pendingInit !== null ? (0, react.createElement)("div", { className: "sf-github-confirm" }, (0, react.createElement)("p", { className: "sf-field-help" }, t("github.initializeGitHint")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary",
		disabled: busy,
		onClick: () => void connect(pendingInit, { initGit: true })
	}, t("github.initializeGit"))) : null, pendingReplace !== null ? (0, react.createElement)("div", { className: "sf-github-confirm" }, (0, react.createElement)("p", { className: "sf-field-help" }, t("github.replaceOriginHint", {
		current: connection?.git.originUrl ?? "",
		target: `https://github.com/${pendingReplace.fullName}.git`
	})), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary",
		disabled: busy,
		onClick: () => void connect(pendingReplace, { replaceRemote: true })
	}, t("github.replaceOrigin"))) : null, (0, react.createElement)("div", { className: "sf-panel-foot" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary",
		disabled: busy || selectedRepo === null,
		onClick: () => {
			if (selectedRepo !== null) connect(selectedRepo);
		}
	}, t("github.connectSelected")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		disabled: busy || selectedRepo === null,
		onClick: () => {
			if (selectedRepo !== null) openClone(selectedRepo);
		}
	}, t("github.cloneRepository")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: () => setView("summary")
	}, t("github.back"))));
	const renderClone = () => {
		if (cloneRepo === null) return null;
		const destination = cloneParent.trim().length === 0 ? "" : `${cloneParent.trim().replace(/[\\/]+$/, "")}/${cloneFolder.trim().length === 0 ? cloneRepo.name : cloneFolder.trim()}`;
		return (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("p", { className: "sf-mono" }, cloneRepo.fullName), (0, react.createElement)("label", {
			className: "sf-field-label",
			htmlFor: "sf-github-clone-parent"
		}, t("github.cloneParent")), (0, react.createElement)("input", {
			id: "sf-github-clone-parent",
			className: "sf-input",
			value: cloneParent,
			autoComplete: "off",
			onChange: (event) => setCloneParent(event.target.value)
		}), (0, react.createElement)("label", {
			className: "sf-field-label",
			htmlFor: "sf-github-clone-folder"
		}, t("github.cloneFolder")), (0, react.createElement)("input", {
			id: "sf-github-clone-folder",
			className: "sf-input",
			value: cloneFolder,
			autoComplete: "off",
			onChange: (event) => setCloneFolder(event.target.value)
		}), destination.length === 0 ? null : (0, react.createElement)("p", { className: "sf-field-help" }, `${t("github.cloneDirectory")}: ${destination}`), (0, react.createElement)("p", { className: "sf-field-help" }, t("github.cloneParentHint")), cloneError === null ? null : (0, react.createElement)("p", {
			className: "sf-error",
			role: "alert"
		}, cloneError), cloneJob === null ? null : cloneJob.state === "running" ? (0, react.createElement)("p", {
			className: "sf-note",
			role: "status"
		}, t("github.cloneRunning")) : cloneJob.state === "succeeded" ? (0, react.createElement)("p", {
			className: "sf-note",
			role: "status"
		}, t("github.cloneSucceeded")) : cloneJob.state === "interrupted" ? (0, react.createElement)("p", {
			className: "sf-error",
			role: "alert"
		}, t("github.cloneInterrupted")) : (0, react.createElement)("p", {
			className: "sf-error",
			role: "alert"
		}, t("github.cloneFailed", { message: cloneJob.error ?? "" })), (0, react.createElement)("div", { className: "sf-panel-foot" }, (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-primary",
			disabled: busy || cloneParent.trim().length === 0 || cloneJob !== null && cloneJob.state === "running",
			onClick: () => void startClone()
		}, t("github.cloneStart")), (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-secondary",
			onClick: () => setView("summary")
		}, t("github.back"))));
	};
	const renderConnection = () => {
		if (connectionLoading) return (0, react.createElement)("p", {
			className: "sf-note",
			role: "status"
		}, t("run.modelsLoading"));
		if (connection === null) return null;
		const link = connection.link;
		return (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("div", { className: "sf-facts" }, connection.git.nested && connection.git.repositoryRoot !== null ? (0, react.createElement)("div", { className: "sf-fact sf-fact-wrap" }, (0, react.createElement)("dt", null, t("github.gitRoot")), (0, react.createElement)("dd", { className: "sf-mono" }, connection.git.repositoryRoot)) : null, (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("github.project")), (0, react.createElement)("dd", null, props.workspaceTitle)), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("github.repository")), (0, react.createElement)("dd", { className: "sf-mono" }, link === null ? t("github.notConnected") : link.repository.fullName)), link === null ? null : (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("github.baseBranch")), (0, react.createElement)("dd", { className: "sf-mono" }, link.repository.defaultBranch))), connection.requiresInit ? (0, react.createElement)("p", { className: "sf-field-help" }, t("github.notGitHint")) : null, connection.requiresReplaceRemote && link !== null ? (0, react.createElement)("p", { className: "sf-field-help" }, t("github.replaceOriginHint", {
			current: connection.git.originUrl ?? "",
			target: link.remote.url
		})) : null, (0, react.createElement)("div", { className: "sf-panel-foot" }, link === null ? [(0, react.createElement)("button", {
			key: "choose",
			type: "button",
			className: "sf-btn sf-btn-primary",
			onClick: openPicker
		}, t("github.chooseRepository")), (0, react.createElement)("button", {
			key: "clone",
			type: "button",
			className: "sf-btn sf-btn-secondary",
			onClick: openPicker
		}, t("github.cloneRepository"))] : [(0, react.createElement)("button", {
			key: "change",
			type: "button",
			className: "sf-btn sf-btn-secondary",
			onClick: openPicker
		}, t("github.changeRepository")), (0, react.createElement)("button", {
			key: "unlink",
			type: "button",
			className: "sf-btn sf-btn-secondary",
			disabled: busy,
			onClick: () => void unlink()
		}, t("github.unlink"))]));
	};
	const renderSummary = () => {
		if (authLoading) return (0, react.createElement)("p", {
			className: "sf-note",
			role: "status"
		}, t("run.modelsLoading"));
		if (auth === null) return null;
		if (!auth.signedIn) return (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("p", { className: "sf-field-help" }, t("github.signInPrompt")), (0, react.createElement)("div", { className: "sf-panel-foot" }, auth.deviceFlowAvailable ? (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-primary",
			disabled: busy,
			onClick: () => void startDeviceFlow()
		}, t("github.signInWithGitHub")) : null, (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-secondary",
			onClick: () => setView("pat")
		}, t("github.usePat"))));
		return (0, react.createElement)("div", { className: "sf-field" }, (0, react.createElement)("div", { className: "sf-facts" }, (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("github.account")), (0, react.createElement)("dd", { className: "sf-mono" }, auth.account === null ? "—" : `@${auth.account.login}`))), confirmDisconnect ? (0, react.createElement)("div", { className: "sf-github-confirm" }, (0, react.createElement)("p", { className: "sf-field-help" }, t("github.disconnectConfirm")), (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-primary",
			disabled: busy,
			onClick: () => void disconnect()
		}, t("github.disconnect")), (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-secondary",
			onClick: () => setConfirmDisconnect(false)
		}, t("action.cancel"))) : (0, react.createElement)("button", {
			type: "button",
			className: "sf-btn sf-btn-secondary",
			onClick: () => setConfirmDisconnect(true)
		}, t("github.disconnect")), renderConnection());
	};
	return (0, react.createElement)("div", {
		className: "sf-modal-backdrop",
		onClick: (event) => {
			if (event.target === event.currentTarget) props.onClose();
		}
	}, (0, react.createElement)("div", {
		className: "sf-panel sf-modal sf-modal-sm",
		role: "dialog",
		"aria-modal": true,
		"aria-labelledby": "sf-github-panel-heading"
	}, (0, react.createElement)("header", { className: "sf-modal-head" }, (0, react.createElement)("div", { className: "sf-modal-head-copy" }, (0, react.createElement)("h2", {
		className: "sf-modal-title",
		id: "sf-github-panel-heading"
	}, t(view === "picker" ? "github.pickerTitle" : view === "clone" ? "github.cloneTitle" : "github.title"))), (0, react.createElement)("button", {
		type: "button",
		className: "sf-modal-close",
		"aria-label": t("action.close"),
		onClick: props.onClose
	}, (0, react.createElement)(CloseIcon, { size: 14 }))), renderError(), renderNotice(), view === "pat" ? renderPat() : view === "device" ? renderDevice() : view === "picker" ? renderPicker() : view === "clone" ? renderClone() : renderSummary()));
}
// src/ui/run/RunsView.ts
const REVIEW_OUTCOME_KEYS = {
	pass: "run.review.outcome.pass",
	needs_revision: "run.review.outcome.needs_revision",
	failed: "run.review.outcome.failed",
	pending: "run.review.outcome.pending"
};
const RUN_TABS = [
	{
		id: "overview",
		label: "run.tab.overview"
	},
	{
		id: "tasks",
		label: "run.tab.tasks"
	},
	{
		id: "roles",
		label: "run.tab.roles"
	},
	{
		id: "evidence",
		label: "run.tab.evidence"
	}
];
const ROLE_LABEL_KEYS = /* @__PURE__ */ new Map([
	["planner", "run.role.planner"],
	["reviewer", "run.role.reviewer"],
	["implementer", "run.role.implementer"]
]);
const DELIVERY_STATUS_KEYS = /* @__PURE__ */ new Map([
	["pending", "run.deliveryStatus.pending"],
	["succeeded", "run.deliveryStatus.succeeded"],
	["failed", "run.deliveryStatus.failed"],
	["skipped", "run.deliveryStatus.skipped"]
]);
function workflowTemplateFor(detail) {
	if (detail.templateVersion >= 4) return detail.templateId === "full" ? FULL_TEMPLATE_V4 : LIGHT_TEMPLATE_V4;
	if (detail.templateVersion === 3) return detail.templateId === "full" ? FULL_TEMPLATE : LIGHT_TEMPLATE;
	return null;
}
function templateName(templateId) {
	return workflowTemplateName(templateId);
}
function reviewLabel(detail, t) {
	if (detail.reviewRequired !== true) return t(detail.templateId === "light" ? "run.review.notRequired" : "run.review.notApplicable");
	if (detail.reviewOutcome === null) return t("run.review.notRun");
	return t(REVIEW_OUTCOME_KEYS[detail.reviewOutcome]);
}
function runFactsBlock(detail, t) {
	const facts = [(0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.templateLabel")), (0, react.createElement)("dd", null, templateName(detail.templateId)))];
	if (detail.branch != null) facts.push((0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.branch")), (0, react.createElement)("dd", { className: "sf-mono" }, detail.branch)));
	if (detail.baseCommit != null) facts.push((0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.baseCommit")), (0, react.createElement)("dd", { className: "sf-mono" }, shortDigest(detail.baseCommit))));
	if (detail.headCommit != null) facts.push((0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.headCommit")), (0, react.createElement)("dd", { className: "sf-mono" }, shortDigest(detail.headCommit))));
	if (detail.plan != null) {
		const plan = detail.plan;
		facts.push((0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.revision")), (0, react.createElement)("dd", null, String(plan.revision))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.hash")), (0, react.createElement)("dd", { className: "sf-mono" }, shortDigest(plan.planHash))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.approval")), (0, react.createElement)("dd", null, t(planApprovalLabelKey(plan)))));
	}
	facts.push((0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.repairRounds")), (0, react.createElement)("dd", null, String(detail.repairRounds ?? 0))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.review")), (0, react.createElement)("dd", null, reviewLabel(detail, t))));
	return (0, react.createElement)("section", {
		className: "sf-run-facts",
		"aria-label": t("run.facts")
	}, (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.facts")), (0, react.createElement)("dl", { className: "sf-facts" }, facts), (detail.verification ?? []).length === 0 ? null : (0, react.createElement)("div", { className: "sf-verification" }, (0, react.createElement)("h5", { className: "sf-gates-title" }, t("run.verification")), (0, react.createElement)("ul", { className: "sf-verification-list" }, (detail.verification ?? []).map((command) => (0, react.createElement)("li", {
		key: command.id,
		className: "sf-verification-command sf-mono"
	}, `${command.id}: ${JSON.stringify(command.argv)}`)))));
}
function statusPill(state, t) {
	return (0, react.createElement)("span", { className: `sf-status is-${stateTone(state)}` }, t(stateLabelKey(state)));
}
function stagePill(state, t) {
	return (0, react.createElement)("span", { className: `sf-status is-${stageStateTone(state)}` }, t(stageStateLabelKey(state)));
}
function attemptPill(state, t) {
	return (0, react.createElement)("span", { className: `sf-status is-${attemptStateTone(state)}` }, t(attemptStateLabelKey(state)));
}
function workItemFor(run, workItems) {
	return workItems.find((workItem) => workItem.id === run.workItemId) ?? null;
}
function emptyView$1(t) {
	return (0, react.createElement)("div", { className: "sf-empty" }, (0, react.createElement)("span", {
		className: "sf-empty-mark",
		"aria-hidden": true
	}, (0, react.createElement)(RunsIcon, { size: 22 })), (0, react.createElement)("div", { className: "sf-empty-copy" }, (0, react.createElement)("h2", { className: "sf-empty-title" }, t("view.runsEmptyTitle")), (0, react.createElement)("p", { className: "sf-empty-text" }, t("view.runsEmptyBody"))));
}
function RunsView(props) {
	const { runs, t } = props;
	const [stageSelection, setStageSelection] = (0, react.useState)(null);
	const [cancelPending, setCancelPending] = (0, react.useState)(false);
	const [cancelError, setCancelError] = (0, react.useState)(null);
	const [tabSelection, setTabSelection] = (0, react.useState)(null);
	const [retryPending, setRetryPending] = (0, react.useState)(false);
	const [retryError, setRetryError] = (0, react.useState)(null);
	const selectedRun = runs.find((run) => run.id === props.selectedRunId) ?? runs[0] ?? null;
	const selectedDetail = selectedRun !== null && props.detail !== null && props.detail.id === selectedRun.id ? props.detail : null;
	const selectedStage = selectedStageFor(selectedDetail, stageSelection !== null && stageSelection.runId === selectedRun?.id ? stageSelection.stageId : null);
	const defaultTab = selectedDetail?.state === "awaiting_approval" ? "tasks" : "overview";
	const selectedTab = tabSelection !== null && tabSelection.runId === selectedRun?.id ? tabSelection.tab : defaultTab;
	const cancelRun = (runId) => {
		if (cancelPending) return;
		setCancelPending(true);
		setCancelError(null);
		props.onCancelRun(runId).catch((cause) => {
			setCancelError(t("run.cancelError", { message: cause instanceof Error ? cause.message : String(cause) }));
			if (cause instanceof HostRunClientError && cause.code === "stale-revision") props.onRetry();
		}).finally(() => setCancelPending(false));
	};
	const retryDelivery = (runId) => {
		if (retryPending) return;
		setRetryPending(true);
		setRetryError(null);
		props.onRetryDelivery(runId).catch((cause) => {
			setRetryError(cause instanceof Error ? cause.message : String(cause));
		}).finally(() => setRetryPending(false));
	};
	return (0, react.createElement)("div", { className: "sf-runs-view" }, props.legacyRunCount > 0 ? (0, react.createElement)("p", {
		className: "sf-note sf-legacy-notice",
		role: "status"
	}, t("run.legacyNotice")) : null, props.unavailable ? (0, react.createElement)("div", {
		className: "sf-banner",
		role: "status"
	}, (0, react.createElement)("span", null, t(props.retrying ? "run.hostUnavailableRetrying" : "run.hostUnavailable")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: props.onRetry
	}, t("action.retry"))) : null, runs.length === 0 ? props.loading ? (0, react.createElement)("p", {
		className: "sf-note",
		role: "status"
	}, t("run.loading")) : props.loaded ? emptyView$1(t) : (0, react.createElement)("p", {
		className: "sf-note",
		role: "status"
	}, t(props.unavailable ? "run.hostUnavailable" : "run.loading")) : (0, react.createElement)("div", { className: "sf-layout" }, (0, react.createElement)("section", {
		className: "sf-stack",
		"aria-labelledby": "sf-run-list-heading"
	}, (0, react.createElement)("h2", {
		className: "sf-rail-heading",
		id: "sf-run-list-heading"
	}, t("run.listLabel")), runs.map((run) => runCard(run, selectedRun?.id === run.id, props))), selectedRun === null ? null : runPanel(selectedRun, selectedDetail, selectedStage, (stageId) => setStageSelection({
		runId: selectedRun.id,
		stageId
	}), cancelRun, cancelPending, cancelError, selectedTab, (tab) => setTabSelection({
		runId: selectedRun.id,
		tab
	}), retryDelivery, retryPending, retryError, props)));
}
function selectedStageFor(detail, selectedStageId) {
	if (detail === null) return null;
	const explicit = selectedStageId === null ? void 0 : detail.stages.find((stage) => stage.id === selectedStageId);
	const active = detail.activeStageId === null ? void 0 : detail.stages.find((stage) => stage.id === detail.activeStageId);
	return explicit ?? active ?? detail.stages[0] ?? null;
}
function runCard(run, selected, props) {
	const { t } = props;
	const workItem = workItemFor(run, props.workItems);
	return (0, react.createElement)("button", {
		key: run.id,
		type: "button",
		className: selected ? "sf-card sf-run-card is-selected" : "sf-card sf-run-card",
		"aria-pressed": selected,
		onClick: () => props.onSelectRun(run.id)
	}, (0, react.createElement)("span", { className: "sf-card-top" }, (0, react.createElement)("span", { className: "sf-card-ref" }, t("run.runRef", { number: String(run.number) })), statusPill(run.state, t)), workItem === null ? (0, react.createElement)("span", { className: "sf-card-title-line" }, (0, react.createElement)("span", { className: "sf-card-title-text" }, t("workItem.unavailable"))) : (0, react.createElement)("span", { className: "sf-card-title-line" }, (0, react.createElement)("span", { className: "sf-card-ref" }, t("workItem.ref", { number: String(workItem.number) })), (0, react.createElement)("span", {
		className: "sf-meta-sep",
		"aria-hidden": true
	}, "|"), (0, react.createElement)("span", { className: "sf-card-title-text" }, workItem.title)), (0, react.createElement)("span", { className: "sf-card-meta" }, (0, react.createElement)("span", null, templateName(run.templateId)), (0, react.createElement)("span", {
		className: "sf-meta-sep",
		"aria-hidden": true
	}, "·"), (0, react.createElement)("span", null, t("run.stageCount", { count: String(run.stageCount) })), (0, react.createElement)("span", {
		className: "sf-meta-sep",
		"aria-hidden": true
	}, "·"), (0, react.createElement)("span", null, relativeAge(run.createdAt, t))));
}
function githubFactsBlock(detail, retryPending, retryError, onRetryDelivery, t) {
	const delivery = detail.delivery ?? null;
	const github = detail.github ?? null;
	if (delivery === null && github === null) return null;
	const facts = [];
	if (delivery !== null) facts.push((0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.deliveryMode")), (0, react.createElement)("dd", null, t(delivery.mode === "github-pr" ? "run.delivery.githubPr" : "run.delivery.local"))));
	const pullRequest = github?.pullRequest ?? null;
	if (pullRequest !== null) facts.push((0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.pullRequest")), (0, react.createElement)("dd", null, (0, react.createElement)("a", {
		href: pullRequest.url,
		target: "_blank",
		rel: "noreferrer"
	}, `#${String(pullRequest.number)} (${pullRequest.state})`))));
	const deliveryState = github?.delivery ?? null;
	if (deliveryState !== null) {
		const statusKey = DELIVERY_STATUS_KEYS.get(deliveryState.status);
		facts.push((0, react.createElement)("div", { className: "sf-fact sf-fact-wrap" }, (0, react.createElement)("dt", null, t("run.deliveryStatus")), (0, react.createElement)("dd", null, `${statusKey === void 0 ? deliveryState.status : t(statusKey)}${deliveryState.message === null ? "" : `: ${deliveryState.message}`}`)));
	}
	const canRetry = detail.state === "completed" && delivery?.mode === "github-pr" && deliveryState?.status === "failed";
	return (0, react.createElement)("section", {
		className: "sf-run-facts",
		"aria-label": t("run.deliveryLabel")
	}, (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.deliveryLabel")), (0, react.createElement)("dl", { className: "sf-facts" }, facts), canRetry ? (0, react.createElement)("div", { className: "sf-run-head-actions" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		disabled: retryPending,
		"aria-busy": retryPending,
		onClick: onRetryDelivery
	}, t("run.retryDelivery"))) : null, retryError === null ? null : (0, react.createElement)("p", {
		className: "sf-error",
		role: "alert"
	}, retryError));
}
function rolesBlock(detail, t) {
	const template = workflowTemplateFor(detail);
	const workflowCards = [];
	if (template !== null) for (const role of template.roles) {
		const labelKey = ROLE_LABEL_KEYS.get(role.id);
		const label = labelKey === void 0 ? role.id : t(labelKey);
		const stageNames = [];
		for (const stage of template.stages) if (stage.role === role.id) stageNames.push(stage.name);
		const model = detail.agentModels?.[role.id];
		workflowCards.push((0, react.createElement)("li", {
			key: role.id,
			className: "sf-plan-role"
		}, (0, react.createElement)("div", { className: "sf-plan-role-row" }, (0, react.createElement)("span", { className: "sf-plan-role-name" }, label)), (0, react.createElement)("dl", { className: "sf-facts" }, (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.roleStages")), (0, react.createElement)("dd", null, stageNames.length === 0 ? "—" : stageNames.join(", "))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.preset")), (0, react.createElement)("dd", { className: "sf-mono" }, role.preset)), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.model")), (0, react.createElement)("dd", { className: "sf-mono" }, model === void 0 ? t("run.modelDefault") : modelLabel(detail, model) || model))), (0, react.createElement)("details", { className: "sf-plan-role-details" }, (0, react.createElement)("summary", null, t("run.plan.instructions")), (0, react.createElement)("pre", { className: "sf-plan-instructions-body" }, role.instructions))));
	}
	const plan = detail.plan;
	const planRoles = plan?.graph.roles ?? [];
	const modelKeys = new Set((detail.planSupport?.models ?? []).map((model) => `${model.provider}/${model.model}`));
	const taskCards = [];
	for (const role of planRoles) {
		const usedBy = [];
		if (plan !== null && plan !== void 0) {
			for (const node of plan.graph.tasks) if (node.role === role.id) usedBy.push(node.id);
		}
		const model = plan?.roleModels[role.id];
		const violation = planRoleViolation(role, model, detail.planSupport, modelKeys);
		taskCards.push((0, react.createElement)("li", {
			key: role.id,
			className: "sf-plan-role"
		}, (0, react.createElement)("div", { className: "sf-plan-role-row" }, (0, react.createElement)("span", { className: "sf-plan-role-name" }, `${role.name} (${role.id})`)), (0, react.createElement)("dl", { className: "sf-facts" }, (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.roleUsedBy")), (0, react.createElement)("dd", { className: "sf-mono" }, usedBy.length === 0 ? "—" : usedBy.join(", "))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.capability")), (0, react.createElement)("dd", { className: "sf-mono" }, role.capability)), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.model")), (0, react.createElement)("dd", { className: "sf-mono" }, model === void 0 ? t("run.modelDefault") : modelLabel(detail, model) || model))), violation === null ? null : (0, react.createElement)("p", {
			className: "sf-error",
			role: "status"
		}, t(planRoleViolationLabelKey(violation))), (0, react.createElement)("details", { className: "sf-plan-role-details" }, (0, react.createElement)("summary", null, t("run.plan.instructions")), (0, react.createElement)("pre", { className: "sf-plan-instructions-body" }, role.instructions))));
	}
	return (0, react.createElement)("section", {
		className: "sf-run-facts",
		"aria-label": t("run.rolesAndModels")
	}, (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.workflowRoles")), (0, react.createElement)("ul", { className: "sf-plan-role-list" }, workflowCards), (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.taskRoles")), planRoles.length === 0 ? (0, react.createElement)("p", { className: "sf-hint" }, t("run.plan.none")) : (0, react.createElement)("ul", { className: "sf-plan-role-list" }, taskCards));
}
function runPanel(run, detail, stage, onSelectStage, onCancel, cancelPending, cancelError, selectedTab, onSelectTab, onRetryDelivery, retryPending, retryError, props) {
	const { t } = props;
	const workItem = workItemFor(run, props.workItems);
	const blocked = detail?.blocked ?? run.blocked;
	return (0, react.createElement)("article", {
		className: "sf-panel sf-run-panel",
		"aria-label": t("run.panelLabel")
	}, (0, react.createElement)("header", { className: "sf-run-head" }, (0, react.createElement)("div", { className: "sf-run-head-copy" }, (0, react.createElement)("p", { className: "sf-kicker sf-mono" }, t("run.runRef", { number: String(run.number) })), (0, react.createElement)("h2", { className: "sf-run-heading" }, workItem === null ? t("workItem.unavailable") : `${t("workItem.ref", { number: String(workItem.number) })} · ${workItem.title}`)), (0, react.createElement)("div", { className: "sf-run-head-actions" }, statusPill(run.state, t), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: props.onRetry
	}, t("action.refresh")), isCancellableRunState(run.state) ? (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		disabled: cancelPending,
		"aria-busy": cancelPending,
		onClick: () => onCancel(run.id)
	}, t("run.cancel")) : null)), cancelError === null ? null : (0, react.createElement)("p", {
		className: "sf-error",
		role: "alert"
	}, cancelError), blocked === null ? null : (0, react.createElement)("div", {
		className: "sf-blocked",
		role: "status"
	}, (0, react.createElement)("span", { className: "sf-status is-blocked" }, t(blockLabelKey(blocked.code))), (0, react.createElement)("span", { className: "sf-blocked-message" }, blocked.message)), detail === null ? props.detailLoading ? (0, react.createElement)("p", { className: "sf-note" }, t("run.loading")) : null : (0, react.createElement)("div", { className: "sf-run-detail" }, (0, react.createElement)("div", {
		className: "sf-tabs",
		role: "tablist",
		"aria-label": t("run.panelLabel")
	}, RUN_TABS.map((tab) => (0, react.createElement)("button", {
		key: tab.id,
		type: "button",
		role: "tab",
		"aria-selected": selectedTab === tab.id,
		className: selectedTab === tab.id ? "sf-tab is-selected" : "sf-tab",
		onClick: () => onSelectTab(tab.id)
	}, t(tab.label)))), selectedTab === "overview" ? [
		sessionFact(detail, props.sessionCatalog, props.onOpenSession, t),
		runFactsBlock(detail, t),
		githubFactsBlock(detail, retryPending, retryError, () => onRetryDelivery(run.id), t),
		pipelineBlock(detail, stage, onSelectStage, t),
		stage === null ? null : stageInspector(detail, stage, t),
		artifactsBlock(detail, t)
	] : selectedTab === "tasks" ? [detail.state === "awaiting_approval" && detail.plan != null ? (0, react.createElement)(planApprovalPanel, {
		run,
		detail,
		t,
		onDecidePlan: props.onDecidePlan,
		onSetPlanRoleModels: props.onSetPlanRoleModels
	}) : null, planTasksBlock(detail, t)] : selectedTab === "roles" ? [rolesBlock(detail, t)] : [artifactsBlock(detail, t), stage === null ? null : stageInspector(detail, stage, t)]));
}
function sessionFact(detail, catalog, onOpenSession, t) {
	const resolution = resolveRunSession(catalog, detail);
	const title = resolution.kind === "pending-new" ? t("run.sessionPending") : resolution.kind === "live" ? resolution.title : t("run.sessionUnavailable");
	const sessionId = resolution.kind === "pending-new" ? null : resolution.sessionId;
	return (0, react.createElement)("section", {
		className: "sf-session-fact",
		"aria-label": t("run.rootSession")
	}, (0, react.createElement)("div", { className: "sf-session-fact-copy" }, (0, react.createElement)("span", { className: "sf-session-fact-label" }, t("run.rootSession")), (0, react.createElement)("span", { className: resolution.kind === "unavailable" ? "sf-session-fact-title is-unavailable" : "sf-session-fact-title" }, title), sessionId === null ? null : (0, react.createElement)("span", { className: "sf-session-fact-id sf-mono" }, sessionId)), resolution.kind === "live" ? (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary sf-session-open",
		onClick: () => onOpenSession(resolution.sessionId)
	}, t("run.sessionOpen")) : null);
}
function pipelineBlock(detail, stage, onSelectStage, t) {
	return (0, react.createElement)("section", {
		className: "sf-pipeline-block",
		"aria-label": t("run.pipelineLabel")
	}, (0, react.createElement)("div", { className: "sf-block-head" }, (0, react.createElement)("h3", { className: "sf-block-title" }, t("run.pipeline")), (0, react.createElement)("span", { className: "sf-block-meta" }, t("run.pipelineComplete", {
		done: String(detail.passedStageCount),
		total: String(detail.stageCount)
	}))), (0, react.createElement)("div", {
		className: "sf-pipeline",
		role: "group",
		"aria-label": t("run.pipelineLabel")
	}, detail.stages.map((stageEntry) => (0, react.createElement)("button", {
		key: stageEntry.id,
		type: "button",
		className: `sf-stage-step is-${stageStateTone(stageEntry.state)}`,
		"aria-pressed": stage !== null && stageEntry.id === stage.id,
		"aria-label": t("run.stageAria", {
			name: stageEntry.name,
			state: t(stageStateLabelKey(stageEntry.state))
		}),
		onClick: () => onSelectStage(stageEntry.id)
	}, (0, react.createElement)("span", {
		className: "sf-step-mark",
		"aria-hidden": true
	}, stageEntry.state === "passed" ? (0, react.createElement)(CheckIcon, { size: 10 }) : null), (0, react.createElement)("span", null, stageEntry.name)))));
}
function stageInspector(detail, stage, t) {
	const index = detail.stages.findIndex((entry) => entry.id === stage.id);
	const attempts = detail.attempts.filter((attempt) => attempt.stageId === stage.id);
	return (0, react.createElement)("section", {
		className: "sf-stage-area",
		"aria-label": t("run.stageDetails")
	}, (0, react.createElement)("header", { className: "sf-stage-head" }, (0, react.createElement)("div", { className: "sf-stage-head-copy" }, (0, react.createElement)("p", { className: "sf-kicker" }, t("run.stagePosition", {
		index: String(index + 1),
		total: String(detail.stageCount)
	})), (0, react.createElement)("h3", { className: "sf-stage-title" }, stage.name)), stagePill(stage.state, t)), (0, react.createElement)("p", { className: "sf-stage-desc" }, stage.description), (0, react.createElement)("dl", { className: "sf-facts" }, (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.stageOutput")), (0, react.createElement)("dd", { className: "sf-mono" }, stage.output)), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.attempts")), (0, react.createElement)("dd", null, String(stage.attemptCount)))), (0, react.createElement)("section", {
		className: "sf-attempts",
		"aria-label": t("run.attempts")
	}, (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.attempts")), attempts.length === 0 ? (0, react.createElement)("p", { className: "sf-hint" }, t("run.noAttempts")) : attempts.map((attempt) => attemptCard(attempt, t))));
}
function attemptCard(attempt, t) {
	return (0, react.createElement)("article", {
		key: attempt.id,
		className: "sf-attempt"
	}, (0, react.createElement)("div", { className: "sf-attempt-head" }, (0, react.createElement)("span", { className: "sf-attempt-ref sf-mono" }, t("run.attempt", { number: String(attempt.number) })), attemptPill(attempt.state, t)), attempt.failure === null ? null : (0, react.createElement)("p", { className: "sf-error sf-attempt-failure" }, (0, react.createElement)("span", { className: "sf-failure-code" }, t(failureLabelKey(attempt.failure.code))), (0, react.createElement)("span", null, attempt.failure.message)), attempt.gateResults.length === 0 ? null : (0, react.createElement)("div", { className: "sf-gates" }, (0, react.createElement)("h5", { className: "sf-gates-title" }, t("run.gateOutcomes")), attempt.gateResults.map((gate) => gateRow(gate, t))));
}
function gateRow(gate, t) {
	return (0, react.createElement)("div", {
		key: gate.gateId,
		className: "sf-gate"
	}, (0, react.createElement)("div", { className: "sf-gate-head" }, (0, react.createElement)("span", { className: "sf-gate-id sf-mono" }, gate.gateId), (0, react.createElement)("span", { className: "sf-gate-type" }, t(gateTypeLabelKey(gate.type))), (0, react.createElement)("span", { className: `sf-status is-${gateStatusTone(gate.status)}` }, t(gateStatusLabelKey(gate.status)))), gate.reasons.length === 0 ? null : (0, react.createElement)("ul", { className: "sf-gate-reasons" }, gate.reasons.map((reason, index) => (0, react.createElement)("li", { key: String(index) }, reason))));
}
function artifactsBlock(detail, t) {
	return (0, react.createElement)("section", {
		className: "sf-artifacts",
		"aria-label": t("run.artifacts")
	}, (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.artifacts")), detail.artifacts.length === 0 ? (0, react.createElement)("p", { className: "sf-hint" }, t("run.noArtifacts")) : (0, react.createElement)("ul", { className: "sf-artifact-list" }, detail.artifacts.map((artifact) => (0, react.createElement)("li", {
		key: `${artifact.id}:${artifact.attemptId}:${artifact.acceptedAt}`,
		className: "sf-artifact"
	}, (0, react.createElement)("span", { className: "sf-artifact-name sf-mono" }, artifact.name), artifact.superseded === true ? (0, react.createElement)("span", { className: "sf-status is-cancelled sf-artifact-superseded" }, t("run.artifactSuperseded")) : null, (0, react.createElement)("dl", { className: "sf-artifact-facts" }, (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.artifactHash")), (0, react.createElement)("dd", { className: "sf-mono" }, shortDigest(artifact.sha256))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.artifactBytes")), (0, react.createElement)("dd", null, t("run.bytes", { count: String(artifact.bytes) }))))))));
}
function roleOf(plan, roleId) {
	return plan.graph.roles.find((role) => role.id === roleId) ?? null;
}
function modelLabel(detail, key) {
	if (key === void 0) return "";
	const option = detail.planSupport?.models.find((model) => `${model.provider}/${model.model}` === key);
	return option === void 0 ? key : option.name !== void 0 ? `${option.name} (${key})` : key;
}
function planApprovalPanel(props) {
	const { run, detail, t } = props;
	const [reason, setReason] = (0, react.useState)("");
	const [disapproveOpen, setDisapproveOpen] = (0, react.useState)(false);
	const [pending, setPending] = (0, react.useState)(false);
	const [error, setError] = (0, react.useState)(null);
	const reasonRef = (0, react.useRef)(null);
	(0, react.useEffect)(() => {
		if (disapproveOpen) reasonRef.current?.focus();
	}, [disapproveOpen]);
	const plan = detail.plan;
	if (plan === null || plan.requestId === null) return null;
	const request = {
		requestId: plan.requestId,
		planRevision: plan.revision,
		planHash: plan.planHash
	};
	const models = detail.planSupport?.models ?? [];
	const modelKeys = new Set(models.map((model) => `${model.provider}/${model.model}`));
	const usedRoleIds = new Set(plan.graph.tasks.map((node) => node.role));
	const roles = plan.graph.roles.filter((role) => usedRoleIds.has(role.id));
	const violationFor = (role) => planRoleViolation(role, plan.roleModels[role.id], detail.planSupport, modelKeys);
	const invalidRoles = roles.filter((role) => violationFor(role) !== null);
	const canApprove = models.length > 0 && invalidRoles.length === 0;
	const trimmedReason = reason.trim();
	const act = (work) => {
		if (pending) return;
		setPending(true);
		setError(null);
		work().catch((cause) => {
			setError(t("run.plan.error", { message: cause instanceof Error ? cause.message : String(cause) }));
		}).finally(() => setPending(false));
	};
	const approve = () => {
		act(() => props.onDecidePlan(run.id, {
			...request,
			outcome: "approve"
		}));
	};
	const requestChanges = () => {
		act(() => {
			if (trimmedReason.length === 0) return Promise.resolve();
			return props.onDecidePlan(run.id, {
				...request,
				outcome: "request_changes",
				message: trimmedReason
			});
		});
	};
	const cancelRun = () => {
		act(() => {
			if (trimmedReason.length === 0) return Promise.resolve();
			return props.onDecidePlan(run.id, {
				...request,
				outcome: "reject",
				message: trimmedReason
			});
		});
	};
	const setModel = (roleId, value) => {
		if (pending) return;
		act(() => props.onSetPlanRoleModels(run.id, {
			...request,
			roleModels: {
				...plan.roleModels,
				[roleId]: value
			}
		}));
	};
	const taskItems = plan.graph.tasks.map((node) => {
		const role = roleOf(plan, node.role);
		const record = detail.tasks.find((task) => task.id === node.id) ?? null;
		const limits = {
			attempts: node.limits?.maxAttempts ?? 3,
			ms: node.limits?.maxAttemptMs ?? 9e5
		};
		return (0, react.createElement)("li", {
			key: node.id,
			className: "sf-attempt sf-plan-task"
		}, (0, react.createElement)("div", { className: "sf-attempt-head" }, (0, react.createElement)("span", { className: "sf-attempt-ref sf-mono" }, `${node.id} · ${node.title}`), record === null ? null : (0, react.createElement)("span", { className: `sf-status is-${taskStateTone(record.state)}` }, t(taskStateLabelKey(record.state)))), (0, react.createElement)("dl", { className: "sf-facts" }, (0, react.createElement)("div", { className: "sf-fact sf-fact-wrap" }, (0, react.createElement)("dt", null, t("run.plan.description")), (0, react.createElement)("dd", { title: node.description }, node.description)), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.role")), (0, react.createElement)("dd", null, role === null ? node.role : role.name)), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.dependencies")), (0, react.createElement)("dd", {
			className: "sf-mono",
			title: node.dependsOn.join(", ")
		}, node.dependsOn.length === 0 ? t("run.plan.none") : node.dependsOn.join(", "))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.writeScope")), (0, react.createElement)("dd", {
			className: "sf-mono",
			title: node.writeScope.join(", ")
		}, node.writeScope.length === 0 ? t("run.plan.none") : node.writeScope.join(", "))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.checks")), (0, react.createElement)("dd", {
			className: "sf-mono",
			title: node.checks.join(", ")
		}, node.checks.length === 0 ? t("run.plan.none") : node.checks.join(", "))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.limits")), (0, react.createElement)("dd", { className: "sf-mono" }, `${String(limits.attempts)} × ${String(limits.ms)} ms`))), node.acceptance.length === 0 ? null : (0, react.createElement)("div", { className: "sf-plan-acceptance" }, (0, react.createElement)("span", { className: "sf-gates-title" }, t("run.plan.acceptance")), (0, react.createElement)("ul", { className: "sf-gate-reasons" }, node.acceptance.map((item, index) => (0, react.createElement)("li", { key: String(index) }, item)))));
	});
	const edges = plan.graph.tasks.flatMap((node) => node.dependsOn.map((dependency) => `${dependency} → ${node.id}`));
	const roleRows = roles.map((role) => {
		const selected = plan.roleModels[role.id] ?? "";
		const selectedSupported = modelKeys.has(selected);
		const violation = violationFor(role);
		const options = models.map((model) => {
			const key = `${model.provider}/${model.model}`;
			return (0, react.createElement)("option", {
				key,
				value: key
			}, model.name !== void 0 ? `${model.name} (${key})` : key);
		});
		return (0, react.createElement)("li", {
			key: role.id,
			className: "sf-plan-role"
		}, (0, react.createElement)("div", { className: "sf-plan-role-row" }, (0, react.createElement)("span", { className: "sf-plan-role-name" }, role.name), (0, react.createElement)("label", { className: "sf-plan-model" }, (0, react.createElement)("span", { className: "sf-hint" }, t("run.plan.model")), (0, react.createElement)("select", {
			className: "sf-select",
			value: selected,
			disabled: models.length === 0,
			"aria-label": `${t("run.plan.model")}: ${role.name}`,
			"aria-busy": pending,
			onChange: (event) => setModel(role.id, event.target.value)
		}, selectedSupported ? null : (0, react.createElement)("option", { value: selected }, modelLabel(detail, selected) || "—"), options))), violation === null ? null : (0, react.createElement)("p", {
			className: "sf-error sf-plan-role-error",
			role: "status"
		}, `${role.name}: ${t(planRoleViolationLabelKey(violation))}`), (0, react.createElement)("details", { className: "sf-plan-role-details" }, (0, react.createElement)("summary", null, t("run.plan.roleDetails")), (0, react.createElement)("p", { className: "sf-hint" }, role.description), (0, react.createElement)("dl", { className: "sf-facts" }, (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.preset")), (0, react.createElement)("dd", { className: "sf-mono" }, role.preset)), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.capability")), (0, react.createElement)("dd", { className: "sf-mono" }, role.capability))), (0, react.createElement)("div", { className: "sf-plan-instructions" }, (0, react.createElement)("span", { className: "sf-gates-title" }, t("run.plan.instructions")), (0, react.createElement)("pre", { className: "sf-plan-instructions-body" }, role.instructions))));
	});
	return (0, react.createElement)("section", {
		className: "sf-plan-approval",
		"aria-label": t("run.plan.title")
	}, (0, react.createElement)("header", { className: "sf-block-head" }, (0, react.createElement)("h3", { className: "sf-block-title" }, t("run.plan.title")), (0, react.createElement)("span", { className: "sf-block-meta sf-mono" }, `v${String(plan.revision)} · ${shortDigest(plan.planHash)}`)), (0, react.createElement)("p", { className: "sf-field-help" }, t("run.plan.awaitingHint")), (0, react.createElement)("div", { className: "sf-plan-tasks" }, (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.plan.tasksPreview")), (0, react.createElement)("ul", { className: "sf-attempts" }, taskItems), edges.length === 0 ? null : (0, react.createElement)("div", { className: "sf-plan-edges" }, (0, react.createElement)("span", { className: "sf-gates-title" }, t("run.plan.edges")), (0, react.createElement)("span", { className: "sf-mono" }, edges.join(" · ")))), (0, react.createElement)("div", { className: "sf-run-head-actions sf-plan-actions" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary",
		disabled: pending || !canApprove,
		onClick: approve
	}, t("run.plan.approve")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		disabled: pending || disapproveOpen,
		"aria-expanded": disapproveOpen,
		onClick: () => setDisapproveOpen(true)
	}, t("run.plan.disapprove"))), canApprove ? null : (0, react.createElement)("p", {
		className: "sf-error",
		role: "status"
	}, t("run.plan.invalid")), disapproveOpen ? (0, react.createElement)("div", { className: "sf-plan-disapprove" }, (0, react.createElement)("p", { className: "sf-hint" }, t("run.plan.disapproveHint")), (0, react.createElement)("label", {
		className: "sf-field-label",
		htmlFor: `sf-plan-reason-${run.id}`
	}, t("run.plan.reasonLabel")), (0, react.createElement)("textarea", {
		id: `sf-plan-reason-${run.id}`,
		ref: reasonRef,
		className: "sf-textarea",
		value: reason,
		placeholder: t("run.plan.reasonPlaceholder"),
		onChange: (event) => setReason(event.target.value)
	}), (0, react.createElement)("div", { className: "sf-run-head-actions" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary",
		disabled: pending || trimmedReason.length === 0,
		onClick: requestChanges
	}, t("run.plan.requestChanges")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		disabled: pending || trimmedReason.length === 0,
		onClick: cancelRun
	}, t("run.plan.cancelRun")), (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		disabled: pending,
		onClick: () => setDisapproveOpen(false)
	}, t("run.plan.back")))) : null, error === null ? null : (0, react.createElement)("p", {
		className: "sf-error",
		role: "alert"
	}, error), (0, react.createElement)("div", { className: "sf-plan-roles" }, (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.plan.roles")), (0, react.createElement)("ul", { className: "sf-plan-role-list" }, roleRows)));
}
function planTasksBlock(detail, t) {
	if (detail.plan == null || (detail.tasks ?? []).length === 0) return null;
	const plan = detail.plan;
	return (0, react.createElement)("section", {
		className: "sf-plan-progress",
		"aria-label": t("run.plan.tasksProgress")
	}, (0, react.createElement)("h4", { className: "sf-section-title" }, t("run.plan.tasksProgress")), (detail.tasks ?? []).map((task) => {
		const node = plan.graph.tasks.find((candidate) => candidate.id === task.id);
		const role = roleOf(plan, node?.role ?? "");
		const attempts = (detail.taskAttempts ?? []).filter((attempt) => attempt.taskId === task.id);
		return (0, react.createElement)("article", {
			key: task.id,
			className: "sf-attempt sf-plan-progress-task"
		}, (0, react.createElement)("div", { className: "sf-attempt-head" }, (0, react.createElement)("span", { className: "sf-attempt-ref sf-mono" }, node === void 0 ? task.id : `${task.id} · ${node.title}`), (0, react.createElement)("span", { className: `sf-status is-${taskStateTone(task.state)}` }, t(taskStateLabelKey(task.state)))), (0, react.createElement)("dl", { className: "sf-facts" }, (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.role")), (0, react.createElement)("dd", null, role === null ? "—" : role.name)), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.model")), (0, react.createElement)("dd", { className: "sf-mono" }, modelLabel(detail, node === void 0 ? void 0 : plan.roleModels[node.role]) || "—")), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.mergeState")), (0, react.createElement)("dd", {
			className: "sf-mono",
			title: task.merge.commitId ?? void 0
		}, t(taskMergeLabelKey(task.merge.state)))), (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.plan.commit")), (0, react.createElement)("dd", { className: "sf-mono" }, task.acceptedCommitId === null ? "—" : shortDigest(task.acceptedCommitId))), task.branch === null ? null : (0, react.createElement)("div", { className: "sf-fact" }, (0, react.createElement)("dt", null, t("run.branch")), (0, react.createElement)("dd", { className: "sf-mono" }, task.branch))), task.feedback === null ? null : (0, react.createElement)("p", { className: "sf-hint sf-plan-task-feedback" }, task.feedback), attempts.length === 0 ? null : (0, react.createElement)("div", { className: "sf-plan-task-attempts" }, (0, react.createElement)("span", { className: "sf-gates-title" }, t("run.plan.taskAttempts")), attempts.map((attempt) => (0, react.createElement)("div", {
			key: attempt.id,
			className: "sf-attempt"
		}, (0, react.createElement)("div", { className: "sf-attempt-head" }, (0, react.createElement)("span", { className: "sf-attempt-ref sf-mono" }, t("run.plan.taskAttempt", { number: String(attempt.number) })), attemptPill(attempt.state, t)), (0, react.createElement)("p", { className: "sf-hint" }, `${roleOf(plan, attempt.roleId)?.name ?? attempt.roleId} · ${modelLabel(detail, attempt.model) || attempt.model} · ${t("run.plan.duration", { seconds: String(Math.max(0, Math.round(attempt.durationMs / 1e3))) })}${attempt.usage === null || attempt.usage === void 0 ? "" : ` · ${String(attempt.usage.inputTokens)}/${String(attempt.usage.outputTokens)} ${t("run.plan.tokens")}`}`), attempt.summary === null || attempt.summary.length === 0 ? null : (0, react.createElement)("p", { className: "sf-hint" }, `${t("run.plan.attemptSummary")}: ${attempt.summary}`), attempt.commitId === null ? null : (0, react.createElement)("p", { className: "sf-hint sf-mono" }, `${t("run.plan.commit")}: ${shortDigest(attempt.commitId)}`), attempt.childSessionId === null ? null : (0, react.createElement)("p", { className: "sf-hint sf-mono" }, `${t("run.plan.childSession")}: ${attempt.childSessionId}`), attempt.gateResults.length === 0 ? null : (0, react.createElement)("div", { className: "sf-gates" }, (0, react.createElement)("h5", { className: "sf-gates-title" }, t("run.gateOutcomes")), attempt.gateResults.map((gate) => gateRow(gate, t))), attempt.failure === null ? null : (0, react.createElement)("p", { className: "sf-error sf-attempt-failure" }, (0, react.createElement)("span", { className: "sf-failure-code" }, t(failureLabelKey(attempt.failure.code))), (0, react.createElement)("span", null, attempt.failure.message))))));
	}));
}
// src/ui/run/legacyRunStorage.ts
/**
* Read-only view of the preserved browser-local v1 runs.
*
* The live page no longer composes the v1 run store. Earlier runs stay in
* browser storage; the Runs view only shows a notice when this workspace has
* any. Nothing here imports, writes, or starts a legacy record.
*/
/** Browser-local storage key prefix of the v1 run records. */
const LEGACY_RUN_STORAGE_PREFIX = "dsh-agentic-software-factory.runs";
/** Browser-local storage key of a workspace's preserved v1 runs. */
function legacyRunStorageKey(workspaceId) {
	return `${LEGACY_RUN_STORAGE_PREFIX}.${workspaceId.trim()}`;
}
/** Count records in a raw v1 run storage value; missing or unusable data counts as none. */
function legacyRunCountFromRaw(raw) {
	if (raw === null || raw === void 0 || raw.length === 0) return 0;
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.length : 0;
	} catch {
		return 0;
	}
}
/**
* Count the linked workspace's preserved browser-local v1 runs without
* modifying them. A storage denial counts as none.
*/
function readLegacyRunCount(workspaceId, storage = browserLocalStorage()) {
	if (storage === null) return 0;
	try {
		return legacyRunCountFromRaw(storage.getItem(legacyRunStorageKey(workspaceId)));
	} catch {
		return 0;
	}
}
// src/ui/run/useHostRuns.ts
/**
* Host-run view controller (plan section 7).
*
* The controller holds the last host-provided list and detail, loads them for
* one workspace, and polls only while any listed run is `queued` or `running`.
* It never derives a stage, schedules engine work, or writes run storage: run
* state changes only when a host response says so. A failed list or detail
* request keeps the last known good view and raises the `unavailable` banner;
* no request failure ever marks a run failed, blocked, or complete.
*/
/** Poll cadence while at least one listed run is active (about 1.5 s). */
const HOST_RUNS_POLL_INTERVAL_MS = 1500;
/** Report any thrown command/request failure as the client's typed error. */
function asHostRunClientError(cause) {
	if (cause instanceof HostRunClientError) return cause;
	return new HostRunClientError("network", "The factory host could not be reached.", { cause });
}
function createHostRunsController(client, workspaceId, options = {}) {
	const workspace = workspaceId !== null && workspaceId.trim().length > 0 ? workspaceId : null;
	const configuredInterval = options.pollIntervalMs;
	const pollIntervalMs = configuredInterval !== void 0 && Number.isFinite(configuredInterval) && configuredInterval > 0 ? configuredInterval : HOST_RUNS_POLL_INTERVAL_MS;
	const listeners = /* @__PURE__ */ new Set();
	const commandAborts = /* @__PURE__ */ new Set();
	let active = false;
	let loaded = false;
	let runs = [];
	let selectedRunId = null;
	let detail = null;
	let detailTarget = null;
	let detailLoading = false;
	let detailError = null;
	let listError = null;
	let cycleId = 0;
	let cycleAbort = null;
	let detailAbort = null;
	let pollTimer = null;
	const buildSnapshot = () => ({
		workspaceId: workspace,
		runs,
		selectedRunId,
		detail,
		loaded,
		loading: client !== null && workspace !== null && !loaded && listError === null,
		detailLoading,
		unavailable: listError !== null || detailError !== null,
		retrying: (listError !== null || detailError !== null) && runs.some((run) => isActiveRunState$1(run.state)),
		error: listError ?? detailError
	});
	let snapshot = buildSnapshot();
	const publish = () => {
		snapshot = buildSnapshot();
		for (const listener of Array.from(listeners)) listener();
	};
	const clearPollTimer = () => {
		if (pollTimer === null) return;
		clearTimeout(pollTimer);
		pollTimer = null;
	};
	const clearDetail = () => {
		detailAbort?.abort();
		detailAbort = null;
		detail = null;
		detailTarget = null;
		detailLoading = false;
		detailError = null;
	};
	/** Fetch one run's detail; `force` also retries a settled target (polling). */
	const fetchDetail = async (runId, force) => {
		if (client === null || workspace === null || !active) return;
		if (selectedRunId !== runId) return;
		let shouldFetch = force;
		if (detailTarget !== runId) {
			clearDetail();
			detailTarget = runId;
			shouldFetch = true;
		}
		if (!shouldFetch && (detailLoading || detail !== null || detailError !== null)) return;
		detailAbort?.abort();
		const abort = new AbortController();
		detailAbort = abort;
		detailLoading = true;
		publish();
		try {
			const view = await client.getRun(workspace, runId, { signal: abort.signal });
			if (!active || detailAbort !== abort || selectedRunId !== runId) return;
			detail = view;
			detailTarget = runId;
			detailError = null;
			detailLoading = false;
			publish();
		} catch (cause) {
			if (!active || detailAbort !== abort || selectedRunId !== runId) return;
			const error = asHostRunClientError(cause);
			if (error.code === "aborted") return;
			detailLoading = false;
			detailError = error;
			publish();
		}
	};
	/** Adopt a freshly listed set, keeping the selection when it still exists. */
	const applyList = (next) => {
		runs = next;
		loaded = true;
		let nextSelected = selectedRunId;
		if (nextSelected !== null && !next.some((run) => run.id === nextSelected)) nextSelected = null;
		if (nextSelected === null) nextSelected = next[0]?.id ?? null;
		if (nextSelected === selectedRunId) return;
		selectedRunId = nextSelected;
		clearDetail();
	};
	const fetchList = async (id, signal) => {
		if (client === null || workspace === null) return;
		try {
			const next = await client.listRuns(workspace, { signal });
			if (!active || id !== cycleId) return;
			applyList(next);
			listError = null;
		} catch (cause) {
			if (!active || id !== cycleId) return;
			const error = asHostRunClientError(cause);
			if (error.code === "aborted") return;
			listError = error;
		}
		publish();
	};
	const maybeSchedulePoll = () => {
		if (!active || client === null || workspace === null) {
			clearPollTimer();
			return;
		}
		if (!runs.some((run) => isActiveRunState$1(run.state))) {
			clearPollTimer();
			return;
		}
		if (pollTimer !== null) return;
		pollTimer = setTimeout(() => {
			pollTimer = null;
			runCycle();
		}, pollIntervalMs);
	};
	/** One load: list plus the selected run's detail, then schedule the next poll. */
	const runCycle = async () => {
		if (!active || client === null || workspace === null) return;
		const id = ++cycleId;
		cycleAbort?.abort();
		const abort = new AbortController();
		cycleAbort = abort;
		clearPollTimer();
		const selected = selectedRunId;
		await Promise.all([fetchList(id, abort.signal), selected === null ? Promise.resolve() : fetchDetail(selected, true)]);
		if (!active || id !== cycleId) return;
		if (selectedRunId !== null && detailTarget !== selectedRunId) await fetchDetail(selectedRunId, false);
		if (!active || id !== cycleId) return;
		if (selectedRunId !== null) {
			const listed = runs.find((candidate) => candidate.id === selectedRunId);
			if (listed !== void 0 && detail !== null && detail.id === selectedRunId && detail.revision < listed.revision) await fetchDetail(selectedRunId, true);
		}
		if (!active || id !== cycleId) return;
		maybeSchedulePoll();
	};
	/** Newest revision known for a run, from the list row and any loaded detail. */
	const latestRevision = (runId) => {
		const listed = runs.find((candidate) => candidate.id === runId) ?? null;
		const loadedDetail = detail !== null && detail.id === runId ? detail : null;
		const listedRevision = listed?.revision ?? null;
		const detailRevision = loadedDetail?.revision ?? null;
		if (listedRevision === null) return detailRevision;
		if (detailRevision === null) return listedRevision;
		return Math.max(listedRevision, detailRevision);
	};
	const requireBacking = () => {
		if (client === null || workspace === null) throw new HostRunClientError("network", "The factory host is not available for this workspace.");
		return {
			client,
			workspace
		};
	};
	const selectRun = (runId) => {
		if (runId === selectedRunId) {
			if (runId !== null && active) {
				const listed = runs.find((candidate) => candidate.id === runId);
				if (detailTarget !== runId || listed !== void 0 && detail !== null && detail.id === runId && detail.revision < listed.revision || detail === null && !detailLoading) fetchDetail(runId, true);
			}
			return;
		}
		selectedRunId = runId;
		clearDetail();
		publish();
		if (runId !== null && active && client !== null && workspace !== null) fetchDetail(runId, false);
	};
	const start = () => {
		if (active) return;
		active = true;
		runCycle();
	};
	const dispose = () => {
		if (!active && commandAborts.size === 0) return;
		active = false;
		cycleId += 1;
		clearPollTimer();
		cycleAbort?.abort();
		cycleAbort = null;
		detailAbort?.abort();
		detailAbort = null;
		for (const abort of Array.from(commandAborts)) abort.abort();
		commandAborts.clear();
		if (detailLoading) {
			detailLoading = false;
			publish();
		}
	};
	const refresh = async () => {
		await runCycle();
	};
	const startRun = async (input) => {
		const backing = requireBacking();
		const abort = new AbortController();
		commandAborts.add(abort);
		let run;
		try {
			run = await backing.client.startRun(backing.workspace, input, { signal: abort.signal });
		} catch (cause) {
			throw asHostRunClientError(cause);
		} finally {
			commandAborts.delete(abort);
		}
		if (active) {
			runs = [run, ...runs.filter((candidate) => candidate.id !== run.id)];
			selectedRunId = run.id;
			clearDetail();
			publish();
			await runCycle();
		}
		return run;
	};
	const cancelRun = async (runId) => {
		const backing = requireBacking();
		const expectedRevision = latestRevision(runId);
		if (expectedRevision === null) throw new HostRunClientError("run-not-found", "The run is not in the current list.");
		const abort = new AbortController();
		commandAborts.add(abort);
		let run;
		try {
			run = await backing.client.cancelRun(backing.workspace, runId, { expectedRevision }, { signal: abort.signal });
		} catch (cause) {
			throw asHostRunClientError(cause);
		} finally {
			commandAborts.delete(abort);
		}
		if (active) {
			const index = runs.findIndex((candidate) => candidate.id === run.id);
			if (index === -1) runs = [run, ...runs];
			else {
				const next = [...runs];
				next[index] = run;
				runs = next;
			}
			publish();
			await runCycle();
		}
		return run;
	};
	const adoptSummary = async (run) => {
		if (active) {
			const index = runs.findIndex((candidate) => candidate.id === run.id);
			if (index === -1) runs = [run, ...runs];
			else {
				const next = [...runs];
				next[index] = run;
				runs = next;
			}
			publish();
			await runCycle();
		}
		return run;
	};
	const retryDelivery = async (runId) => {
		const backing = requireBacking();
		const abort = new AbortController();
		commandAborts.add(abort);
		let run;
		try {
			run = await backing.client.retryDelivery(backing.workspace, runId, { signal: abort.signal });
		} catch (cause) {
			throw asHostRunClientError(cause);
		} finally {
			commandAborts.delete(abort);
		}
		return adoptSummary(run);
	};
	const commandRevision = (runId) => {
		const expectedRevision = latestRevision(runId);
		if (expectedRevision === null) throw new HostRunClientError("run-not-found", "The run is not in the current list.");
		return expectedRevision;
	};
	const decidePlan = async (runId, input) => {
		const backing = requireBacking();
		const expectedRevision = commandRevision(runId);
		const abort = new AbortController();
		commandAborts.add(abort);
		let run;
		try {
			run = await backing.client.decidePlan(backing.workspace, runId, {
				...input,
				expectedRevision
			}, { signal: abort.signal });
		} catch (cause) {
			throw asHostRunClientError(cause);
		} finally {
			commandAborts.delete(abort);
		}
		return adoptSummary(run);
	};
	const setPlanRoleModels = async (runId, input) => {
		const backing = requireBacking();
		const expectedRevision = commandRevision(runId);
		const abort = new AbortController();
		commandAborts.add(abort);
		let run;
		try {
			run = await backing.client.setPlanRoleModels(backing.workspace, runId, {
				...input,
				expectedRevision
			}, { signal: abort.signal });
		} catch (cause) {
			throw asHostRunClientError(cause);
		} finally {
			commandAborts.delete(abort);
		}
		return adoptSummary(run);
	};
	return {
		getSnapshot: () => snapshot,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		start,
		dispose,
		selectRun,
		refresh,
		startRun,
		cancelRun,
		decidePlan,
		setPlanRoleModels,
		retryDelivery
	};
}
/**
* View-model binding over the host run client for the linked workspace.
*
* A workspace change creates a fresh controller and disposes the previous one,
* aborting its requests; unmount disposes the current one. `null` client or
* workspace means no requests are made. Keep `client` referentially stable for
* a workspace (create it once); a new identity starts a new load.
*/
function useHostRuns(client, workspaceId) {
	const controller = (0, react.useMemo)(() => createHostRunsController(client, workspaceId), [client, workspaceId]);
	(0, react.useEffect)(() => {
		controller.start();
		return () => {
			controller.dispose();
		};
	}, [controller]);
	const snapshot = (0, react.useSyncExternalStore)(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
	return (0, react.useMemo)(() => ({
		...snapshot,
		selectRun: controller.selectRun,
		refresh: controller.refresh,
		startRun: controller.startRun,
		cancelRun: controller.cancelRun,
		decidePlan: controller.decidePlan,
		setPlanRoleModels: controller.setPlanRoleModels,
		retryDelivery: controller.retryDelivery
	}), [controller, snapshot]);
}
// src/ui/workspace/useWorkspaceStores.ts
/** View-model binding: the stores connected to the linked workspace. */
function useWorkspaceStores(stores) {
	return (0, react.useSyncExternalStore)(stores.subscribe, stores.getSnapshot, stores.getSnapshot);
}
// src/ui/shell/styles.ts
/**
* Factory page styles.
*
* The `--sf-*` aliases map the UI's surfaces and status colours onto DSH's
* semantic tokens. DSH swaps the token values for light and dark appearance;
* the factory has no theme toggle and never chooses a literal colour.
*/
const factoryCss = `
.sf-root,
.sf-modal-backdrop {
  --sf-bg: var(--dsw-alias-bg-base);
  --sf-panel: var(--dsw-alias-bg-layer-1);
  --sf-panel-2: var(--dsw-alias-bg-layer-2);
  --sf-panel-3: var(--dsw-alias-bg-layer-3);
  --sf-border: var(--dsw-alias-border-l1);
  --sf-border-strong: var(--dsw-alias-border-l2);
  --sf-border-stronger: var(--dsw-alias-border-l3);
  --sf-border-input: var(--dsw-alias-border-l3);
  --sf-text: var(--dsw-alias-label-primary);
  --sf-text-2: var(--dsw-alias-label-secondary);
  --sf-text-3: var(--dsw-alias-label-tertiary);
  --sf-text-4: var(--dsw-alias-label-caption);
  --sf-accent: var(--dsw-alias-brand-primary);
  --sf-primary-fill: var(--dsw-alias-button-primary-fill);
  --sf-primary-hover: var(--dsw-alias-button-primary-hover);
  --sf-on-primary: var(--dsw-alias-label-primary-foreground);
  --sf-focus: var(--dsw-alias-state-business-primary);
  --sf-topbar: var(--dsw-specific-sidebar-fill);
  --sf-mask: var(--dsw-alias-bg-mask-1);
  --sf-status-running: var(--dsw-alias-state-business-primary);
  --sf-status-awaiting: var(--dsw-alias-state-warn-primary);
  --sf-status-done: var(--dsw-alias-state-success-primary);
  --sf-status-failed: var(--dsw-alias-state-error-primary);
  --sf-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
}

.sf-root {
  box-sizing: border-box;
  height: 100%;
  min-height: 100%;
  overflow: hidden;
  background: var(--sf-bg);
  color: var(--sf-text);
  font-family: inherit;
  container-type: inline-size;
}

.sf-root *,
.sf-root *::before,
.sf-root *::after { box-sizing: border-box; }

.sf-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 100%;
}

.sf-topbar {
  display: flex;
  align-items: center;
  gap: 20px;
  flex: none;
  padding: 10px 24px;
  border-bottom: 1px solid var(--sf-border);
  background: var(--sf-topbar);
}

[data-platform=darwin] .sf-topbar {
  padding-top: calc(10px + var(--dsh-frame-top-clearance, 0px));
}

.sf-topbar-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  min-width: 0;
  padding: 2px 4px;
}

.sf-topbar-actions {
  flex: none;
  width: 240px;
  min-width: 0;
  margin-left: auto;
}

.sf-topbar .sf-select {
  min-height: 48px;
  padding: 6px 10px;
}

.sf-topbar .sf-select-mark {
  width: 32px;
  height: 32px;
  border-radius: 9px;
}

.sf-brand-name {
  overflow: hidden;
  color: var(--sf-text);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
}

.sf-page {
  width: 100%;
  max-width: 1240px;
  min-height: 100%;
  margin: 0 auto;
  padding: 28px 32px 32px;
  display: flex;
  flex-direction: column;
}

.sf-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px 24px;
}

.sf-header-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
}

.sf-heading { min-width: 0; }

.sf-brand-mark {
  display: inline-flex;
  flex: none;
  color: var(--sf-accent);
}

.sf-title {
  margin: 0;
  color: var(--sf-text);
  font-size: 32px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.035em;
}

.sf-subtitle {
  max-width: 60ch;
  margin: 8px 0 0;
  color: var(--sf-text-2);
  font-size: 14px;
  line-height: 1.5;
}

.sf-body { margin-top: 22px; }

.sf-panel,
.sf-empty {
  border: 1px solid var(--sf-border);
  border-radius: 18px;
  background: var(--sf-panel);
}

.sf-panel {
  min-width: 0;
  padding: 24px;
}

.sf-panel-state { max-width: 760px; }

.sf-panel-title-block { min-width: 0; }

.sf-panel-label {
  display: block;
  margin-bottom: 6px;
  color: var(--sf-text-2);
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
}

.sf-panel-title {
  margin: 0;
  color: var(--sf-text);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.sf-panel-text {
  max-width: 60ch;
  margin: 14px 0 0;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.55;
}

.sf-empty {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  max-width: 760px;
  padding: 22px 24px;
}

.sf-empty-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 44px;
  height: 44px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
}

.sf-empty-copy { min-width: 0; }

.sf-empty-title {
  margin: 0;
  color: var(--sf-text);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.35;
}

.sf-empty-text {
  max-width: 56ch;
  margin: 6px 0 0;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.55;
}

.sf-select-wrap {
  position: relative;
  width: 100%;
}

.sf-select {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  padding: 8px 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel);
  color: var(--sf-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.sf-select:hover {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-2);
}

.sf-select:focus-visible {
  outline: 2px solid var(--sf-accent);
  outline-offset: 2px;
}

.sf-select-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 34px;
  height: 34px;
  border: 1px solid var(--sf-border);
  border-radius: 10px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
}

.sf-select-copy {
  display: flex;
  flex-direction: column;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.sf-select-label {
  color: var(--sf-text-2);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 15px;
}

.sf-select-value {
  overflow: hidden;
  color: var(--sf-text);
  font-size: 14px;
  font-weight: 500;
  line-height: 19px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sf-select-chevron {
  display: inline-flex;
  flex: none;
  color: var(--sf-text-2);
}

.sf-nav {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.sf-nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  height: 40px;
  padding: 0 14px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--sf-text-2);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  text-align: center;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.sf-nav-item:hover {
  background: var(--sf-panel-2);
  color: var(--sf-text);
}

.sf-nav-item.is-active {
  background: var(--sf-panel-2);
  color: var(--sf-text);
}

.sf-nav-item:focus-visible {
  outline: 2px solid var(--sf-accent);
  outline-offset: 2px;
}

.sf-nav-icon {
  display: inline-flex;
  flex: none;
  color: var(--sf-text-2);
}

.sf-nav-item.is-active .sf-nav-icon { color: var(--sf-accent); }

.sf-nav-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-layout {
  display: grid;
  grid-template-columns: minmax(280px, 320px) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

.sf-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.sf-rail-heading {
  margin: 0;
  color: var(--sf-text);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.sf-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  width: 100%;
  padding: 16px;
  border: 1px solid var(--sf-border);
  border-radius: 16px;
  background: var(--sf-panel);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.sf-card:hover {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-2);
}

.sf-card.is-selected {
  border-color: var(--sf-border-stronger);
  background: var(--sf-panel-2);
}

.sf-card:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sf-card-ref {
  color: var(--sf-text-3);
  font-family: var(--sf-mono);
  font-size: 11.5px;
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.sf-card-title {
  color: var(--sf-text);
  font-size: 15px;
  font-weight: 550;
  line-height: 1.35;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}

.sf-card-title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.sf-card-title-text {
  color: var(--sf-text);
  font-size: 15px;
  font-weight: 550;
  line-height: 1.35;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}

.sf-meta-sep { color: var(--sf-text-4); }

.sf-card-desc {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.5;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.sf-card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.4;
}

.sf-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
  font-size: 12px;
  font-weight: 550;
  line-height: 1.2;
  white-space: nowrap;
}

.sf-status::before {
  content: "";
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: currentColor;
}

.sf-status.is-queued { color: var(--sf-text-2); }

.sf-status.is-running {
  color: var(--sf-status-running);
  background: color-mix(in srgb, var(--sf-status-running) 14%, transparent);
}

.sf-status.is-awaiting {
  color: var(--sf-status-awaiting);
  background: color-mix(in srgb, var(--sf-status-awaiting) 14%, transparent);
}

.sf-status.is-done {
  color: var(--sf-status-done);
  background: color-mix(in srgb, var(--sf-status-done) 14%, transparent);
}

.sf-status.is-failed,
.sf-status.is-cancelled {
  color: var(--sf-status-failed);
  background: color-mix(in srgb, var(--sf-status-failed) 12%, transparent);
}

.sf-status.is-blocked {
  color: var(--sf-status-failed);
  background: color-mix(in srgb, var(--sf-status-failed) 8%, transparent);
}

.sf-status.is-running::before,
.sf-status.is-awaiting::before { animation: sf-breathe 1.9s ease-in-out infinite; }

.sf-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 36px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: var(--sf-text);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.sf-btn:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.sf-btn-primary {
  background: var(--sf-primary-fill);
  color: var(--sf-on-primary);
}

.sf-btn-primary:hover:not(:disabled) { background: var(--sf-primary-hover); }

.sf-btn-secondary {
  border-color: var(--sf-border);
  background: var(--sf-panel-2);
  color: var(--sf-text);
}

.sf-btn-secondary:hover:not(:disabled) {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-3);
}

.sf-btn-block { width: 100%; }

.sf-kicker {
  margin: 0;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.4;
}

.sf-mono { font-family: var(--sf-mono); }

.sf-detail-head { min-width: 0; }

.sf-detail-title {
  margin: 5px 0 0;
  color: var(--sf-text);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.sf-detail-body { padding-top: 16px; }

.sf-work-item-desc {
  margin: 0;
  color: var(--sf-text-2);
  font-size: 14px;
  line-height: 1.65;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.sf-panel-foot {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--sf-border);
}

.sf-hint {
  margin: 8px 0 0;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-error {
  margin: 8px 0 0;
  color: var(--sf-status-failed);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 24px;
  background: var(--sf-mask);
}

.sf-modal-backdrop *,
.sf-modal-backdrop *::before,
.sf-modal-backdrop *::after { box-sizing: border-box; }

.sf-modal {
  width: min(720px, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: 24px;
  box-shadow: 0 24px 80px color-mix(in srgb, var(--sf-text) 18%, transparent);
}

.sf-modal-sm { width: min(560px, 100%); }

.sf-modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--sf-border);
}

.sf-modal-head > div { min-width: 0; }

.sf-modal-head-copy { min-width: 0; }

.sf-modal-head-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
}

.sf-modal-title {
  margin: 0;
  color: var(--sf-text);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.sf-modal-sub {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  margin: 4px 0 0;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.45;
}

.sf-modal-sub-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-modal-close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border: 1px solid var(--sf-border);
  border-radius: 8px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease, background-color 0.16s ease;
}

.sf-modal-close:hover {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-3);
  color: var(--sf-text);
}

.sf-modal-close:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-modal-close svg {
  display: block;
  width: 14px;
  height: 14px;
}

.sf-run-chip {
  display: inline-flex;
  align-items: center;
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--sf-border);
  border-radius: 999px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
  font-size: 12px;
  white-space: nowrap;
}

.sf-modal-hint { margin-top: 14px; }

.sf-modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.sf-form-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: 18px;
}

.sf-field { min-width: 0; }

.sf-field-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.sf-field-label {
  margin: 0;
  color: var(--sf-text-2);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
}

.sf-field > .sf-field-label {
  display: block;
  margin-bottom: 8px;
}

.sf-field-hint {
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
}

.sf-field-help {
  margin: 8px 0 0;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-template-confirm {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-template-confirm-text {
  margin: 0;
  color: var(--sf-text-2);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-template-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
}

.sf-input {
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--sf-border-input);
  border-radius: 12px;
  outline: none;
  background: var(--sf-panel-3);
  color: var(--sf-text);
  font: inherit;
  font-size: 14px;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.sf-input::placeholder { color: var(--sf-text-3); }

.sf-input:hover { border-color: var(--sf-border-strong); }

.sf-input:focus {
  border-color: var(--sf-focus);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--sf-focus) 28%, transparent);
}

.sf-textarea {
  height: auto;
  min-height: 84px;
  padding: 8px 12px;
  line-height: 22px;
  resize: vertical;
}

.sf-session-dropdown { position: relative; }

.sf-session-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 42px;
  padding: 8px 12px;
  border: 1px solid var(--sf-border-input);
  border-radius: 12px;
  background: var(--sf-panel-3);
  color: var(--sf-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.sf-session-trigger:hover { border-color: var(--sf-border-strong); }

.sf-session-trigger:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-session-trigger.is-open { border-color: var(--sf-border-strong); }

.sf-session-trigger.is-invalid { border-color: var(--sf-status-failed); }

.sf-session-trigger-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sf-session-trigger-value {
  overflow: hidden;
  color: var(--sf-text);
  font-size: 14px;
  line-height: 19px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-session-trigger-chevron {
  display: inline-flex;
  flex: none;
  color: var(--sf-text-2);
  transition: transform 0.16s ease;
}

.sf-session-trigger.is-open .sf-session-trigger-chevron { transform: rotate(180deg); }

.sf-session-menu {
  position: absolute;
  z-index: 4;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: min(300px, 50vh);
  padding: 8px;
  border: 1px solid var(--sf-border-strong);
  border-radius: 12px;
  background: var(--sf-panel-2);
  box-shadow: 0 14px 36px color-mix(in srgb, var(--sf-text) 14%, transparent);
  overflow-y: auto;
}

.sf-session-search { margin-bottom: 0; }

.sf-session-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sf-session-menu-note {
  margin: 0;
  padding: 2px 4px;
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.5;
}

.sf-session-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--sf-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.sf-session-option:hover:not(:disabled) { background: var(--sf-panel-3); }

.sf-session-option[aria-selected="true"] {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-3);
}

.sf-session-option:disabled {
  cursor: not-allowed;
  opacity: 0.68;
}

.sf-session-option:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-session-option-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sf-session-option-title {
  overflow: hidden;
  color: inherit;
  font-size: 13.5px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-session-option-meta {
  flex: none;
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
}

.sf-session-badge {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--sf-status-running) 14%, transparent);
  color: var(--sf-status-running);
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
}

.sf-template-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.sf-template-option {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-height: 60px;
  padding: 10px 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.sf-template-option:hover {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-3);
}

.sf-template-option[aria-pressed="true"] {
  border-color: var(--sf-border-stronger);
  background: var(--sf-panel-3);
}
}

.sf-template-option:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-template-name {
  color: var(--sf-text);
  font-size: 14px;
  font-weight: 550;
  line-height: 1.3;
}

.sf-template-meta {
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
}

.sf-template-option[aria-pressed="true"] .sf-template-meta { color: var(--sf-text-2); }

.sf-template-check {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 16px;
  height: 16px;
  color: var(--sf-accent);
  opacity: 0;
  transition: opacity 0.16s ease;
}

.sf-template-check svg {
  display: block;
  width: 100%;
  height: 100%;
}

.sf-template-option[aria-pressed="true"] .sf-template-check { opacity: 1; }

.sf-stage-path {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 10px;
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.5;
}

.sf-stage-path-arrow { color: var(--sf-text-4); }

.sf-segmented {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: color-mix(in srgb, var(--sf-text) 6%, transparent);
}

.sf-seg {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--sf-text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.sf-seg:hover:not(:disabled):not([aria-pressed="true"]) {
  background: color-mix(in srgb, var(--sf-text) 8%, transparent);
  color: var(--sf-text);
}

.sf-seg[aria-pressed="true"] {
  border-color: var(--sf-primary-fill);
  background: var(--sf-primary-fill);
  color: var(--sf-on-primary);
  font-weight: 600;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--sf-text) 20%, transparent);
}

.sf-seg-check {
  display: inline-flex;
  flex: none;
  width: 14px;
  height: 14px;
  opacity: 0;
  transition: opacity 0.16s ease;
}

.sf-seg-check svg {
  display: block;
  width: 100%;
  height: 100%;
}

.sf-seg[aria-pressed="true"] .sf-seg-check { opacity: 1; }

.sf-seg:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-run-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--sf-border);
}

.sf-run-head-copy { min-width: 0; }

.sf-run-heading {
  margin: 5px 0 0;
  color: var(--sf-text);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.sf-run-head-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.sf-pipeline-block { padding-top: 18px; }

.sf-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.sf-block-title {
  margin: 0;
  color: var(--sf-text-2);
  font-size: 13px;
  font-weight: 500;
}

.sf-block-meta {
  color: var(--sf-text-3);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.sf-pipeline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 12px;
  padding: 4px;
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-stage-step {
  flex: 1 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 38px;
  padding: 0 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--sf-text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.sf-stage-step:hover {
  background: color-mix(in srgb, var(--sf-text) 8%, transparent);
  color: var(--sf-text);
}

.sf-stage-step[aria-pressed="true"] {
  background: var(--sf-panel-3);
  color: var(--sf-text);
}

.sf-stage-step:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-step-mark {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex: none;
  border: 1.5px solid var(--sf-border-strong);
  border-radius: 50%;
  color: var(--sf-text-3);
}

.sf-step-mark svg {
  display: block;
  width: 10px;
  height: 10px;
}

.sf-stage-step.is-done .sf-step-mark {
  color: var(--sf-status-done);
  border-color: color-mix(in srgb, var(--sf-status-done) 45%, transparent);
  background: color-mix(in srgb, var(--sf-status-done) 14%, transparent);
}

.sf-stage-step.is-running .sf-step-mark {
  border-color: color-mix(in srgb, var(--sf-status-running) 45%, transparent);
}

.sf-stage-step.is-running .sf-step-mark::after {
  content: "";
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--sf-status-running);
  animation: sf-breathe 1.7s ease-in-out infinite;
}

.sf-stage-step.is-awaiting .sf-step-mark {
  border-color: color-mix(in srgb, var(--sf-status-awaiting) 45%, transparent);
  background: color-mix(in srgb, var(--sf-status-awaiting) 14%, transparent);
}

.sf-stage-step.is-awaiting .sf-step-mark::after {
  content: "";
  display: block;
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--sf-status-awaiting);
}

.sf-stage-step.is-queued { color: var(--sf-text-3); }

.sf-stage-step.is-queued .sf-step-mark::after {
  content: "";
  display: block;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--sf-text-4);
}

.sf-stage-step.is-failed .sf-step-mark,
.sf-stage-step.is-cancelled .sf-step-mark,
.sf-stage-step.is-blocked .sf-step-mark {
  color: var(--sf-status-failed);
  border-color: color-mix(in srgb, var(--sf-status-failed) 45%, transparent);
}

.sf-stage-area {
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px solid var(--sf-border);
}

.sf-stage-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.sf-stage-head-copy { min-width: 0; }

.sf-stage-head > .sf-status {
  flex: none;
  margin-top: 2px;
}

.sf-stage-title {
  margin: 5px 0 0;
  color: var(--sf-text);
  font-size: 20px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.025em;
}

.sf-stage-desc {
  max-width: 68ch;
  margin: 8px 0 0;
  color: var(--sf-text-2);
  font-size: 13.5px;
  line-height: 1.55;
}

.sf-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 16px;
  margin: 18px 0 0;
  padding: 14px 0;
  border-top: 1px solid var(--sf-border);
  border-bottom: 1px solid var(--sf-border);
}

.sf-session-fact {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-top: 18px;
  padding: 12px 14px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-session-fact-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.sf-session-fact-label {
  color: var(--sf-text-3);
  font-size: 11.5px;
  line-height: 1.4;
}

.sf-session-fact-title {
  overflow-wrap: anywhere;
  color: var(--sf-text);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.45;
}

.sf-session-fact-title.is-unavailable { color: var(--sf-text-3); }

.sf-session-fact-id {
  overflow-wrap: anywhere;
  color: var(--sf-text-3);
  font-size: 11.5px;
  line-height: 1.4;
}

.sf-session-open { flex: none; }

.sf-fact { min-width: 0; }

.sf-fact dt {
  margin: 0;
  color: var(--sf-text-3);
  font-size: 11.5px;
  line-height: 1.4;
}

.sf-fact dd {
  margin: 3px 0 0;
  overflow: hidden;
  color: var(--sf-text);
  font-size: 13.5px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-fact dd.sf-mono {
  font-family: var(--sf-mono);
  font-size: 12px;
  color: var(--sf-text-2);
}

.sf-note {
  margin: 18px 0 0;
  padding: 12px 14px;
  border: 1px dashed var(--sf-border-strong);
  border-radius: 12px;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-blocked {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding: 10px 12px;
  border: 1px solid var(--sf-border-strong);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-blocked-message {
  overflow-wrap: anywhere;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.5;
}

.sf-run-detail {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sf-section-title {
  margin: 0 0 10px;
  color: var(--sf-text-2);
  font-size: 13px;
  font-weight: 500;
}

.sf-attempts {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--sf-border);
}

.sf-attempt {
  padding: 12px 14px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-attempt + .sf-attempt { margin-top: 10px; }

.sf-attempt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sf-attempt-ref {
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
}

.sf-attempt-failure {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.sf-failure-code { font-weight: 600; }

.sf-gates {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--sf-border);
}

.sf-gates-title {
  margin: 0 0 8px;
  color: var(--sf-text-3);
  font-size: 11.5px;
  font-weight: 500;
}

.sf-gate + .sf-gate { margin-top: 8px; }

.sf-gate-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sf-gate-id {
  color: var(--sf-text-2);
  font-size: 12px;
  line-height: 1.4;
}

.sf-gate-type {
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
}

.sf-gate-reasons {
  margin: 6px 0 0;
  padding-left: 18px;
  color: var(--sf-status-failed);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-artifacts {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--sf-border);
}

.sf-artifact-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sf-artifact {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-artifact-name {
  color: var(--sf-text);
  font-size: 13px;
  line-height: 1.4;
}

.sf-artifact-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin: 0;
}

.sf-runs-view {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
}

.sf-runs-view > .sf-note,
.sf-runs-view > .sf-banner {
  margin: 0;
}

.sf-legacy-notice {
  margin: 0;
}

.sf-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border: 1px solid var(--sf-border-strong);
  border-radius: 12px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
  font-size: 12.5px;
  line-height: 1.5;
}

@keyframes sf-breathe {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.38; }
}

/* Plan approval, task and role presentation. Required approval data must wrap,
   never ellipsize; the plan panel owns its own select sizing. */
.sf-plan-approval {
  margin-top: 16px;
  padding: 18px;
  border: 1px solid var(--sf-border);
  border-radius: 14px;
  background: var(--sf-panel-2);
}

.sf-plan-approval .sf-fact dd,
.sf-fact-wrap dd {
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  overflow-wrap: anywhere;
}

.sf-plan-tasks { margin-top: 14px; }

.sf-plan-role-list {
  display: grid;
  gap: 10px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.sf-plan-role {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel);
}

.sf-plan-role-row {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
}

.sf-plan-role-name { font-weight: 600; }

.sf-plan-model {
  display: grid;
  flex: 1 1 220px;
  gap: 4px;
  min-width: 0;
}

.sf-plan-model .sf-select {
  width: 100%;
  height: auto;
  min-height: 34px;
  padding: 6px 30px 6px 10px;
}

.sf-plan-role-details { margin-top: 8px; }

.sf-plan-instructions-body {
  max-height: 280px;
  margin: 6px 0 0;
  padding: 10px;
  overflow: auto;
  border: 1px solid var(--sf-border);
  border-radius: 10px;
  background: var(--sf-panel-2);
  font: inherit;
  font-size: 12.5px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.sf-plan-role-error { margin: 8px 0 0; }
.sf-plan-acceptance { margin-top: 8px; }

.sf-plan-disapprove {
  display: grid;
  gap: 8px;
  margin-top: 12px;
}

.sf-attempts,
.sf-plan-tasks .sf-gate-reasons {
  margin: 0;
  padding-left: 0;
  list-style: none;
}

.sf-plan-progress-task .sf-facts { margin-top: 8px; }

.sf-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0;
  border-bottom: 1px solid var(--sf-border);
}

.sf-tab {
  padding: 8px 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--sf-text-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.sf-tab:hover { color: var(--sf-text); }

.sf-tab.is-selected {
  border-bottom-color: var(--sf-accent);
  color: var(--sf-text);
  font-weight: 600;
}

.sf-tab:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-delivery-draft {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.sf-model-selector .sf-input { width: 100%; }

@container (max-width: 1040px) {
  .sf-layout { grid-template-columns: minmax(0, 1fr); }
}

@container (max-width: 820px) {
  .sf-topbar {
    flex-wrap: wrap;
    gap: 10px 16px;
    padding: 10px 20px;
  }
  .sf-main { flex: 1; }
  .sf-page { padding: 22px 20px 28px; }
  .sf-title { font-size: 28px; }
}

@container (max-width: 640px) {
  .sf-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 12px;
  }
  .sf-run-head { flex-wrap: wrap; }
  .sf-run-head-actions { justify-content: flex-start; }
  .sf-modal-head { flex-wrap: wrap; }
}

@container (max-width: 560px) {
  .sf-topbar {
    gap: 10px;
    padding: 10px 16px;
  }
  .sf-nav {
    width: 100%;
  }
  .sf-nav-item {
    flex: 1;
    justify-content: center;
  }
  .sf-topbar-actions {
    width: 100%;
    margin-left: 0;
  }
  .sf-page { padding: 18px 16px 24px; }
  .sf-panel,
  .sf-empty { border-radius: 16px; }
  .sf-panel { padding: 18px; }
  .sf-empty { flex-direction: column; padding: 18px; }
  .sf-modal-backdrop { padding: 16px; }
  .sf-modal { padding: 18px; border-radius: 16px; }
  .sf-template-options { gap: 8px; }
  .sf-template-option { padding: 10px; }
  .sf-template-check { top: 8px; right: 8px; }
  .sf-stage-title { font-size: 19px; }
  .sf-session-fact { flex-wrap: wrap; }
  .sf-header-actions { width: 100%; }
  .sf-header-actions .sf-btn { width: 100%; }
}

@container (max-width: 360px) {
  .sf-brand-name { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  .sf-select,
  .sf-nav-item,
  .sf-card,
  .sf-btn,
  .sf-template-option,
  .sf-seg,
  .sf-seg-check,
  .sf-stage-step,
  .sf-modal-close,
  .sf-session-option,
  .sf-session-trigger,
  .sf-session-trigger-chevron,
  .sf-input { transition: none; }
  .sf-status.is-running::before,
  .sf-status.is-awaiting::before,
  .sf-stage-step.is-running .sf-step-mark::after { animation: none; }
}

.sf-github-code {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0;
}

.sf-github-code code {
  font-family: var(--sf-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 20px;
  letter-spacing: 0.08em;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid var(--sf-border);
  background: var(--sf-panel-2);
  color: var(--sf-text);
}

.sf-github-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 280px;
  overflow-y: auto;
  margin: 8px 0;
}

.sf-github-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px;
  border-radius: 8px;
  border: 1px solid transparent;
  cursor: pointer;
}

.sf-github-row:hover { background: var(--sf-panel-2); }

.sf-github-row.is-selected {
  border-color: var(--sf-focus);
  background: var(--sf-panel-2);
}

.sf-github-row-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sf-github-row-meta {
  color: var(--sf-text-3);
  font-size: 12px;
}

.sf-github-create,
.sf-github-confirm {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  margin-top: 8px;
  border: 1px solid var(--sf-border);
  border-radius: 10px;
  background: var(--sf-panel-2);
}
`;
// src/ui/shell/FactoryShell.ts
const FACTORY_VIEWS = {
	"work-items": {
		id: "work-items",
		label: "nav.workItems",
		lede: "view.workItemsLede",
		Icon: WorkItemsIcon
	},
	runs: {
		id: "runs",
		label: "nav.runs",
		lede: "view.runsLede",
		Icon: RunsIcon
	}
};
const FACTORY_VIEW_ORDER = [FACTORY_VIEWS["work-items"], FACTORY_VIEWS.runs];
/**
* The factory page: a top navigation bar (brand, Work Items/Runs navigation,
* project selector) and the selected view.
*
* Work Items stay browser-local. Runs are host-owned: the page reads the
* host run list/detail through the host client, polls only while a run is
* active, and never schedules, advances, or stores a run itself. The linked
* workspace's preserved browser-local v1 runs are only counted for a notice.
*/
function FactoryShell(props) {
	const project = useProject(props.store);
	const workspaceLink = useWorkspaceLink(props.useWorkspaces, project);
	const workspace = useWorkspaceStores(props.workspaceStores);
	const workItems = useWorkItems(workspace.workItemStore);
	const sessions = props.useSessions((state) => state);
	const [activeViewId, setActiveViewId] = (0, react.useState)("work-items");
	const [selectedWorkItemId, setSelectedWorkItemId] = (0, react.useState)(null);
	const [newWorkItemOpen, setNewWorkItemOpen] = (0, react.useState)(false);
	const [runDialogWorkItemId, setRunDialogWorkItemId] = (0, react.useState)(null);
	const [githubPanelOpen, setGithubPanelOpen] = (0, react.useState)(false);
	const activeView = FACTORY_VIEWS[activeViewId];
	(0, react.useEffect)(() => {
		setSelectedWorkItemId(null);
		setNewWorkItemOpen(false);
		setRunDialogWorkItemId(null);
		setGithubPanelOpen(false);
	}, [workspace.workspaceId]);
	const linked = project !== null && workspaceLink.selected !== null && workspace.workspaceId === project.workspaceId && workspace.workItemStore !== null && workspace.hostRunClient !== null;
	const hostRuns = useHostRuns(linked ? workspace.hostRunClient : null, linked ? workspace.workspaceId : null);
	const hostRunClient = workspace.hostRunClient;
	const workspaceId = workspace.workspaceId;
	const dialogWorkItem = runDialogWorkItemId === null ? null : workItems.find((workItem) => workItem.id === runDialogWorkItemId) ?? null;
	const dialogOpen = newWorkItemOpen || linked && dialogWorkItem !== null;
	const legacyRunCount = linked && workspace.workspaceId !== null ? readLegacyRunCount(workspace.workspaceId) : 0;
	const sessionCatalog = {
		workspace: workspaceLink.selected,
		archivedSessionIds: workspaceLink.archivedSessionIds,
		sessions
	};
	const sessionDialogInput = {
		...sessionCatalog,
		runs: []
	};
	const openRunDialog = (workItemId) => {
		if (!linked) return;
		if (hostRuns.runs.some((run) => run.workItemId === workItemId && isActiveRunState$1(run.state))) return;
		setSelectedWorkItemId(workItemId);
		setRunDialogWorkItemId(workItemId);
	};
	const createWorkItem = (draft) => {
		if (workspace.workItemStore === null) return false;
		try {
			const workItem = workspace.workItemStore.add(draft);
			setSelectedWorkItemId(workItem.id);
			setNewWorkItemOpen(false);
			return true;
		} catch {
			return false;
		}
	};
	const startRun = async (workItemId, setup) => {
		if (!checkStartSupport({
			templateId: setup.templateId,
			approvalMode: setup.approvalMode,
			sessionMode: setup.session.mode
		}).ok) return {
			ok: false,
			failure: "unavailable"
		};
		try {
			const workItem = workItems.find((item) => item.id === workItemId) ?? null;
			let startInput = {
				workItemId,
				prompt: setup.prompt,
				templateId: setup.templateId,
				approvalMode: setup.approvalMode,
				session: { mode: "new" }
			};
			if (Object.keys(setup.roleModels).length > 0) startInput = {
				...startInput,
				roleModels: setup.roleModels
			};
			if (setup.delivery.mode === "github-pr") startInput = {
				...startInput,
				delivery: setup.delivery
			};
			if (setup.delivery.mode === "github-pr" && workItem !== null) startInput = {
				...startInput,
				title: workItem.title
			};
			await hostRuns.startRun(startInput);
			setRunDialogWorkItemId(null);
			setSelectedWorkItemId(workItemId);
			setActiveViewId("runs");
			return { ok: true };
		} catch (cause) {
			return {
				ok: false,
				failure: startFailureOf(cause)
			};
		}
	};
	let body;
	const DocumentPortal = props.useDocumentPortal?.() ?? null;
	const withPortal = (node) => DocumentPortal === null ? node : (0, react.createElement)(DocumentPortal, null, node);
	if (project === null) body = emptyView(props.t);
	else if (workspaceLink.loading) body = loadingView(props.t);
	else if (workspaceLink.missing) body = missingView(props.t);
	else if (!linked || workspace.workItemStore === null) body = loadingView(props.t);
	else if (activeViewId === "work-items") body = (0, react.createElement)(WorkItemsView, {
		workItems,
		runs: hostRuns.runs,
		hostLoading: hostRuns.loading,
		hostLoaded: hostRuns.loaded,
		hostUnavailable: hostRuns.unavailable,
		selectedWorkItemId,
		onSelectWorkItem: setSelectedWorkItemId,
		onRunWorkItem: openRunDialog,
		t: props.t
	});
	else body = (0, react.createElement)(RunsView, {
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
		onCancelRun: (runId) => hostRuns.cancelRun(runId).then(() => void 0),
		onRetryDelivery: (runId) => hostRuns.retryDelivery(runId).then(() => void 0),
		onDecidePlan: (runId, input) => hostRuns.decidePlan(runId, input).then(() => void 0),
		onSetPlanRoleModels: (runId, input) => hostRuns.setPlanRoleModels(runId, input).then(() => void 0),
		onOpenSession: props.openSession,
		onRetry: () => {
			hostRuns.refresh();
		},
		t: props.t
	});
	return (0, react.createElement)("div", { className: "sf-root" }, (0, react.createElement)("style", null, factoryCss), (0, react.createElement)("div", {
		className: "sf-shell",
		inert: dialogOpen ? true : void 0
	}, (0, react.createElement)("header", { className: "sf-topbar" }, (0, react.createElement)("div", { className: "sf-topbar-brand" }, (0, react.createElement)("span", {
		className: "sf-brand-mark",
		"aria-hidden": true
	}, (0, react.createElement)(BrandIcon, {
		size: 24,
		active: true
	})), (0, react.createElement)("span", { className: "sf-brand-name" }, props.t("title"))), (0, react.createElement)("nav", {
		className: "sf-nav",
		"aria-label": props.t("nav.label")
	}, FACTORY_VIEW_ORDER.map((view) => (0, react.createElement)("button", {
		key: view.id,
		type: "button",
		className: activeViewId === view.id ? "sf-nav-item is-active" : "sf-nav-item",
		"aria-current": activeViewId === view.id ? "page" : void 0,
		onClick: () => setActiveViewId(view.id)
	}, (0, react.createElement)("span", {
		className: "sf-nav-icon",
		"aria-hidden": true
	}, (0, react.createElement)(view.Icon, { size: 18 })), (0, react.createElement)("span", { className: "sf-nav-label" }, props.t(view.label))))), (0, react.createElement)("div", { className: "sf-topbar-actions" }, linked && hostRunClient !== null && workspaceId !== null ? (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-secondary",
		onClick: () => setGithubPanelOpen(true)
	}, props.t("github.open")) : null, (0, react.createElement)(ProjectSelector, {
		useWorkspaces: props.useWorkspaces,
		renderFactorySlot: props.renderFactorySlot,
		project,
		t: props.t,
		onConnect: (workspaceId) => props.store.connect(workspaceId)
	}))), (0, react.createElement)("main", { className: "sf-main" }, (0, react.createElement)("div", { className: "sf-page" }, (0, react.createElement)("header", { className: "sf-header" }, (0, react.createElement)("div", { className: "sf-heading" }, (0, react.createElement)("h1", { className: "sf-title" }, props.t(activeView.label)), (0, react.createElement)("p", { className: "sf-subtitle" }, props.t(activeView.lede))), linked && activeViewId === "work-items" ? (0, react.createElement)("div", { className: "sf-header-actions" }, (0, react.createElement)("button", {
		type: "button",
		className: "sf-btn sf-btn-primary",
		onClick: () => setNewWorkItemOpen(true)
	}, props.t("workItem.new"))) : null), (0, react.createElement)("section", { className: "sf-body" }, body)))), linked && newWorkItemOpen ? withPortal((0, react.createElement)(NewWorkItemModal, {
		t: props.t,
		onClose: () => setNewWorkItemOpen(false),
		onCreate: createWorkItem
	})) : null, linked && dialogWorkItem !== null ? withPortal((0, react.createElement)(NewRunModal, {
		workItem: dialogWorkItem,
		t: props.t,
		onClose: () => setRunDialogWorkItemId(null),
		sessionCatalog: sessionDialogInput,
		loadAgentSupport: hostRunClient !== null && workspaceId !== null ? () => hostRunClient.agentSupport(workspaceId) : void 0,
		loadGitHub: hostRunClient !== null && workspaceId !== null ? () => hostRunClient.githubAvailability(workspaceId) : void 0,
		onStart: (setup) => startRun(dialogWorkItem.id, setup)
	})) : null, githubPanelOpen && hostRunClient !== null && workspaceId !== null ? withPortal((0, react.createElement)(GitHubConnectionPanel, {
		t: props.t,
		onClose: () => setGithubPanelOpen(false),
		workspaceId,
		workspaceTitle: workspaceLink.selected?.title ?? workspaceId,
		client: hostRunClient
	})) : null);
}
function loadingView(t) {
	return (0, react.createElement)("div", {
		className: "sf-panel sf-panel-state",
		role: "status"
	}, (0, react.createElement)("div", { className: "sf-panel-title-block" }, (0, react.createElement)("span", { className: "sf-panel-label" }, t("project.workspace")), (0, react.createElement)("h2", { className: "sf-panel-title" }, t("project.loading"))));
}
function missingView(t) {
	return (0, react.createElement)("div", { className: "sf-panel sf-panel-state" }, (0, react.createElement)("div", { className: "sf-panel-title-block" }, (0, react.createElement)("span", { className: "sf-panel-label" }, t("project.workspace")), (0, react.createElement)("h2", { className: "sf-panel-title" }, t("project.missing"))), (0, react.createElement)("p", { className: "sf-panel-text" }, t("project.missingBody")));
}
function emptyView(t) {
	return (0, react.createElement)("div", { className: "sf-empty" }, (0, react.createElement)("span", {
		className: "sf-empty-mark",
		"aria-hidden": true
	}, (0, react.createElement)(FolderIcon, { size: 22 })), (0, react.createElement)("div", { className: "sf-empty-copy" }, (0, react.createElement)("h2", { className: "sf-empty-title" }, t("project.emptyTitle")), (0, react.createElement)("p", { className: "sf-empty-text" }, t("project.emptyBody"))));
}
// src/ui/workspace/workspaceStores.ts
const DISCONNECTED = {
	workspaceId: null,
	workItemStore: null,
	hostRunClient: null
};
function createWorkspaceStores(projectStore, factories) {
	const listeners = /* @__PURE__ */ new Set();
	const connect = (workspaceId) => {
		if (workspaceId === null) return DISCONNECTED;
		return {
			workspaceId,
			workItemStore: createWorkItemStore(factories.workItems(workspaceId)),
			hostRunClient: factories.hostRunClient()
		};
	};
	let snapshot = connect(projectStore.getSnapshot().project?.workspaceId ?? null);
	const publish = (next) => {
		snapshot = next;
		for (const listener of Array.from(listeners)) listener();
	};
	const unsubscribeProject = projectStore.subscribe(() => {
		const workspaceId = projectStore.getSnapshot().project?.workspaceId ?? null;
		if (workspaceId === snapshot.workspaceId) return;
		publish(connect(workspaceId));
	});
	return {
		getSnapshot: () => snapshot,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		dispose: () => {
			unsubscribeProject();
			if (snapshot.workspaceId !== null) publish(DISCONNECTED);
			listeners.clear();
		}
	};
}
// src/client.ts
/** Client half of the plugin bundle: locale, slots and the factory page. */
const inject = [
	"slots",
	"locale",
	"uiWorkspace"
];
const NS = "dsh-agentic-software-factory";
const PANEL_ID = "software-factory";
function apply(ctx) {
	ctx.effect(() => ctx.locale.register(NS, FACTORY_LOCALE_MESSAGES), "dsh-agentic-software-factory: locale");
	const t = ctx.locale.bind(NS);
	const projectStore = createProjectStore(createBrowserProjectRepository());
	const hostRunClient = createHostRunClient();
	const workspaceStores = createWorkspaceStores(projectStore, {
		workItems: createBrowserWorkItemRepository,
		hostRunClient: () => hostRunClient
	});
	function Page(props) {
		return (0, react.createElement)(FactoryShell, {
			store: projectStore,
			workspaceStores,
			t,
			useWorkspaces: props.useWorkspaces,
			useSessions: props.useSessions,
			openSession: (sessionId) => ctx.uiWorkspace.openSession(sessionId),
			renderFactorySlot: props.renderFactorySlot,
			useDocumentPortal: props.useDocumentPortal
		});
	}
	ctx.slots.inject("main", () => ctx.slots.register({
		name: "main",
		key: PANEL_ID,
		locale: NS
	}, Page));
	ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
		name: "sidebar.panellist",
		id: PANEL_ID,
		order: 30,
		label: () => t("title"),
		locale: NS
	}, BrandIcon));
}
exports.apply = apply;
exports.inject = inject;


  return module.exports;
} });
