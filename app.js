/**
 * BusWatch — Open-Source Repository Bus Factor & Health Auditor
 * Zero-backend: all requests from the browser → api.github.com
 */

'use strict';

const GH_API = 'https://api.github.com';
const TOKEN_KEY = 'gh_token';

/** @type {null | {
 *  owner: string,
 *  repo: string,
 *  grade: string,
 *  color: string,
 *  total: number,
 *  label: string,
 *  topAuthorShare: number,
 *  riskLabel: string,
 *  avgMergeTime: string,
 *  badgeMarkdown: string,
 *  shareText: string,
 * }} */
let lastAudit = null;

// ─── DOM refs ───────────────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

const els = {
  form: $('audit-form'),
  input: $('repo-input'),
  auditBtn: $('audit-btn'),
  ratePill: $('rate-pill'),
  tokenToggle: $('token-toggle'),
  tokenPopover: $('token-popover'),
  tokenInput: $('token-input'),
  tokenSave: $('token-save'),
  tokenClear: $('token-clear'),
  errorBanner: $('error-banner'),
  errorMessage: $('error-message'),
  loading: $('loading'),
  results: $('results'),
  emptyState: $('empty-state'),
  toast: $('toast'),
  repoTitle: $('repo-title'),
  repoDescription: $('repo-description'),
  repoStars: $('repo-stars'),
  repoForks: $('repo-forks'),
  repoPushed: $('repo-pushed'),
  gradeBadge: $('grade-badge'),
  gradeScore: $('grade-score'),
  gradeLabel: $('grade-label'),
  pillBus: $('pill-bus'),
  pillPr: $('pill-pr'),
  pillRecency: $('pill-recency'),
  pillIssue: $('pill-issue'),
  metricBusValue: $('metric-bus-value'),
  metricBusDetail: $('metric-bus-detail'),
  metricPrValue: $('metric-pr-value'),
  metricPrDetail: $('metric-pr-detail'),
  metricIssuesValue: $('metric-issues-value'),
  metricIssuesDetail: $('metric-issues-detail'),
  metricVelocityValue: $('metric-velocity-value'),
  metricVelocityDetail: $('metric-velocity-detail'),
  contributorsList: $('contributors-list'),
  badgePreview: $('badge-preview'),
  copyBadgeBtn: $('copy-badge-btn'),
  sharePost: $('share-post'),
  shareXBtn: $('share-x-btn'),
  shareLinkedInBtn: $('share-linkedin-btn'),
};

// ─── Utilities ──────────────────────────────────────────────────────────────

function setText(el, value) {
  if (el) el.textContent = value == null ? '' : String(value);
}

function showToast(message, ms = 2200) {
  setText(els.toast, message);
  els.toast.dataset.visible = 'true';
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    els.toast.dataset.visible = 'false';
  }, ms);
}

function showError(message) {
  setText(els.errorMessage, message);
  els.errorBanner.classList.remove('hidden');
}

function clearError() {
  els.errorBanner.classList.add('hidden');
  setText(els.errorMessage, '');
}

function setLoading(isLoading) {
  els.loading.classList.toggle('hidden', !isLoading);
  els.auditBtn.disabled = isLoading;
  if (isLoading) {
    els.results.classList.add('hidden');
    els.emptyState.classList.add('hidden');
  }
}

/**
 * Normalize owner/repo input from many URL shapes.
 * @param {string} raw
 * @returns {{ owner: string, repo: string } | null}
 */
