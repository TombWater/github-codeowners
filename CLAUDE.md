 CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This repo holds two extensions that share their ownership logic (`core/`):
- A **browser extension** (Chrome/Firefox) that decorates GitHub PR pages with code ownership information — most of this file.
- A **VSCode extension** (`vscode/`) for the GitHub Pull Requests extension: owner badges on its changed-file lists and a "Code Owners" view. See "Shared core and VSCode extension" below.

The browser extension provides three main decorations:

1. **File header decoration**: Adds owner labels below each file header on PR files page and compare view showing who must approve each file. Clicking a label expands/collapses that owner's files.
2. **Merge box decoration**: Creates an expandable "Code owners" section in the PR conversation page that groups files by owner and shows approval status. Clicking an owner group expands/collapses it.
3. **Comment decoration**: Adds visual role indicators (SVG icons) next to comment author names to show their relationship to the PR:
   - 📄 **Pencil-on-paper icon** (blue): PR author's comments
   - 🛡️ **Shield icon** (green): Code owner's comments (for files they own)
   - 💡 **Lightbulb icon** (yellow): Other contributors' comments

The browser extension works by:
1. Fetching and parsing the repository's CODEOWNERS file from the PR's base branch (or compare view base branch)
2. Matching PR files against CODEOWNERS patterns using the `ignore` library (gitignore-style matching)
3. Fetching team membership data from GitHub org team pages
4. Decorating PR pages and compare views with owner labels that show approval status and team membership

## Development Workflow

- **Live Development**: Use `npm run watch` for automatic rebuilds during development
  - ⚠️ **IMPORTANT**: User typically has `watch` running. Do NOT run build commands just to update the extension - changes are already being built automatically. Only run `npm run build` if you need to see compilation errors.
  - If `watch` isn't running (`build/content.js` doesn't change after an edit), build once with `npx webpack --mode=development --config config/webpack.config.js`, as `watch` would: `npm run build` makes a production build, which replaces the user's dev build and its debug panel.
- **Testing**: Load `build/` directory as unpacked extension in Chrome/Firefox developer mode
  - ⚠️ **AFTER MAKING CODE CHANGES**: the user must reload the extension at `chrome://extensions/` (click reload button) and refresh the GitHub page to see changes take effect. ⚠️ Before asking for that, check whether they already did: read `data-ghco-build` on `<html>` in the scratch tab (`browser_evaluate`) and compare it with the stamp inside `build/content.js` (`grep -o '20[0-9-]*T[0-9:.]*Z' build/content.js`). Ask only if they differ; after the user says they reloaded, check again. The user often reloads before being asked, and asking anyway wastes their time
  - VSCode extension: run `npm run vscode:package`, then give the user the `code --install-extension … --force` command and ask them to run **Developer: Reload Window**
- **Branches**: name every branch `feature/<topic>`, fixes included. `fix/multiple-owner-lines` on origin is an old outside contribution, not a precedent
- **Formatting**: Use `npm run format` to fix code formatting. Do not spend time manually formatting code.
- **Changelog**: ALWAYS update `CHANGELOG.md` under the "Unreleased" section when implementing user-facing changes. Use concise bullet points starting with **Feature**, **Fix**, **UX**, or **Internal**.
  - **Write it for the person reading release notes, not as a log of the work.** One entry per user-visible *symptom*, not per commit — several fixes with different causes but the same visible effect collapse into one bullet. Leave out the mechanism (DOM structures, selectors, internal helpers, data flow); that belongs in the commit message and in this file. Drop fixes a user can't see, such as a guard against a state that only appears when a background fetch fails. Don't list a case that turned out to be mostly working already. Keep the situations a user would recognise having hit, and any literal string they'd have seen on screen.
  - Before finishing a branch, reread the whole "Unreleased" section and consolidate. Appending a bullet per commit as you go is what makes it drift into a commit log.
  - One changelog for both extensions. Label an entry that applies to only one of them: `**Feature** (VSCode): …`, `**Fix** (Browser): …`. Unlabeled entries apply to both (typically `core/` changes). The browser's update banner links here, so the labels tell its users which entries are theirs.
- **Releases**: both extensions share **one version number**. A release commit bumps `public/manifest.json` and `vscode/package.json` together and turns "Unreleased" into the version heading. Run the smoke test before the release commit. Publish each extension only when it changed — the stores don't need consecutive versions. `npm run repack` (or its alias `npm run zip`) builds the browser extension and writes the store zip to `release/github-codeowners-v<version>.zip`, and beside it `…-source.zip` for Firefox's source code upload: a `git archive` of `HEAD`, so it matches the build exactly, unlike GitHub's "Download ZIP" of whatever main is at the time. It refuses to pack while the working tree has uncommitted changes, so make the release commit first; `npm run vscode:package` makes the `.vsix`, and refuses to build when the two versions differ (`vscode/check-version.js`).
- **Keep private references out of the repo** ⚠️ **This repo is public.** Never write the maintainer's employer, its private repo names, team slugs or internal branch names into source, comments, CLAUDE.md, CHANGELOG or commit messages. Real PRs from private repos are the natural thing to reach for when documenting GitHub's DOM, which is exactly how such names leak in — use `@org/team` and `#codeowner-<org>/<team>` placeholders, or describe the shape without an example. Using them in conversation, or in Playwright calls against live PRs, is fine; the rule is about what gets written to disk.
- **Unit tests**: `npm test` (Node's built-in `node --test`, no dependency) runs `test/*.test.js`. Run it after changing `core/` or any `browser/` module a test imports (those must stay free of the DOM). It also runs on every push and pull request (`.github/workflows/test.yml`), and `repack` and `vscode:package` run it first, so a failing test stops a release build. Each past false all-clear has a case in `test/approval.test.js`: keep them. Tests import with `.js` extensions, so imports *inside* `core/` need them too (webpack takes either).
- **Smoke test** (`test/smoke.js`): finds a PR for each case (open, open fork with a conflict, merged and closed, own repo and fork) by searching a repo's `/pulls` list and checking each result's `merge_box` JSON, then visits it on the Overview (`?overview=true`), the classic conversation page (`?overview=false`) and both files views (`/changes?new_files_changed=true` and `=false`, the latter redirecting to `/files`) in the user's own Chrome. Each parameter serves its page whatever the user's preferences are, without changing them, so one run covers all four, through the Playwright MCP extension, and reports which GitHub hooks and which of our decorations are missing. Run it with `browser_run_code_unsafe` and `filename: test/smoke.js` when the user asks for it, before every release, and after any fix for a GitHub page change. It tests whatever the browser has loaded, so ⚠️ **before every run, make sure that is the latest code**:
    1. If any file in `browser/`, `core/`, `public/` or `config/` is newer than `build/content.js` (a rebase or checkout counts, even when the content didn't change), make a dev build first.
    2. Then, as a separate step *before* the run, open a GitHub page in the scratch tab (`browser_navigate`) and read the loaded build's time with `browser_evaluate`: `data-ghco-build` on `<html>`, set from `__BUILD_TIME__` in every build, UTC. If it equals the stamp inside `build/content.js` (`grep -o '20[0-9-]*T[0-9:.]*Z' build/content.js`; the file's modification time is a fraction of a second later, so it only roughly matches), the browser runs the latest build: run. Check this *before* asking for a reload, since the user may already have reloaded. If it differs, ask for a reload, whatever the user said, and check again after they say they did: the stamp is the proof, not their word. ⚠️ Never send this check and the run together: the run's first line repeats the stamp, but by then every page has run. If its first line still differs, don't report the results.
    3. When reporting, state both checks: build newer than the sources, and stamp equal to the build time.
  - That tool runs the file in a sandbox with no file access, so the file is a single `async (page) => …` function and the cases live inside it. It logs its progress as `[GHCO Smoke]` in the scratch tab's console, for the user to follow in DevTools with "Preserve log" on. It tests `cli/cli` by default, the only repo it names: it is committed. `elastic/kibana` is a good second public repo: it fills all six cases, and unlike `cli/cli` (where `*` owns everything) it has unowned files ⚠️ Before each run, ask the user which repos to test (`cli/cli`, a private one, or both), then set them for the scratch tab in a separate `browser_evaluate` on a github.com page: `sessionStorage.setItem('ghco-smoke-repos', 'cli/cli,<org>/<repo>')`. This keeps private repo names out of the file; `sessionStorage` ends with the tab, so a run never inherits an earlier session's repos. A repo without forks or older PRs reports "NO PR" for those cases. ⚠️ Keep it a function *declaration*: the tool wraps it as `await (<file>)(page)`, and Prettier puts a semicolon after an arrow function, which breaks that.
  - Its selectors repeat the extension's on purpose (it checks GitHub's page, not our code). ⚠️ When a hook changes in `browser/`, change it in the smoke test too.
  - The queries sort so runs keep the same PR while it still matches: the oldest open PRs, merged and closed ones from before a fixed date. Search can't filter forks or conflicts, so `expect` is checked per result, over the first page (25). "NO PR" means none matched: widen that case's query. It is not a failure.
