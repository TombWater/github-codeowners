import {
  CODEOWNERS_PATHS,
  codeownersLines,
  parseCodeowners,
} from '../core/codeowners';
import {resolveOwnerTeams} from '../core/teams';
import {cacheResult} from './utils';
import {
  getCanWriteFromMergeBoxData,
  getCodeOwnersSatisfiedFromMergeBoxData,
  getReviewStatusFromMergeBoxData,
  getReviewersFromMergeBoxData,
  withoutRefOwner,
} from './page-data';

const urlTimelineCacheKey = () => {
  // Include timeline count to detect updates on conversation page
  const timelineCount = document.querySelectorAll('.TimelineItem').length;
  return `${window.location.href}::timeline=${timelineCount}`;
};
const urlPeriodicCacheKey = () => {
  // Cache with 30-second granularity - auto-invalidates to catch server-side updates
  const timeWindow = Math.floor(Date.now() / 30000);
  return `${window.location.href}::time=${timeWindow}`;
};
const prCacheKey = () => {
  const pr = getPrInfo();
  return pr.num ? `${pr.owner}/${pr.repo}/${pr.num}` : '';
};
const repoCacheKey = () => {
  const pr = getPrInfo();
  return pr.repo ? `${pr.owner}/${pr.repo}` : '';
};
const prBaseCacheKey = () => {
  const pr = getPrInfo();
  return pr.base ? `${pr.owner}/${pr.repo}/${pr.base}` : '';
};
const prCommitsCacheKey = () => {
  const {owner, repo, num} = getPrInfo();
  if (!num) return '';
  const commitsTab = document.querySelector(`a[href$="/pull/${num}/commits"]`);
  const count =
    commitsTab
      ?.querySelector('.Counter, [data-component="CounterLabel"]')
      ?.textContent?.trim() || '';
  return `${owner}/${repo}/${num}::commits=${count}`;
};
// The embedded page data's script element, compared by identity: a new page
// replaces it, and with it the data parsed from it
const embeddedDataCacheKey = () => document.querySelector(EMBEDDED_DATA);
// Cache per URL + 30s windows + reviewer states: catches a review the sidebar
// shows at once, and within 30s what it doesn't (a new push, a changed rule)
const reviewersCacheKey = () => {
  const rows = parseReviewerRows(document).map(
    (row) => `${row.name}:${row.approved}`
  );
  // urlPeriodicCacheKey() brings the URL and the 30s window
  return `${urlPeriodicCacheKey()}::reviewers=${rows.join(',')}`;
};

// The page's document, or null with the HTTP status when it didn't load
// (status null: a network error, never mistaken for a 404)
const loadPageWithStatus = async (url) => {
  let response;
  try {
    response = await fetch(url, {credentials: 'include'});
  } catch (e) {
    return {doc: null, status: null};
  }
  if (!response.ok) {
    return {doc: null, status: response.status};
  }
  const text = await response.text();
  const doc = new DOMParser().parseFromString(text, 'text/html');
  return {doc, status: response.status};
};

const loadPage = async (url) => (await loadPageWithStatus(url)).doc;

export const getIsMerged = () => {
  const mergedSelectors = [
    '#partial-discussion-header .State--merged',
    '[data-status="pullMerged"]',
  ];
  let isMerged = Boolean(document.querySelector(mergedSelectors.join(', ')));

  // Apply simulated merge state if in debug mode
  if (__DEBUG__) {
    try {
      const debugPanel = window.__ghcoDebugPanel;
      if (debugPanel?.getSimulatedMergeState) {
        const simulatedState = debugPanel.getSimulatedMergeState();
        if (simulatedState !== null) {
          isMerged = simulatedState;
        }
      }
    } catch (err) {
      // Ignore errors from debug panel
    }
  }

  return isMerged;
};

// A closed, unmerged PR has no Reviews section and no blocking line, which is
// indistinguishable from "nothing is blocking" unless we ask outright.
export const getIsClosed = () =>
  Boolean(
    document.querySelector(
      '#partial-discussion-header .State--closed, [data-status="pullClosed"]'
    )
  ) && !getIsMerged();

// Sidebar reviewers form — the fallback wherever the merge box Reviews
// section is missing, since this one is server-rendered on every PR page.
// Row state is encoded in element ids, so nothing here parses display text:
//   #review-status-<login>   + .octicon-check       → approved
//   #review-status-<login>   + .octicon-file-diff   → changes requested
//   #awaiting-review-<name>                         → pending
//   #codeowner-<org>/<team>  + .octicon-shield-lock → reviewer is a code owner
//   .reviewers-status-icon.v-hidden                 → PR author's row, skip
const REVIEWERS_FORM = 'form[aria-label="Select reviewers"]';

// "At least N approving review is required to merge this pull request." /
// "Requested changes must be addressed to merge this pull request."
const BLOCKING_LINE_PATTERN = /required to merge|must be addressed/i;

// GitHub swaps pieces of this form for "There was an error while loading.
// Please reload this page." when a fetch behind them fails. Reviewer rows have
// survived it in every case seen so far, but the blocking line lives in the
// same form — and its absence is how we conclude nothing holds the merge, so a
// healthy satisfied PR and a failed load are otherwise identical.
const SIDEBAR_ERROR_PATTERN = /error while loading/i;