function parseRepoInput(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;

  s = s.replace(/^git\+/i, '');
  s = s.replace(/\.git$/i, '');
  s = s.replace(/^https?:\/\//i, '');
  s = s.replace(/^www\./i, '');
  s = s.replace(/^github\.com\//i, '');
  s = s.replace(/^\/+/, '');
  s = s.split(/[?#]/)[0];
  s = s.replace(/\/+$/, '');

  const parts = s.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  const owner = parts[0];
  const repo = parts[1];
  if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return null;

  return { owner, repo };
}

/**
 * Relative time for last push.
 * @param {string} iso
 */
function formatRelativeTime(iso) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'unknown';
  const sec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 60) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 24) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/**
 * Format merge duration for display.
 * @param {number} hours
 */
function formatMergeDuration(hours) {
  if (!Number.isFinite(hours) || hours < 0) return 'No merged PRs';
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  if (hours < 48) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

function busRiskLabel(sharePct) {
  if (sharePct < 35) return 'Healthy';
  if (sharePct <= 60) return 'Moderate';
  return 'High Risk';
}

function busRiskClass(sharePct) {
  if (sharePct < 35) return 'text-emerald-400';
  if (sharePct <= 60) return 'text-amber-400';
  return 'text-red-400';
}

function gradeBadgeClasses(grade) {
  const map = {
    A: 'border-emerald-500 bg-emerald-950 text-emerald-400',
    B: 'border-green-500 bg-green-950 text-green-400',
    C: 'border-yellow-500 bg-yellow-950 text-yellow-400',
    D: 'border-orange-500 bg-orange-950 text-orange-400',
    F: 'border-red-500 bg-red-950 text-red-400',
  };
  return map[grade] || map.F;
}

// ─── Exact Health Score formula (required) ──────────────────────────────────

function calculateHealthScore({ topContributorShare, avgMergeHours, daysSincePush, openIssues, stars, mergedPrCount }) {
  const clamp = (val, min = 0, max = 100) => Math.max(min, Math.min(max, val));

  // 1. Bus Factor Distribution (40% weight)
  const busScore = clamp(100 - Math.max(0, (topContributorShare - 20) * 1.4));
  // 2. PR Merge Velocity (30% weight)
  const prScore = mergedPrCount === 0
    ? 50
    : clamp(100 - Math.max(0, (avgMergeHours - 12) * 0.3));
  // 3. Commit Recency (20% weight)
  const recencyScore = clamp(100 - daysSincePush * 1.1);
  // 4. Issue-to-Star Hygiene (10% weight)
  const issueRatio = openIssues / Math.max(stars, 10);
  const issueScore = clamp(100 - issueRatio * 250);

  const total = Math.round(
    busScore * 0.40 +
    prScore * 0.30 +
    recencyScore * 0.20 +
    issueScore * 0.10
  );

  let grade = 'F', color = 'red', label = 'High Burnout / Stale Risk';
  if (total >= 85) { grade = 'A'; color = 'brightgreen'; label = 'Thriving & Resilient'; }
  else if (total >= 70) { grade = 'B'; color = 'green'; label = 'Healthy'; }
  else if (total >= 55) { grade = 'C'; color = 'yellow'; label = 'Moderate Risk'; }
  else if (total >= 40) { grade = 'D'; color = 'orange'; label = 'Maintainer Bottleneck'; }

  return {
    total,
    grade,
    color,
    label,
    breakdown: {
      busScore: Math.round(busScore),
      prScore: Math.round(prScore),
      recencyScore: Math.round(recencyScore),
      issueScore: Math.round(issueScore),
    }
  };
}

// ─── Token (sessionStorage only) ────────────────────────────────────────────

function getToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function saveToken(token) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    showToast('Could not write sessionStorage');
  }
}

function clearToken() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch { /* ignore */ }
  els.tokenInput.value = '';
  showToast('Token cleared');
}

function initTokenUI() {
  const existing = getToken();
  if (existing) els.tokenInput.value = existing;

  els.tokenToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = els.tokenPopover.dataset.open === 'true';
    els.tokenPopover.dataset.open = open ? 'false' : 'true';
    els.tokenToggle.setAttribute('aria-expanded', open ? 'false' : 'true');
    if (!open) els.tokenInput.focus();
  });

  els.tokenSave.addEventListener('click', () => {
    const t = els.tokenInput.value.trim();
    saveToken(t);
    showToast(t ? 'Token saved for this tab' : 'Token cleared');
    els.tokenPopover.dataset.open = 'false';
    els.tokenToggle.setAttribute('aria-expanded', 'false');
  });

  els.tokenClear.addEventListener('click', () => {
    clearToken();
    els.tokenPopover.dataset.open = 'false';
    els.tokenToggle.setAttribute('aria-expanded', 'false');
  });

  document.addEventListener('click', (e) => {
    if (els.tokenPopover.dataset.open !== 'true') return;
    const wrap = els.tokenToggle.parentElement;
    if (wrap && !wrap.contains(e.target)) {
      els.tokenPopover.dataset.open = 'false';
      els.tokenToggle.setAttribute('aria-expanded', 'false');
    }
  });
}

// ─── GitHub fetch ───────────────────────────────────────────────────────────

function updateRateLimit(res) {
  const remaining = res.headers.get('x-ratelimit-remaining');
  const limit = res.headers.get('x-ratelimit-limit');
  if (remaining != null && limit != null) {
    setText(els.ratePill, `GitHub API: ${remaining}/${limit} left`);
  }
}