- **Store screenshots**: made with a script on `feature/fake-owners`, which fakes owners and approvals on a standing draft PR. The procedure is in `SCREENSHOTS.md` on that branch: read it with `git show origin/feature/fake-owners:SCREENSHOTS.md` before starting. ⚠️ While that branch is built, `build/` holds fake data: rebuild (`npm run build`) on the real branch afterwards.
- **No API Keys**: The browser extension works entirely through DOM scraping, no GitHub API tokens required. The VSCode extension uses the GitHub API with VSCode's built-in GitHub sign-in, so it needs no key either
- **Dependencies**: Uses the ignore library and the webpack build system. `debounce` and the one-entry `cacheResult` are our own (`browser/utils.js`): lodash needed a patch, because GitHub's CSP blocks its `Function('return this')`

## Architecture

### Entry Point and Build
- **Webpack entry**: `browser/decorator.js` (configured in `config/webpack.config.js`)
- **Content script**: Runs on all `https://github.com/*` pages (manifest_version 3)
- **Build output**: Bundled to `build/content.js`. CSS and SVG files are imported as strings (`asset/source`); `inject-styles.js` adds the CSS as `<style>` elements, so they can be edited in DevTools
- **Extension type**: Browser extension (Chrome/Firefox) that modifies GitHub's DOM
- **No permissions needed**: Uses content script with host permissions for github.com

### Core Architecture

**Module Organization**
- **`browser/decorator.js`**: Entry point - MutationObserver watches `document.documentElement` (see pattern 6) with 100ms debounce, coordinates all decorations
- **`browser/files-page.js`**: Decorates file headers on PR files page and compare view
- **`browser/merge-box.js`**: Creates expandable "Code owners" section in conversation page merge box; builds the section for the Overview page too
- **`browser/overview.js`**: Overview page only: our cell in GitHub's summary grid, the overlay or drawer it opens, pinning alongside GitHub's cells, and the card on merged/closed PRs. Imports nothing from `merge-box.js`; toggles the section through its hidden header button
- **`browser/comment-decorator.js`**: Adds role icons (author/owner/other) to comments
- **`browser/labels.js`**: Creates owner labels with approval indicators and hover drawers
- **`browser/ownership.js`**: Aggregates ownership data via `getPrOwnershipData()` - single source for all decorators
- **`browser/github.js`**: Fetches/caches all GitHub data (CODEOWNERS, reviewers, team members, PR info)
- **`browser/page-data.js`**: The DOM-free readers of GitHub's page data (`merge_box` JSON, branch names), apart from `github.js` so `npm test` can load them
- **`browser/debug-panel.js`**: Development-only debug UI with approval/merge simulation

**Critical Patterns** ⚠️

1. **MutationObserver + Performance**: Observer watches the entire document (`document.documentElement`, see pattern 6), fires on every DOM change
   - Check if decoration exists BEFORE fetching data, or you get infinite loops: add element → observer fires → add element → loop
   - Filter undecorated elements first, return early if none found, THEN fetch expensive ownership data
   - Example: `decorateExistingComments()` uses `data-ghcoDecorating` flag, others use `.ghco-processed` class
   - ⚠️ Filter each mutation batch *before* the debounce, and debounce only `updateAll`: a debounce passes on only the last call's arguments, so the debug panel's 500 ms ticker hid a page change that came just before it, and dev builds left quiet pages undecorated. One update also runs at startup: the script loads at `document_idle`, when the page may already be quiet.

2. **State management**: Never derive state from DOM text (e.g., parsing "2 of 3 approvals"). Always pass state as parameters from source data. Text is display only, not source of truth.

3. **Animation timing**: Double RAF for reply buttons is NOT optional - first RAF waits for DOM updates, second ensures layout stable. CSS transitions won't trigger reliably without it.

4. **Global Event Delegation**: Use `document.addEventListener` with `event.target.closest(...)` instead of attaching listeners to individual elements.
   - Reduces listener overhead for large PRs and handles dynamic React updates.
   - Stores callbacks heavily on elements (e.g., `element._onOwnerClick`) for retrieval by the delegate.
   - Uses synthetic events when delegating to existing handlers (e.g. `merge-box.js`).

5. **Defensive cleanup**: Use `querySelectorAll` + `forEach(remove)` instead of single `querySelector` + `remove()` when removing decorations. Guards against bugs that create duplicate elements.
   - Example: `updateMergeBoxSectionWithContent()` in `merge-box.js` removes all `.ghco-merge-box-expandable-wrapper` instances
   - Pattern: `section.querySelectorAll('.class').forEach(el => el.remove())`

