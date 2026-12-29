# Software Factory 详情

`dsh-agentic-software-factory` 在 DeepSeek Harness Web 侧边栏中增加一个原生的
**Software Factory** 标签页，并提供一个拥有并执行运行的宿主端。

工厂通过项目选择器连接到一个 DSH 工作区，并记住这个连接。**工作项（Work
Items）**保存在浏览器本地；**运行（Runs）由宿主拥有**，并通过确定性的引擎在
隔离的 git worktree 中执行内置的 **Light**（Brief → Plan → Implement（任务图）
→ Test → Deliver）或 **Full**（Brief → Requirement → Design → Plan →
Implement（任务图）→ Test → Review → Deliver）
工作流。每个模板自带规划阶段；不存在可单独启动的 Plan 模板。浏览器只轮询与取消运行、
展示运行记录与产物，绝不调度、执行或存储运行状态。用户在工作区提交的规划文件
（或在工作项提示词中引用的文件）会从 worktree 读取，但运行的规划阶段本身就会
产出 brief、requirements、design 与 plan 产物；Plan 阶段返回 `plan.md` 以及
经过校验的 Implement 任务角色任务图。默认启动 Light，默认审批模式为 Auto；Human
模式在每个计划修订的单一计划审批关卡等待你批准，之后才开始任何 Implement 任务或
子会话。Plan 与已有会话运行会被带类型原因地拒绝。已完成运行使用按模板区分的评审措辞（Full 展示
评审结果；Light 说明按定义不含独立评审）。旧版 Plan v2 与 Light/Full v3 模板仍可恢复，但不可启动。

本文描述 Light/Full 模板重构后的流水线行为。实现计划见
[`system_planning/light-full-templates-refactor-plan.md`](../system_planning/light-full-templates-refactor-plan.md)，
Phase 0 可行性证据见
[`system_planning/spikes/LF-phase0-feasibility.md`](../system_planning/spikes/LF-phase0-feasibility.md)。
此前的 M1 设计文档仍保留在 `system_planning/` 中作为历史记录。

## 接入方式

- **源码**：`src/index.ts`（宿主入口）、`src/host/planner-role.ts`（预设角色
  插件）与 `src/client.ts`（客户端入口）由 `tsdown` 构建为 `lib/index.js`、
  `lib/planner-role.js`（均为 ESM）和 `lib/client.js`（下文所述的加载器包装）；
  `tsc` 在 `lib/types/` 下生成声明文件。预构建的 `lib/` 随包发布，安装时无需
  构建。宿主包内联了 zod，只导入 Node 内置模块或相对分块；客户端包不含 zod
  或宿主代码。
- **宿主部分**（`src/index.ts`、`src/host/plugin.ts`）：
  - 导出 `name = 'dsh-agentic-software-factory'`，注入
    `webServer`、`workspaceRegistry`、`agents`、`subagents`、`agentPresets`、
    `attachments`、`storageDomain`、`sessions`、`subprocess`、`agentDefaultModel`，以及
    调用 `applyHostPlugin` 的异步 `apply(ctx)`。任一注入服务缺失时 Cordis 不会
    激活 `apply`，页面的宿主请求会直接失败，而不会回退到浏览器本地执行。
    `agentDefaultModel` 是必需的，因为创建/恢复根会话要传入宿主的默认路由。
    `sessions` 是必需的，因为阶段子代理的活动通过 `session/event` 事件流观测。
  - 激活顺序：注册预设 → 打开 `software_factory` 存储域 → 通过包导出
    `./package.json` 读取一次插件版本并创建 `.factory` 导出器 → 构建 DSH 端口
    （与导出器共享 artifacts/workspaces 适配器）、引擎与 `FactoryService` →
    异步发起 `engine.recover()` 与 `.factory` 补写（不等待）→ 注册仅限 owner
    的路由。预设、存储域或路由注册失败都是致命的并会回滚；路由注册返回清理
    函数；插件通过 `software-factory` logger 输出诊断。版本读取失败只记录警告
    并禁用 `.factory` 导出，不会使激活失败。
  - 一个 `ctx.effect` 清理器按获取的逆序负责有序卸载：路由 → 引擎（定时器、
    激活、根会话句柄）→ 项目导出器（停止调度新导出；不等待进行中的文件系统
    工作）→ 存储域 → 预设。清理步骤失败会记录日志，其余步骤继续。恢复或补写
    时加载失败只记录日志，不使激活失败。`whenIdle()` 等待引擎工作、启动补写
    与进行中的导出。
  - **预设与角色边界**：预设中唯一的插件按已安装的包导出
    `dsh-agentic-software-factory/planner-role` 挂载（绝不使用 file URL）。
    该插件在预设作用域内调用 `tools.restrict({ allow: [] })`，并在清理时
    释放限制。因此阶段子代理没有任何文件、shell、网络或委派工具，结果以最终
    助手消息中的 JSON 返回；该边界由组合强制，而非提示词文字。
- **客户端部分**（`src/client.ts`）：通过 `window.__ModuleLoader__.load` 加载的
  经典浏览器脚本；React 从宿主模块表读取，不随插件打包。它：
  - 在命名空间 `dsh-agentic-software-factory` 下注册 `zh`/`en` 词典、
    key 为 `software-factory` 的 `main` 槽位面板，以及相同 id 的
    `sidebar.panellist` 图标；
  - **不导入** v1 运行存储。它创建浏览器本地的 `ProjectStore` 与唯一的宿主
    运行客户端（`createHostRunClient`），并组合工作区级存储绑定，其快照为
    `{ workspaceId, workItemStore, hostRunClient }`——打开工作区时创建新的
    浏览器本地 `WorkItemStore` 并复用宿主客户端，断开时全为 null；
  - 使用渲染器提供的标准 `useWorkspaces`、`useSessions` 与
    `renderFactorySlot` 属性渲染工厂页面。项目选择器复用 DSH 自己的
    `workspace.picker` Factory，包括 **Add workspace…**；
  - 通过已有的 `ctx.uiWorkspace.openSession` 提供仅点击触发的会话导航；不新增
    宿主导航服务。
- **主题**：页面的表面、文字与状态色映射到 DSH 的 `--dsw-alias-*` 语义令牌，
  因此浅色/深色外观跟随 DSH。工厂没有自己的主题开关，也不使用固定色板。
- **元数据**：`package.json` 导出宿主入口、`./planner-role`、`./client` 脚本、
  `./locale/*.json`、`./icon` 与 manifest，并用 `types` 条件指向生成的声明文件；
  `icon.svg` 是插件图标。
- **本地化**：`locale/en.json` 与 `locale/zh.json` 提供插件标题、描述与详情文档
  指针；界面词典位于 `src/ui/locale.ts`，`en` 与 `zh` 覆盖所有可见字符串。

## 工作项与宿主运行模型

### 工作项（Work Item）

- `id`（`work-item-<number>`）、工作区内的 `number`、`title`、`description` 与
  `createdAt`。工作项保存在浏览器本地，按所连接的工作区分区。
- 它唯一的操作是 **Run**（已有运行时为 **Run again**）。当该工作项在已连接
  工作区中存在 `queued` 或 `running` 的宿主运行时，Run 被禁用并提示是哪一次
  运行阻塞了它；`blocked` 不算活动，因此可以再次运行。
- 新建工作项要求标题与描述。**Prompt template（提示词模板）**只是 UI 侧的
  编写辅助（默认 Free-form；Basic 会向描述插入本地化的 Markdown 框架，并先
  询问是否替换已有文本）；模板 id 从不保存或发送给宿主。
- 工作项编号在所属工作区内单调递增。
- 浏览器键：`dsh-agentic-software-factory.work-items.<workspaceId>`。改名前的
  `...issues.<workspaceId>` 仅在新的工作项键不存在时作为读取回退；
  `issue-<number>` 会载入为 `work-item-<number>`，下一次保存写入新键并删除
  旧键。格式异常的记录会被跳过；存储失败时内存存储仍可用。

### 宿主 Run 记录

一次运行就是一条宿主端 `RunRecord`，只由引擎写入。它包含 `workspaceId`、
`workspacePath`、`id`（`run-<uuid>`）、`number`、`workItemId`、`prompt`、
`templateId`/`templateVersion`（2 或 3）、`approvalMode`（`auto`）、`session`
（`{ mode: 'new', mainSessionId: string | null }`）、模板快照（`stages`、
`roles`、`completion`）、`createdAt`、`state`、`revision`、
`startedAt`/`finishedAt`、`activeStageId`/`activeAttemptId`、`attempts`、
`artifacts`（只有引用，可带 commit 绑定/被取代标记）、`events`（连续日志）、
`blocked`、`lease`（`{ owner, epoch }`）与 `nextFencingToken`。v3 记录还可带
可选的 `worktree`（`path`、`branch`、`baseCommit`、`repositoryRoot`）、
`headCommit`、`verification`（命令快照）与 `repairRounds`；阶段可以是
`agent`、`checks` 或 `report`，并声明 producer、captures、review 决策契约与
repair 策略。