/**
 * @param {string} path
 * @returns {Promise<any>}
 */
async function ghFetch(path) {
  /** @type {Record<string, string>} */
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${GH_API}${path}`, { headers });
  updateRateLimit(res);

  if (res.status === 404) {
    const err = new Error('Repository not found or private. Check the name, or add a token with access.');
    err.code = 404;
    throw err;
  }
  if (res.status === 403) {
    let msg = 'GitHub API rate limit exceeded or access forbidden.';
    try {
      const body = await res.json();
      if (body && body.message) msg = body.message;
    } catch { /* ignore */ }
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (remaining === '0') {
      msg = 'GitHub API rate limit hit (403). Add a Personal Access Token to raise your limit, or wait and retry.';
    }
    const err = new Error(msg);
    err.code = 403;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`GitHub API error ${res.status}`);
    err.code = res.status;
    throw err;
  }

  return res.json();
}

// ─── Analysis ───────────────────────────────────────────────────────────────

/**
 * Group commits by author and compute top-5 shares.
 * @param {any[]} commits
 */
function analyzeCommits(commits) {
  /** @type {Map<string, { login: string, avatarUrl: string | null, count: number }>} */
  const map = new Map();

  for (const c of commits) {
    const login =
      (c.author && c.author.login) ||
      (c.commit && c.commit.author && c.commit.author.email) ||
      (c.commit && c.commit.author && c.commit.author.name) ||
      'unknown';
    const key = String(login).toLowerCase();
    const avatarUrl = (c.author && c.author.avatar_url) || null;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      if (!existing.avatarUrl && avatarUrl) existing.avatarUrl = avatarUrl;
    } else {
      map.set(key, {
        login: String(login),
        avatarUrl,
        count: 1,
      });
    }
  }

  const total = commits.length || 1;
  const ranked = [...map.values()].sort((a, b) => b.count - a.count);
  const top5 = ranked.slice(0, 5).map((c) => ({
    login: c.login,
    avatarUrl: c.avatarUrl,
    count: c.count,
    share: (c.count / total) * 100,
  }));

  const topShare = top5.length ? top5[0].share : 0;

  // Commit velocity: commits per week across the window
  let commitsPerWeek = 0;
  if (commits.length >= 2) {
    const dates = commits
      .map((c) => new Date(c.commit?.author?.date || c.commit?.committer?.date || 0).getTime())
      .filter((t) => t > 0)
      .sort((a, b) => a - b);
    if (dates.length >= 2) {
      const spanMs = Math.max(dates[dates.length - 1] - dates[0], 1);
      const weeks = spanMs / (7 * 24 * 60 * 60 * 1000);
      commitsPerWeek = commits.length / Math.max(weeks, 1 / 7);
    } else {
      commitsPerWeek = commits.length;
    }
  } else if (commits.length === 1) {
    commitsPerWeek = 1;
  }

  return { top5, topShare, commitsPerWeek, commitCount: commits.length };
}

/**
 * Average merge time across merged PRs.
 * @param {any[]} pulls
 */
function analyzePulls(pulls) {
  const merged = pulls.filter((p) => p.merged_at);
  if (merged.length === 0) {
    return { mergedPrCount: 0, avgMergeHours: NaN, avgMergeDisplay: 'No merged PRs' };
  }

  let sumHours = 0;
  for (const p of merged) {
    const created = new Date(p.created_at).getTime();
    const mergedAt = new Date(p.merged_at).getTime();
    sumHours += (mergedAt - created) / (1000 * 60 * 60);
  }
  const avgMergeHours = sumHours / merged.length;
  return {
    mergedPrCount: merged.length,
    avgMergeHours,
    avgMergeDisplay: formatMergeDuration(avgMergeHours),
  };
}

// ─── Render (XSS-safe: textContent / createElement only) ────────────────────

/**
 * @param {object} data
 */
function renderResults(data) {
  const {
    owner,
    repo,
    description,
    stars,
    forks,
    pushedAt,
    openIssues,
    health,
    topShare,
    riskLabel,
    avgMergeDisplay,
    mergedPrCount,
    commitsPerWeek,
    commitCount,
    top5,
  } = data;

  setText(els.repoTitle, `${owner}/${repo}`);
  setText(els.repoDescription, description || 'No description provided.');
  setText(els.repoStars, stars.toLocaleString());
  setText(els.repoForks, forks.toLocaleString());
  setText(els.repoPushed, formatRelativeTime(pushedAt));

  // Grade badge
  els.gradeBadge.className =
    `mono inline-flex h-12 w-12 items-center justify-center rounded-lg border-2 text-2xl font-bold ${gradeBadgeClasses(health.grade)}`;
  setText(els.gradeBadge, health.grade);
  setText(els.gradeScore, `${health.total}/100`);
  setText(els.gradeLabel, health.label);

  // Breakdown pills
  setText(els.pillBus, String(health.breakdown.busScore));
  setText(els.pillPr, String(health.breakdown.prScore));
  setText(els.pillRecency, String(health.breakdown.recencyScore));
  setText(els.pillIssue, String(health.breakdown.issueScore));

  // Metric cards
  const shareRounded = Math.round(topShare);
  setText(els.metricBusValue, `${shareRounded}%`);
  els.metricBusValue.className = `mono text-2xl font-semibold ${busRiskClass(topShare)}`;
  setText(els.metricBusDetail, `${riskLabel} — top author share of last ${commitCount} commits`);

  setText(els.metricPrValue, avgMergeDisplay);
  setText(
    els.metricPrDetail,
    mergedPrCount === 0
      ? 'No merged PRs in the last 50 closed PRs'
      : `Across ${mergedPrCount} merged PR${mergedPrCount === 1 ? '' : 's'}`
  );

  const issueRatio = openIssues / Math.max(stars, 10);
  setText(els.metricIssuesValue, issueRatio.toFixed(3));
  setText(els.metricIssuesDetail, `${openIssues.toLocaleString()} open issues · ${stars.toLocaleString()} stars`);

  setText(els.metricVelocityValue, `${commitsPerWeek.toFixed(1)}/wk`);
  setText(els.metricVelocityDetail, `Based on ${commitCount} recent commits`);

  // Contributors — build with DOM APIs only
  els.contributorsList.replaceChildren();
  if (top5.length === 0) {
    const li = document.createElement('li');
    li.className = 'text-sm text-slate-400';
    li.textContent = 'No commit authors found.';
    els.contributorsList.appendChild(li);
  } else {
    const maxShare = top5[0].share || 1;
    for (const c of top5) {
      const li = document.createElement('li');
      li.className = 'flex items-center gap-3';

      if (c.avatarUrl) {
        const img = document.createElement('img');
        img.src = c.avatarUrl;
        img.alt = '';
        img.width = 28;
        img.height = 28;
        img.className = 'h-7 w-7 rounded-full border border-slate-700 bg-slate-800';
        img.referrerPolicy = 'no-referrer';
        li.appendChild(img);
      } else {
        const placeholder = document.createElement('div');
        placeholder.className = 'flex h-7 w-7 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-[10px] text-slate-400';
        placeholder.textContent = (c.login || '?').slice(0, 2).toUpperCase();
        li.appendChild(placeholder);
      }

      const mid = document.createElement('div');
      mid.className = 'min-w-0 flex-1';

      const nameRow = document.createElement('div');
      nameRow.className = 'mb-1 flex items-baseline justify-between gap-2';

      const name = document.createElement('span');
      name.className = 'mono truncate text-sm text-slate-200';
      name.textContent = c.login;
      nameRow.appendChild(name);

      const pct = document.createElement('span');
      pct.className = 'mono shrink-0 text-xs text-slate-400';
      pct.textContent = `${c.share.toFixed(1)}% · ${c.count}`;
      nameRow.appendChild(pct);
      mid.appendChild(nameRow);

      const track = document.createElement('div');
      track.className = 'h-1.5 overflow-hidden rounded-full bg-slate-800';
      const bar = document.createElement('div');
      bar.className = 'h-full rounded-full bg-emerald-500/80';
      bar.style.width = `${Math.max(2, (c.share / maxShare) * 100)}%`;
      track.appendChild(bar);
      mid.appendChild(track);

      li.appendChild(mid);
      els.contributorsList.appendChild(li);
    }
  }

  // Share card
  const badgeUrl = `https://img.shields.io/badge/BusWatch-Grade%20${encodeURIComponent(health.grade)}-${health.color}`;
  els.badgePreview.src = badgeUrl;
  els.badgePreview.alt = `BusWatch Grade ${health.grade}`;

  const badgeMarkdown = `[![BusWatch](${badgeUrl})](https://github.com/${owner}/${repo})`;
  const shareText =
    `Just audited ${owner}/${repo} on BusWatch: Health Grade ${health.grade} | Bus Factor: ${shareRounded}% (${riskLabel}) | Avg PR Merge: ${avgMergeDisplay}. Check your open-source repo health:`;

  els.sharePost.value = shareText;

  lastAudit = {
    owner,
    repo,
    grade: health.grade,
    color: health.color,
    total: health.total,
    label: health.label,
    topAuthorShare: shareRounded,
    riskLabel,
    avgMergeTime: avgMergeDisplay,
    badgeMarkdown,
    shareText,
  };

  els.emptyState.classList.add('hidden');
  els.results.classList.remove('hidden');
}

