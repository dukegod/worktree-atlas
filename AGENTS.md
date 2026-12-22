# AGENTS.md

本文件是 AI 代理在本仓库工作的**唯一约定入口**。动手前先读它，再读 `README.md` 与 `docs/architecture.md`；细节永远以 `docs/` 为准，这里只放规则与边界。

## 1. 项目定位

Worktree Atlas 是本地优先的 Web 控制台：发现本机 git 仓库与 worktree，把「主干 → worktree/分支 → Agent 会话 → 交付」的关系可视化，并安全地执行 rebase、合并、清理与交付操作。

## 2. 硬约束（不可协商）

- **零运行时依赖、无构建步骤**（[ADR 0001](docs/adr/0001-zero-dependency-no-build.md)）：后端只用 Node 内置模块，前端用浏览器原生 ESM / CSS。需要 Node.js 22.5+。
- **git 是唯一事实源**（[ADR 0003](docs/adr/0003-git-as-source-of-truth.md)）：不把仓库/分支状态写进 `data/store.json`。
- **默认只监听 `127.0.0.1`**；会话元数据只读、不修改、不上传。
- **破坏性 git 操作必须保留** preflight、显式强制项与冲突中止能力；远端分支永不自动删除，推送默认普通 push。
- **不提交** `data/`、`.demo/`、`node_modules/`、`*.log`、密钥或本机绝对路径。
- 违反以上任何一条都属于架构变更：先写 ADR，再改代码。

## 3. 目录地图与边界

| 目录 | 放什么 | 不放什么 |
| --- | --- | --- |
| `site/` | 对外宣传页（Pages 唯一来源，纯静态；中文在 `index.html`，英文在 `i18n.js`，深色在 `site.css`，浅色在 `theme.css`） | 控制台代码、工程文档、构建产物 |
| `web/` | 本地控制台前端（原生 ESM，无构建） | 任何会被发布到 Pages 的东西 |
| `docs/` | 工程文档与 ADR | 站点文件、代码 |
| `src/server/` | HTTP 层：配置、路由、静态资源、状态装配 | 领域逻辑（git/扫描/会话/持久化） |
| `src/*.mjs` | 领域层 | 对 HTTP、路由、静态资源的依赖 |
| `scripts/` | demo 数据生成与演示启动 | 业务逻辑 |
| `test/` | `node:test` 用例 | 被测代码的副本 |
| `.github/workflows/` | CI 与 Pages 发布 | 业务逻辑 |

## 4. 命令与验证

```bash
npm start          # 启动本地控制台（http://127.0.0.1:4317）
npm run dev        # 监听文件变化重启
npm test           # node --test test/*.test.mjs
npm run demo       # 生成演示数据到 .demo/
npm run start:demo # 用演示数据启动控制台
```

- 改代码后必须 `npm test` 通过；**不允许为了让测试通过而删改断言**。
- 改 HTTP 层（`src/server/`）时，`test/server.test.mjs` 必须仍然覆盖：健康检查、状态、静态资源与越界保护、参数校验、配置持久化。
- 改 `site/` 时，`test/site-i18n.test.mjs` 必须通过（标记与英文字典双向对应、英文无中文、行内标签结构一致）。
- 改界面时用 `npm run demo` + `npm run start:demo` 做真实冒烟；只跑单测不算验证过 UI。
- 报告里给出实际执行的命令与结果；没验证过的不要说成已验证。

## 5. 同步规则（防止文档与实现漂移）

| 改动 | 必须同步 |
| --- | --- |
| 接口（路径、字段、状态码） | `docs/api.md` + `web/` 的调用 |
| 关系判定、存储结构 | `docs/data-model.md` |
| 安全相关行为 | `docs/safety.md`，必要时新增 ADR |
| 目录结构、依赖、发布方式 | 本文件 + `docs/architecture.md`，必要时新增 ADR |
| 界面 | 重拍 `site/screenshots/`，更新 README 图片引用 |
| 站点文案 | 同步 `site/index.html`（中文）与 `site/i18n.js`（英文），并与 README、代码事实保持一致 |

- **同一内容只保留一份权威来源**：README 不重复 `docs/` 的长章节，只链接；站点中文只写在 `index.html`，英文只写在 `i18n.js`。
- 不要在文档里写会漂移的数字（测试数量、仓库数量等）。
- 发现文档与代码不一致：先报告，再按本节修正。

## 6. 发布规则

- 只有 `site/**`（及 workflow 自身）变更会触发 Pages 部署（[ADR 0002](docs/adr/0002-pages-from-site-via-actions.md)）。
- 站点没有构建步骤；不要在 workflow 里加构建，除非新增 ADR。
- 切换或回滚 Pages 源必须按 ADR 0002 的顺序，避免站点短暂 404。

## 7. 提交规范

- 一个提交一件事；**重构与行为变更分开提交**。
- 提交信息前缀：`feat` / `fix` / `docs` / `refactor` / `test` / `chore`。
- 不直接改 `main`，走分支 + PR；不 force push `main`。
- 移动文件用 `git mv`，保留历史。

## 8. 与 AI 的协作约定

- 先读本文件、README、相关 `docs/`，再动手；**不确定产品行为就问，不猜**。
- 目录调整、引入依赖、改发布方式、跨模块大重构：先给方案，确认后再改。
- 保持 diff 最小：不顺手改无关文件、不重排无关代码、不改无关注释。
- 新增文件优先小而单一职责；模块之间保持单向依赖，避免循环 import。
- 交付时说明：改了什么、怎么验证的、还有什么没验证。

## 9. 当前待办

- `site/screenshots/` 仍是旧界面（视图切换、目录选择、侧边栏已改），需要按当前界面重拍，README 图片会一起更新。
- 前端模块化暂缓，计划与验收标准见 [ADR 0004](docs/adr/0004-frontend-modularization.md)。
