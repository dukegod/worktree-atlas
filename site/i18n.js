/* English strings for the landing page.
   Chinese is the source of truth and stays in index.html; every `data-i18n` /
   `data-i18n-attr` key in index.html must have an entry here, otherwise the
   Chinese text is shown and a warning is logged. `npm test` enforces both
   directions (see test/site-i18n.test.mjs). */
window.ATLAS_SITE_I18N = {
  en: {
    // head
    'meta.title': 'Worktree Atlas — see every worktree, keep every branch tidy',
    'meta.description':
      'Worktree Atlas is a local-first web console: it discovers the git repositories and worktrees on your machine, visualizes base branch → worktree/branch → agent sessions → delivery, and safely handles rebase, merge and cleanup.',
    'meta.ogTitle': 'Worktree Atlas — the worktree console for parallel agent development',
    'meta.ogDescription':
      'Discover git repositories and worktrees, visualize branch relationships and agent sessions, and safely rebase, merge, clean up and deliver. Local-first, zero dependencies.',

    // navigation
    'nav.aria': 'Main navigation',
    'brand.aria': 'Worktree Atlas home',
    'nav.toggle': 'Open navigation',
    'nav.features': 'Features',
    'nav.showcase': 'Screens',
    'nav.agents': 'Agent sessions',
    'nav.quickstart': 'Quick start',
    'nav.safety': 'Safety',
    'nav.lang': 'Language',
    'nav.theme': 'Toggle dark / light theme',

    // hero
    'hero.eyebrow':
      '<span class="pulse-dot" aria-hidden="true"></span> Local-first · zero dependencies · built for parallel agent development',
    'hero.title':
      'See every <span class="grad">worktree</span>,<br />and keep every <span class="grad-2">branch</span> tidy.',
    'hero.lead':
      'Worktree Atlas discovers the git repositories and worktrees on your machine, draws the <strong>base branch → worktree / branch → agent sessions → delivery</strong> relationships as one map, and safely handles rebase, merge, cleanup and delivery.',
    'hero.ctaPrimary': 'Try it now',
    'hero.ctaSecondary': 'View source',
    'hero.terminal': 'Quick start example',
    'hero.terminalComment': '# open http://127.0.0.1:4317 — your real repositories are never touched',
    'hero.imageAlt':
      'Worktree Atlas relationship view: base branch, worktree branches, agent sessions and delivery status',
    'hero.chipCleanable': 'cleanable',
    'hero.shotLive': 'Running locally',
    'stats.sessions.label': 'Agent session sources',
    'stats.views.label': 'View modes',
    'stats.views.note': 'Graph · List · Board · Sessions',
    'stats.deps.label': 'Runtime dependencies',
    'stats.deps.note': 'Node.js built-ins only',
    'stats.local.label': 'Local-only by default',
    'stats.local.note': 'Never exposed to the network',

    // problem
    'problem.tag': 'Why you need it',
    'problem.title':
      'Worktrees pile up,<br />and the question is no longer how to create them, but which is which.',
    'problem.body':
      'You run Codex, Claude Code and Orca on different tasks at once, and branches end up scattered across worktrees. <code>git branch</code> only tells you names, and an IDE commit graph cannot tell you which worktree is still dirty, which branch is already merged, and which ones are safe to delete.',
    'problem.card1.title': 'Which branch belongs to whom',
    'problem.card1.body':
      'Agent sessions live in each tool’s local records, so task titles and activity times do not line up with branches.',
    'problem.card2.title': 'What is safe to clean up',
    'problem.card2.body':
      'After a squash merge <code>git branch --merged</code> cannot tell, and deleting a dirty worktree loses work.',
    'problem.card3.title': 'Conflicts blur the scene',
    'problem.card3.body':
      'During a rebase or merge HEAD goes detached, and both the task relationships and the worktree state become unclear.',

    // features
    'features.tag': 'Core capabilities',
    'features.title': 'One relationship map, from discovery to delivery.',
    'features.body':
      'Every state is read from git in real time; the local service only stores configuration, delivery records and the operation log.',
    'features.discover.title': 'Auto-discovery',
    'features.discover.body':
      'Scans the configured roots and finds every git repository and worktree; skips large directories such as <code>node_modules</code> and <code>Library</code>, and never descends into submodules.',
    'features.views.title': 'Four views',
    'features.views.body':
      'Switch between graph, list, board and sessions at any time — the choice is remembered; click a stats card next to the title to filter the content below, with dark and light themes.',
    'features.sessions.title': 'Agent session linking',
    'features.sessions.body':
      'Reads session metadata from Claude Code, Codex, Orca and JoyCode and attaches task titles, agent types and activity times to the matching worktree; read-only, and each source can be turned off.',
    'features.safety.title': 'Safe operations',
    'features.safety.body':
      'Rebase, <code>merge --no-ff</code>, cleanup, abort and fetch remotes. Cleanup runs a full preflight first; the main worktree and the base branch are refused outright.',
    'features.squash.title': 'Squash merge detection',
    'features.squash.body':
      'Beyond ancestry, <code>git cherry</code> checks patch equivalence, so squash-merged branches are correctly recognized as landed.',
    'features.delivery.title': 'Delivery workflow',
    'features.delivery.body':
      'Record ready / delivered / merged / abandoned with MR links and notes; generate GitHub / GitLab style compare and creation links, and push branches with a regular push.',
    'features.scan.title': 'Progressive scanning',
    'features.scan.body':
      'Results stream in while scanning, so the UI never blocks; even with 96 repositories the first screen stays interactive. Everything shown comes from live git queries.',
    'features.local.title': 'Local-first &amp; traceable',
    'features.local.body':
      'Listens on <code>127.0.0.1</code> by default; every git command runs through <code>execFile</code> with an argument array; the latest 100 operations and their git output are always available.',

    // showcase
    'showcase.tag': 'Screens',
    'showcase.title': 'Dense with information, never noisy.',
    'showcase.body': 'Click a thumbnail to switch views; every screenshot comes from the bundled demo data.',
    'showcase.tabs': 'Interface screenshots',
    'showcase.tab1.label': '<span class="tab-k">01</span> Relationship view',
    'showcase.tab1.caption':
      'Relationship view: base branch, worktree branches, agent sessions and delivery status on one screen',
    'showcase.tab2.label': '<span class="tab-k">02</span> Branch details',
    'showcase.tab2.caption': 'Branch detail drawer: sessions, commit list and delivery actions',
    'showcase.tab3.label': '<span class="tab-k">03</span> Conflicts &amp; rebase',
    'showcase.tab3.caption':
      'Conflicts and an in-progress rebase: the scene is kept, one click aborts and restores',
    'showcase.tab4.label': '<span class="tab-k">04</span> Scan settings',
    'showcase.tab4.caption': 'Scan roots and agent session sources, each one toggleable',
    'showcase.tab5.label': '<span class="tab-k">05</span> Cleanup confirmation',
    'showcase.tab5.caption': 'Cleanup confirmation: preflight first, then explicit force checkboxes',
    'showcase.zoom': 'Enlarge screenshot',
    'showcase.zoomHint': 'Click to enlarge',

    // agents
    'agents.tag': 'Agent session linking',
    'agents.title': 'Tasks do not appear out of nowhere,<br />they come from a session of some agent.',
    'agents.body':
      'Worktree Atlas reads <strong>read-only metadata</strong> from local agent sessions (cwd, branch, title, time), matches the longest worktree path, and attaches scattered sessions to the right branch. Session files are never modified and nothing is uploaded.',
    'agents.claude.body': 'Reads main sessions; nested subagents are only counted, not listed.',
    'agents.codex.body':
      'Parses <code>session_meta</code> and titles from <code>session_index.jsonl</code>; when the cwd points at the main repository, it falls back to the worktree for the session’s branch.',
    'agents.orca.body':
      'Reads <code>agent_session_records</code> from <code>agent-session-domain.db</code>; Codex threads linked from Orca are merged into a single “Orca · Codex” session.',
    'agents.orphan.badge': 'Unassigned',
    'agents.orphan.body':
      'Sessions whose branch was deleted or whose worktree is gone go to the “unassigned sessions” panel, so task history never disappears silently.',

    // quick start
    'quickstart.tag': 'Quick start',
    'quickstart.title': 'Two commands to map your machine.',
    'quickstart.body':
      'Requires Node.js 22.5+ (built-in <code>node:sqlite</code>, built-in <code>fetch</code> and ESM). No dependencies to install.',
    'quickstart.demo.title': 'Try it with demo data',
    'quickstart.demo.copy': 'Copy the demo commands',
    'quickstart.demo.comment': '# open http://127.0.0.1:4317',
    'quickstart.demo.note':
      'Generates demo repositories, delivery records and fake session data; your real repositories are never touched.',
    'quickstart.real.title': 'Scan your real repositories',
    'quickstart.real.copy': 'Copy the start command',
    'quickstart.real.comment':
      '# the first launch asks you to choose scan folders; adjust roots and depth later in “Scan settings” (top right)',
    'quickstart.real.note':
      'Scan roots, maximum depth and session sources can be changed in the UI at any time, followed by a rescan.',
    'env.title': 'Common environment variables',
    'env.col.name': 'Variable',
    'env.col.default': 'Default',
    'env.col.desc': 'Description',
    'env.port': 'HTTP port',
    'env.host': 'Listen address (local-only by default)',
    'env.dataDir': 'Directory for configuration, delivery records and the operation log',
    'env.dataDirDefault': '&lt;project&gt;/data',
    'env.claude': 'Claude Code session directory',
    'env.codex': 'Codex data directory',
    'env.orca': 'macOS Orca data directory',
    'env.orcaDesc': 'Reads <code>agent-session-domain.db</code>',

    // safety
    'safety.tag': 'Safety design',
    'safety.title': 'It touches your repositories, so every step is restrained.',
    'safety.body':
      'This is a local tool that can run write operations on git. The boundaries are built into the design, not just written in the docs.',
    'safety.card1.title': 'Listens on <code>127.0.0.1</code> by default',
    'safety.card1.body':
      'Never exposed remotely; write endpoints require <code>Content-Type: application/json</code>, which lowers the risk of cross-site simple requests triggering local git operations.',
    'safety.card2.title': 'git is the single source of truth',
    'safety.card2.body':
      '<code>data/store.json</code> stores only scan configuration, delivery records and the operation log — never repository or branch state; state is read from git on every request.',
    'safety.card3.title': 'Argument arrays, never shell strings',
    'safety.card3.body':
      'Every git command runs through <code>execFile</code> with an argument array, which rules out command injection by design.',
    'safety.card4.title': 'Full preflight before cleanup',
    'safety.card4.body':
      'The main worktree and the base branch are refused; dirty worktrees, in-progress rebase/merge, locked worktrees and unmerged branches all require an explicit <code>force</code>.',
    'safety.card5.title': 'Conflicts are never swallowed',
    'safety.card5.body':
      'On a rebase or merge conflict the scene is kept and the conflicted files are returned; the UI offers “Abort and restore” with one-click <code>rebase --abort</code> / <code>merge --abort</code>.',
    'safety.card6.title': 'No automatic force push, no remote deletes',
    'safety.card6.body':
      'Pushing uses a regular push and never force-overwrites the remote; remote branches are never deleted automatically; merging is only allowed in a clean worktree with the base branch checked out.',

    // architecture
    'arch.tag': 'Structure',
    'arch.title': 'Small but complete — readable source.',
    'arch.body':
      'No build step and no third-party dependencies: one HTTP service, a few clearly scoped modules, a single-page frontend, and tests covering the critical paths.',
    'arch.row1': 'HTTP service, routing, static files, scan scheduling and state',
    'arch.row2': 'git invocation wrapper, porcelain parsing, remote URL handling',
    'arch.row3': 'repository discovery, worktree/branch relations, dirty state and squash detection',
    'arch.row4': 'guarded rebase / merge / cleanup / abort / fetch / delivery',
    'arch.row5': 'reads Claude Code / Codex / Orca / JoyCode session metadata and links worktrees',
    'arch.row6': 'configuration and delivery record persistence (atomic writes)',
    'arch.row7': 'native folder picker for scan roots',
    'arch.row8': 'local console single-page app: index.html · app.js · styles.css',
    'arch.row9': 'repository discovery, session linking, squash detection, conflict handling, push, HTTP smoke tests',
    'arch.row10': 'bundled demo data generation and launch scripts',

    // call to action + footer
    'cta.tag': 'Local-first · zero dependencies · open source',
    'cta.title': 'Every worktree accounted for.',
    'cta.body': 'Clone the repository, run the demo, and look at the branch map of your own machine.',
    'cta.primary': 'Go to GitHub',
    'cta.secondary': 'Back to quick start',
    'footer.tagline': 'A local-first console for agent worktrees',

    // lightbox + shared UI strings
    'lightbox.aria': 'Screenshot preview',
    'lightbox.close': 'Close',
    'common.copy': 'Copy',
    'common.copied': 'Copied',
  },
};