- 运行状态：`queued`、`running`、`awaiting_approval`、`awaiting_decision`、
  `blocked`、`completed`、`failed`、`cancelled`。`queued`、`running` 与
  `awaiting_approval` 是**活动**状态（等待计划审批会阻止同一工作项启动
  另一个运行，并被轮询）；`completed`、`failed`、`cancelled` 是终态。`blocked`
  不会自动重试，也不算活动。`awaiting_decision` 仍是保留词汇。
- `number` 从同一工作区 + 工作项已有宿主运行编号的最大值分配。运行 id 是
  `run-<uuid>`，不会与旧版浏览器 id（`run-work-item-<n>-<m>`）冲突。
- 每个工作项最多一个活动运行；引擎在创建记录前以 `active-run-conflict` 拒绝
  第二个开始请求。当前不支持在已有会话中执行，因此不计算会话占用状态。
- 阶段尝试携带 `id`、`stageId`、`number`、每次运行内单调的 `fencingToken`、
  `state`、`inputRefs`、有界的 `feedback`、`notBefore`、时间字段、`result`
  （已接受结果）、`gateResults` 与 `failure`。
- 日志（`events`）的 `seq` 从 1 开始且连续，`at` 记录时间；每个已提交的转换
  追加一个事件体：`run.created`、`run.started`、`run.recovered`、
  `run.blocked`、`run.completed`、`run.cancelled`、`attempt.queued/started/
  passed/failed/blocked/cancelled`、`gate.evaluated` 与
  `artifact.accepted`，各自携带相关 id。

### 读模型

宿主返回只读投影（日志留在记录中，不进入公开视图）：

- `RunSummaryView`：id、number、workItemId、templateId、templateVersion、
  state、activeStageId、createdAt、finishedAt、revision、blocked
  （`{ code, message } | null`）、stageCount、passedStageCount、branch、
  baseCommit、headCommit、repairRounds、reviewRequired，以及 reviewOutcome
  （`pass`/`needs_revision`/`failed`/`pending` 或 null）。
- `RunDetailView` 额外包含 prompt、approvalMode、session
  （`{ mode: 'new', mainSessionId }`）、stages（`StageView[]`）、attempts、
  artifacts（引用）与快照的验证命令。
- `StageView`：id、name、description、output、kind
  （`agent`/`checks`/`report`）、state
  （`queued`/`running`/`passed`/`failed`/`blocked`/`cancelled`）、attemptCount。
  已有 `passed` 尝试的阶段为 `passed`；活动阶段跟随当前尝试；已取消运行的
  非通过阶段显示 `cancelled`；被阻塞运行的非通过阶段显示 `blocked`；否则最后
  一次尝试失败为 `failed`，其余为 `queued`。
- 列表按最新优先（createdAt、number、id 递减）。

### New run 对话框

- **Prompt**：默认取自工作项描述，可编辑；Start 要求非空白。
- **工作流模板**：按目录顺序显示 Light（5 个阶段，默认）与 Full（8 个阶段，
  也可选择）。新运行不提供单独的 Plan 选项。阶段路径显示所选模板的阶段
  （Brief / Plan / Implement / Test / Deliver，或 Brief / Requirement / Design /
  Plan / Implement / Test / Review / Deliver）。
- **审批模式**：Light/Full 默认 Auto (agent)；Human 可选，并会在 Implement
  阶段开始前于计划关卡等待批准。
- **会话**：默认且唯一支持的是 **New session for this run**。下拉列表仍会列出
  所连接工作区的实时会话（标题、相对时间、Running 标记），但选中任一已有会话
  会显示“当前版本只能使用新会话运行。”并禁用 Start。不计算已有运行的会话
  占用。
- 对话框每次渲染都计算 `checkStartSupport({ templateId, approvalMode,
  sessionMode })`；内联原因带 `role="status"` 并与 Start 关联。任何不支持的
  组合、空白提示词或开始请求进行中都会禁用 Start。不再承诺下一个运行编号。
- Start 是异步且单飞的：一次连续点击只发出一个 `POST .../runs`。成功时采用
  宿主返回、选中该运行、刷新列表与详情、关闭对话框并切换到 Runs；失败时对话框
  保持打开，下次编辑时清除失败信息，并显示带类型的原因：revision 过期（“刷新
  后重试”）、活动运行冲突、宿主不可用或通用开始失败。宿主会独立复查同一套
  支持规则并对每种拒绝给出类型化错误。
- 通过关闭控件、Escape 或背景遮罩关闭不会开始任何运行。Ctrl/Cmd+Enter 启动
  受支持且非空的运行；普通 Enter 不会。Escape 会先关闭打开的会话菜单。

### Runs 视图

- 等待列表/详情时显示加载提示；加载完成且为空时显示“No runs yet”。
- 列表按最新优先：运行编号、工作项（或“Work item unavailable”）、状态、
  模板、阶段进度与相对时间；选中运行后加载其详情。
- 运行面板：运行引用、状态标签、阻塞代码标签与宿主消息、**队长会话
  （Captain session）** 信息，以及对 `queued`/`running`/`blocked`/
  `awaiting_approval` 显示的 Cancel；终态（`completed`/`failed`/`cancelled`）
  隐藏 Cancel。任何 `awaiting_approval` 运行都会显示计划审批面板（任务预览、
  Approve/Disapprove、每个被任务使用的角色一个模型选择器）。
- 流水线阶段步骤（按状态着色、带名称的 aria-label、通过时显示勾号）；选中阶段
  检查器（位置、描述、输出、尝试次数；默认显式 → 活动 → 第一个）。
- 每个阶段的尝试历史：尝试编号、状态标签、失败代码标签与消息、门禁结果
  （门禁 id、artifact/command 类型、通过/失败标签与失败原因）。
- 运行信息：模板、保留分支、基础/实现提交（短摘要）、修复轮次、独立评审结果
  （Full）或 Light 无独立评审说明，以及快照的验证命令。
- 已接受产物：名称、SHA-256 的前 8 个十六进制字符、本地化字节数，以及
  修复轮次取代旧证据时的 Superseded 标记；“No attempts yet.” /
  “No accepted artifacts yet.” 提示。
- 轮询：控制器只在最近已知列表中存在 `queued` 或 `running` 运行时，每 1500 ms
  刷新列表与选中详情。它不计算下一阶段，也不写入浏览器运行存储。轮询失败会保留
  上次成功视图、设置不可用/重试状态，下一次轮询或 Retry 会恢复。首次加载失败
  显示横幅且不轮询，直到 Retry/refresh。释放、工作区切换或选择变化时中止请求。
- 当所连接工作区存在保留的浏览器本地 v1 运行时，显示一行旧版提示（见**旧版
  数据**）。

### 活动运行与取消

- 活动指 `queued` 或 `running`。`blocked` 不是活动状态，不会自动重试，保持
  可见，当前只能取消。
- 开始前会检查支持组合、工作区与活动运行规则，然后才创建记录。引擎的全局开始
  闸门串行化并发开始；UI 也会为活动宿主运行禁用 Run。
- 取消需要最新的 expectedRevision；过期的 revision 在任何写入前被拒绝
  （HTTP 409 `stale-revision`）。取消 `queued`/`running`/`blocked` 运行会
  将其标记为 `cancelled`、结算活动尝试、清空活动指针、阻塞原因与 lease，并
  追加 `run.cancelled`；仍存活的激活会被中止并释放。取消终态运行会原样返回。
  取消绝不会操作 DSH 会话或无关工作。
- 终态或被阻塞的运行会向队长会话发送最终协调通知，并让根会话句柄保持存活直到
  插件卸载，以便队长会话仍可在 DSH 中查看；根会话 id 仍保留在记录中。之后的
  释放（卸载或恢复清理）会先在有界时间内等待未完成的队长回合结算。

## 运行流水线

### 工作流契约

`src/factory/workflow/` 是纯模块。公开接口包括：v2/v3/v4 模板类型、可启动的
Light/Full v4 模板、仅为恢复保留的 Light/Full v3 与 Plan v2 模板、可启动的
`WORKFLOW_CATALOG`、`validateTemplate` / `collectTemplateIssues`、
`checkStartSupport` 以及验证模型。

