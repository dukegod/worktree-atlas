# ADR 0002：宣传页放在 `site/`，通过 GitHub Actions 发布

- 状态：已采纳
- 日期：2026-12-17

## 背景

宣传页原本直接放在 `docs/`，Pages 用 legacy 模式从 `main` 的 `/docs` 发布。`docs/` 同时是唯一的文档目录，站点与工程文档混在一起；而且 legacy 模式每次推 `main` 都会重新发布，即使这次提交与站点无关。

GitHub Pages 的 legacy 分支模式只支持仓库根目录 `/` 与 `/docs` 两个来源，无法指向 `site/`。

## 决策

- 宣传页迁到 `site/`（`index.html`、`site.css`、`site.js`、`screenshots/`），`docs/` 只放工程文档。
- Pages 源改为 **GitHub Actions**，由 `.github/workflows/pages.yml` 把 `site/` 作为 artifact 上传并部署；只在 `site/**` 或 workflow 自身变更时触发。
- 站点仍是纯静态文件，不引入构建步骤；不需要 `.nojekyll`（Actions 模式不跑 Jekyll）。
- 线上地址不变：`https://dukegod.github.io/worktree-atlas/`，站点内相对路径与 `og:image` 绝对地址都无需修改。

## 后果

- 站点与文档职责分离，文档不再被发布到线上。
- 只有站点改动才触发部署，部署日志与失败原因在 Actions 里可见。
- 依赖仓库开启 Actions，且 workflow 需要 `pages: write` 与 `id-token: write` 权限。
- 切换步骤（顺序很重要，避免站点短暂 404）：
  1. 先把 Pages 源切成 GitHub Actions（旧部署会继续提供服务，直到新部署完成）；
  2. 再合入包含 `site/` 与 workflow 的提交；
  3. 确认 Actions 部署成功、线上页面与截图可访问。
- README 里的截图引用指向 `site/screenshots/`，与站点共用同一份图片。

## 相关

- [ADR 0001](0001-zero-dependency-no-build.md)
