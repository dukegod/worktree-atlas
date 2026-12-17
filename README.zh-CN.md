# Worktree Atlas

[English](README.md) | **中文**

一个本地优先的 Web 控制台：自动发现本机 git 仓库与 worktree，把「主干 → 工作区/分支 → Agent 会话 → 交付」的关系可视化，并直接处理 branch 整理、worktree 清理、MR/交付流转。

面向 Codex、Claude Code、Orca、JoyCode 等多 agent 并行开发场景：worktree 创建多了之后，不再靠 `git branch` 和 IDE 分支图猜「哪个分支是谁的、做到哪一步、能不能清」。

> 宣传页：https://dukegod.github.io/worktree-atlas/

![Worktree Atlas 关系视图](docs/screenshots/overview.png)

## 功能

- **自动发现**：只扫描配置的根目录（默认不再扫描主目录；首次启动且没有缓存目录时，会提示用户选择文件夹），发现所有 git 仓库及其 worktrees；跳过 `node_modules`、`Library`、`dist` 等大目录，不进入子模块。
- **视图模式**：可在列表视图、关系视图、看板视图、会话视图之间切换。切换入口位于内容卡片标题栏；当前视图会被持久化；内容卡片自动占满页面剩余高度。
- **标题区与统计卡片**：统计卡片位于项目标题右侧（标题区最大 300px）。点击统计卡片可筛选下方内容（再次点击取消）；单行放不下时折叠为「更多 +N」下拉按钮。警示/仓库设置/刷新远端图标通过自定义 tooltip 展示文案。仓库设置（齿轮按钮）展示仓库基础信息与远端，并收纳主干基准选择；刷新远端为纯图标按钮。项目侧边栏支持收起，主题支持深浅色切换并持久化。
- **关系视图**：以「主干 → 工作区/分支 → 交付」三列展示关系，一条连线对应一个 worktree/分支。
  - 相对主干的 ahead / behind
  - 工作区是否 dirty、是否处于 rebase/merge/chain-pick 等进行中状态
  - 已合并（祖先关系）与已合入（squash 后的 patch 等价检测）
  - 最近提交、工作区路径、交付状态、MR 链接
- **Agent 会话关联**：读取本机 Claude Code、Codex、Orca、JoyCode 的会话元数据，把任务标题、Agent 类型、活跃时间挂到对应的 worktree/分支上。
  - Claude Code：`~/.claude/projects/*/*.jsonl`（主会话；嵌套 subagent 只计数）
  - Codex：`~/.codex/sessions/**/rollout-*.jsonl` 的 `session_meta` + `session_index.jsonl` 标题；子会话保留父线程 ID
  - JoyCode CLI 和桌面版共用 `~/.joycode/sessions/` 和 `~/.joycode/session_index.jsonl`，子会话按独立线程 ID 区分。
  - Orca：`Application Support/Orca/agent-session-domain.db` 的 `agent_session_records`
  - Orca 会话关联的 Codex 线程会合并成一条「Orca · Codex」会话，避免重复
  - 匹配优先按 cwd 找最长 worktree 路径；Codex 常记录主仓库 cwd，此时会按会话分支落到对应 worktree；分支已被删的会话进入「未归属工作区的会话」面板
  - 只读取 cwd、分支、标题、时间等元数据，不修改会话文件、不上传；可在设置里逐个开关来源
  - 会话卡片标注「主会话 / 子会话」，主会话优先展示。详情抽屉里可展开子会话并跳转：Codex 主会话通过 `codex://threads/<id>` 打开，JoyCode 主会话通过 `joycode-cli://threads/<id>` 打开。点击子会话时先打开父线程，再打开子线程。
- **分支表（列表视图）**：全部本地分支，可按「活跃 / 已合并 / 已标记交付 / 有会话」筛选；点击任意一行看详情抽屉。
- **安全处理**：
  - `Rebase`：把分支重放到主干最新提交（要求分支所在工作区干净）
  - `合并`：`git merge --no-ff` 到检出主干的干净工作区
  - `清理`：移除 worktree + 删除分支；先做完整 preflight，主工作区/主干分支拒绝，dirty/未合并/进行中需要显式勾选强制
  - `中止`：冲突后保留现场，可一键 `rebase --abort` / `merge --abort`
  - `刷新远端`：`git fetch --prune --all`
  - 在仓库设置中设置主干基准（支持本地分支或远端引用）