- **Light v4 / Full v4**：Brief（只读 agent planner，输出 `brief.md`）→
  Requirement（仅 Full；输出 `requirements.md`）→ Design（仅 Full；输出
  `design.md`）→ **Plan**（只读 agent planner，输入之前的规划产物，输出
  `plan.md`，并声明 `plan` 契约，因此结构化结果必须携带经过校验的任务图与
  Implement 任务角色）→ **Implement**（agent 阶段，implementer 预设与 workspace
  隔离，输入规划产物加 `plan.md`，带 `graph` 契约，输出 `implementation.md` 并
  捕获 `implement.diff`，证据预算 262,144 字节；引擎为每次任务尝试调度新的子
  会话）→ Test（引擎 checks 阶段：在集成分支上执行快照的验证命令门禁，输出
  `test-report.md`）→ Review（仅 Full：只读 agent
  reviewer，输入规划产物以及 `implementation.md`、`implement.diff`、
  `test-report.md`，输出 `review.md` 与结构化 `pass`/`needs_revision` 决策）→
  Deliver（引擎 report 阶段，输出 `delivery.md`）。Test 与 Review 可修复回到
  Implement，最多两轮。完成产物是 Deliver 的 `delivery.md`。Human 模式在 Plan
  之后、任何 Implement 任务或子会话启动之前停在计划关卡；Auto 自动批准。
- **旧版 Light v3 / Full v3**：与 v4 相同的阶段路径，但没有 Plan 阶段和 graph
  契约；单个 implementer 子会话直接执行 Implement 阶段。这些运行仍可按快照
  恢复与执行，但不可启动。
- **Plan v2**（仅为恢复保留）：三个单代理、只读阶段，均使用 `planner` 角色与
  预设 `software-factory-planner`：
  - **Brief** → `brief.md`：非空、最大 65,536 字节、整篇至少 300 个非空白
    字符；必需的二级标题 Problem（≥80）、Goals（≥80）、Constraints（≥40）、
    Success Criteria（≥40）。
  - **Requirement** → `requirements.md`（输入 `brief.md`）：至少 400；章节
    Functional Requirements（≥100）、Non-functional Requirements（≥60）、
    Acceptance Criteria（≥80）、Open Questions（≥20）。
  - **Design** → `design.md`（输入 `brief.md`、`requirements.md`）：至少
    600；章节 Context（≥60）、Proposed Design（≥160）、Components and
    Interfaces（≥120）、Data and State（≥60）、Risks（≥60）、Validation Plan
    （≥80）。
  - 每个阶段：一个必需的产物门禁（`<stage>.output`）、重试
    `{ maxAttempts: 3, backoffMs: [2000, 8000] }`、限制
    `{ maxAttemptMs: 600000, maxStageMs: 1800000 }`、`onPass` 指向下一阶段
    （Design 为 `onPass: null`）。完成产物是 Design 的 `design.md`。
- **开始支持**：`checkStartSupport` 接受 Light 或 Full + `auto` 或 `human` +
  `new`；Plan、旧版模板与未知模板返回 `unsupported-template`，其余为
  `unsupported-approval` / `unsupported-session`，优先级为模板 → 审批 → 会话。
  旧版 Plan v2 与 Light/Full v3 只保留在展示目录中。
- **校验**会拒绝以下模板：阶段/角色/输出/门禁 id 重复、未知角色、不支持的
  kind/pattern/isolation、未知或非线性的 `onPass`、输入并非更早阶段产出、输出
  没有被恰好一个必需的产物门禁覆盖、同一产物目标有多个门禁、阶段没有必需
  门禁、非法命令门禁（argv 为空、超时/输出上限非正、输出上限超过 262,144
  字节）、尝试次数越界、backoff 长度/取值非法、限制非正、阶段限制小于尝试
  限制、完成阶段/产物非法、入口阶段不是第一个阶段，以及 v4 专属的 `plan`/`graph`
  契约（graph 契约只能位于 agent 阶段；`StageKind` 不再包含 `graph`）。所有问题
  会一次性收集并在一个 `TemplateValidationError` 中报告。

### 引擎流程

`src/factory/execution/` 包含纯记录、转换、提示词构建、投影、端口与
`ExecutionEngine`（`createEngine`）。**引擎是运行记录的唯一写入者**；每次
变更都持久化为一个记录 revision。

1. **开始**：校验请求（支持组合、非空提示词、工作区解析）并获取全局开始闸门。
   在闸门内检查活动运行冲突、计算下一个编号、创建 revision 1 的 `queued` 记录
   并追加 `run.created`，然后启动该运行的驱动。
2. **驱动（queued 运行）**：检查能力与工作区是否仍可解析；失败则以
   `capability-unavailable` 阻塞（不创建根、不产生尝试）。生成新的 DSH 会话
   id，以工作区 cwd 与宿主默认路由创建运行根会话并应用队长预设，然后提交
   `beginExecution`（running，根 id 写入 `session.mainSessionId`，第一个阶段
   活动，第一个尝试 queued）并向队长发送启动通知。队长是运行的主代理：它接收
   协调消息，但不调度阶段也不判定门禁。
3. **提升**：到达 `notBefore` 后，把排队尝试提升为 `running`（startedAt、
   deadlineAt = min(now + maxAttemptMs, 阶段空闲锚点 + maxStageMs)、
   `attempt.started`），并为该运行设置一个定时器。对 agent 阶段而言，时间限制是
   空闲守卫：`maxAttemptMs` 是一段无活动的空闲窗口，尝试截止时间从提升时开始，
   并会被子会话活动重置为 `now + maxAttemptMs`（因此活动会不断延长它，没有绝对
   上限）；`maxStageMs` 是阶段的无活动预算。空闲锚点在观测到活动时为
   `stageActivityAt`，否则取阶段周期起点；全新的运行或尝试没有活动锚点。重试继承
   阶段的空闲锚点，修复或新阶段则重新起算。阶段子代理启动后，宿主适配器的
   `watchActivity` 会上报其 DSH `session/event`；引擎（节流地）持久化这些活动并
   重设截止时间，因此持续工作的子代理不会被超时终止。超时的尝试仍会中止子代理并
   记录 `execution-timeout`，沿用既有的重试/阻塞策略。引擎自有的阶段（`checks`、
   `report`，没有子会话）以及未实现 `watchActivity` 的端口仍使用墙钟限制。由于
   活动来源是子会话事件，一次本地工具调用若超过 `maxAttemptMs` 没有发出会话事件，
   也会被视为空闲（工具调用通常会在开始时发出调用事件、结束时发出结果事件）。
4. **提示词与激活**：构建提示词并读取/校验已接受的输入产物（hash 或字节不匹配
   会使尝试失败）。在根会话下启动一个阶段子代理：provider `spawn`、delivery
   `caller`、`agentPreset` 为阶段角色的预设、`maxDepth: 1`、工作区
   cwd、单个文本提示词与中止信号（DSH 0.4 不再接受输出 schema 启动选项；
   结果 schema 写在提示词中）。激活的 `dispose()` 总会被调用（结果、失败、
   超时、取消或释放时）。重试在构建提示词前，还会从运行记录、被取代的已接受
   产物和工作树自己的 HEAD 组装交接上下文（通过 `WorktreePort.head` 读取，
   绝不使用主仓库 `inspect` 的 HEAD）。它不会恢复上一次的子会话；缺失的
   worktree 或产物只会变成提示词备注，不会使阶段失败。提交的非终态通过或重试后，引擎会向队长发送协调通知
   （已接受阶段内容或失败）；该通知是尽力而为，绝不影响运行。终态或阻塞的转换
   会先向队长发送最终通知，并让队长会话保持存活直到插件释放，以便查看。
5. **结果**：等待激活结果。激活被拒绝或 stopReason 不是 `completed` 属于
   `execution-failed`；不活动截止时间触发属于 `execution-timeout`；缺失或格式
   错误的结构化结果属于 `invalid-result`。这些都不会使阶段通过。对于 agent
   阶段，如果结果在原定墙钟截止时间之后到达、但子会话最近仍有活动，则会被接受，
   而不会判为超时。适配器读取子代理
   最终助手输出块，接受一个完整 JSON 对象（可带单个代码围栏）；文字说明或
   不完整 JSON 不产生结构化结果。结果信封包含 `stopReason`、可选的
   `structured` 与 `diagnostic`；绝不把 transcript 或工具输出当作控制状态。
6. **门禁**：对 `completed` 的产出者，评估每个必需门禁，绝不信任产出者的文字：
   产物门禁检查 Markdown 内容；声明的命令门禁由引擎通过命令端口重新运行（声明
   的 argv、工作区 cwd、超时、有界输出与中止信号）——绝不经过 shell，也绝不
   使用代理上报的结果。命令门禁只有在退出码为 0 时通过；超时、信号或启动失败
   都算失败。每个门禁结果都连带有界证据一起保存。
