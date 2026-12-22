# ADR 0001：零运行时依赖、无构建步骤

- 状态：已采纳
- 日期：2026-12-17

## 背景

Worktree Atlas 是装在本机、贴着 git 仓库运行的工具。用户克隆后需要「一条命令启动」，不能先装依赖、跑构建；前端也要能直接改、直接刷新。

## 决策

- 后端只用 Node 内置模块（`node:http`、`node:sqlite`、`fetch`、ESM），`package.json` 不含任何 `dependencies` / `devDependencies`。
- 前端是浏览器原生 ESM + 原生 CSS，不引入打包器、框架或 CSS 预处理器。
- 需要 Node.js 22.5+（`node:sqlite` 与内置 `fetch`）。
- 测试用内置 `node:test`，不引入测试框架。

## 后果

- 启动成本为零，源码即运行物，便于审计。
- 不能使用生态里现成的 HTTP 框架、ORM 或 UI 库，功能要自己实现。
- 引入任何 npm 依赖或构建工具都属于架构变更，必须先写新的 ADR 说明理由与替代方案。

## 相关

- [ADR 0004](0004-frontend-modularization.md)：前端模块化必须在「无构建」前提下进行。