- **交付流转**：记录待交付/已交付/已合并/已放弃、关联 MR 链接与备注；提供远端对比链接、GitLab 风格 MR 创建页、推送分支。合并状态会自动识别。
- **操作记录**：最近 100 条 git 操作及结果、git 输出，便于追查。
- **渐进式扫描**：首次扫描 96 个仓库时边扫描边展示，界面不阻塞。

![冲突与 rebase 进行中](docs/screenshots/conflict.png)

![worktree 详情与会话](docs/screenshots/sessions.png)

![扫描与 Agent 会话来源设置](docs/screenshots/settings.png)

![清理确认](docs/screenshots/cleanup.png)

## 快速开始

要求 Node.js 22.5+（使用内置 `node:sqlite` 读取 Orca 会话、内置 `fetch`、ESM）。无需安装任何依赖。

```bash
# 1. 启动控制台（首次启动会提示选择扫描目录）
npm start
# 打开 http://127.0.0.1:4317

# 2. 或者先用内置 demo 数据体验（不会碰你的真实仓库）
npm run demo
npm run start:demo
```

首次打开时不会自动扫描主目录；如果还没有缓存的扫描根目录，页面会提示先选择扫描文件夹，配置完成后再次启动会扫描这些目录。扫描根目录、扫描深度可在右上角「扫描设置」中调整。输入框为空时点击「添加」会打开系统文件夹选择器（macOS 使用 `osascript`，Linux 使用 `zenity` / `kdialog`，Windows 使用 PowerShell），也支持直接粘贴绝对路径。

环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `4317` | HTTP 端口 |
| `HOST` | `127.0.0.1` | 监听地址（默认仅本机可访问） |
| `ATLAS_DATA_DIR` | `<项目>/data` | 配置、交付记录、操作日志的存储目录 |
| `ATLAS_CLAUDE_DIR` | `~/.claude/projects` | Claude Code 会话目录（demo / 测试可覆盖） |
| `ATLAS_CODEX_HOME` | `~/.codex` | Codex 数据目录（读取 `sessions/` 与 `session_index.jsonl`） |
| `ATLAS_JOYCODE_HOME` | `JOYCODE_HOME` 或 `~/.joycode` | JoyCode CLI 和桌面版共用的数据目录 |
| `ATLAS_ORCA_DIR` | macOS `~/Library/Application Support/Orca` | Orca 数据目录（读取 `agent-session-domain.db`） |

## 安全设计

- **只监听 127.0.0.1**，不做远程暴露。
- 所有写接口要求 `Content-Type: application/json`，降低跨站简单请求触发本地 git 操作的风险。
- git 全部通过 `execFile` + 参数数组调用，不拼接 shell 字符串。
- **git 是唯一事实源**：`data/store.json` 只保存扫描配置、交付记录和操作日志，不保存仓库/分支状态；状态每次从 git 读取。
- **会话读取只读且可关闭**：Agent 会话文件只读访问，仅提取元数据；设置里可单独关闭 Claude Code / Codex / Orca / JoyCode 来源。
- **会话跳转受限**：`/api/open-session` 只接受校验后的线程 ID，通过系统 URL 处理器打开固定的 `codex://threads/<id>` 或 `joycode-cli://threads/<id>` 地址，不经过 shell 拼接。
- **清理前 preflight**：先检查工作区/分支是否允许删除，再执行变更，避免「worktree 删了分支却删不掉」的半成品状态。
  - 主工作区、主干分支：拒绝
  - dirty 工作区、进行中的 rebase/merge、锁定 worktree：需要 `force`
  - 未合并分支：需要 `force`（祖先已合并或 patch 等价合并则无需）
- **冲突不自动吞掉**：rebase/merge 冲突时保留现场并返回冲突文件，界面提供「中止，恢复原状」。
- 不自动删除远端分支；推送使用普通 push，不强制覆盖远端。
- 主分支合并只允许在检出主干的**干净**工作区执行，避免污染工作目录。
- 子模块会被忽略，避免把子模块误当成独立项目。

## 数据模型与目录

```
server.mjs              HTTP 服务、扫描调度、状态缓存、API
src/
  git.mjs               git 调用封装、porcelain 解析、远端 URL 处理
  scanner.mjs           仓库发现、worktree/分支关系、脏状态、冲突与 squash 合并检测
  operations.mjs        受保护的 git 操作（rebase/merge/cleanup/abort/fetch/delivery）
  sessions.mjs          读取 Claude Code / Codex / Orca / JoyCode 会话元数据并关联 worktree
  store.mjs             配置与交付记录持久化（原子写）
  picker.mjs            系统原生文件夹选择器（扫描根目录）
public/
  index.html            单页应用入口
  app.js                状态、渲染、交互、弹窗
  styles.css            视觉与响应式布局
test/                   26 个后端测试（仓库发现、会话关联、squash 检测、rebase/merge/cleanup/冲突/交付推送、文件夹选择器、存储默认值）
scripts/demo.mjs        生成演示仓库、交付记录与假会话数据
scripts/start-demo.mjs  使用 demo 数据与会话目录启动控制台
```