7. **产物与通过**：所有门禁通过后，对每个声明输出计算 hash（UTF-8 字节的
   SHA-256）、保存 blob、校验存储返回的 hash 与字节数、生成 `ArtifactRef`，然后
   以当前 revision 提交 `recordAttemptPass`。blob 一定先于引用存在。该转换还会
   确认已接受产物恰好是该阶段声明的输出，且每个必需门禁都恰好有一个通过结果
   ——门禁不能被跳过。最后一个阶段还要求完成产物；只有满足时运行才变为
   `completed`。
8. **失败策略**：`recordAttemptFailure` 把尝试标记为失败（产出者状态对应的
   情况标记为阻塞）、应用重试策略并追加对应事件：
   - 修复（`invalid-result`、`gate-failed`、`producer-failed`）：下一个尝试
     立即排队并带反馈；
   - 瞬态（`execution-failed`、`execution-timeout`、`interrupted`）：下一个
     尝试在 `now + backoffMs[attempt.number - 1]` 排队并带反馈；
   - `producer-needs-input` / `producer-blocked`：带产出者原因立即阻塞；
   - 达到尝试上限：以 `attempt-limit` 阻塞；下一个尝试开始前阶段空闲预算已耗尽
     （`maxStageMs` 内无子会话活动）：以 `stage-time-limit` 阻塞。
   反馈是失败消息（或代码）加门禁原因，截断到 8,000 个字符。被阻塞的运行保留
   活动阶段、清空活动尝试、lease 与活动指针、设置 `finishedAt`，并追加
   `run.blocked`。
9. **提交与 CAS**：转换结果是返回值而非异常；被拒绝的转换不改变记录。域 CAS
   不匹配时，引擎重新读取并针对当前记录重新评估转换/结果；若尝试已不再活动，
   结果被丢弃。无法提交的转换会以 `invalid-state` 阻塞。
10. **取消**：在运行队列内，以 expected revision 应用 `cancelRun`；中止/释放
    仍存活的激活；迟到的结果为 stale。终态运行原样返回。
11. **重复与过期结果**：`acceptExecutionResult(attemptId, envelope)` 返回
    `accepted`、`duplicate` 或 `stale`。只有当前活动且 running 的尝试能被接受，
    且只能接受一次（首个接受处理中的并发重复为 `duplicate`）。已结算或被替代的
    尝试为 `duplicate`；被中断或已取消的尝试、未知尝试、从未开始的 queued
    尝试为 `stale`。重复与 stale 都不写入。
12. **释放与空闲**：`dispose()` 中止激活、清除定时器并释放根会话，但不写入
    终态，因此下一次激活会恢复同一中断。`whenIdle()` 在没有任何引擎变更和
    定时器时完成（供测试与有序卸载使用）。

### 提示词与结果契约

- 提示词依次包含：一个角色的指令；`# Run identity`（运行 id、工作项 id、
  模板/版本、阶段名称/id 与位置、角色、尝试编号、尝试 id、结果身份常量）；
  `# Work item prompt`；`# Accepted input artifacts`（每个
  `## <name> (sha256: <hash>, <bytes> bytes)` 加完整内容）；`# Required
  outputs`（名称、门禁、格式、字节上限、非空白字符下限、必需章节大纲）；
  `# Declared gates`；结构化结果要求；以及仅在存在时出现的
  `# Repair feedback`。重试则改为在 `# Run identity` 后立即得到
  `# Attempt context`（触发尝试、有界的历史尝试、worktree 的分支/基础/当前
  HEAD、先检查 `git status` 与 `git log` 的指令、即时反馈与降级备注），在已接受
  输入之后得到 `# Prior attempt evidence (context only)`（每个相关名称的最新
  被取代已接受产物：`review.md` 优先，其后是 `implementation.md`、
  `test-report.md`，以及只含元数据与提交引用的 `implement.diff`）。该节明确不是
  已接受输入，也不能满足门禁；末尾附近还有简短的 `# Retry reminder`。
  首次尝试的提示词不包含这些节。提示词绝不包含子会话 transcript、日志事件或
  门禁证据。上限：运行提示词 ≤ 16,000 个码点、每个输入产物 ≤ 65,536 UTF-8
  字节、反馈 ≤ 8,000 个码点、重试证据合计 ≤ 64,000 个码点（每个产物仍受
  65,536 字节输入上限约束）；历史最多列最近的 12 个相关尝试。
- 结果 schema 要求 `runId`、`stageId`、`attemptId`（精确 `const` 值）、
  `producerStatus`（`completed`/`failed`/`needs_input`/`blocked`）、summary、
  可选 reason，以及由 `{ name, content }` 组成的 `outputs` 数组。schema 只使用
  DSH 支持的关键字子集（对象根、`type`、`properties`、`required`、布尔
  `additionalProperties`、`items`、标量 `enum`/`const`、恰好一个 `oneOf`、注解）
  ——不使用长度关键字。DSH 0.4 移除了提供方结构化输出工具；子代理把结果作为
  最终助手消息中的单个 JSON 对象返回，宿主解析该对象，并由引擎执行下面的校验。
- 草稿校验（由代码而非 schema 执行）强制：精确身份、拒绝未知字段、
  summary/reason 上限（各 4,000 码点）、completed 输出完整性（每个声明输出
  恰好一次、无未知名称）、每个输出的内容上限（产物门禁的 65,536 字节），以及
  序列化输出内容总量上限 262,144 字节。`failed` 需要 reason；`needs_input`/
  `blocked` 需要 reason 且可以没有输出。
- 已接受的通过结果只保存产出者状态（`completed`）、summary、输出引用与接受
  时间；完整结果内容保存在产物存储中。

### 产物与门禁

- 产物身份：`id = 'art-' + sha256(stageId + '\n' + name + '\n' +
  contentSha256)` 的前 32 个十六进制字符；`sha256` 是 UTF-8 内容的小写十六进制
  SHA-256；`attachmentId = 'sha256:' + sha256`；`bytes` 是 UTF-8 字节长度。
  产物引用还携带阶段与尝试 id 以及 `acceptedAt`。
- blob 通过 DSH attachments（`saveFile`）保存，按引擎 hash 与字节数校验，读取
  时消费完整附件流（存储的流结束完整性检查会运行），并限制在 262,144 字节。
  运行记录只保留引用；宿主路径绝不进入记录。缺失与损坏附件是不同类型的失败。
  当前范围不包含保留/回收策略：已保存对象不会被自动删除。
- 产物门禁：非空、字节上限、整篇非空白字符下限，以及必需的二级 ATX 标题
  （去除首尾空白后大小写不敏感；章节正文在下一个一级/二级标题处结束；围栏代码块
  被忽略；必需章节有最小字符数）。证据包含 hash、字节数与每项检查结果。
- 命令门禁：只使用声明的 argv、工作区 cwd、超时、有界收集的 stdout/stderr
  尾部（丢失式收集会报告截断）、1,000 ms 终止宽限期、调用方中止传播与启动错误
  分类。证据记录 argv、cwd、退出码/信号/超时/截断摘录，摘录限制在门禁的
  `maxOutputBytes` 内。

### 阶段角色边界

队长根、Light/Full 的规划阶段与旧版 planner 预设使用
`software-factory-planner`/`planner-role`，其
`tools.restrict({ allow: [] })` 不留下任何文件、shell、网络或委派工具；子代理
在最终助手消息中返回 JSON（DSH 0.4 移除了 `structured_output`）。

Light/Full 的实现与评审使用专用预设。`software-factory-implementer` 挂载
`@deepseek-ai/dsh-tool-fs`、`@deepseek-ai/dsh-tool-fs-search`（必须带
`sampleOverCapGlobResults: false`）与 `@deepseek-ai/dsh-tool-bash`，外加已安装的
`dsh-agentic-software-factory/role-boundary` 导出。`software-factory-reviewer`
只挂载关闭 write/edit/applyPatch 的 `dsh-tool-fs` 与 `dsh-tool-fs-search`。
role-boundary 插件监听串行的 `agent/created` 事件，对
`agentPresets.composedPreset` 匹配其预设 id 的代理，用
`ctx.tools.get(name, agent)` 过滤允许列表，并在首个回合前调用
`agent.ctx.tools.restrict({ allow })`。Implementer 保留
bash/read/write/edit/apply_patch/glob/grep/read_image；reviewer 只保留
read/glob/grep/read_image。预设作用域的允许列表无法命名预设自身的工具，因此必须
在 agent 作用域施加限制。委派会把审批固定为 `never`，无需交互审批。根被固定为
`workspace-write` 并检查解析后的沙箱模式。子代理以运行 worktree 为 cwd（实际
工作目录）；implementer 是唯一能写代码的角色。

### 规划、验证与修复

