# HTTP 接口

本地服务默认监听 `http://127.0.0.1:4317`，只提供两类响应：`/api/*` 的 JSON，以及 `web/` 下的静态文件。

## 通用约定

- 所有响应都带 `Cache-Control: no-store`。
- 写接口必须带 `Content-Type: application/json`，否则返回 415；请求体超过 1 MB 返回 413；非法 JSON 返回 400。
- 成功响应形如 `{ "ok": true, ... }`；失败响应形如 `{ "ok": false, "error": "原因" }`。
- 出错时状态码取自错误对象的 `status`，缺省为 500。

## 端点一览

| Method | Path | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查，返回 `{ ok, version, uptime }` |
| GET | `/api/state` | 当前配置、仓库/分支/worktree/会话状态、扫描进度、操作历史；首次调用且已配置扫描根时触发一次后台扫描 |
| POST | `/api/scan` | 触发重新扫描（非阻塞，进度通过 `/api/state` 轮询）；可带 `roots` 先保存扫描根 |
| POST | `/api/config` | 保存 `roots` / `maxDepth` / `sessionSources` 并在有扫描根时重新扫描 |
| POST | `/api/pick-directory` | 打开系统目录选择器，返回 `{ ok, canceled, path }`；同一时刻只允许一个选择器 |
| POST | `/api/actions` | 执行受保护的 git 操作，见下 |
| POST | `/api/open-session` | 打开 Codex 或 JoyCode 会话线程 |

## GET /api/state

返回体字段：

| 字段 | 说明 |
| --- | --- |
| `generatedAt` | 最近一次扫描完成时间（ISO），未扫描为 `null` |
| `scanning` | 是否有扫描在进行 |
| `progress` | 扫描进度：`{ phase: 'discovering' \| 'scanning' \| 'sessions', done, total }`，空闲为 `null` |
| `config` | 当前扫描配置：`roots`、`maxDepth`、`baseOverrides`、`sessionSources` |
| `repos` | 仓库列表（含分支、worktree、远端、会话、交付记录） |
| `sessionsInfo` | 会话加载统计：`loaded`、`matched`、`byAgent`、`subagents`、`sources`、`error` |
| `history` | 最近 100 条操作日志 |
| `server` | `{ version, port, host }` |

## POST /api/config

| 字段 | 校验 |
| --- | --- |
| `roots` | 字符串数组；去重、解析为绝对路径；每个路径必须存在且是目录；空数组返回 400 |
| `maxDepth` | 1–12 的整数，越界返回 400 |
| `sessionSources` | `{ claude, codex, orca, joycode }`，只接受布尔值 |

## POST /api/actions

请求体必须带 `action` 与 `repoId`（缺失返回 400，仓库不在扫描结果中返回 404）。扫描进行中返回 409。

| `action` | 关键字段 | 说明 |
| --- | --- | --- |
| `setBase` | `base` | 设置主干关系基准；空字符串恢复自动识别 |
| `fetch` | — | `git fetch --prune --all` |
| `rebase` | `branch`、`base`（可选） | 把分支变基到主干最新提交，要求工作区干净 |
| `merge` | `branch`、`base`（可选） | `git merge --no-ff` 合入已检出主干的干净工作区 |
| `cleanup` | `branch` / `worktreePath`、`force`、`deleteBranch`、`deleteWorktree` | 先 preflight 再清理；主工作区与主干分支直接拒绝 |
| `abort` | `worktreePath`、`kind` | 中止进行中的 rebase / merge，保留现场 |
| `delivery.set` | `branch`、`status`、`mrUrl`、`note` | 记录交付状态；`status` ∈ `none` / `ready` / `delivered` / `merged` / `abandoned`；`mrUrl` 必须是 http(s) |
| `delivery.push` | `branch`、`remote`（可选）、`force`（可选） | 推送分支到远端 |

成功返回 `{ ok: true, message, target, log, state }`；业务失败返回 `{ ok: false, error, code, details, state }`，其中 `code` 用于区分失败原因：

| `code` | 含义 |
| --- | --- |
| `INVALID` | 参数缺失或非法 |
| `NOT_FOUND` | 分支 / 工作区 / 仓库不存在 |
| `REFUSED` | 违反保护规则（主工作区、主干分支、裸仓库、无远端等） |
| `DIRTY` | 工作区有未提交改动 |
| `IN_PROGRESS` | 有进行中的 rebase / merge 等操作 |
| `LOCKED` | worktree 被锁定 |
| `UNMERGED` | 分支尚未合入主干 |
| `CONFLICT` | 出现冲突，现场保留，可用 `abort` 恢复 |
| `GIT_FAILED` | git 命令执行失败，`details.log` 带输出尾部 |

`delivery.push` 默认是普通 push；只有请求显式带 `force: true` 时才使用 `--force-with-lease`，前端不会发送该字段。

## POST /api/open-session

`agent` 默认为 `codex`，也可传 `joycode`。不支持的来源或无效的线程 ID 返回 400。主线程和子线程的 ID 使用对应来源的校验规则。

| `agent` | 线程 ID 规则 | 打开的 URL |
| --- | --- | --- |
| `codex` | `^[A-Za-z0-9._-]{4,128}$` | `codex://threads/<id>` |
| `joycode` | `^[a-z0-9][a-z0-9._:-]{0,255}$`（不区分大小写） | `joycode-cli://threads/<id>` |

带 `childThreadId` 时先打开主线程，间隔 800 ms 后打开子线程。

## 静态资源

`GET` / `HEAD` 请求落到 `web/`：`/` 返回 `index.html`；路径解析后越出 `web/` 返回 403；文件不存在返回 404；其他方法返回 405。
