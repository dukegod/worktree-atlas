# 数据模型与关系判定

## 持久化：`data/store.json`

只保存「用户意图」与「操作记录」，不缓存任何仓库/分支状态——状态每次都从 git 读取。写入走临时文件 + rename 的原子替换；读取失败或内容损坏时保留一份 `store.json.corrupt-<时间戳>` 备份并以默认值启动。

```jsonc
{
  "version": 1,
  "config": {
    "roots": [],                    // 扫描根目录（绝对路径）；为空表示尚未配置
    "maxDepth": 6,                  // 扫描深度 1–12
    "baseOverrides": {},            // { [repoId]: "ref" }，手动指定主干关系基准
    "sessionSources": { "claude": true, "codex": true, "orca": true, "joycode": true }
  },
  "deliveries": {},                 // { [repoId]: { [branchName]: { status, mrUrl, note, updatedAt } } }
  "history": []                     // 最近 100 条操作日志
}
```

操作日志条目：`{ id, at, repoId, repoName, action, target, ok, message, log }`，超过 100 条时丢弃最旧的。

交付状态取值：`none` / `ready` / `delivered` / `merged` / `abandoned`；`mrUrl` 必须是 http(s) 地址，`note` 最长 500 字符。

## 扫描产物

每个仓库的扫描结果包含：仓库基本信息与远端、主干基准（`baseRef` / `baseBranch` / `baseSource`）、统计计数（`counts`）、分支列表、worktree 列表，以及挂接后的 Agent 会话。字段定义以 `src/scanner.mjs` 与 `src/sessions.mjs` 为准。

分支关键字段：`ahead` / `behind`、`isBase`、`merged`、`patchMerged`、`checkedOutIn`（检出该分支的 worktree 路径）、`delivery`、`recentCommits`。

worktree 关键字段：`path`、`branch`、`taskBranch`、`dirty` 等状态、`inProgress`（`rebase` / `merge` / `cherry-pick` / `revert` / `bisect`）、`rebaseBranch`、`ahead` / `behind`、`merged`、`delivery`、`lastCommit`。

## 关系判定规则

**主干基准（baseRef）**，按顺序取第一个可用的：

1. `config.baseOverrides[repoId]`（手动指定，可为远端引用）
2. `origin/HEAD`
3. 本地 `main` / `master`
4. 主工作区当前检出的分支
5. 第一个本地分支

**已合并（merged）**：分支不是主干，且相对基准 `ahead === 0`（分支尖端是基准的祖先）。`ahead` / `behind` 来自 `git for-each-ref --format=%(ahead-behind:<baseRef>)`。

**已落地（patchMerged，squash 合并）**：对「未合并且 `ahead > 0`」的分支运行 `git cherry <baseRef> <branch>`，全部提交都是 patch 等价（每行以 `-` 开头）时判定为已落地。候选按「有 worktree 检出优先、ahead 多优先」排序，最多检测 40 个分支，避免拖慢大仓库。

**有效合并与交付状态**：`merged || patchMerged` 时分支标记为已合并，交付状态自动显示为 `merged`（`auto: true`）；否则使用 store 中的交付记录，没有记录则为 `none`。

**worktree ↔ 分支**：优先用 worktree 的 `branch`。rebase 冲突期间 HEAD 处于 detached 状态，此时从 `.git/rebase-merge/head-name` 恢复进行中的分支名（`rebaseBranch`），任务关联不会丢；该值写入 `taskBranch` 用于关联分支与交付记录。detached 且无法恢复分支的 worktree 用 `git rev-list --left-right --count <baseRef>...<sha>` 计算 ahead / behind。

**会话 ↔ worktree**：

- 按会话 cwd 匹配**最长**的 worktree 路径。
- cwd 命中主工作区但会话记录了另一个分支（Codex 常见）时，改挂到检出该分支的 worktree。
- 仍无法匹配时退回「远端 URL + 分支」。
- 分支已删除的会话进入「未分配会话」面板。
- Codex 和 JoyCode 子会话保留父线程 ID，在详情抽屉中单独展示（主会话在前）。Claude Code 的嵌套子代理只计数。
- Orca 中关联到 Codex 线程的会话与该 Codex 会话合并为一条「Orca · Codex」，避免重复。

**最近提交**：对「`ahead > 0` 或有 worktree 检出」的分支取 `git log <baseRef>..<branch> -n 8`，同样最多 40 个分支。

## 扫描范围

只扫描 `config.roots` 下的目录，深度不超过 `maxDepth`；跳过 `node_modules`、`Library`、`dist` 等大目录；不把子模块当作独立仓库；`.git` 目录看起来可疑时以 git 的判断为准，避免误认残留目录。