规划属于运行的一部分：Light 用只读 planner 阶段产出 `brief.md`；Full 还会产出
`requirements.md` 与 `design.md`。已接受的规划产物会传给 Implement（以及 Full
的 reviewer）。用户仍可在 DSH 会话中编写并提交额外的规划文件，并在工作项提示词
中引用；implementer 与 reviewer 会从 worktree 读取它们。`.factory/config.json`
归用户所有且可选。存在时必须声明至少一条命令；每条命令包含 id 与在 worktree
中无 shell 执行的 argv，带超时/输出上限以及可选限制。工作树会快照为运行基础
提交：工作区没有 git 仓库时宿主会初始化，未提交的更改会被捕获但不会移动用户
分支。快照中没有配置时，运行不包含验证命令。解析后的命令门禁在开始时快照进
checks 阶段。

Implement 通过后，引擎把 worktree 提交到运行分支，并捕获相对基础提交的
`implement.diff`。Test 与 Review 的证据绑定到该实现提交；新的实现提交会取代之前
的产物。Test 失败或 Review 返回 `needs_revision` 时会带着有界反馈回到
Implement（修复轮次上限为两轮，超过后以 `repair-limit` 阻塞）。每次重试的提示词
都会根据记录与 worktree HEAD 重建交接：之前的实现说明、diff 元数据、Test/Review
证据以及完整的 `review.md` findings（在重试预算内）都作为仅上下文附上，因此
代理从已有工作继续，而这些产物不会变成已接受输入，也不会满足门禁。完成的运行在安全
快进时会把工作区开始时所在的分支快进到实现提交，让交付的目录和 Markdown 文件
真正出现在项目文件夹里；否则保留运行分支并给出诊断。分支始终保留；完成后移除
worktree，被阻塞/失败/取消的运行两者都保留。发布不会创建合并提交或强制推送，
工作区有未提交的跟踪文件改动或分支已前进时不会改动工作区。

## 宿主集成

### DSH 服务

`src/index.ts` 注入 `webServer`、`workspaceRegistry`、`agents`、`subagents`、
`agentPresets`、`attachments`、`storageDomain`、`credentials`、`sessions`、
`subprocess`、`agentDefaultModel` 与 `llm`。`sessions` 提供阶段子代理的 `session/event` 活动事件流，
用于空闲截止时间。`permissionPresets` 与 `sandboxPolicy` 作为可选宿主服务
读取，但 Light/Full 的能力预检要求它们存在。宿主入口导出 `name`、`inject` 与异步 `apply(ctx)`。宿主
路由前缀通过 `ctx.webServer` 以 `auth: 'required'` 注册；导航
（`uiWorkspace.openSession`）只是客户端已有的能力，不是宿主服务。

### 存储

- 域：`software_factory`，版本 2，布局 `per-record`，包含 `runs` 与
  `github_connections` 两张表；`compatibleVersions: [1]` 使旧的运行记录继续
  可读。运行值 schema 是严格 zod 4.6.6 的 `RunRecord` 镜像，并带编译期对齐
  检查。`invalidRecords`
  故意不设置（使用拒绝默认值）：格式良好但不符合 schema 的已存记录在打开时被
  拒绝。
- 键：`<workspaceId>_<runId>`，适配器在任何表调用前按
  `/^[a-zA-Z0-9_-]+$/` 校验；运行 id（`run-<uuid>`）与 DSH 工作区 id 保证键
  安全。
- 后端：DSH 默认存储路由（`storageDomain` 的 `backend: json`，`routes` 未
  设置），即 `storage-json`，根目录 `$DSH_HOME/storages`。每个运行是
  `storages/software_factory/runs/<key>.json` 下的一份文档，形如
  `{ "version": 2, "record": { ... } }`；不会写入整单元文件。由于每次 put 都会
  重写整份记录文档，记录应保持精简且只存引用。
- 适配器写入（`src/host/records.ts`）：每次 `create`/`update` 在触碰表前用运行
  schema 解析完整记录；非法写入绝不会到达表。`create` 先检查不存在（`get`）再
  `put`（仅创建；已存在则抛出 `run-already-exists`）。`update` 校验
  workspace/id 身份，并在已存 revision 上执行一次 CAS `table.update`
  （过期 → `stale-revision`，不 put、状态不变；键缺失 → 域 `missing-key`，绝不
  upsert）。`loadAll` 解析每个存在的记录——非法记录会直接报错而非被跳过。
- **v3 增量字段**：运行记录可带可选 `worktree`（`path`、`branch`、
  `baseCommit`、`repositoryRoot`）、`headCommit`、`verification` 与
  `repairRounds`；产物引用可带 `commitId` 与 `superseded`；阶段快照接受 v3 的
  kind/producer/captures/review/repair 与 `templateVersion` 3。运行 schema 未
  变，旧文档继续加载。
- **已接受的 M1 限制（`storage-json` `per-record`）**：后端会把格式错误的 JSON
  与带有不被接受版本戳的文档读取为**不存在**的记录：域打开成功、该运行从宿主
  状态中消失、文件原样保留在磁盘上。没有额外的完整性层，也不会作为错误暴露。
  该行为在 S2 中观察到，并在 T2.8 中再次观察到（重启后格式错误与 version 2
  文档均不可见；宿主正常启动；伪造 run id 返回 404；文件未被改动）。格式良好
  的 version 1 文档若记录不符合 zod 仍会在打开时被拒绝（`invalid-record`），
  如 S2 所示。

### 工作区项目记录（`.factory`）

DSH 存储是权威历史（运行记录、日志、尝试、门禁证据、会话、附件 blob）。用户
选择的本地工作区会得到一份派生的、可评审的项目记录，证明该项目曾用本插件
运行，并携带当前已接受产物的副本：

```text
<workspace>/.factory/
  project.json
  config.json            # 用户所有，导出器绝不写入
  plan/                  # 用户所有，导出器绝不写入
  runs/<runId>/manifest.json
  runs/<runId>/artifacts/<name>   # Markdown 与 implement.diff
```

- **纯模型**（`src/factory/project-record/`）：`buildProjectRecord` /
  `projectRecordSchema`、`buildRunManifest` / `runManifestSchema`、
  `validateExportPaths`（拒绝分隔符、路径穿越、绝对路径、隐藏段、重名与不安全
  id）、确定性 `serializeFactoryJson`（`JSON.stringify(value, null, 2) + "\n"`）
  以及触发条件判断。不导入 Node、DSH、DOM 或定时器；不向运行记录添加字段，也
  不新建 DSH 表。
- **格式**：`project.json` 保存 `schemaVersion: 1`、`factoryProjectId`
  （`prj_<uuid>`）、`plugin`、`pluginVersion`、`createdAt`。每份
  `manifest.json` 保存同样的版本/身份/插件字段、运行身份（`id`、
  `workspaceId`、`workItemId`、模板/审批、`state`、`revision`、`createdAt`、
  `finishedAt`）、声明的阶段顺序、仅门禁结果，以及按接受顺序排列的已接受产物
  （`id`、`name`、`format`、`stageId`、`attemptId`、`sha256`、`bytes`、
  `path`、`acceptedAt`）。v3 运行还记录 `templateVersion: 3`、`branch`、
  `baseCommit`、`headCommit`、`repairRounds`、`reviewRequired`、
  `reviewOutcome` 与 `verification` 命令快照；产物可带 `format: 'text'`（diff）
  与 `commitId`。v2 Plan 清单省略新字段，重建时字节不变。清单是确定性的（键顺序
  稳定），绝不包含提示词、transcript、工具日志、尝试结果、会话 id、门禁原因/
  证据、附件 id、worktree 路径或绝对宿主路径。`path` 是权威字段。
- **身份**：`project.json` 是唯一无法从 DSH 重建的 `.factory` 数据。
  `createProjectExporter`（`src/host/project-export.ts`）通过小型
  `ProjectFilesPort`（Node 适配器：目标目录写临时文件后改名；独占创建使用
  link/O_EXCL）以原子“仅不存在时创建”方式认领它，并采用已存在的合法文件。
  格式错误或外来的文件绝不被覆盖：导出中止并记录诊断。删除 `project.json` 会
  开始新的项目 id；复制仓库会复制同一 id（本切片不做 fork 检测）。
- **导出**（`src/host/project-export.ts`）：通过 workspaces 适配器实时解析
  工作区目录（绝不信任 `record.workspacePath`）；先读取并校验每个当前已接受
  产物正文（SHA-256 与字节数，包括 `implement.diff`）再写任何文件；被修复轮次
  取代的旧产物不导出；逐个原子写入产物正文，字节相同则跳过；最后写
  `manifest.json`。导出按工作区串行、通过记录本身按 revision 去重，并且幂等。
  所有失败都通过诊断回调报告并被吞掉。
