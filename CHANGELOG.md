# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.3] - 2026-11-29
- **UX** (Browser): The Overview page's Code owners cell's tooltip and hover match GitHub's
- **UX** (Browser): "See what's new" also dismisses the update banner
- **Fix**: In orgs you aren't a member of, teams show as "can't be checked" until GitHub reports code owner review complete
- **Fix**: Files any reviewer can approve no longer show as needing your approval when you don't have write access to the repository
- **Fix** (Browser): Changed files with no owner in CODEOWNERS show an "any reviewer" label on the files page, as in the Code owners section
- **Fix** (Browser): The Code owners section no longer stays on "Loading approval status..." after a brief network error

## [0.9.2] - 2026-11-25
- **Fix** (Browser): The Code owners section shows again on the Overview page of merged and closed PRs
- **Fix** (Browser): On the Overview page, a pull request with a merge conflict no longer shows code owner approval as "not required to merge"
- **Fix** (Browser): The Code owners section no longer shows "No files to review", or opens empty, in some edge cases
- **Fix** (Browser): Pull requests from forks take their code owners from the branch they target, not from the repository's default branch
- **Fix**: A CODEOWNERS rule like `docs/*` no longer claims files in folders below `docs/`, as on GitHub
- **UX** (Browser): The Code owners section looks more like GitHub's own merge box sections

## [0.9.1] - 2026-11-13
- **UX** (Browser): Overview page "Code owners" summary adapted to GitHub's evolving Overview page