6. **Turbo Drive navigation replaces `document.body`**: GitHub uses Turbo Drive for page navigation — it intercepts link clicks, fetches the new page, and swaps `document.body` entirely (firing `turbo:render` then `turbo:load`). This silently kills any MutationObserver attached to the old body.
   - **Observer MUST target `document.documentElement`**, not `document.body` — `<html>` is never replaced, so the observer survives navigation
   - **DOM elements appended to `document.body`** (e.g. the debug FAB/panel) are lost on navigation — recreate them on `turbo:load` by checking `document.getElementById` first
   - GitHub also uses **Turbo Frames** for partial updates (only a region swaps, body survives) — clicking links within GitHub uses frames (body intact, works fine); it's only browser back/forward buttons that trigger full cache-restore renders (body replaced, was broken)

### Shared core and VSCode extension

- **`core/`** holds the DOM-free logic that both extensions use: CODEOWNERS parsing (`codeowners.js`; gitignore matching through `ignore`, except that `docs/*` doesn't reach into subfolders, as GitHub documents), team/pseudo-team resolution (`teams.js`), owner groups and approval maps (`ownership.js`), and approval status, group priority and the summary text (`approval.js`).
  - ⚠️ No `document`, `fetch`, `chrome.*` or `__DEBUG__` in `core/`. The VSCode bundle runs in Node and has none of them. Data sources inject their fetchers (e.g. `resolveOwnerTeams(org, folderOwners, fetchMembers)`).
- **`vscode/`** is a VSCode extension for the GitHub Pull Requests extension (`GitHub.vscode-pull-request-github`). Build with `npm run vscode:build` / `vscode:watch` from the root; F5 in `vscode/` to run.
  - ⚠️ **Before building any behaviour "like the PR extension's list", read how the PR extension does it** — its bundle at `~/.vscode/extensions/github.vscode-pull-request-github-*/dist/extension.js`, and VSCode's own `workbench.desktop.main.js` for how the workbench treats it. Copy that mechanism. Guessing produced a click-vs-Enter timing heuristic, duplicate diff tabs and a scroll reset; the PR extension's real approach (built-in `vscode.diff` row commands, below) fixed all three at once.
  - Developer steps for people new to VSCode extensions: `vscode/DEVELOPMENT.md` (the README keeps only a quick start, because it is also the Marketplace page).
  - Install for testing: `npm run vscode:package`, then `code --install-extension vscode/github-codeowners-vscode-<version>.vsix --force` and **Developer: Reload Window**. Logs: Output → "GitHub Code Owners".
  - ⚠️ **When a fix doesn't work, add logging before guessing again.** Two guessed fixes for the list's double selection were wrong; a temporary log of tab events, rebuilds and reveals showed the real cause on the first try. Remove the logging before committing.
  - **Startup order** (`vscode/src/extension.js` `activate`) — each part fixes a problem a simpler setup had:
    - `activationEvents: ["*"]` and **no `extensionDependencies`**: VSCode lists badges newest provider first, so our decoration provider must register *before* the PR extension's for our badge to sit after its M/A/D letter. A dependency would force the PR extension to activate first. ⚠️ Best effort, not a guarantee: the PR extension also activates on `onWebviewPanel:PullRequestOverview` and `onFileSystem:pr`/`review`, so restoring one of its tabs at startup can start it before us, and VSCode doesn't order startup activations. Nothing can fix that at runtime (a provider can't be unregistered by another extension); `activate` logs it when the PR extension is already active.
    - Right after registering the provider, start the PR extension ourselves (`extension.activate()`, not awaited). Waiting for its own `onStartupFinished` left the Pull Request panel empty for ~10 s; awaiting it inside `activate` made our startup slow.
    - The "Code Owners" view has **no `when` clause**, so the panel appears at startup. A `when` tied to `github:inReviewMode` hid the whole panel until the PR extension had resolved its PR.
    - The PR extension loads the checked-out PR some seconds after activating and fires no event, so look for it every 3 s while the view is visible, and on git state changes. ⚠️ Keep polling after a PR is found: a checkout from the PR list updates its `activePullRequest` after git reports the new branch, so the git event alone sees the old PR. Its `github:inReviewMode` key covers a PR that is still resolving.
  - **Badges** (`decorations.js`): ★ needs your approval (red), ◐ waiting on other owners, ✓ approved, ⊖ can't be checked (teams whose members the user can't see). VSCode right-aligns badges and allows 2 characters, so ✓ and ◐ get a Unicode space (U+2006) and ⊖ a thin space (U+2009) in front to match ★'s width (measured in the macOS system font with fontTools), which keeps the PR extension's letter in place. ★ must stay ★ — a different symbol implies a different meaning. ★ is team **membership** (`describeOwner().isYours` in `core/ownership.js`), as on the browser's labels, and stays on the user's own PR; red, "Needs your approval" and "Waiting on you" need `canApprove`, which the PR's author never has.
  - **Refresh**: approvals happen on GitHub, which sends no event. Refresh when the window regains focus and the data is older than 30 s, else every 5 minutes while the view is visible. Stale data stays on screen until new data arrives (no flicker), and a failed load keeps the last good data.
  - Say "no CODEOWNERS" only when GitHub confirms all three paths are missing. The PR extension can briefly fail to name the workspace's repository; that is a retry, not an answer.
  - **Data comes from the GitHub GraphQL API**, not the DOM, with a token from VSCode's built-in `github` auth provider (scopes `repo`, `read:org`). `vscode/src/pr-tracker.js` maps the API data to the same inputs the browser scrapes, then builds `ownershipData` with the same core function.
  - `reviewsBlocking` comes from `reviewDecision`; `ownerApprovalRequired` from `baseRef.refUpdateRule.requiresCodeOwnerReviews` OR any `reviewRequests.asCodeOwner` — two yeses, neither trusted to say no, as in `getReviewStatusFromDoc()`.
  - **The PR overview page is a webview owned by the PR extension.** No API lets another extension draw into it. Hooks we use instead:
    - `FileDecorationProvider` on the PR extension's tree items. Their `resourceUri` is `file:` for the checked-out PR and `pr:` for others, always with a JSON query holding `prNumber` and repo-relative `fileName`. ⚠️ Match on the query, not the scheme: Explorer `file:` URIs have no query, which is what keeps them undecorated.
    - ⚠️ The Code Owners view shows the **checked-out** PR, not the PR whose overview or diff is focused. It sits in the PR extension's "GitHub Pull Request" container, whose own panes (`prStatus:github`, `github:activePullRequest`) show only the checked-out PR; following the focused overview made ours show a different PR from the panes above it. ⚠️ Deliberately no way to pick another PR: a "Show Code Owners" item on the overview's context menu was removed because it only put our view out of step with those panes. Badges and their hovers already cover PRs that aren't checked out.
  - The PR extension's API (`getRepositoryDescription`) only gives owner/repo and the checked-out PR number; everything else is fetched.
  - **File rows run `vscode.diff` (`vscode.open` for added files) on the PR extension's own URIs** (`vscode/src/pr-diff.js`), as its Changes list does. ⚠️ Keep them as those two built-in commands: VSCode passes only `vscode.diff`/`vscode.open` tree commands the list's open event, which is what keeps the focus in the list on a click and moves it to the editor on Enter. Identical URIs also make both lists share one tab and keep its scroll position.
    - Checked-out PR: left `review:` at the merge base (query `path`, `commit`, `base`, `isOutdated`, `rootPath`), right the local file.
    - Other PRs: `pr:` URIs (query `baseCommit` = merge base, `headCommit`, `isBase`, `fileName`, `prNumber`, `status` as its numeric `GitChangeType`, `remoteName`); its `pr:` provider loads the PR on demand.
    - Group and owner rows have an inline `$(diff-multiple)` button, like the PR extension's PR rows; a click on the row itself expands it. The group's button opens the group's own files, the owner's every file it co-owns across groups — that difference is what the two button titles and row hovers explain.
    - ⚠️ Those buttons open the multi-diff editor with `_workbench.openMultiDiffEditor` and a stable `multiDiffSourceUri` (PR, head commit, group or owner), not `vscode.changes`: the latter gives each editor a random identity, so every click opened another tab. It is internal, so `openChanges()` falls back to `vscode.changes`.
    - **The list follows the active editor** by `reveal(row, {select: true, focus: false})`, like the PR extension. ⚠️ That moves the selection but not the list's keyboard focus, so any unnecessary re-select shows two highlighted rows. Sync only when the active tab really changes: VSCode fires tab events while a new editor is still opening, with the old tab still active, and re-selecting it undoes a click in the list. ⚠️ No stable `TreeItem.id`s: they let the old keyboard focus survive rebuilds, which made double highlights far more frequent.
    - ⚠️ Undocumented formats, copied from its `toReviewUri`/`toPRUri`. If diffs come up empty or open a second tab after a PR extension update, compare with those first.

**Data Flow**
- `getPrOwnershipData()` in `ownership.js` is the single aggregation point. It fetches the inputs and hands them to `buildOwnershipData()` in `core/ownership.js`, which the VSCode extension also uses - returns: `folderOwners`, `reviewers`, `teamMembers`, `ownerApprovals`, `user`, `userTeams`, `userTeamsMap`, `diffFilesMap`, `ownerGroupsMap`, `hasOwnedFiles`, `prAuthor`
- Prefer passing bundles of related data rather than individual fields — pass the whole object, not cherry-picked properties. Applies to `ownershipData`, `approvalStatus`, etc.
- `isOwnerOfAnyFile()` iterates `diffFilesMap.values()` not `.keys()` (keys are hashes, not paths)

**Caching Strategy** (`github.js`)
- `prCacheKey()`: Cache per PR (owner/repo/num) - for data that doesn't change between pages
- `urlTimelineCacheKey()`: Cache per URL + timeline count (detects conversation updates)
- `urlPeriodicCacheKey()`: Cache per URL + 30s windows (periodic refresh for fetched pages)
- `prBaseCacheKey()`: Cache CODEOWNERS per base branch (works for PRs and compare view)
- `prCommitsCacheKey()`: Cache per PR + commit count (for expensive file list fetches)
- `reviewersCacheKey()`: Cache per URL + 30s windows + sidebar reviewer states (for the Overview page's `page_data/merge_box` fetch)
- `embeddedDataCacheKey()`: the embedded page data's script element, by identity (for the base branch from that data, when the header's link is missing)
- Team pages (`getTeamMembers()`) are shown only to the org's members: when *every* team of an org is a 404, the tab skips them on later page loads (page `sessionStorage` `ghco-teamsUnavailable`, a JSON list of orgs), and a new tab tries again. Not `chrome.storage.session`: Firefox content scripts can't reach it, and Chrome's only after a background script opens it. One 404 isn't enough: the team may just be gone from the org. Other failures (network, 5xx, rate limits) never count: they pass, and skipping would hide a member's own teams for the rest of the tab
- Every cache goes through `cacheResult(cacheKey, fn)` (`utils.js`) with a named key here; don't hand-roll one
- Cache keys must be synchronous - `getPrInfo()` is safe (it's synchronous)

**Merge Box Smart Updates**
- Tracks state in `section.dataset.state` for automatic updates when approvals change
- Only recreates section when merge status changes (positioning differs for merged/open PRs)
- Updates in-place for approval changes (avoids expensive re-renders)
- `event.isTrusted` distinguishes user clicks from programmatic `.click()` for Alt-click bulk operations

**Label Interaction & Expansion**
- Clicking labels expands code sections programmatically
- `setProgrammaticExpansion(true)` guards against `MutationObserver` loops during these updates
- `ExpansionObserver` watches for UI expansion state to keep internal state synced
- Scroll position is actively restored after expansion using layout delta calculation

## Common Development Patterns

- **GitHub DOM changes**: Handle both old and new UI patterns using fallback selectors
- ⚠️ **GitHub CSS module classes come in two formats** — `Component-module__name__hash` (or `--hash`) and, since October 2026, `name__hash` — and a rollout can serve either. Never write a module class into a selector directly: use `moduleClassSelector(name, prefix)` and `findModuleClass(element, name)` in `github.js`, which match both. The new format drops the component name, so generic names (`wrapper__`, `button__`, `isExpanded__`) are shared by many components: scope them to a known parent, or read them from a live element, never from a stylesheet search. Prefer stable anchors over classes: `aria-label`s on merge box sections, `data-diff-header-wrapper` on file headers, `aria-pressed`/`aria-label` on buttons. Give our own elements our own `ghco-` classes and find them by those, not by the GitHub classes they copy. The merge box is found through its section headings (`findMergeBoxContainer()`), whose class keeps the `MergeBoxSectionHeading` name in both formats.
- **DOM inspection with Playwright MCP**: Use Playwright browser tools to inspect GitHub pages dynamically. User should open a representative PR (works with private repos where CODEOWNERS is present), then use Playwright MCP to navigate, snapshot, and interact with the page as needed. If Playwright MCP doesn't work, tell the user to check that the token is valid and restart VSCode. Do not fallback to other approaches unless the user tells you to.
  - Drive the scratch tab with `browser_navigate` rather than picking one of the user's real tabs, which pulls it into a "Playwright" tab group.
  - A full-page snapshot of a GitHub PR is ~78KB and exceeds the inline limit — scope it with `target`/`depth`, or read specific values with `browser_evaluate`.
- **Logging philosophy**: Keep console quiet in production. Only log:
  - External data sources that are hard to reproduce (CODEOWNERS parsing, team membership)
  - Debug panel operations (guarded by `__DEBUG__` flag, dev builds only)
  - Build tool output (pack.js)
  - Use `[GHCO]` prefix for runtime logs, `[GHCO Debug]` for debug panel

## Implementation Notes - Non-Obvious Patterns

**GitHub UI Detection:**
- **React embedded data**: Use `getEmbeddedData(doc, extractor)` helper to scrape JSON from GitHub's React app
  - Checks both `react-app.embeddedData` and `react-partial.embeddedData` targets
  - Normalizes `payload` vs `props` structure differences
  - Returns extracted value or `null` if not found/invalid JSON
  - Used in `parseDiffFilesFromDoc()` for new Files UI and `getFolderOwners()` for CODEOWNERS content
- Timeline avatar (`.TimelineItem-avatar[href^="/"]`) reliable for PR author on conversation page (works for merged PRs)
- Header selectors show merger for merged PRs, not original author - don't use for merged state
- **Base branch** (`getPrInfo()`): the header's `PageHeader-Description` branch link, on the Overview, classic and new files pages alike (`#partial-discussion-header` is gone from the classic conversation page too). The classic files view still has the old header: there it's `#partial-discussion-header .commit-ref`, with the same `owner:branch` form, and the status is a `.State--merged`/`.State--closed` badge. ⚠️ On a fork's PR it reads `owner:branch` (`cli:trunk`), so `withoutRefOwner()` strips up to the `:` (branch names can't contain one). Without that, the CODEOWNERS fetch 404s, and the default-branch fallback hides it by loading the *default* branch's owners. Fallback: `baseBranch` in the embedded page data, present on all three pages.
- Skip sticky headers (`.sticky-file-header`) - they lack path data
- **Bot username handling**: GitHub bots use `/apps/{name}` hrefs (e.g., `/apps/dependabot`)
  - Transform to `{name}[bot]` format for consistency with PR author format
  - Use `github.normalizeAuthorHref()` helper for both author extraction and comment decoration

**Review state: merge box first, sidebar fallback** ⚠️ **CRITICAL - DO NOT REMOVE the fallback**
- `getReviewStatusFromDoc()` in `github.js` is the single source for `ownerApprovalRequired`, `reviewsBlocking` and `requiredCount` on the classic page. Do not add a second reader — extend this one. The one exception is the Overview page, which has no merge box text to read (see below); `getReviewStatus()` picks between the two.
- GitHub renders several merge box variants and only some contain `section[aria-label="Reviews"]`. It is **absent on closed PRs, merged PRs, and PRs whose base has no branch protection**. ⚠️ **Absence tracks the PR's state and its base's protection, not its stack position or draft status** — stacked children and drafts both render a full Reviews section like any other open PR. Earlier versions of this doc claimed stacked PRs and then drafts lack the section; both were generalisations from too few PRs (the stacked one turned out to be **closed**). 0.8.0 already accommodated its absence for *positioning*; the state readers did not, so the header silently fell back to GitHub's generic "N approvals required by reviewers with write access".
- **Closed PRs need their own guard** (`getIsClosed()`, `[data-status="pullClosed"]`). A closed PR has no Reviews section *and* no blocking line, so `reviewsBlocking` is false and a single approval collected before closing satisfies `allApprovalsReceived`, showing green "All required approvals received" while most owner groups are still unapproved. A closed PR can't merge, so nothing is required of it: it takes the gray icon via `approvalNotRequired`, and `ownerApprovalRequired` is guarded by `!isClosed` alongside `!isMerged`.
- **The Reviews section is the authority on the *blocking* verdict when present** (`reviewsSectionBlocking`: `null` only when absent). It is **not** the authority on the code owner requirement. ⚠️ The paragraph reports one verdict at a time and a requested change outranks the requirement: it reads "N change requested, N approving review by reviewers with write access" while shielded owner teams sit unapproved in the sidebar. So `reviewsSectionRequiresCodeOwner` returns `true` or `null`, **never `false`**, and `ownerApprovalRequired` is `reviewsSectionRequiresCodeOwner(doc) || rows.some(isCodeOwner)` — two independent yeses, neither trusted to say no. Do not restore the `??`: it makes the Reviews paragraph's silence a denial and drops the header back to gray with no owner count.
- **Why the sidebar can't be the sole source:** its `#codeowner-<org>/<team>` shields prove code owners were *requested as reviewers*, not that branch protection enforces their sign-off — and they disappear once owner teams leave the requested-reviewer list, leaving "Code owner review required" in the Reviews section with no shield anywhere.
- Sidebar row state is encoded in element ids, so nothing parses display text: `#review-status-<login>` + `.octicon-check`/`.octicon-file-diff`, `#awaiting-review-<name>`, `#codeowner-<org>/<team>` + `.octicon-shield-lock`, and `.reviewers-status-icon.v-hidden` for the PR author's own row.
- `getReviewersFromDoc()` derives from the same `parseReviewerRows()` traversal, so there is no second row scraper to keep in sync. Scope row queries to the form: `[data-assignee-name]` also matches the Assignees sidebar block.
- Team rows also carry the CODEOWNERS slug in `data-url` (`/orgs/<org>/teams/<slug>`) — the same token CODEOWNERS uses. Not read today: `reviewers` is keyed by display name, so team rows never match an owner group and approvals resolve through the *individual* approver's team memberships instead (`ownership.js` `userTeamsMap`). Keying teams on the slug would close that gap.
- **Teams people outside the org can't see** ⚠️ GitHub hides an org's teams from non-members everywhere: team pages 404, GraphQL and the `merge_box` JSON give an empty `onBehalfOf` and a `null` team in review requests, and the sidebar has no team rows. So no source says which team approved. Such a team's members are `null` (unknown, see `core/teams.js`), never `[]`, which would read as "nobody approved": `isGroupApproved()` returns `null` for a group that depends on one, the labels are gray with ⊖ (circled minus) after the name, in ★'s slot, which such a team can never have, and the summary counts them as "can't be checked". The one thing outsiders can read is the verdict: the JSON's review rule with `requiresCodeowners` and `result: 'PASSED'` (`codeOwnersSatisfied`; in VSCode `requiresCodeOwnerReviews` with `reviewDecision: APPROVED`, but outsiders get no `refUpdateRule`). Then every unknown group is approved, and an unknown owner that is alone in such a group is the approver. Only a pass counts: a failing rule's `failureReasons` may not list every reason. Never infer from owners *requested* as code owners: that is not enforcement. To see it live: `cli/cli`, whose CODEOWNERS gives every file to `cli` teams (404 for non-members); its open PRs include failing verdicts and, under `review:approved`, passed ones
- The sidebar's blocking line ("At least N approving review is required…" / "Requested changes must be addressed…") is the fallback blocking verdict. Absence means reviews aren't holding the merge — satisfied, or nothing requires them (unprotected base). It *is* rendered on drafts, so absence is not a draft signal.
- **Match that line by its text (`BLOCKING_LINE_PATTERN`), not by its `mt-2` class.** `mt-2` is pure Primer spacing with no semantics, and GitHub is migrating this sidebar toward CSS modules; a restyle would silently break it and leave us reporting "nothing blocking" on a PR that needs approvals — the same wrong all-clear that was fixed back in 0.8.1. The form also holds several other paragraphs (error placeholders, empty ones), so the pattern is what distinguishes this one. Verified text- and class-based matching agree across 12 PRs covering every state.
- **Unprotected bases are the main consumer of the sidebar fallback** (closed and merged PRs have their own guards). There, a CODEOWNERS file with no enforcement and no shields in the sidebar correctly shows gray "not required to merge" — the case the `|| rows.some(isCodeOwner)` widening could turn red on a repo that auto-requests owners without enforcing them.
- **The sidebar can partly fail to load**, rendering "There was an error while loading. Please reload this page." in place of a section of the form. It is transient — the same PR shows placeholders on one load and clean content on the next. Reviewer rows have parsed correctly alongside it in every case observed, so this is *not* known to empty `parseReviewerRows()`. The danger is narrower: the blocking line lives in that form, and its absence is how the sidebar fallback concludes nothing holds the merge, so a failed load is indistinguishable from a satisfied PR. `SIDEBAR_ERROR_PATTERN` therefore keeps `reviewsBlocking` true while a placeholder shows — never a false all-clear from a line that may simply not have rendered. Still unguarded: a missing code owner *shield* under the same failure would understate the requirement, which fails toward gray rather than toward a false green.

**Overview page** (opt-in preview since November 2026, toggled from the "Preview" menu beside the PR title)
- Same `/pull/<num>` URL as the classic conversation page, so tell them apart by DOM: `isOverviewPage()`. There is no merge box, no sidebar reviewers form, no `#partial-discussion-header` and no `.TimelineItem`. `[data-status="pull…"]`, `og:author:username` and the `PageHeader-Description` branch link are still there, so merged/closed/author/base detection is shared.
- **Open PR — a cell in GitHub's summary grid** (`findOverviewMergeStatus()`, the Checks/Comments/Approvals cells). `syncOverviewCell()` appends our `.ghco-mini-status` cell with GitHub's `MiniStatus`/`MiniStatusRefresh`/`MiniStatusInteractive` classes read from a live sibling, and its label row's (`MiniStatusLabelRow`, `MiniStatusLabel`, `MiniStatusLabelText`, `MiniStatusSummary`, `NavigationIcon`, `MiniStatusLabelRowIcon`[`Active`]) and state classes (`MiniStatusExpanded` pinned, `MiniStatusConnected` hovered) through `githubCellClass()`: a live GitHub cell first, else `findStylesheetModuleClass()`, for states no cell is in at the moment (distinctive names only). Our own rules stand in through `:not([class*='…'])` only where a class wasn't found. React re-renders the grid, so the cell is rebuilt whenever it's missing or changed (`data-signature`), from every `updateMergeBox()` run including the fast path; `order: 1` keeps it drawn last when React re-inserts a cell after it. While loading it shows GitHub's skeleton bar and its chevron; without CODEOWNERS, GitHub's hatched "unavailable" bar and no chevron. Either way it ignores hover and clicks, like Comments with no comments.
- **The section is what the cell opens**, header hidden, in GitHub's two forms (since November 2026 Checks and Approvals both work this way): hovered, a full-width overlay below the grid's bordered box (`findOverviewMergeStatusBox()`; its `overflow: hidden` would clip it), placed with the CSS anchor `--ghco-merge-status`; clicked, a drawer inside that box beside the grid, where GitHub inserts its own drawers. `placeOverviewPanel()` moves the section between the two.
  - *Open and lock*: opens on hover (fading in like GitHub's overlays), a click locks it, and unlocking closes it even under the pointer, until the pointer leaves and comes back (`overviewHoverSuppressed`), as GitHub's do. ⚠️ "On the cell" is the pointer's position over our cell, not the event target: pinning and unpinning rebuild the cell, and the browser then reports a `pointerover` on the grid under a pointer that hasn't moved, which read as leaving; with GitHub's 12px chevrons: right while collapsed (muted), down while locked (`chevron-right-12.svg`, `chevron-down-12.svg`). Locked *is* the expand state (the hidden header button); hover is `overviewHovered`; `updateOverviewOpen()` applies both. GitHub keeps a *set* of pinned cells: stacked, every pinned drawer shows inside the grid after its cell; wide, only the last-pinned one shows, beside the grid, and unpinning it clears the set. Ours joins that model only partly. Stacked, ours stays pinned beside GitHub's. Wide, they close each other: pinning ours clicks GitHub's shown drawer closed (emptying GitHub's set), and a GitHub drawer beside the grid unpins ours (`yieldToGithubDrawer()`, in the frame after a click in the grid and on every box resize). Switching to wide with both pinned keeps whichever was pinned last (`overviewPinnedLast`). Whenever ours closes GitHub's drawer (pinning ours while wide, or winning that switch), GitHub's set is emptied; its cells are pinned again back in stacked, from our record of GitHub's set (`githubPinned`), which ours emptying it doesn't change. Wide hides all but the last-pinned, with nothing in the DOM to tell the rest from unpinned cells, so the record follows real clicks (read back from the DOM in stacked, after the re-pins): a GitHub cell pinned joins it; unpinning the drawer that shows, GitHub's or ours, clears it, as GitHub clears its set. ⚠️ Anything but a click that changed GitHub's pins while wide would make it drift, and we'd pin a GitHub cell uninvited on the way back to stacked; limited to that moment, and accepted. **Clicks keep the state, and a `ResizeObserver` on the grid's box applies it** (yield, re-pins), not page updates or the window: GitHub's layout follows the box's width, which GitHub's side panels change too; a drawer appearing changes its height; and a switch to stacked can change nothing else in the DOM. ⚠️ GitHub switches its own layout a frame *after* the box's width crosses the breakpoint, so "stacked" means the box is stacked *and* no GitHub drawer is left beside the grid. Acting in that frame, while GitHub still draws wide, clicked GitHub's cells open in its wide layout, closed the resulting drawer (which empties its set), and read back only the last-pinned cell. Before this ran from the box observer, page updates hid the lag by coming later. GitHub's switch often leaves the box's size alone, so no resize follows it: while the box is stacked and GitHub's drawer is still beside the grid, `applyOverviewPins()` looks again each frame (10 at most). After clicking GitHub's cells open, the record is read back on a later resize (`githubRepinClicked`), never clicked twice. No debounce, which held the re-pins back until a drag of the window's edge stopped. Whenever GitHub's unpins ours (the switch to wide, or pinning a GitHub cell while wide), ours stays in the set as GitHub's own would, and is pinned again back in stacked (`overviewRepinWhenStacked`), unless the set was cleared in between: a click unpinning a GitHub cell, or a click on ours. Only real clicks count (`event.isTrusted`): our own clicks on GitHub's cells change none of this. Matching GitHub there too would mean hiding its drawer and restyling its expanded cell while ours shows, and intercepting React's clicks. ⚠️ The GitHub-pin check is on the clicked cell's state *after* React handled the click, never on the click alone: a click that lands as GitHub's hover overlay opens pins it without looking like an opening click, which left both pinned. It never auto-opens, and like GitHub's locks ours doesn't survive leaving the page: the expand state is the section's `data-locked` attribute (a new page has a new section), never sessionStorage — which also keeps an Overview lock from expanding the classic page's section.
  - *Lines*: a line separates the open section from the other cells, from the grid's left edge to our cell. GitHub's JS measures that overhang for its overlays, and ours does too (`--ghco-overhang` from `updateOverviewOpen()`, 0 when stacked): `anchor-size()` of our cell doesn't resolve inside the section (not an acceptable anchor for its descendants). GitHub's *drawers* draw theirs at fixed thirds of the grid, which our fourth column breaks, so our CSS redraws them in quarters (`--ghco-cells`, set on `<html>` so the drawers and GitHub's overlays inherit it; the Approvals overlay also gets `left: 0`, as it right-aligns to its cell): Checks from the first divider, Approvals up to its own column plus a second line under ours. ⚠️ That assumes Approvals sits just before our cell.
  - *Tab look*: while pinned, the cell turns white (GitHub's `MiniStatusExpanded`; hovered, it keeps its hover background, as GitHub's do), every open state squares every cell's bottom corners, and while it is an overlay the grid's box squares its bottom corners too (`data-ghco-open`). The list's background is `--ghco-merge-box-bg` (white here, muted in the merge box); "What's new" is ordered below the list.
  - *Z-order*: the overlay is at 10, GitHub's portal root's level. Hover opens one overlay at a time and drawers are inline, so overlays no longer need ordering against each other.
- **Merged or closed PR — a part of the top box**: no summary grid, so the section is appended to GitHub's bordered box at the top (`findOverviewForYou()`: the parent of `section[aria-label="Recommended action"]`, else the `CondensedForYouContainer` module class), below the merged/closed notice, with `ghco-overview-for-you` and a top border like the grid's. On an open PR the same box holds the notice and the grid. ⚠️ GitHub dropped `aria-label="Description"` from the description in November 2026; `findOverviewAnchor()` keeps it only for the earlier layout, where the section was a card of its own (`ghco-overview-card`) before the description.
- Neither uses GitHub's merge box classes (`githubClassNames()` in `merge-box.js` returns `{}`): a stylesheet may still define them and there's no merge box to match.
- **The header's "Merge status" button** opens a docked side panel (`?panel=mergeStatus`) holding GitHub's full classic merge box (Reviews, Checks, …). We add nothing there: the Overview path wins over `findMergeBoxContainer()`, so there is exactly one section, the cell's overlay. A Code owners section in that panel would need a second live copy of ours.
- **Debug panel**: "Simulate merge" removes the summary grid on the Overview (a merged PR has none), so our section moves into the top box below the notice; simulated approvals apply on both the sidebar and the JSON path (`withSimulatedApprovals()`).
- **Leaving the page**: `updateMergeBox()` calls `updateOverviewOpen()` first on every run, so the box mark goes as soon as our section does. A back/forward-cache restore brings the page back exactly as left, lock included, as it does GitHub's own locks.
- ⚠️ **No `await` between looking for our section and creating it** in `updateMergeBox()`. It creates the section and the cell first, so they show while the data loads, and only then awaits the review status, approvers and ownership data. Awaiting between the lookup and the creation let overlapping updates each create a section (three at once, in practice).
- **Approvers**: `parseReviewerRows()` also reads `section[aria-label="Reviewers"]` — identity link `a[data-hovercard-type]` (user or team), row `reviewerRow`, `.octicon-check` approved, `.octicon-shield` code owner. A member reviewing for a team is a nested row of its own. The approvals popover repeats these rows outside the section, so scope to it.
- **Review state comes from `page_data/merge_box`**, the JSON GitHub's own merge box loads (needs `X-Requested-With: XMLHttpRequest`, else 406). The `PULL_REQUEST` rule rollup under `mergeRequirements.conditions[].ruleRollups` has `metadata.requiresCodeowners`, `metadata.requiredReviewers` and `result`. Unlike the classic page's text and shields, `requiresCodeowners: false` is a real *no* — it reflects enforcement, for rulesets and classic branch protection alike. No such rollup means nothing requires reviews; merged and closed PRs list no conditions. ⚠️ Except while the PR has a merge conflict (`PULL_REQUEST_MERGE_CONFLICT_STATE` failed): GitHub then lists no rollups at all, draft or not, so the rules are unknown and read like a failed fetch. A failed fetch reports `reviewsBlocking: true`, never an all-clear, with code owner shields as the only yes. Its `pullRequest.viewerCanDismissReviews` is the user's write access (`canWrite`), which decides whether "any reviewer" files are theirs (★; without it, unapproved ones are gray, without ⊖, as nothing is theirs to do): ⚠️ not `viewerCanUpdate`/`viewerCanClose`, which a PR's author has without write access. Fetched on every PR page for that; unknown (`null`) keeps the old "theirs". VSCode reads `repository.viewerPermission`. To see "any reviewer" without write access live: `elastic/kibana`, whose CODEOWNERS leaves many files unowned (`cli/cli` has none: `*` covers every file).
- **Fetched pages**: with the preference on, fetching `/pull/<num>` returns the Overview, whose sidebar is filled by a later fetch — empty in the HTML. `loadConversationPage()` therefore asks for `?overview=false`, which serves the classic page for that request without changing the preference. `?overview=true` does the opposite: the Overview, with the preference off (only `true`: `1`, a bare `overview` or `preview=overview` don't work). The file list fetch (`fetchAllDiffFiles()`) likewise asks for `/changes?new_files_changed=true`, which embeds the whole list (`diffSummaries`). ⚠️ The classic files view, served to users who chose it, loads its diffs later from an `include-fragment` (`/diffs?…`), so its HTML lists no files and names no `baseOid`/`headOid`; an empty list showed as "No files to review" and the hatched bar. That fragment's URL is the fallback. It is the only fetch of the conversation page: the files page's reviewers and `getPrAuthor()`'s fallback both use it (the Overview has `og:author` but no `.TimelineItem-avatar`, the fallback for merged PRs without one).
- **Hooks and their fallbacks** — every GitHub hook here has a second source or fails toward "approval needed", never toward a false green:
  - Overview: `[data-overview-sidebar-item]`, `section[aria-label="Merge status"]` or `[data-testid="mini-status"]` cells, any one.
  - Grid: its `Merge status` label, else the parent of the `mini-status` cells. CSS finds it as *our cell's parent* (`*:has(> section.ghco-mini-status)`), never by GitHub's label, and gives it a column per cell (`--ghco-cells`, counted by `syncOverviewCell()`), so a cell GitHub adds doesn't push ours to a new row. The bordered box is the grid's ancestor that is a child of the column the top box is in (or, in the earlier layout, the Description's), at any depth.
  - Approvers: `getReviewers()` falls back to the `merge_box` JSON's `latestOpinionatedReviews`/`pendingReviewRequests` whenever a page has no reviewer rows *and* no classic form — the Overview's sidebar before it fills in or if its markup changes, or a fetched page that came back as the Overview despite `?overview=false`.
  - Known single points: our `@container (width >= 768px)` mirrors GitHub's breakpoint rather than reading it; the drawer line fix matches `section[aria-label="Checks"]` and `[aria-label="Approvals"]` beside the grid (if those change, GitHub's lines go back to thirds, nothing else breaks).

**Merge Box `approvalStatus` object** — unified "have" and "need" fields computed by `calculateApprovalStatus()`:
- `groupApprovalsReceived` / `groupApprovalsRequired` — owner groups with/needing approval
- `reviewsReceived` / `reviewsRequired` / `reviewsApproved` — individual reviewer counts and the review verdict (derived from `reviewStatus.reviewsBlocking`)
- `ownerApprovalRequired` — code owners were requested as reviewers
- `isMerged` — PR merge state
- `null` means still loading (shows orange icon)

**Merge Box Header Icon Colors:**
- Icon color is set via `iconInner.style.color` using GitHub CSS variables (no utility class equivalents exist for these):
  - `--bgColor-danger-emphasis`: red — owner approval required, not all approved
  - `--bgColor-success-emphasis`: green — all owner groups approved, or GitHub's Reviews section shows approval satisfied
  - `--bgColor-draft-emphasis`: gray — non-owner approval not yet satisfied
  - `--bgColor-done-emphasis`: purple — PR is merged
- Loading state: no color set, SVG renders its native orange fills
- White background is a `<circle>` baked into `icon.svg` so the icon looks correct in dark theme; uses `style="fill: #ffffff"` not a `fill` attribute — a `fill` attribute would be stripped by the JS that removes all `[fill]` attributes when applying `currentColor`
- SVG viewBox must be square — a non-square height clips the circle's bottom arc

**Comment Decoration Selectors:**
- Draft Write tabs: Old UI `.CommentBox-header .write-tab`, new UI `[class*="prc-TabNav"] button[role="tab"]:first-of-type`, Overview a plain `[role="tablist"] > button[role="tab"]:first-child` — only an editor's (`isEditorWriteTab()`: the nearest block holding a textarea holds just that one tablist and textarea)
- Reply buttons: Old UI `.review-thread-review-button`, new UI `button[class*="CompactCommentButton"]`, Overview `button[class*="CompactCommentInputContainer"]` ("Write a reply")
- Placeholders: Old UI `.CommentBox-placeholder` element, new UI textarea `placeholder` attribute
- Overview review threads: an `<article>` containing `[data-testid="review-thread"]`; its header's `h2 a` is the file path, wrapped in invisible direction marks that must be stripped. The reply composer sits in that article, outside the `review-thread` element, so "is a reply" is tested on the article. Comment headers use the new UI's `[data-testid="comment-header"] a[data-testid="avatar-link"]`.

**Data Flow:**
- `diffFilesMap.values()` for file paths (not `.keys()` which are hashes)
- Pass ownership data as complete object through call chain (avoid destructure/reconstruct)
- Cache keys must be synchronous - `getPrInfo()` is safe (it's synchronous)
- `getPrAuthor()` included in `ownershipData` - fetched once, all consumers get it from ownershipData object
- Live updates: Use `getReviewersFromDoc(document)` for synchronous access to current approval state
- File paths: Old UI has `data-path` attribute - use directly instead of digest lookup for reliability with lazy-loaded files

**CSS Organization:**
- Styles split into feature files: `file-labels.css`, `merge-box.css`, `overview.css`, `comments.css`, `debug-panel.css`
- All styles use `ghco-` prefix to avoid conflicts
- CSS anchor positioning for label drawers
- Module-specific transitions: `--ghco-label-transition`, `--ghco-merge-box-transition`, `--ghco-comment-icon-transition`
- **Fixed px for UI components** (labels, icons), **GitHub vars for layouts** (spacing, borders, typography)
- **JS/CSS coordination**: Drawer corner rounding value `9` in `labels.js` must match CSS `border-radius: 9px`
- **Scroll hints**: pure CSS implementation using `background-attachment: local, scroll` (merge-box.css)

**Update Notification:**
- Checks `chrome.runtime.getManifest().version` against `chrome.storage.local` to show dismissable banner
- Uses `sessionStorage` for per-PR UI state (expand/collapse), but `codeowners-dismissedVersion` is global
- Banner links to `CHANGELOG.md` on GitHub

**Pattern Matching:**
- CODEOWNERS patterns matched using `ignore` library with `.ignores()` method
- Individual users create "pseudo-teams" for consistent handling
- Files with no CODEOWNERS entry show "any reviewer" label

---

## Maintaining This Document

**When to update:**
- ⚠️ A lesson learned in a session (a wrong approach, a user correction) goes **here**, not in an assistant's private memory — only files in the repo persist for the next session and for other contributors.
- Architecture decision changed → Update relevant section
- Critical bug pattern identified → Add with ⚠️ warning explaining WHY

**What NOT to document:**
- Details already clear in code
- Step-by-step feature explanations (code is source of truth)
- **Specific PR numbers** — in this file or in `browser/**` comments. Describe the DOM shape or behaviour instead ("a stacked child renders a full Reviews section", not "#13105 is a stacked child that…"). A PR's state keeps changing after the citation is written, so it goes stale silently: one PR cited here as the canonical stacked-PR-without-a-Reviews-section was later found to be *closed*, which was the real cause, invalidating the claim built on it. A reader also can't check the reference without leaving the code. Fine in short-lived places — commit messages, and a CHANGELOG scratchpad marked for deletion, where specific PRs are the verification targets.

**⚠️ CRITICAL patterns:**
1. Mark with **⚠️ CRITICAL - DO NOT REMOVE**
2. Explain WHY it breaks without it
3. Specify WHERE it's used
4. Before "simplifying" marked code, STOP and ask