- **触发**（`src/host/records.ts`）：`createExportingRecordsAdapter` 包装带校验
  的 CAS 记录适配器；`loadAll`/`create` 直接委托，`update` 先委托，写入成功后
  仅当已接受产物集合增长或运行进入停止态（`blocked`、`completed`、`failed`、
  `cancelled`）时才调度 `exportRun(next)`。引擎仍是唯一记录写入者，其契约不变。
  `exportRun` 的失败绝不会使记录提交失败。
- **启动补写**（`src/host/plugin.ts`）：域打开后，插件异步发起
  `reconcile(records.loadAll())`（不等待）。它导出所有停止态运行（即使尚无已
  接受产物）以及所有已有已接受产物的活动运行，从 DSH 修复缺失或不匹配的
  `.factory` 文件，无需重跑运行。加载失败只记录日志。
- **版本**：`src/host/plugin-version.ts` 在激活时通过包公开的
  `./package.json` 导出读取一次插件版本，因此预构建包与已安装 profile 都不依赖
  硬编码版本，也不会在仅修改包版本时过期。
- **限制**：仅本地工作区（宿主 `fs` 写入不遵循 DSH 工具/沙箱策略，也无法到达
  远程/SSH 环境；写入器置于端口之后，便于以后使用 `ctx.fs`/远程实现）。
  `.factory` 目录不会被自动加入 `.gitignore`；可在运行之间提交整个 `.factory/`
  或忽略派生的 `.factory/runs/`。`.factory/config.json` 与 `.factory/plan/` 归
  用户所有；`.factory/config.json` 存在时必须有效，缺失时运行不包含验证命令。
  worktree 池 `.agents/worktrees/` 自带自我忽略的 `.gitignore`。Work Items 与
浏览器项目连接仍在浏览器本地；UI 导出状态、保留/GC 与 fork 检测不在范围内。

### GitHub 账号与仓库连接

- 面板支持 GitHub OAuth 设备流程登录，也支持个人访问令牌。令牌只保存在宿主
  凭据记录 `dsh-agentic-software-factory/github`（kind `grant`）中，接口响应、
  日志、运行记录、`.factory`、git 配置与浏览器状态都不包含令牌。
- 设备流程需要启用 Device flow 的 GitHub OAuth App。通过插件配置
  `githubClientId` 或环境变量 `DSH_SOFTWARE_FACTORY_GITHUB_CLIENT_ID` 提供客户端
  id；未配置时隐藏该按钮，仍可使用令牌。`gh` 仍只用于 PR 交付。
- 仓库选择器支持搜索、GitHub 分页、可见性与推送/只读标记，并可创建个人仓库
  （默认私有，`auto_init: false`）。连接只修改工作区的 `origin` 远程并保存
  链接；初始化非 git 工作区或替换冲突的 origin 都需要显式确认。取消关联只
  删除链接。连接不会 push、pull 或 fetch。
- 克隆会把仓库克隆到新文件夹、注册为新工作区并自动建立链接。令牌只通过临时
  `GIT_ASKPASS` 辅助脚本从子进程环境传入，操作结束后删除；非空目标会被拒绝，
  失败时只清理本次操作创建的目录。
- 旧的 GitHub issue 字段仅作为历史数据保留读取；UI、提示词与 PR 正文不再
  使用它们，也没有任何 issue 拉取路由。

### 路由

一个前缀路由 `/software-factory`，`auth: 'required'`（无 cookie/坏 cookie 在
DSH 准入阶段就以 401 拒绝，不进入处理器）。纯函数接缝
`handleRequest(service, request)` 接收 `{ principalKind, method, path, body }`
并返回 `{ status, headers, json, text }`；Node 适配器读取已准入的 peer 与有界
请求体并写出响应。路由层只调用 `FactoryService`，绝不导入或写入运行存储。

| 方法 | 路径 | 成功 | 说明 |
| --- | --- | --- | --- |
| GET | `/software-factory/workspaces/:workspaceId/runs` | 200 `{ runs: RunSummaryView[] }` | 最新优先 |
| GET | `/software-factory/workspaces/:workspaceId/runs/:runId` | 200 `{ run: RunDetailView }` | 按工作区限定 |
| POST | `/software-factory/workspaces/:workspaceId/runs` | 201 `{ run: RunSummaryView }` | 请求体 `{ workItemId, prompt, templateId, approvalMode, session: { mode } }` |
| POST | `/software-factory/workspaces/:workspaceId/runs/:runId/cancel` | 200 `{ run: RunSummaryView }` | 请求体 `{ expectedRevision }` |
| GET | `/software-factory/workspaces/:workspaceId/runs/:runId/artifacts/:artifactId` | 200 文本 | Markdown 为 `text/markdown; charset=utf-8`，捕获的 diff 为 `text/plain; charset=utf-8`；产物必须属于该运行 |

- 仅限 owner：处理器要求 `principalKind === 'owner'`；缺失或非 owner 主体在任何
  路径、请求体或服务工作前得到 403 `forbidden`。Node 适配器也会在读取请求体
  前拒绝非 owner peer。
- 请求校验：JSON 请求体必须是只包含文档字段的 JSON 对象（zod 严格对象）；未知
  字段与类型错误/缺失是 400 `invalid-input` 并带字段路径；格式错误或空的 JSON
  是 400 `invalid-json`；请求体上限为 32 KiB UTF-8 字节。取消要求整数
  `expectedRevision`。路径 id 会 URL 解码；未知方法或路径在不触碰服务的情况下
  返回 404 `not-found`。
- 响应：JSON 或 Markdown 文本；每个响应（包括错误）都带 `Cache-Control:
  no-store`。错误格式为 `{ "error": { "code", "message", "field"? } }`。意外
  失败转为安全的 500 `internal`，不泄露消息或路径。
- 错误码与状态：`invalid-input` 400、`invalid-json` 400、`forbidden` 403、
  `workspace-not-found` / `run-not-found` / `artifact-not-found` /
  `not-found` 404、`active-run-conflict` 409、`stale-revision` 409、
  `unsupported-template` / `unsupported-session` / `unsupported-approval` 422、
  `internal` 500。
- 产物读取在触碰 blob 前强制运行与工作区归属；缺失或损坏的 blob 是 404
  `artifact-not-found` 或安全的 500 `internal`（不泄露损坏细节）。

### 适配器

- **Agent**（`agents.ts`）：`createRoot({ sessionId, workspaceId, cwd })` 调用
  `ctx.agents.create({ sessionId, meta: { cwd }, agentOptions:
  ctx.agentDefaultModel.currentSelection() })`，通过
  `workspace.attachSession(sessionId)` 把新会话附加到工作区，并持有句柄；失败
  会拒绝（引擎以 `root-unavailable` 阻塞）。`resumeRoot(sessionId)` 先检查
  `ctx.workspaceRegistry.archivedSessionIds`，对已归档会话返回 `unavailable`
  （原始 DSH resume 仍会成功），再调用
  `ctx.agents.resume({ resumeSessionId, agentOptions: currentSelection() })`；
  失败以及已归档/缺失会话都返回 `unavailable`，绝不创建替代根。
  `releaseRoot` 释放持有的句柄并容忍重复释放。`checkCapabilities` 要求
  `spawn` provider 的 `agentPreset` 与 `depthLimit` 能力。
  `startStage` 先检查能力与已持有的根，然后调用
  `ctx.subagents.startActivation(...)`：provider `spawn`、delivery `caller`、
  阶段角色预设（planner、implementer 或 reviewer）、maxDepth 1、工作区 cwd、
  一个文本 `ContentBlock` 与透传的中止信号（DSH 0.4 没有 `outputSchema` 选项）。
  它从子代理最终助手输出中解析一个
  完整 JSON 对象（容忍单个代码围栏），只映射
  `stopReason`/`structured`/`diagnostic`（绝不把 transcript 当作控制状态），
  并且总是释放。它还实现 `watchActivity(childSessionId, listener)`：订阅
  `sessions` 事件流，只把该子会话的事件转发给引擎；引擎用它计算空闲截止时间。
- **产物**（`artifacts.ts`）：`put` 做 UTF-8 编码、计算 hash、调用
  `ctx.attachments.saveFile({ data, name })`、校验返回的
  `attachmentId === 'sha256:' + hex` 与字节数，返回
  `{ sha256, bytes, attachmentId }`；绝不调用 `fileHostPath`。`get` 构建只有
  元数据的 `FileAttachmentRef`、消费完整流、读取上限为 262,144 字节及 ref
  声明的字节数，并映射为 `artifact-not-found`、`artifact-corrupt`、
  `artifact-read-failed`、`artifact-too-large`。