## [0.9.0] - 2026-11-07
- **Feature** (VSCode, beta): New [VSCode extension](vscode/README.md) that shows code owners and their approvals in the GitHub Pull Requests extension. Not on the Visual Studio Marketplace yet: [install it from a local build](vscode/README.md#install-from-a-local-build)
- **Feature**: Support for GitHub's new pull request Overview page, with a "Code owners" summary beside Checks, Comments and Approvals
- **Fix**: Comments after an owner in CODEOWNERS (`/docs/ @org/docs # docs team`) are no longer read as owners

## [0.8.4] - 2026-10-13
- **Fix**: Decorations no longer vanish with "No CODEOWNERS file found" on repos that do have a CODEOWNERS file, after a GitHub page update

## [0.8.3] - 2026-10-12
- **Fix**: The Code owners section and the owner labels on changed files show again, after a GitHub page update made them disappear
- **Fix**: Decorations no longer vanish with "No CODEOWNERS file found" on a closed or merged PR whose base branch has since been deleted

## [0.8.2] - 2026-09-28
- **Fix**: Code owners section now shows the correct approval status in situations where it could previously show no owner approval count or wrongly report "All required approvals received"
- **UX**: Owner progress now reads "3 of 4 owner groups approved", matching the owner group count beside it

## [0.8.1] - 2026-09-08
- **Fix**: Merge box no longer claims "All required approvals received" on PRs with no approvals; when approval is not required to merge it now shows a gray icon and "not required to merge"
- **UX**: Merge box section arrow now points right when collapsed and down when expanded, matching GitHub's native expandable sections

## [0.8.0] - 2026-04-16
- **Fix**: Decorations now work after using the browser back/forward buttons to navigate to a PR
- **Fix**: Code owners section now positions above Checks when there is no Reviews section (e.g. PRs targeting unprotected branches)
- **Feature**: Show gray icon when an owner review is not required for various reasons, and show more informative info about required reviews in the merge box header
- **UX**: Merge box icon now has a white fill for the ocotocat for better appearance in dark theme
- **Fix**: Add missing border between merged PR success message and Code owners section
- **Fix**: Comment decoration now shows owner (shield) icon when a code owner comments on an unowned file; shows shield for everyone when no PR files have designated owners

## [0.7.2] - 2026-02-26
- **Fix**: Fixed CODEOWNERS not being found due to GitHub restructuring embedded data paths. Now uses recursive property search instead of hardcoded paths for resilience against future changes.

## [0.7.1] - 2026-01-30
- **UX**: De-selecting owner labels now restores expansion based on the "Viewed" checkbox state
- **Fix**: Merge box decoration breaking due to GitHub CSS class format change, causing repeated owner groups and missing styling
- **Fix**: Merge box file links now correctly go to the specific file by forcing full page navigation
- **Fix**: Eliminated scroll jumping when owner label decorations are added to the files page
- **Fix**: Eliminated scroll jumping when clicking owner labels by blocking GitHub's scroll events during expand/collapse operations
- **Fix**: Remove incorrect rounded radius on drawer top after clicking owner labels to expand/collapse files
- **Fix**: Prevented "Extension context invalidated" errors that could occur when the extension is reloaded while a GitHub page is open.

## [0.7.0] - 2026-01-18
- **Feature**: Clicking an owner label now expands that owner's corresponding files.
- **Feature**: Added a "What's New" banner that appears in the merge box when the extension is updated, linking to the changelog.
- **UX**: Added shadow affordances to the merge box file list to indicate when the content is scrollable.
- **Internal**: Refactored to use global event delegation, improving performance and reliability with dynamic content updates.

## [0.6.3] - 2025-12-11
- **Feature**: Added a total file count to the main header of the "Code owners" merge box section.
- **Fix**: Significantly improved reliability when loading the list of changed files by implementing multiple fallback strategies for different GitHub UI states.

## [0.6.2] - 2025-12-10
- **Fix**: The "Any reviewer" group (files with no specific owner) now correctly counts as a required approval block for the overall status calculation.
- **Fix**: Improved detection of the merge box container and diff summaries to prevent cases where decorations would fail to load on certain PR views.
- **Fix**: Firefox manifest permissions update.

## [0.6.1] - 2025-12-03
- **Security/Fix**: Switched to parsing and cloning SVGs safely instead of using `innerHTML`, resolving Firefox store security warnings.
- **Fix**: Corrected the bottom corner radius and background color of the merge box to better match GitHub's native design.

## [0.6.0] - 2025-12-03
- **Feature (Comment Decoration)**: Visual role indicators (SVG icons) are now added next to comment headers.
  - 📄 **Document**: PR Author
  - 🛡️ **Shield**: Code Owner
  - 💡 **Lightbulb**: Other contributor
- **Feature (Compare Page)**: The extension now works on the "Compare" view, not just Pull Request pages.
- **Feature (Live Updates)**: The extension now reacts in real-time to page updates (like merging a PR or pushing new commits) without requiring a reload.
- **Feature (Merge Box)**: File groups in the merge box code owners section are now expandable/collapsible.
- **UX**: Improved sorting logic in the merge box to prioritize groups where the current user's review is requested, followed by other pending reviews.
- **Internal**: Completely re-implemented data scraping to use GitHub's embedded JSON data for robust access to PR metadata.
- **Internal**: Major refactoring of CSS to be modular and feature-specific.

## [0.5.1] - 2025-10-06
- **Feature**: Added a file count badge (e.g., "3 files") to each owner group in the merge box.
- **Feature**: The "Code owners" section now remembers its expanded/collapsed state between page loads.
- **UX**: The header icon now changes color (green/gray) to reflect the overall approval status.
- **Fix**: Replaced fragile DOM element cloning with direct SVG creation to prevent breakages when GitHub changes their markup.

## [0.5.0] - 2025-10-03
- **Feature (Merge Box)**: Added a major new "Code owners" section to the PR conversation overview. This groups all changed files by their owner and shows approval status for each group.
- **Internal**: Major refactor to split the monolithic `content.js` into modular files (`merge-box.js`, `files-page.js`, `github.js`, etc.).

## [0.4.1] - 2025-09-11
- **UX**: Renamed the "anybody" label to "any reviewer" for clarity on files that don't have a specific code owner.
- **Fix**: Smarter detection of sticky file headers to prevent duplicate or missing file decorations.
- **Fix**: Cleared the "highlighted owner" state when switching between files or when the file list updates.

## [0.4.0] - 2025-07-05
- **Interaction Change**: Clicking a code owner label now just highlights other labels for the same owner instead of expanding the file list, as the previous expansion implementation was incompatible with GitHub's React-based UI refresh.
- **UX**: Replaced native title tooltips with a custom "Drawer" UI that slides out from the label to show detailed approval info.
- **Build**: Excluded shell scripts and unnecessary files from the production build.

## [0.3.0] - 2025-03-28
- **Feature**: Files with no defined owner now show an "anybody" label, which lists all current reviewers on the PR.
- **Feature**: Code owner labels and approval status are now displayed when viewing individual commits, extending functionality beyond the 'Files changed' tab.
- **Fix**: Team approvals are now correctly recognized (checking if *any* member of the requested team has approved).
- **Fix**: Fixed an issue where CODEOWNERS data couldn't be read for closed or merged PRs.

## [0.2.0] - 2025-03-02
- **Major Architecture Change**: Completely rewrote the extension to use DOM scraping instead of the GitHub API.
  - **Privacy**: No longer requires a Personal Access Token (PAT).
  - **Ease of use**: Works immediately upon installation without configuration.
- **Platform**: Added full support for Firefox.
- **Feature**: Now scrapes Team membership and CODEOWNERS data directly from the repository pages.

## [0.1.0] - 2025-01-31
- **Release**: Initial release.
- **Feature**: Decoration of file headers with code owner labels.
- **Feature**: Basic approval status indication.
- **Platform**: Chrome support.