关系判断规则：

- 主干基准：优先手动指定的 base override，其次 `origin/HEAD`，其次本地 `main`/`master`，再退回主工作区当前分支。
- 已合并：分支 tip 是主干的祖先（`ahead = 0`）。
- 已合入（squash）：对工作区/已记录交付的分支执行 `git cherry`，所有提交均为 patch 等价时视为已合入；该检测有数量上限，避免大仓库扫描过慢。
- 工作区关联分支：普通情况用 worktree 的 `branch`；rebase 冲突期间 HEAD 会 detached，此时从 `.git/rebase-merge/head-name` 取回正在 rebase 的分支，保持任务关系不丢。
- 会话关联 worktree：按会话 cwd 匹配最长的 worktree 路径；若 cwd 命中主工作区但会话记录了另一个分支（Codex 常见），切换到该分支所在的 worktree；否则按远端 URL + 分支兜底。Codex 和 JoyCode 子会话会带着父线程 ID 挂到 worktree，并在详情抽屉中单独展示（主会话优先）；Claude Code 嵌套 subagent 仍只计数。

## HTTP API 摘要

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/state` | 当前配置、项目/分支/worktree/会话状态、扫描进度、历史记录；首次会启动后台扫描 |
| POST | `/api/scan` | 触发重新扫描（非阻塞，通过 `/api/state` 轮询进度） |
| POST | `/api/config` | 保存 `roots` / `maxDepth` / `sessionSources` 并重新扫描 |
| POST | `/api/pick-directory` | 打开系统原生文件夹选择器，返回 `{ canceled, path }`；同一时间只允许打开一个 |
| POST | `/api/actions` | `rebase` / `merge` / `cleanup` / `abort` / `fetch` / `setBase` / `delivery.set` / `delivery.push` |
| POST | `/api/open-session` | 打开会话线程（`agent` 默认为 `codex`，也支持 `joycode`）；带 `childThreadId` 时先打开主会话线程再打开子会话线程 |
| GET | `/api/health` | 健康检查 |

扫描进行中 `/api/actions` 会返回 409，避免与扫描竞态。

## 测试

```bash
npm test
```

覆盖：自动发现与 worktree 关系、Claude Code / Codex / Orca / JoyCode 会话解析与 worktree 关联（含 Codex cwd 分支回退、Orca-Codex 合并、subagent 计数与挂载、失效分支的 orphan 会话）、会话来源开关、squash 合并检测、未合并/已合并/失效 worktree 清理、主工作区与主干保护、rebase 成功与冲突中止、merge 成功与 dirty 拦截、交付记录校验、本地 bare remote 推送、rebase 冲突期分支关联、原生文件夹选择器。

## 当前边界与后续方向

- **Agent 会话**：已支持 Claude Code 主会话、Codex 和 JoyCode 的 `sessions/` 会话（不含已归档会话）、Orca 的 `agent_session_records`；会话标题来自各自本地元数据，Codex 和 JoyCode 空标题会显示为「未命名会话」。Codex 和 JoyCode 会话支持跳转到对应客户端（子会话先打开主会话再打开子会话线程）；Claude Code / Orca 暂无原生会话深链。目前一个 worktree 可以挂多个会话，但还没有做「一个任务跨多个仓库 worktree」的显式分组。
- **Git 平台 MR**：已按 GitHub / GitLab 风格生成对比与 MR 创建链接，并支持手填 MR 链接与推送；尚未对接 coding.jd.com 等平台的 MR API，因此不会自动读取评审状态或自动合并。
- **分支与 worktree 的清理建议**：可以识别已合并、patch 等价、失效 worktree、dirty、进行中冲突；尚未做基于活跃时间的过期策略与自动 GC。
- **自动刷新**：当前依赖手动「重新扫描」；为保证交互不被全量扫描阻塞，没有周期性强制全量扫描。
- **规模**：扫描 96 个本地仓库、108 个 worktree 在开发机上约需数十秒（主要耗时在逐个 `git status`），界面渐进展示。可收窄扫描根目录、降低扫描深度来加速。
