# BusWatch

**Open-Source Repository Bus Factor & Health Auditor**

BusWatch is a zero-backend, privacy-first static web app that audits a GitHub repository’s maintainer concentration, PR merge speed, commit recency, and issue hygiene — entirely in your browser.

## Live demo

Open `index.html` locally (or serve the folder with any static server). All API calls go from your browser straight to `api.github.com`.

```bash
# from this directory
python3 -m http.server 8765 --bind 127.0.0.1
# then visit http://127.0.0.1:8765
```

## Features

- Paste `owner/repo`, a GitHub URL, or click a sample chip (`facebook/react`, `shadcn-ui/ui`, `vercel/next.js`)
- Parallel fetch of repo metadata, last 100 commits, and 50 closed PRs
- Live GitHub API rate-limit pill (`GitHub API: 57/60 left`)
- Optional Personal Access Token stored only in `sessionStorage` (`gh_token`) — cleared when the tab closes
- Health Grade **A–F** with numeric score and 4-pillar breakdown
- Top 5 contributors with share bars
- Shields.io badge + share posts for X and LinkedIn

## Zero-backend privacy architecture

| Principle | How BusWatch enforces it |
| --- | --- |
| No server | Only `index.html` + `app.js` — no Node backend, no proxy |
| Direct GitHub | Browser → `https://api.github.com` only |
| No tracking | No analytics SDKs, no cookies |
| Ephemeral token | Optional PAT in `sessionStorage` under `gh_token`; Save / Clear in the navbar |
| XSS-safe rendering | Untrusted GitHub strings (`description`, owner, repo, contributor `login`) set via `textContent` / DOM APIs — never raw `innerHTML` interpolation |

## Health Grade formula (4 pillars)

```text
total = round(
  busScore      × 0.40 +
  prScore       × 0.30 +
  recencyScore  × 0.20 +
  issueScore    × 0.10
)
```

### 1. Bus Factor Distribution — 40%

Group the last 100 commits by `author.login` (fallback: `commit.author.email`). Let `topContributorShare` be the top author’s commit percentage.

```text
busScore = clamp(100 - max(0, (topContributorShare - 20) × 1.4))
```

Display risk bands: **Healthy** &lt;35%, **Moderate** 35–60%, **High Risk** &gt;60%.

### 2. PR Merge Velocity — 30%

Average `(merged_at − created_at)` in hours across merged PRs in the last 50 closed PRs.

```text
prScore = mergedPrCount === 0
  ? 50
  : clamp(100 - max(0, (avgMergeHours - 12) × 0.3))
```

If there are no merged PRs, the UI shows `No merged PRs` (never `NaN`).

### 3. Commit Recency — 20%

```text
recencyScore = clamp(100 - daysSincePush × 1.1)
```

### 4. Issue-to-Star Hygiene — 10%

```text
issueRatio = openIssues / max(stars, 10)
issueScore = clamp(100 - issueRatio × 250)
```

### Letter grades

| Score | Grade | Color (shields.io) | Label |
| --- | --- | --- | --- |
| ≥ 85 | A | `brightgreen` | Thriving & Resilient |
| ≥ 70 | B | `green` | Healthy |
| ≥ 55 | C | `yellow` | Moderate Risk |
| ≥ 40 | D | `orange` | Maintainer Bottleneck |
| &lt; 40 | F | `red` | High Burnout / Stale Risk |

## Stack

- Semantic HTML5
- Tailwind CSS (CDN)
- Google Fonts: Inter + JetBrains Mono
- Vanilla JavaScript (ES2024+)

## Project layout

```text
.
├── index.html   # UI shell
├── app.js       # ingestion, scoring, XSS-safe rendering
└── README.md
```

## Optional GitHub token

Unauthenticated GitHub API limits are low (~60 req/hr). For heavier use:

1. Create a classic PAT with public `repo` read access (or fine-grained Contents + Metadata read).
2. Click **API Token** → paste → **Save Token**.
3. **Clear Token** removes it from `sessionStorage` immediately.

The token never leaves your browser except as an `Authorization` header to `api.github.com`.

## License

MIT — use, fork, and audit freely.