// The Overview page's sidebar replaces that form with a React list. Each row's
// identity link names the reviewer (/<login> or /orgs/<org>/teams/<name>), and
// its own indicators carry the state: .octicon-check → approved,
// .octicon-shield → code owner. A member who reviewed on behalf of a team is a
// row of its own, nested under the team's. The approvals popover repeats these
// rows outside the section, so stay inside it.
const OVERVIEW_REVIEWERS = 'section[aria-label="Reviewers"]';

const parseOverviewReviewerRows = (doc) =>
  Array.from(
    doc?.querySelectorAll(`${OVERVIEW_REVIEWERS} a[data-hovercard-type]`) ?? []
  ).flatMap((link) => {
    const row = link.closest(moduleClassSelector('reviewerRow'));
    if (!row) return [];
    const isTeam = link.dataset.hovercardType === 'team';
    return [
      {
        // Teams by display name, like the classic form's rows
        name: isTeam
          ? link.textContent.trim()
          : normalizeAuthorHref(link.getAttribute('href')),
        approved: Boolean(row.querySelector('.octicon-check')),
        isCodeOwner: Boolean(row.querySelector('.octicon-shield')),
      },
    ];
  });

// The Overview page, GitHub's opt-in replacement for the conversation page
// (November 2026). It has neither the classic sidebar form nor the merge box
// sections, at the same /pull/<num> URL. Any one of its sidebar items or
// summary cells will do, so one renamed attribute doesn't hide it.
const MINI_STATUS_CELL = '[data-testid="mini-status"]';
export const isOverviewPage = (doc = document) =>
  Boolean(
    doc.querySelector(
      `[data-overview-sidebar-item], section[aria-label="Merge status"], ${MINI_STATUS_CELL}`
    )
  );

// One traversal of the reviewer rows. Everything else derives from this.
const parseReviewerRows = (doc) => {
  if (doc && isOverviewPage(doc)) return parseOverviewReviewerRows(doc);

  const nodes = doc?.querySelectorAll(
    `${REVIEWERS_FORM} [data-assignee-name], ${REVIEWERS_FORM} .js-reviewer-team`
  );

  return Array.from(nodes || []).flatMap((node) => {
    const row = node.parentElement;
    const statusIcon = row?.querySelector('.reviewers-status-icon');
    // A hidden status icon marks the PR author's own row — not a reviewer
    if (!statusIcon || statusIcon.classList.contains('v-hidden')) return [];

    return [
      {
        name: node.dataset.assigneeName || node.textContent.trim(),
        approved: Boolean(statusIcon.querySelector('.octicon-check')),
        isCodeOwner: Boolean(row.querySelector('button[id^="codeowner-"]')),
      },
    ];
  });
};

// Absent on drafts and closed PRs — a property of the PR's state, not of its
// stack position, since a stacked child renders one like any other. Both
// helpers below therefore return null for "no answer", and callers fall back
// to the sidebar. Authoritative on the blocking verdict; not on the code
// owner requirement (see below).
const reviewsSection = (doc) =>
  doc?.querySelector('section[aria-label="Reviews"]') ?? null;

// True or null, never false. The paragraph reports one verdict at a time and
// a requested change replaces "Code owner review required", so silence here is
// not a denial.
const reviewsSectionRequiresCodeOwner = (doc) => {
  const reviewsP = reviewsSection(doc)?.querySelector('p');
  return reviewsP?.textContent.toLowerCase().includes('code owner') || null;
};

// Green means nothing is blocking merge, covering both "all approvals
// received" and "no approval required" — callers must disambiguate.
const reviewsSectionBlocking = (doc) => {
  const section = reviewsSection(doc);
  return section ? !section.querySelector('.bgColor-success-emphasis') : null;
};

export const getReviewStatusFromDoc = (doc) => {
  const rows = parseReviewerRows(doc);
  const paragraphs = Array.from(
    doc?.querySelectorAll(`${REVIEWERS_FORM} p`) ?? []
    // Collapse whitespace so matching survives GitHub rewrapping the text
  ).map((p) => p.textContent.replace(/\s+/g, ' ').trim());
  const failedToLoad = paragraphs.some((text) =>
    SIDEBAR_ERROR_PATTERN.test(text)
  );

  // Rendered only while reviews hold the merge, so absence means they aren't —
  // satisfied, or nothing requires them. Matched on text rather than its
  // `mt-2` class: that class is pure Primer spacing, so a restyle would
  // silently turn this into a false "nothing blocking". The pattern is also
  // what tells this paragraph from the form's error placeholders.
  const blockingLine =
    paragraphs.find((text) => BLOCKING_LINE_PATTERN.test(text)) || null;

  const requiredMatch = blockingLine?.match(/at least (\d+)/i);

  return {
    // Two independent yeses, neither trusted to say no: Reviews goes silent
    // when it has a more urgent verdict, and the shields vanish once owner
    // teams leave the requested-reviewer list.
    ownerApprovalRequired:
      reviewsSectionRequiresCodeOwner(doc) ||
      rows.some((row) => row.isCodeOwner),
    // Falling back to the sidebar, a missing blocking line means nothing is
    // holding the merge — but only if the form actually loaded. While a
    // placeholder is showing, stay blocking rather than emit a false
    // all-clear off a line that may simply not have rendered.
    reviewsBlocking:
      reviewsSectionBlocking(doc) ?? (Boolean(blockingLine) || failedToLoad),
    requiredCount: requiredMatch ? Number(requiredMatch[1]) : null,
  };
};