// ─── Audit orchestration ────────────────────────────────────────────────────

async function auditRepo(rawInput) {
  clearError();
  const parsed = parseRepoInput(rawInput);
  if (!parsed) {
    showError('Invalid repository format. Use owner/repo, github.com/owner/repo, or a full GitHub URL.');
    els.results.classList.add('hidden');
    els.emptyState.classList.remove('hidden');
    return;
  }

  const { owner, repo } = parsed;
  els.input.value = `${owner}/${repo}`;
  setLoading(true);

  try {
    const [repoData, commits, pulls] = await Promise.all([
      ghFetch(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`),
      ghFetch(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=100`),
      ghFetch(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=closed&per_page=50`),
    ]);

    const commitStats = analyzeCommits(Array.isArray(commits) ? commits : []);
    const prStats = analyzePulls(Array.isArray(pulls) ? pulls : []);

    const pushedAt = repoData.pushed_at || repoData.updated_at || new Date().toISOString();
    const daysSincePush = Math.max(
      0,
      (Date.now() - new Date(pushedAt).getTime()) / (1000 * 60 * 60 * 24)
    );
    const stars = Number(repoData.stargazers_count) || 0;
    const forks = Number(repoData.forks_count) || 0;
    const openIssues = Number(repoData.open_issues_count) || 0;

    const health = calculateHealthScore({
      topContributorShare: commitStats.topShare,
      avgMergeHours: Number.isFinite(prStats.avgMergeHours) ? prStats.avgMergeHours : 0,
      daysSincePush,
      openIssues,
      stars,
      mergedPrCount: prStats.mergedPrCount,
    });

    // Description / owner / repo via textContent in renderResults
    renderResults({
      owner: repoData.owner?.login || owner,
      repo: repoData.name || repo,
      description: repoData.description || '',
      stars,
      forks,
      pushedAt,
      openIssues,
      health,
      topShare: commitStats.topShare,
      riskLabel: busRiskLabel(commitStats.topShare),
      avgMergeDisplay: prStats.avgMergeDisplay,
      mergedPrCount: prStats.mergedPrCount,
      commitsPerWeek: commitStats.commitsPerWeek,
      commitCount: commitStats.commitCount,
      top5: commitStats.top5,
    });
  } catch (err) {
    els.results.classList.add('hidden');
    els.emptyState.classList.remove('hidden');
    const msg = err && err.message ? err.message : 'Audit failed. Please try again.';
    showError(msg);
  } finally {
    setLoading(false);
  }
}

// ─── Share actions ──────────────────────────────────────────────────────────

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

function initShare() {
  els.copyBadgeBtn.addEventListener('click', async () => {
    if (!lastAudit) return;
    try {
      await copyText(lastAudit.badgeMarkdown);
      const prev = els.copyBadgeBtn.textContent;
      setText(els.copyBadgeBtn, 'Copied!');
      showToast('Badge markdown copied');
      setTimeout(() => setText(els.copyBadgeBtn, prev || 'Copy README Badge'), 1600);
    } catch {
      showToast('Copy failed');
    }
  });

  els.shareXBtn.addEventListener('click', () => {
    if (!lastAudit) return;
    const url = `https://x.com/intent/tweet?text=${encodeURIComponent(lastAudit.shareText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  });

  els.shareLinkedInBtn.addEventListener('click', async () => {
    if (!lastAudit) return;
    try {
      await copyText(lastAudit.shareText);
      showToast('Post copied! Paste in LinkedIn');
    } catch {
      showToast('Copy failed — opening LinkedIn anyway');
    }
    window.open('https://www.linkedin.com/feed/?shareActive=true', '_blank', 'noopener,noreferrer');
  });
}

// ─── Boot ───────────────────────────────────────────────────────────────────

function init() {
  initTokenUI();
  initShare();

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    auditRepo(els.input.value);
  });

  document.querySelectorAll('.sample-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const repo = btn.getAttribute('data-repo');
      if (!repo) return;
      els.input.value = repo;
      auditRepo(repo);
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
