# 架构与目录结构

Worktree Atlas 是一个本地优先的 Web 控制台：Node 内置模块起一个本地 HTTP 服务，扫描本机 git 仓库与 worktree，把「主干 → worktree/分支 → Agent 会话 → 交付」的关系可视化，并提供受保护的 git 操作。

## 目录总览

```
AGENTS.md                     与 AI 协作的协议（根目录唯一入口）
README.md / README.zh-CN.md   面向人：定位、功能、快速开始、环境变量
package.json                  脚本入口；零运行时依赖
.github/workflows/pages.yml   把 site/ 发布到 GitHub Pages

site/                         对外宣传页（Pages 唯一来源，纯静态）
docs/                         工程文档（不发布）
src/
  server/                     HTTP 层：配置、路由、静态资源、状态装配
  git.mjs  scanner.mjs  operations.mjs  sessions.mjs  store.mjs  picker.mjs
                              领域层：git 调用、扫描、受保护操作、会话、持久化、目录选择器
web/                          本地控制台前端（原生 ESM，无构建，不发布）
scripts/                      demo 数据生成与演示启动
test/                         node:test 用例
data/                         运行时数据（已被 .gitignore 忽略）
```

## 三条边界

1. **`site/` / `web/` / `docs/` 互不混用。** `site/` 只放对外宣传页，是 Pages 的唯一来源；`web/` 是本地控制台，由本地服务提供，永不发布；`docs/` 是工程文档，不进站点。
2. **领域层不依赖 HTTP 层。** `src/*.mjs` 只关心 git、扫描、会话与持久化，不知道 HTTP、路由或静态资源的存在；`src/server/` 只做装配与协议转换。
3. **零运行时依赖、无构建步骤。** 后端只用 Node 内置模块，前端用浏览器原生 ESM。引入 npm 依赖或打包器需要先写 ADR。

## 后端分层

| 文件 | 职责 |
| --- | --- |
| `src/server/index.mjs` | 入口：读环境变量 → 建状态 → 装配路由 → 监听端口并打印启动信息 |
| `src/server/config.mjs` | 唯一计算项目根路径的地方；`loadConfig()` 解析 `PORT` / `HOST` / `ATLAS_DATA_DIR`；版本号取自 `package.json` |
| `src/server/app.mjs` | 建 HTTP server：一张 `method + path` 路由表，其余路径交给静态处理器；统一错误映射 |
| `src/server/http.mjs` | `sendJson` / `readJson` / `httpError`，无领域知识 |
| `src/server/static.mjs` | 从 `web/` 提供静态文件：拒绝越界路径（403）、`no-store`、未知文件 404 |
| `src/server/atlas-state.mjs` | 全部可变状态：store、扫描缓存、扫描队列、仓库锁、目录选择器互斥；`createAtlas()` 返回操作接口 |
| `src/server/routes/*.mjs` | 每个端点一个文件，只做参数校验、调用 `atlas` 与领域层、返回 JSON |
| `src/*.mjs` | 领域层：`git`（git 调用封装）、`scanner`（发现与关系判定）、`operations`（受保护的 git 操作）、`sessions`（只读会话元数据）、`store`（原子写持久化）、`picker`（系统目录选择器） |

## 请求流

```
浏览器 (web/)
  → src/server/app.mjs        路由表 / 静态分发
  → src/server/routes/*.mjs   参数校验
  → src/server/atlas-state.mjs 缓存、扫描队列、仓库锁、store
  → src/*.mjs                 git CLI / 会话文件 / store.json
```

读请求（`/api/state`）只读缓存与 store；写请求（`/api/actions`）在仓库锁内重新扫描该仓库、执行操作、写 store、刷新缓存。

## 状态与并发

- **持久化**：`data/store.json`（可用 `ATLAS_DATA_DIR` 改位置）只保存扫描配置、交付记录与操作日志，写入走临时文件 + rename 的原子替换。
- **内存缓存**：仓库/分支/worktree 状态每次从 git 读取，缓存只用于避免同一请求内重复扫描。
- **扫描串行**：`runScan()` 用一条 Promise 链排队，同一时刻只跑一次全量扫描；`pendingScans > 0` 时写操作返回 409。
- **仓库锁**：`withRepoLock(repoId)` 保证同一仓库的写操作串行，不同仓库可并行。
- **目录选择器互斥**：`pickerOpen` 为真时再次请求 `/api/pick-directory` 返回 409。

## 前端

`web/` 是一个无构建的单页应用：`index.html` + `app.js`（状态、渲染、交互）+ `styles.css`，通过 `/api/*` 与本地服务通信，主题与视图选择持久化在 `localStorage`。

当前前端仍是单文件实现，模块化拆分计划见 [ADR 0004](adr/0004-frontend-modularization.md)。

## 站点与文档

- `site/`：宣传页，静态文件直接发布到 `https://dukegod.github.io/worktree-atlas/`，由 `.github/workflows/pages.yml` 在 `site/**` 变更时部署（见 [ADR 0002](adr/0002-pages-from-site-via-actions.md)）。
  - `index.html` 是中文原文；英文在 `i18n.js`，通过 `data-i18n` / `data-i18n-attr` 键一一对应，缺键会回退中文并在控制台告警。
  - 深色样式在 `site.css`（保持不动）；浅色主题覆盖与语言/主题切换控件在 `theme.css`；`site.js` 负责切换、截图标签、灯箱与复制。
  - 语言与主题在 `<head>` 内先落定再首屏渲染，选择记在 `localStorage`（`atlas.lang` / `atlas.theme`），也支持 `?lang=en`。
  - `test/site-i18n.test.mjs` 双向校验：标记与字典必须一一对应、英文不得含中文、行内标签结构必须与原文一致、页面上出现的中文必须都有键。
- `docs/`：本目录。接口见 [api.md](api.md)，数据与关系判定见 [data-model.md](data-model.md)，安全约束见 [safety.md](safety.md)，决策记录在 [adr/](adr/)。

## 运行与测试

```bash
npm start          # 启动本地控制台（默认 http://127.0.0.1:4317）
npm run dev        # 监听文件变化重启
npm test           # node --test test/*.test.mjs
npm run demo       # 生成演示仓库与会话数据到 .demo/
npm run start:demo # 用演示数据启动控制台
```

环境变量说明见 README 的 Environment variables 一节。测试覆盖：仓库发现与 worktree 关系、Claude Code / Codex / Orca 会话解析与关联、squash 合并检测、rebase / merge / 清理 / 冲突中止 / 交付推送、目录选择器、store 默认值，以及 HTTP 层的冒烟测试（健康检查、状态、静态资源与越界保护、参数校验、配置持久化）。