- **命令**（`commands.ts`）：`ctx.subprocess.spawn` 使用显式 argv、cwd、stdio
  stdin `ignore` 与有界 stdout/stderr（`maxBytes`）、1,000 ms 宽限期，以及
  合并调用方中止与门禁超时的信号；收集尾部并记录丢失/截断标志；分类
  `timedOut`、结果信号与启动失败（同步抛出、拒绝的结果、预先中止的信号、非法
  输入）。不使用 shell，也不覆盖 env。
- **工作区**（`workspaces.ts`）：`ctx.workspaceRegistry.get(id)` 加上
  `environments.mainDirectory(workspace.defaultEnvironmentId)` → 主目录或 null
  （引擎据此阻塞或拒绝）。新根通过 `attachSession` 附加到工作区。
- **时钟 / id / hash**：系统时钟与定时器；基于 UUID 的 `run-<uuid>`、
  `attempt-<uuid>`、纯 UUID 根会话 id，以及每个适配器稳定的 `owner-<uuid>`；
  Node `crypto` SHA-256（小写十六进制）。

### 恢复

`engine.recover()` 在插件激活时运行（激活不等待它）。它加载全部运行记录，对
每个尚未由当前引擎拥有的持久化 `queued`/`running` 运行执行：

1. 如果持久化了根会话 id：以相同 id 调用 `resumeRoot` 并传入宿主默认路由。
   已归档或不可恢复的根（或恢复调用被拒绝）会以 `root-unavailable` 阻塞运行
   （`run.blocked`，不追加 `run.recovered`，不创建替代根），并记录被中断尝试的
   结果。适配器会在 resume 前检查 `archivedSessionIds`。
2. 否则（尚未创建根的 queued 运行）：继续。
3. 取得新 lease `{ owner: ids.owner(), epoch: previous + 1 }` 并应用恢复转换：
   持久化的 `running` 尝试变为 `failed` 且原因为 `interrupted`，按重试策略
   继续（backoff；尝试上限仍适用，可达 `attempt-limit` 阻塞）；持久化的
   `queued` 尝试留给调度器；追加 `run.recovered`，携带被中断尝试的 id
   （queued 运行的 lease 接管为 null）。
4. 启动该运行的驱动。已通过的阶段绝不重跑；只继续被中断或排队的阶段。
5. 持久化的 `blocked`、`completed`、`cancelled`、`failed` 运行被忽略。旧激活
   永远不被视为存活；其结果 stale 且不写入。无法提交的恢复转换/结果会以
   `invalid-state` 阻塞。插件 dispose 中止激活但不写入终态，因此下一次激活会
   恢复同一中断。
6. 恢复不占用激活/HTTP：运行加载是异步的。加载失败会记录日志；后续引擎调用
   会暴露 `storage-failed`。
7. 与恢复同时，激活会发起“工作区项目记录”一节所述的 `.factory` 补写。终态
   记录即使不被恢复处理，也会被导出/修复；导出失败只作为诊断。

## 客户端接线

- `FactoryShell` 读取项目连接、工作区连接、WorkItem 存储、会话列表与宿主运行。
  它渲染顶部导航（品牌、Work Items/Runs、项目选择器）、所选视图与模态框。
- `useHostRuns(client, workspaceId)` 封装框架无关的
  `createHostRunsController`：每个 client/workspace 一个控制器，由 hook 启动并
  释放，通过 `useSyncExternalStore` 读取。快照字段：`workspaceId`、`runs`、
  `selectedRunId`、`detail`、`loaded`、`loading`、`detailLoading`、
  `unavailable`、`retrying`、`error`；动作：`selectRun`、`refresh`、
  `startRun`、`cancelRun`。
  - 请求是同源 GET/POST 且 `cache: 'no-store'`；id 会
    `encodeURIComponent` 编码；客户端读取上述五条路由（列表、详情、开始、
    取消、产物）。`HostRunClientError` 携带信封的 code/status/field，以及
    `network`、`invalid-response`、`aborted`。
  - 只在最近已知列表中存在 `queued` 或 `running` 运行时每 1500 ms 轮询；刷新
    列表与选中详情。开始/取消会采用宿主返回、选中该运行，并立即 GET 列表与
    详情。失败的指令会抛出且不改变状态；失败的轮询设置
    `unavailable`/`retrying` 并保留上次成功视图；首次加载失败不轮询，通过
    `refresh` 恢复。释放在途的列表/详情/指令请求；选择变化会中止上一个详情
    请求。
- Work Items 视图只消费宿主运行摘要，用于在存在活动（`queued`/`running`）运行
  时禁用 Run，并选择 Run / Run again；工作项本身仍保存在浏览器本地。
- Runs 视图渲染宿主列表/详情，不计算阶段，也不写入运行存储。
- 旧版计数来自 `readLegacyRunCount(workspaceId)`：只读
  `dsh-agentic-software-factory.runs.<workspaceId>`（存储拒绝视为无），返回
  JSON 数组长度；不修改、不删除、不导入、不执行该值。
- 会话目录是纯模块，读取 DSH 实时状态（`sessionIds`、`archivedSessionIds`、
  `useSessions`）；**Open session** 只在点击时调用 DSH 已有的
  `uiWorkspace.openSession`。不保存标题或存在性。

## 旧版数据

- **v1 浏览器运行**：`dsh-agentic-software-factory.runs.<workspaceId>` 下的旧
  记录被原样保留。v1 运行域与浏览器仓储仍留在代码树中（`src/factory/run/`、
  `src/ui/run/browserRunRepository.ts`）以便保留记录及其测试使用，但实时页面
  不再组合它们。当计数非零时，Runs 视图显示一行提示（“此前保存在浏览器本地的
  运行仍保留在此浏览器中，但不会显示或执行。”）；绝不列出、导入、迁移、写入、
  删除或执行它们。没有旧版运行迁移。
- **工作项旧版数据**：`issues` 键只作为工作项的读取回退，保存工作项时写入新键
  （见上文）。早期切片生成的旧运行 id（`run-work-item-<n>-<m>`）不是宿主运行
  id，也不会与 `run-<uuid>` 冲突。
- **项目连接与工作项**保存在浏览器本地并按工作区分区；**运行**存在于宿主存储
  中。取消连接/重新连接后，宿主运行仍会再次可见；工作项则属于当前浏览器。

## 验证状态

记录与原始结果位于 `system_planning/`：

- **S1a**（`spikes/S1a-run-root.md`）：在 DSH 0.3.0-rc.5 上通过。使用生成的
  会话 id 与工作区 cwd 创建自有根；caller-delivery spawn 子代理带输出 schema
  返回类型化结构化结果；宿主重启后按持久 id 恢复根；缺失根被拒绝；可通过
  注册表的已归档会话集合检测归档根（原始 resume 仍会成功，因此适配器必须
  把关）；释放句柄后会话仍可持久列出与恢复；自动恢复不会恢复无提示词根，也不被
  依赖。
- **S1b**（`spikes/S1b-role-boundary.md`）：在 DSH 0.3.0-rc.5 上通过。在预设的
  `tools.restrict({ allow: [] })` 下，子代理可见工具只有 `structured_output`；
  全局注册的探针工具与真正的 subagent/委派工具都被隐藏且无法调用；边界由组合
  强制。DSH 0.4 移除了提供方 `structured_output` 工具，工厂预设不再留下任何
  工具；见迁移记录。
- **S2**（`spikes/S2-storage.md`）：通过，并带有“存储”一节所述的已接受限制。
  已验证持久化的 per-record 打开/读写/重启、并发更新串行化、通过
  `table.update` 的 revision CAS、打开时拒绝格式良好但不合法记录、键规则，以及
  格式错误/外来版本文档被读取为不存在的行为。
- **S3**（`spikes/S3-artifacts.md`）：通过。`saveFile` 返回的
  `sha256:<hex>` 与独立计算结果一致；`readFileStream` 返回字节完全一致的内容；
  对象在插件重载与宿主重启后仍存在；缺失/损坏附件以稳定错误码失败；对象存放在
  会话日志之外，不自动回收，探针未观察到通用文件准入上限（接受 8 MiB）。
- **S4**（`spikes/S4-routes.md`）：Web 客户端通过（owner 200、无 cookie 401、
  非 owner 403）；**Desktop 未验证**。
- **DSH 0.4.0-rc.1 迁移与冒烟**（`spikes/DSH-0.4-migration.md`、
  `spikes/M1-host-verification.md` 的 0.4 小节、
  `spikes/M1-host-verify/results-0.4.0-rc.1/`）：通过。插件从被移除的子代理
  结构化输出 API 迁移到严格的最终输出 JSON（引擎校验不变），并从
  `Workspace.path` 迁移到环境主目录；运行根会附加到工作区。`npm run verify`
  以 394 个测试通过；DSH 0.4.0-rc.1 的打包冒烟通过 18/18 项，包括真实 Web UI
  点击 Start 并完成 Plan 运行、重启恢复且不重跑 Brief、产物读取、拒绝、已安装
  `planner-role` 解析与存储限制。限制：Desktop 未验证；Runs 视图对程序化根仍
  显示 `Root session: Session unavailable`（真实 Open-session 仍由 VM 覆盖）。