// The JSON GitHub's own merge box loads. The Overview page renders no merge box
// text to read, but this states the branch's review rule outright, from
// rulesets and classic branch protection alike: whether code owners must
// approve, how many approvals, and whether the rule currently fails.
const fetchMergeBoxData = cacheResult(reviewersCacheKey, async () => {
  const url = prConversationUrl();
  if (!url) return null;
  try {
    const response = await fetch(`${url}/page_data/merge_box`, {
      credentials: 'include',
      // Without this header the endpoint answers 406
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    return response.ok ? await response.json() : null;
  } catch (e) {
    return null;
  }
});

// See getCanWriteFromMergeBoxData()
export const getCanWrite = async () =>
  getCanWriteFromMergeBoxData(await fetchMergeBoxData());

// See getCodeOwnersSatisfiedFromMergeBoxData()
export const getCodeOwnersSatisfied = async () =>
  getCodeOwnersSatisfiedFromMergeBoxData(await fetchMergeBoxData());

// Fake data for screenshots: code owner review required and still blocking,
// whatever the PR's own (unprotected) base says
export const getReviewStatus = async () => ({
  ownerApprovalRequired: true,
  reviewsBlocking: true,
  requiredCount: 1,
});

export const getRealReviewStatus = async () =>
  isOverviewPage()
    ? getReviewStatusFromMergeBoxData(
        await fetchMergeBoxData(),
        parseReviewerRows(document)
      )
    : getReviewStatusFromDoc(document);

export const getPrAuthor = cacheResult(prCacheKey, async () => {
  // Try extracting from current page first
  let author = extractAuthorFromDoc(document);
  if (author) return author;

  // Fallback: If no author found (old files page), fetch from conversation page
  const doc = await loadConversationPage();
  return doc ? extractAuthorFromDoc(doc) : null;
});

const extractAuthorFromDoc = (doc) => {
  // OG meta tag works on conversation pages and new Files UI
  const ogAuthor = doc.querySelector('meta[property="og:author:username"]');
  if (ogAuthor) {
    const author = ogAuthor.getAttribute('content');
    if (author) return author;
  }

  // Fallback for merged PR conversation pages that don't have og:author meta tag
  const timelineAvatar = doc.querySelector('.TimelineItem-avatar[href^="/"]');
  return normalizeAuthorHref(timelineAvatar?.getAttribute('href'));
};

export const normalizeAuthorHref = (href) => {
  const normalized = href
    ?.replace(/^\//, '')
    ?.replace(/^apps\/(.+)/, '$1[bot]'); // "/apps/dependabot" → "dependabot[bot]"
  return normalized ? decodeURIComponent(normalized) : null;
};

// Synchronous helper to extract basic PR info from URL and DOM (no author)
export const getPrInfo = () => {
  const url = window.location.href;

  // Check for compare view URL pattern: /owner/repo/compare/range
  const compareMatch = url.match(
    /github\.com\/([^/]+)\/([^/]+)\/compare\/([^?#]+)/
  );

  if (compareMatch) {
    const [, owner, repo, range] = compareMatch;
    // Extract base branch from range (e.g., "master...feature/branch" -> "master")
    const base = withoutRefOwner(decodeURIComponent(range.split('...')[0]));
    return {page: 'compare', owner, repo, num: null, base};
  }

  // Standard PR URL pattern
  const match = url.match(
    /github\.com\/([^/]+)\/([^/]+)(\/pull\/(\d+)(\/([^/]+))?)?/
  );

  let owner, repo, num, page;
  [, owner, repo, , num, , page] = match || {};

  const baseSelectors = [
    '#partial-discussion-header .base-ref',
    '#partial-discussion-header .commit-ref',
    'div[class*="PageHeader-Description"] a[class*="BranchName-BranchName"]',
  ];
  const base =
    withoutRefOwner(
      document.querySelector(baseSelectors.join(', '))?.textContent
    ) || getEmbeddedBaseBranch();

  return {page, owner, repo, num, base};
};

// The base branch from GitHub's embedded page data, for when the header's
// branch link is missing or restyled. Parsing that JSON is costly and
// getPrInfo() runs on every page update, so it's kept until the data's
// script element changes, which a new page replaces.
const getEmbeddedBaseBranch = cacheResult(embeddedDataCacheKey, () => {
  const base = getEmbeddedData(document, (payload) =>
    findNestedProperty(payload, 'baseBranch')
  );
  return typeof base === 'string' ? withoutRefOwner(base) : null;
});

// Get the base URL for the files/changes tab
export const getFilesUrl = () => {
  const {owner, repo, num} = getPrInfo();

  const filesUrl = document
    .querySelector(
      `a[href$="/pull/${num}/files"], a[href$="/pull/${num}/changes"]`
    )
    ?.href?.split('#')[0];

  // Fallback to /files URL if not found
  return filesUrl || `https://github.com/${owner}/${repo}/pull/${num}/files`;
};

// Recursively search a JSON object tree for a property by name.
// Only recurses into plain objects (not arrays), since we're looking for object keys.
const findNestedProperty = (obj, key) => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  if (key in obj) return obj[key];
  for (const val of Object.values(obj)) {
    const found = findNestedProperty(val, key);
    if (found !== undefined) return found;
  }
  return undefined;
};

const EMBEDDED_DATA = ['react-app.embeddedData', 'react-partial.embeddedData']
  .map((t) => `[data-target="${t}"]`)
  .join(', ');

const getEmbeddedData = (doc, extractor) => {
  const scripts = Array.from(doc.querySelectorAll(EMBEDDED_DATA));

  for (const script of scripts) {
    try {
      const data = JSON.parse(script.textContent);
      // Normalize: react-app uses 'payload', react-partial uses 'props'
      const payload = data?.payload || data?.props;
      const result = payload && extractor(payload);
      if (result) return result;
    } catch (e) {
      // Skip invalid JSON
    }
  }
  return null;
};

const parseEmbeddedDiffFiles = (doc) => {
  const diffSummaries = getEmbeddedData(doc, (payload) =>
    findNestedProperty(payload, 'diffSummaries')
  );

  if (diffSummaries && Array.isArray(diffSummaries)) {
    const diffEntries = diffSummaries
      .map((summary) => {
        if (summary.pathDigest && summary.path) {
          return [summary.pathDigest, summary.path];
        }
        return null;
      })
      .filter((entry) => entry !== null);

    if (diffEntries.length > 0) {
      return new Map(diffEntries);
    }
  }
  return null;
};

const parseDiffFilesFromDoc = (doc) => {
  // Strategy 1: Try extracting from embedded React data (most reliable for New UI)
  // This contains the full file list with digests and paths, handling renames/ellipses correctly
  const embeddedFiles = parseEmbeddedDiffFiles(doc);
  if (embeddedFiles) {
    return embeddedFiles;
  }

  // Strategy 2: Fallback to old Files UI (div.file-header with data-path and data-anchor)
  // We check this BEFORE the generic [id^="diff-"] selector because the /diffs endpoint
  // returns Old UI HTML which contains both. The strict class selector is more reliable
  // and avoids picking up non-file elements that might happen to have a diff- ID.
  const oldUINodes = Array.from(doc.querySelectorAll('div.file-header'));
  if (oldUINodes.length > 0) {
    const diffEntries = oldUINodes
      .map((node) => [
        node.dataset.anchor?.replace('diff-', ''),
        node.dataset.path,
      ])
      .filter(([digest, path]) => path);

    return new Map(diffEntries);
  }

  // Strategy 3: Parse file headers from DOM (New UI fallback)
  // Try new Files UI: extract from loaded diff regions (not sidebar tree)
  const newUIRegions = Array.from(doc.querySelectorAll('[id^="diff-"]'));
  if (newUIRegions.length > 0) {
    const diffEntries = newUIRegions
      .map((region) => {
        // Find the file path link in the header - it should match the region's ID
        const regionId = region.id; // e.g., "diff-abc123"

        // 1. Try data-path (Old UI and some New UI)
        // Check the region itself or any child with data-path
        const pathFromData =
          region.dataset.path ||
          region.querySelector('[data-path]')?.dataset.path;
        if (pathFromData) {
          const digest = regionId.replace('diff-', '');
          return [digest, pathFromData];
        }

        const link = region.querySelector(`a[href="#${regionId}"]`);

        // 2. Try to get path from title attribute first (sometimes present on ellipsized paths)
        let path = link?.getAttribute('title');

        // 3. Fallback to text content if title is missing
        if (!path && link) {
          let text = link.textContent;
          // Handle renames: "old.js → new.js"
          if (text.includes('→')) {
            text = text.split('→').pop();
          }
          path = text.trim().replace(/^\u200E|\u200E$/g, '');
        }

        if (path) {
          const digest = regionId.replace('diff-', '');
          return [digest, path];
        }
        return null;
      })
      .filter((entry) => entry !== null);

    // Deduplicate by digest (same file can appear multiple times)
    if (diffEntries.length > 0) {
      return new Map(diffEntries);
    }
  }

  return new Map();
};

const fetchAllDiffFiles = cacheResult(
  prCommitsCacheKey,
  async (owner, repo, num) => {
    // The new files view, whatever the user's preference: it embeds the whole
    // file list. The classic view, served to users who chose it, loads its
    // diffs later from an include-fragment, so its HTML lists no files.
    const pullUrl = `https://github.com/${owner}/${repo}/pull/${num}`;
    let filesDoc = await loadPage(`${pullUrl}/changes?new_files_changed=true`);

    // Fallback: If loading the new view fails, try the /files URL
    if (!filesDoc) {
      filesDoc = await loadPage(`${pullUrl}/files`);
    }

    if (!filesDoc) {
      console.log('[GHCO] Failed to load files page');
      return new Map();
    }

    // The usual case: the new view embeds the whole file list, so no second
    // fetch is needed
    const embeddedFiles = parseEmbeddedDiffFiles(filesDoc);
    if (embeddedFiles) {
      return embeddedFiles;
    }

    // Fallback, for when GitHub served something other than the new view we
    // asked for: no embedded file list, so fetch it from the /diffs endpoint
    const commits = getEmbeddedData(filesDoc, (payload) => {
      const baseCommit = findNestedProperty(payload, 'baseOid');
      const headCommit = findNestedProperty(payload, 'headOid');
      if (baseCommit && headCommit) {
        return {baseRevision: baseCommit, headRevision: headCommit};
      }
      return null;
    });

    // The classic view's own fragment, when the page names no commits
    const diffsFragment = filesDoc.querySelector(
      'include-fragment[src*="/diffs?"]'
    );

    if (!commits && !diffsFragment) {
      return parseDiffFilesFromDoc(filesDoc);
    }

    // The /diffs URL, from start_entry=0: built from the commits the page
    // names, else (the classic view, which names none) the classic view's own
    // fragment
    const diffsUrl = commits
      ? `https://github.com/${owner}/${repo}/diffs?` +
        `base_sha=${commits.baseRevision}` +
        `&sha1=${commits.baseRevision}` +
        `&sha2=${commits.headRevision}` +
        `&pull_number=${num}` +
        `&start_entry=0` +
        `&w=false`
      : new URL(diffsFragment.getAttribute('src'), 'https://github.com').href;

    const diffsDoc = await loadPage(diffsUrl);
    if (!diffsDoc) {
      return new Map();
    }

    return parseDiffFilesFromDoc(diffsDoc);
  }
);

export const getDiffFilesMap = cacheResult(urlTimelineCacheKey, async () => {
  // Fake data for diverse team ownership showcase
  return new Map([
    ['diff-abc123', 'browser/ownership.js'],
    ['diff-def456', 'browser/github.js'],
    ['diff-ghi789', 'config/webpack.config.js'],
    ['diff-jkl012', 'public/manifest.json'],
    ['diff-mno345', 'README.md'],
  ]);

  // Try to get files from current page first
  let diffFilesMap = parseDiffFilesFromDoc(document);

  // Check if we have a partial set of files (lazy loading in Old UI)
  const fileCountElement = document.querySelector('#files_tab_counter');
  if (fileCountElement && diffFilesMap.size > 0) {
    const totalFiles = parseInt(
      fileCountElement.textContent.trim().replace(/,/g, ''),
      10
    );
    if (!isNaN(totalFiles) && diffFilesMap.size < totalFiles) {
      // Partial files detected, clear map to trigger full fetch
      diffFilesMap.clear();
    }
  }

  // If not on files page or no files found, fetch all files
  if (diffFilesMap.size === 0) {
    const {owner, repo, num} = getPrInfo();
    if (num) {
      diffFilesMap = await fetchAllDiffFiles(owner, repo, num);
    }
  }

  return diffFilesMap;
});

const prConversationUrl = () => {
  const {owner, repo, num} = getPrInfo();
  return num ? `https://github.com/${owner}/${repo}/pull/${num}` : null;
};

// The classic page even for users who opted into the Overview, whose sidebar
// fills in from a later fetch and so is empty in the fetched HTML. The
// parameter applies to this request only and leaves the preference alone.
const loadConversationPage = cacheResult(urlPeriodicCacheKey, () => {
  const url = prConversationUrl();
  return url ? loadPage(`${url}?overview=false`) : null;
});

export const getReviewers = async () => {
  // Fake data for screenshots: only Athena (ops) approved, plus the debug
  // panel's simulated approvals
  return withSimulatedApprovals(new Map([['Athena', true]]));
  const url = prConversationUrl();
  if (!url) {
    return new Map(); // No reviewers on compare pages
  }
  const doc =
    window.location.pathname === new URL(url).pathname
      ? document
      : await loadConversationPage();
  // No rows and no classic form: the rows aren't there to read, rather than
  // nobody having been asked to review
  const rows = parseReviewerRows(doc);
  if (rows.length === 0 && !doc?.querySelector(REVIEWERS_FORM)) {
    return withSimulatedApprovals(
      getReviewersFromMergeBoxData(await fetchMergeBoxData())
    );
  }
  return getReviewersFromDoc(doc);
};

// Name → approved, derived from the canonical parse above
export const getReviewersFromDoc = (doc) =>
  withSimulatedApprovals(new Map([['Athena', true]]));

export const getRealReviewersFromDoc = (doc) =>
  withSimulatedApprovals(
    new Map(parseReviewerRows(doc).map((row) => [row.name, row.approved]))
  );

const withSimulatedApprovals = (reviewersMap) => {
  let reviewers = reviewersMap;

  // Apply simulated approvals if in debug mode
  if (__DEBUG__) {
    const {getSimulatedApprovals} = window.__ghcoDebugPanel;
    const simulatedApprovals = getSimulatedApprovals();

    if (simulatedApprovals.size > 0) {
      console.log(
        '[GHCO] Applying simulated approvals:',
        Array.from(simulatedApprovals.entries())
      );

      // Create a new reviewers map with simulated approvals applied
      const modifiedReviewers = new Map(reviewers);

      for (const [owner, approved] of simulatedApprovals.entries()) {
        modifiedReviewers.set(owner, approved);
      }

      reviewers = modifiedReviewers;
    }
  }

  return reviewers;
};

// Blob pages are now server-rendered by TanStack Router, which streams its
// query state into inline scripts as a seroval JS literal rather than the JSON
// `embeddedData` script, e.g. `rawLines:$R[344]=["line", ...]`. The array of
// strings is JSON apart from seroval's `\xHH` escapes (`<` arrives as `\x3C`),
// so match the brackets outside strings and rewrite those before parsing.
const RAW_LINES_PATTERN = /rawLines:(?:\$R\[\d+\]=)?\[/;

const getStreamedRawLines = (doc) => {
  for (const script of doc.querySelectorAll('script')) {
    const text = script.textContent;
    const match = RAW_LINES_PATTERN.exec(text);
    if (!match) {
      continue;
    }

    const start = match.index + match[0].length - 1;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (c === '\\') escaped = true;
        else if (c === '"') inString = false;
      } else if (c === '"') {
        inString = true;
      } else if (c === '[') {
        depth++;
      } else if (c === ']' && --depth === 0) {
        const literal = text
          .slice(start, i + 1)
          .replace(/\\(\\|x([0-9a-fA-F]{2}))/g, (all, _, hex) =>
            hex ? `\\u00${hex}` : all
          );
        try {
          return JSON.parse(literal);
        } catch (e) {
          return null;
        }
      }
    }
  }
  return null;
};

// Owner rules from the first CODEOWNERS file that exists at this ref, or null
// if none of the three locations resolves. The distinction matters: a file
// that is present but empty is [] and stands, a missing one is worth looking
// for elsewhere.
const loadCodeownersFromRef = async (owner, repo, ref, refGone) => {
  for (const path of CODEOWNERS_PATHS) {
    const url = `https://github.com/${owner}/${repo}/blob/${ref}/${path}`;
    const doc = await loadPage(url);
    if (!doc) {
      // A missing ref 404s at every path for the same reason, so once we know
      // it is gone there is nothing to gain from trying the rest. Awaited only
      // after a miss: when the file is where we look first, nobody pays for it.
      if (refGone && (await refGone)) {
        return null;
      }
      continue;
    }

    const lines =
      getEmbeddedData(doc, (payload) =>
        findNestedProperty(payload, 'rawLines')
      ) ??
      getStreamedRawLines(doc) ??
      [];
    console.log('[GHCO] CODEOWNERS', url, codeownersLines(lines));
    return parseCodeowners(lines);
  }
  return null;
};

// The repo's default branch, from the page's embedded data. Absent on compare
// views, whose base is always a branch that still exists.
const getDefaultBranch = () =>
  getEmbeddedData(document, (payload) =>
    findNestedProperty(payload, 'defaultBranch')
  );

// HEAD, because only the status matters. A network failure answers nothing,
// so it counts as present: that keeps us on the base branch rather than
// falling back on a guess.
const refExists = async (owner, repo, ref) => {
  try {
    const response = await fetch(
      `https://github.com/${owner}/${repo}/tree/${ref}`,
      {credentials: 'include', method: 'HEAD'}
    );
    return response.ok;
  } catch (e) {
    return true;
  }
};

export const getFolderOwners = cacheResult(prBaseCacheKey, async () => {
  // Fake CODEOWNERS for org teams, through the real parser
  return parseCodeowners([
    '* @org/admins',
    'browser/** @org/admins @org/engineers',
    'config/** @org/admins @org/engineers @org/ops',
  ]);

  const {owner, repo, base} = getPrInfo();
  if (!base) {
    return [];
  }

  // On a closed or merged PR the base branch is often gone by the time we
  // look: a feature branch it targeted was deleted afterwards. (An open PR
  // keeps a base that exists: GitHub retargets it when its base is deleted,
  // e.g. a stacked child when its parent merges.) Every
  // `blob/<base>/CODEOWNERS` then 404s, which is indistinguishable
  // from a repo that has no CODEOWNERS file at all — so the PR reported "No
  // CODEOWNERS file found" and lost every decoration. The default branch is
  // the closest thing still standing, but we only reach for it once the base
  // ref is confirmed gone, so a branch that deliberately deleted its
  // CODEOWNERS still reads as having none.
  const defaultBranch = getDefaultBranch();
  const fallbackRef =
    defaultBranch && defaultBranch !== base ? defaultBranch : null;

  // Started alongside the base lookup instead of after it, and only for the
  // PRs that could use the answer: a PR off the default branch never
  // makes this request at all, and one that does overlaps it with the 404 it
  // is there to explain.
  const refGone = fallbackRef
    ? refExists(owner, repo, base).then((exists) => !exists)
    : null;

  const fromBase = await loadCodeownersFromRef(owner, repo, base, refGone);
  if (fromBase) {
    return fromBase;
  }
  if (!refGone || !(await refGone)) {
    return [];
  }

  return (await loadCodeownersFromRef(owner, repo, fallbackRef)) ?? [];
});

// The orgs whose team pages didn't load, in this tab (see getTeamMembers)
const TEAMS_UNAVAILABLE_KEY = 'ghco-teamsUnavailable';

// {members}, or {members: null, status} when the team's page didn't load
const loadTeamMembers = async (org, teamSlug) => {
  const teamMembers = [];
  for (let page = 1, hasNext = true; hasNext; page++) {
    const url = `https://github.com/orgs/${org}/teams/${teamSlug}?page=${page}`;
    const {doc, status} = await loadPageWithStatus(url);
    // A first page that didn't load isn't an empty team: no access, the team
    // is gone, or GitHub failed. A later one did load the first, so it keeps
    // its members.
    if (!doc && page === 1) {
      return {members: null, status};
    }
    const memberNodes = doc?.querySelectorAll('.member-list-item');
    const members = Array.from(memberNodes || []).map(
      (member) => member.dataset.bulkActionsId
    );
    teamMembers.push(...members);

    const next = doc?.querySelector('.next_page');
    hasNext = next && !next.classList.contains('disabled');
  }
  return {members: teamMembers};
};

export const getTeamMembers = cacheResult(
  repoCacheKey,
  async (folderOwners) => {
    // Fake data for org teams
    return new Map([
      ['@org/admins', ['Admin', 'Zeus']],
      ['@org/engineers', ['TombWater', 'Apollo']],
      ['@org/ops', ['Hermes', 'Athena']],
    ]);

    const {owner: org} = getPrInfo();
    if (!org || !folderOwners || !Array.isArray(folderOwners)) {
      return new Map();
    }

    // Team pages are shown only to the org's members. When every one of an
    // org's teams is a 404, later page loads in this tab skip them, each of
    // which would be another 404; a new tab tries again. One 404 alone may
    // just be a team gone from the org, and any other failure (a network
    // error, a 5xx, rate limiting) may pass, so neither counts: skipping
    // would hide a member's own teams for the rest of the tab.
    const unavailable = JSON.parse(
      sessionStorage.getItem(TEAMS_UNAVAILABLE_KEY) ?? '[]'
    );
    let tried = 0;
    let notFound = 0;
    // loadTeamMembers unless the org is on the unavailable list, counting the
    // teams tried and the 404s. null: members unknown
    const fetchMembers = async (teamSlug) => {
      if (unavailable.includes(org)) return null;
      tried++;
      const {members, status} = await loadTeamMembers(org, teamSlug);
      if (status === 404) notFound++;
      return members;
    };
    const owners = await resolveOwnerTeams(org, folderOwners, fetchMembers);
    if (tried > 0 && notFound === tried) {
      sessionStorage.setItem(
        TEAMS_UNAVAILABLE_KEY,
        JSON.stringify([...unavailable, org])
      );
    }

    console.log('[GHCO] Teams', owners);
    return owners;
  }
);

// GitHub's CSS module classes come in two formats, and both are in use:
// `Component-module__name__hash` (or `--hash`), and since October 2026 just
// `name__hash`. Match a class by its `name` so either format works.
const moduleClassPattern = (name) =>
  new RegExp(`^(?:[A-Za-z0-9]+-module__)?${name}(?:__|--)`);

// The element's module class called `name`, in whichever format it has
export const findModuleClass = (element, name) => {
  const pattern = moduleClassPattern(name);
  return Array.from(element?.classList ?? []).find((c) => pattern.test(c));
};

// A module class called `name` from GitHub's stylesheets, for state classes
// (expanded, connected, …) that no element may have at the moment. Only for
// distinctive names: generic ones are shared by many components. Cached;
// what wasn't found is looked for again once the page's stylesheets change.
export const findStylesheetModuleClass = (() => {
  const cache = new Map();
  let sheetCount = -1;
  const selectorsOf = (rules) =>
    Array.from(rules ?? []).flatMap((rule) =>
      rule.selectorText ? [rule.selectorText] : selectorsOf(rule.cssRules)
    );

  return (name) => {
    if (document.styleSheets.length !== sheetCount) {
      sheetCount = document.styleSheets.length;
      for (const [key, value] of cache) {
        if (!value) cache.delete(key);
      }
    }
    if (!cache.has(name)) {
      const pattern = new RegExp(
        `\\.((?:[A-Za-z0-9]+-module__)?${name}(?:__|--)[\\w-]+)`
      );
      let found = null;
      for (const sheet of document.styleSheets) {
        let selectors;
        try {
          selectors = selectorsOf(sheet.cssRules);
        } catch (e) {
          continue; // Cross-origin stylesheets can't be read
        }
        found = selectors.map((s) => s.match(pattern)?.[1]).find(Boolean);
        if (found) break;
      }
      cache.set(name, found ?? null);
    }
    return cache.get(name) ?? undefined;
  };
})();

// A selector for elements with module class `name`, in either format.
// `prefix` is prepended to each alternative, e.g. 'div' or ':scope > div'.
export const moduleClassSelector = (name, prefix = '') =>
  [
    `${prefix}[class*="-module__${name}__"]`,
    `${prefix}[class*="-module__${name}--"]`,
    `${prefix}[class^="${name}__"]`,
    `${prefix}[class*=" ${name}__"]`,
  ].join(', ');

const OUR_SECTION = 'section[aria-label="Code owners"]';

// GitHub's own merge box section headings. Their class name keeps the
// component's name in both formats, unlike generic names such as `wrapper`,
// so it is the anchor for everything else in the merge box.
const mergeBoxHeadings = () =>
  Array.from(
    document.querySelectorAll(
      moduleClassSelector('MergeBoxSectionHeading', 'h3')
    )
  ).filter((heading) => !heading.closest(OUR_SECTION));

// The element holding the merge box sections (Reviews, Checks, …) and, on a
// merged PR, the "merged" message, which is a section header with no
// <section> around it. null while the merge box is still loading.
export const findMergeBoxContainer = () => {
  const heading = mergeBoxHeadings()[0];
  const header = heading?.closest(moduleClassSelector('wrapper', 'div'));
  const container = (header?.closest('section') || header)?.parentElement;
  return (
    container ||
    document.querySelector(moduleClassSelector('mergeBoxAdjustBorders', 'div'))
  );
};

// The bordered box at the top of the Overview: GitHub's recommended action
// (the merged or closed notice on such PRs) and, on an open PR, the summary
// grid below it. On a merged or closed PR our section is a part of it, below
// the notice.
export const findOverviewForYou = () =>
  isOverviewPage()
    ? document.querySelector('section[aria-label="Recommended action"]')
        ?.parentElement ??
      document.querySelector(
        moduleClassSelector('CondensedForYouContainer', 'div')
      )
    : null;

// The description, in GitHub's earlier layout, where a merged or closed PR
// had no box at the top and our section stood alone just above it. GitHub
// has since dropped the section's label.
export const findOverviewAnchor = () =>
  isOverviewPage()
    ? document.querySelector('section[aria-label="Description"]')
    : null;

// The column of sections the Overview's top box and description are in
const findOverviewColumn = () =>
  (findOverviewForYou() ?? findOverviewAnchor())?.parentElement ?? null;

// The Checks/Comments/Approvals summary of an open PR on the Overview page,
// which gets a Code owners cell of ours: by its label, or as the parent of
// its cells
export const findOverviewMergeStatus = () =>
  isOverviewPage()
    ? document.querySelector('section[aria-label="Merge status"]') ??
      document.querySelector(MINI_STATUS_CELL)?.parentElement ??
      null
    : null;

// The block around that grid that draws its rounded border, and that our
// overlay goes after: the grid's ancestor that is a child of the column of
// sections the description is in, however deep GitHub nests it
export const findOverviewMergeStatusBox = () => {
  const mergeStatus = findOverviewMergeStatus();
  const column = findOverviewColumn();
  let box = mergeStatus;
  while (column && box?.parentElement && box.parentElement !== column) {
    box = box.parentElement;
  }
  return column && box?.parentElement === column
    ? box
    : mergeStatus?.parentElement?.parentElement ?? null;
};

// The element our section goes into on the Overview page
export const findOverviewContainer = () =>
  findOverviewMergeStatusBox()?.parentElement ?? findOverviewColumn();

// Class names our "Code owners" section copies so it looks like GitHub's
// sections. Read from GitHub's live sections first, because the new format's
// names (`wrapper__…`, `button__…`) are shared by many components and can't
// be told apart in the stylesheets. The old format's names can, so the
// stylesheets are the fallback. A name is kept once found; the rest are
// looked for again on the next call, e.g. when an expandable section shows.
export const getGithubClassNames = (() => {
  const cache = {};

  const legacyPatterns = {
    wrapper: /\.(MergeBoxSectionHeader-module__wrapper(__|--)[a-zA-Z0-9_-]+)/,
    wrapperCanExpand:
      /\.(MergeBoxSectionHeader-module__wrapperCanExpand(__|--)[a-zA-Z0-9_-]+)/,
    expanded: /\.(MergeBoxExpandable-module__isExpanded(__|--)[a-zA-Z0-9_-]+)/,
    expandableWrapper:
      /\.(MergeBoxExpandable-module__expandableWrapper(__|--)[a-zA-Z0-9_-]+)/,
    expandableContent:
      /\.(MergeBoxExpandable-module__expandableContent(__|--)[a-zA-Z0-9_-]+)/,
    headingButton:
      /\.(MergeBoxSectionHeader-module__button(__|--)[a-zA-Z0-9_-]+)/,
    headingModule:
      /\.(MergeBoxSectionHeader-module__MergeBoxSectionHeading(__|--)[a-zA-Z0-9_-]+)/,
    headingPrimer: /\.(prc-Heading-Heading-[a-zA-Z0-9_-]+)/,
  };

  const fromDom = () => {
    const found = {};
    for (const heading of mergeBoxHeadings()) {
      found.headingModule ??= findModuleClass(
        heading,
        'MergeBoxSectionHeading'
      );
      found.headingPrimer ??= Array.from(heading.classList).find((c) =>
        c.startsWith('prc-Heading-Heading-')
      );
      const header = heading.closest(moduleClassSelector('wrapper', 'div'));
      found.wrapper ??= findModuleClass(header, 'wrapper');
      found.wrapperCanExpand ??= findModuleClass(header, 'wrapperCanExpand');
      found.headingButton ??= findModuleClass(
        header?.querySelector(':scope > button'),
        'button'
      );
      const expandable = header?.nextElementSibling;
      found.expandableWrapper ??= findModuleClass(
        expandable,
        'expandableWrapper'
      );
      found.expanded ??= findModuleClass(expandable, 'isExpanded');
      found.expandableContent ??= findModuleClass(
        expandable?.querySelector(
          moduleClassSelector('expandableContent', 'div')
        ),
        'expandableContent'
      );
    }
    return found;
  };

  const fromStylesheets = (keys) => {
    const selectors = Array.from(document.styleSheets).flatMap((sheet) => {
      try {
        return Array.from(sheet.cssRules || sheet.rules)
          .map((rule) => rule.selectorText)
          .filter(Boolean);
      } catch (e) {
        return []; // Skip stylesheets that can't be accessed (cross-origin)
      }
    });
    return Object.fromEntries(
      keys.map((key) => {
        const pattern = legacyPatterns[key];
        const selector = selectors.find((s) => pattern.test(s));
        return [key, selector?.match(pattern)?.[1]];
      })
    );
  };

  return () => {
    const missing = () =>
      Object.keys(legacyPatterns).filter((key) => !cache[key]);
    if (missing().length === 0) return cache;

    const dom = fromDom();
    for (const key of missing()) {
      if (dom[key]) cache[key] = dom[key];
    }
    const sheets = fromStylesheets(missing());
    for (const key of missing()) {
      if (sheets[key]) cache[key] = sheets[key];
    }
    // A copy, so callers never see a partly filled cache change under them
    return {...cache};
  };
})();