- **T2.8 真实宿主冒烟（DSH 0.3.0-rc.5，历史）**（`spikes/M1-host-verification.md`、
  `spikes/M1-host-verify/results/smoke-result.json`，18/18 项）：通过。在一次性
  profile 中通过 `dsh plugin add` 安装打包的 `0.1.0` tarball（非链接），在真实
  页面点击 **Start run** 启动真实 Plan 运行（一次 POST、3/3 阶段完成、三个
  产物、未经独立评审提示），第二个运行在 Requirement 阶段被 SIGKILL 后于宿主
  重启时恢复且未重跑已通过的 Brief 阶段；宿主返回类型化拒绝且 UI 内联显示；
  产物读取 hash/字节一致；已安装的 `planner-role` 导出通过实时预设注册表解析；
  存储限制被观察到。限制：Desktop 未验证；真实 Runs 视图对程序化根显示
  `Root session: Session unavailable <id>`，因为种子工作区的会话账户没有列出
  它们（根存在、可恢复、可释放；真实 Runs 视图中的实时标题/Open session 未
  验证，由 VM fixture 覆盖）；账户/凭据的控制台与 stderr 噪声来自复制的凭据，
  而非本插件。
- **T3.5 UI 验证（DSH 0.3.0-rc.5，历史）**（`verification/T3.5-ui-verify.md` 与
  `verification/T3.5-ui-verify/`）：通过。VM harness（构建后的客户端通过真实
  模块加载器信封；入口/槽位完整且无控制台输出；加载/空状态；失败轮询保留并
  重试；Start/Cancel 各一次命令加刷新且不写运行存储；只读旧版提示；构建后的
  客户端对真实 owner-only 路由/应用/投影/取消转换（假引擎））与真实页面状态
  （empty、loading、active、completed、blocked、cancelled、host-unavailable、
  legacy notice）均通过。T3.5 未在真实页面点击 Start（由 T2.8 覆盖）；
  active/loading/unavailable 使用 CDP fixture 与故意失败；Start 的单命令行为
  由 VM harness 验证。
- **T4.1 验证门**：`npm run verify` 通过——typecheck、lint、build、16 项静态
  检查和 394 个测试（0 失败），并补充了针对格式错误结果上限、并发重复接受、
  被替代尝试的迟到结果以及根不可恢复时不创建替代根的测试覆盖。
- **`.factory` 项目记录切片**：`npm run verify` 通过——typecheck、lint、build、
  16 项静态检查与 425 个测试（0 失败）。覆盖包括纯项目/清单模型与路径/触发
  规则（`tests/factory-project-record.test.mjs`）、基于临时工作区的导出器
  （身份认领/采用、精确字节、无操作与 revision 重导出、过期修复、非法身份
  拒绝、并发认领、诊断、路径包含、`whenIdle`/`dispose`，
  `tests/host-project-export.test.mjs`）、启动补写/`whenIdle` 与版本查找
  （`tests/host-plugin.test.mjs`），以及真实引擎 Plan 运行导出到 `.factory`
  （`tests/host-composition.test.mjs`）。另把打包 tarball 解压到临时目录（不安装
  到 profile）、修改其 `package.json` 版本后，构建后的宿主包在激活时记录了该
  修改后的版本，确认运行时通过 `./package.json` 查找版本。

继续保留的验证限制：Desktop 未验证（当前环境没有 Desktop 宿主）；真实 Runs
视图中程序化根的实时标题/Open session（0.3 与 0.4）；本修订中提示式队长会话的
真实宿主冒烟（目前由引擎与宿主适配器测试覆盖，尚无真实宿主记录）；已接受的 storage-json
格式错误/外来版本限制；`.factory` 项目记录仅支持本地工作区的限制（不触达
远程/SSH 环境，本切片未在真实宿主上验证）；下方的当前功能范围。

## 重构后的真实宿主冒烟

最终打包构建（DSH 0.4.0-rc.1）已安装到一次性 Web profile 并做了端到端验证：
Light 成功、Light 验证失败→修复、Full `needs_revision`→修复→重新评审→交付、
SIGKILL/重启恢复与 worktree 重新挂载、取消、升级 profile 后旧 Plan v2 运行恢复、
`.factory` 导出、UI 的模板/评审/分支展示，以及 implementer/reviewer 工具允许
列表。全部通过；见
[LF-real-host-smoke.md](../system_planning/verification/LF-real-host-smoke.md)。
早期修复前冒烟暴露了可选宿主服务在 `inject` 之外必须用 `ctx.get(...)` 读取的
问题；修复后已重新验证。Desktop/Windows 仍未验证；冒烟夹具位于 `/tmp`，
workspace-write 的临时目录授权是已记录的注意事项，不是硬边界。

## 当前范围

本版本交付：原生标签页与跟随主题的页面；项目连接；带提示词模板辅助的浏览器本地
工作项；New run 对话框（默认 Light、可选 Full、对不支持的审批/会话组合给出类型化
开始拒绝、异步单飞开始、不承诺编号）；`software_factory` 持久域中的宿主运行与
Light/Full v4 引擎（隔离的 git worktree 与保留分支、计划审批关卡、任务图
Implement（每次任务尝试使用新子会话与独立 worktree、合并后联合重测）、引擎拥有的验证与交付、只读
Full 评审、提交/diff 捕获、修复轮次、证据取代、产物门禁、命令门禁、内容寻址
产物、重试/退避/上限、类型化阻塞、取消、日志、lease、fencing、恢复）；仅所有者的
路由与 DSH 适配器（队长根、带 agent 作用域工具边界的角色预设、默认路由根
创建/恢复、内容寻址附件、argv 命令门禁、直接 git worktree 适配器、
`.factory/config.json` 读取器）；宿主驱动的 Runs 视图（轮询、含分支/评审/验证的
运行信息、尝试、门禁结果、带取代标记的产物、队长会话、取消）；只读旧版提示；
`.factory` 下的派生工作区项目记录（身份、带 v3 分支/提交/评审/验证元数据的确定性
清单、当前已接受的 Markdown/diff 产物、启动修复、不触碰用户拥有的 config/plan）；
以及 `en`/`zh` 文案。

**不包含**（按重构计划）：运行产物之外的项目级规划文档、第三种模板、任务图之外的并行实现、安全快进发布之外的通用自动合并、
拉取请求、已有会话执行、单一计划关卡之外的人工审批、持久的队长决策请求、并行模式、Agent Teams、
SSE 推送、超出引用路由的产物查看器、事件浏览器、按角色选择模型、工作项导出，
以及旧版浏览器运行迁移。旧版 Plan 模板只为恢复旧运行保留；planner 预设同时用于
Light 与 Full 的规划阶段。派生的 `.factory` 记录不替代 DSH 历史。引擎假定一个
宿主进程拥有一个运行；记录的
revision、lease、fencing token 与 CAS 为以后的多进程 lease 留有余地而不改变
格式。队长接收协调通知并回复，但没有决定或门禁权限。

## 兼容性

面向 DeepSeek Harness 0.4.0-rc 系列（`engines.dsh: ^0.4.0-rc.1`），并在 DSH
0.4.0-rc.1 与 Node v24.24.0 上开发与验证（宿主与客户端类型包 0.4.0-rc.1、
Cordis 4.3.0），使用 zod 4.6.6（运行中 DSH 安装的版本，内联进宿主入口）。
0.3.0-rc.5 的设计与冒烟证据保留在历史探针记录中。它使用
`slots`、`locale`、`sidebar.panellist` 与工作区客户端约定、标准 `useSessions`
属性以及 `uiWorkspace.openSession`；宿主侧使用前缀路由、`workspaceRegistry`、
`agents`、`subagents`、`agentPresets`、`attachments`、`storageDomain`、
`sessions`、`subprocess` 与 `agentDefaultModel`。

`.factory` 写入器通过文件系统端口使用 Node `fs` 写入本地工作区目录，不是远程
执行路径。

## 安装（本仓库不代为执行）

npm 包尚未发布。从本地检出安装：

```sh
dsh plugin --profile web add /absolute/path/to/dsh-agentic-software-factory
```

也可以在 Web 图形界面中使用 **Plugins → Add plugin**，输入绝对路径。发布后
包名为 `dsh-agentic-software-factory`：

```sh
dsh plugin --profile web add dsh-agentic-software-factory
```

预构建的 `lib/` 随包发布，安装时无需构建。
