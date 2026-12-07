# BusWatch

**Zero-backend, privacy-first GitHub repository Bus Factor & maintenance health auditor.**

[![BusWatch](https://img.shields.io/badge/BusWatch-Grade%20A-brightgreen)](https://avrojitduttaj.github.io/buswatch/)
[![Zero Backend](https://img.shields.io/badge/Architecture-Zero%20Backend-0f172a?labelColor=1e293b)](https://avrojitduttaj.github.io/buswatch/)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-Open-22c55e?labelColor=14532d)](https://avrojitduttaj.github.io/buswatch/)

**[Live Demo →](https://avrojitduttaj.github.io/buswatch/)**

---

## Why BusWatch? (The Problem)

Star counts and download badges look healthy long after a project has become fragile. A single maintainer can land 70%+ of recent commits while PRs sit for days, open issues pile up, and the last meaningful push quietly ages out.

BusWatch diagnoses that gap in seconds. Paste any public GitHub repository and it scores **contributor concentration**, **PR merge turnaround**, **commit recency**, and **issue-to-star hygiene** — so maintainers, contributors, and adopters can see resilience, not just popularity.

---

## Key Features

- **Bus Factor Risk** — Groups the last 100 commits by `author.login` (fallback: commit email) and reports the top contributor’s share as Healthy (&lt;35%), Moderate (35–60%), or High Risk (&gt;60%).
- **Real PR Merge Velocity** — Averages `(merged_at − created_at)` across recently closed/merged PRs and safely shows `No merged PRs` when the sample is empty.
- **4-Pillar Weighted Health Grade (`A`–`F`)** — Combines Bus Factor (40%), PR Merge Velocity (30%), Commit Recency (20%), and Issue-to-Star Hygiene (10%) with a transparent numeric score and sub-score breakdown on the dashboard.
- **One-click share kit** — Live Shields.io badge preview, **Copy README Badge**, **Share on X**, and LinkedIn share (copy post + open feed).
- **Optional GitHub PAT** — Save a Personal Access Token to `sessionStorage` (`gh_token`) to raise API limits from ~**60/hr** (unauthenticated) to **5,000/hr**. Cleared when the tab closes; never written to cookies or a server.

---

## 4-Pillar Health Scoring Formula

```text
total = round(
  busScore      × 0.40 +
  prScore       × 0.30 +
  recencyScore  × 0.20 +
  issueScore    × 0.10
)
```

| Pillar | Weight | What it measures | Score intuition |
| --- | ---: | --- | --- |
| **Bus Factor Distribution** | **40%** | Top author’s share of the last 100 commits | Higher concentration → lower score |
| **PR Merge Velocity** | **30%** | Average hours from PR open → merge | Slower merges → lower score (neutral 50 if none merged) |
| **Commit Recency** | **20%** | Days since `pushed_at` | Staler repos → lower score |
| **Issue-to-Star Hygiene** | **10%** | `open_issues / max(stars, 10)` | Heavy issue load vs stars → lower score |

### Grade thresholds

| Score | Grade | Label |
| ---: | :---: | --- |
| **85–100** | **A** | Thriving & Resilient |
| **70–84** | **B** | Healthy |
| **55–69** | **C** | Moderate Risk |
| **40–54** | **D** | Maintainer Bottleneck |
| **0–39** | **F** | High Burnout / Stale Risk |

### Exact scoring helpers (as shipped in `app.js`)

```javascript
busScore      = clamp(100 - max(0, (topContributorShare - 20) * 1.4));
prScore       = mergedPrCount === 0 ? 50 : clamp(100 - max(0, (avgMergeHours - 12) * 0.3));
recencyScore  = clamp(100 - daysSincePush * 1.1);
issueScore    = clamp(100 - (openIssues / max(stars, 10)) * 250);
```

---

## Architecture & Privacy Guarantees

BusWatch is intentionally tiny: two static files, no build step, no backend.

| File | Role |
| --- | --- |
| `index.html` | Semantic UI shell (Tailwind CDN, Inter + JetBrains Mono) |
| `app.js` | Input normalization, concurrent GitHub fetches, scoring, XSS-safe rendering, sharing |

**Data pipeline**

1. Normalize inputs like `facebook/react`, `https://github.com/facebook/react/`, or `github.com/facebook/react.git` → `{ owner, repo }`.
2. Fetch in parallel with `Promise.all`:
   - `GET /repos/{owner}/{repo}`
   - `GET /repos/{owner}/{repo}/commits?per_page=100`
   - `GET /repos/{owner}/{repo}/pulls?state=closed&per_page=50`
3. Read `x-ratelimit-remaining` / `x-ratelimit-limit` on every response for the live header pill.
4. Compute metrics + Health Grade and render the dashboard.

**Privacy & security**

- Requests go **only** from the user’s browser → `https://api.github.com` (no proxy, no analytics, no cookies).
- Optional PAT stored strictly in **`sessionStorage`** under `gh_token` (Save / Clear in the navbar).
- Untrusted GitHub strings (`description`, owner, repo, contributor `login`) are rendered with **`.textContent`** / DOM APIs — never raw `innerHTML` interpolation.

---

## Local Setup & Deployment

### Run locally

```bash
git clone https://github.com/avrojitduttaj/buswatch.git
cd buswatch

# Option A — any static server (recommended for CORS/module-friendly serving)
npx serve .

# Option B — Python
python3 -m http.server 8765 --bind 127.0.0.1
# open http://127.0.0.1:8765

# Option C — open index.html directly in a modern browser
```

Paste a repo URL, press **Enter** / **Audit Repo**, or click a sample chip (`facebook/react`, `shadcn-ui/ui`, `vercel/next.js`).

### Deploy on GitHub Pages

1. Push `index.html`, `app.js`, and `README.md` to the default branch of your repo.
2. GitHub → **Settings** → **Pages** → Source: **Deploy from a branch**.
3. Choose branch `main` (or `gh-pages`) and folder `/` (root) → **Save**.
4. Site will be available at:

   `https://<your-username>.github.io/<repo-name>/`

   Placeholder for this project: **[https://avrojitduttaj.github.io/buswatch/](https://avrojitduttaj.github.io/buswatch/)**

### Optional: raise rate limits

1. Create a classic or fine-grained GitHub PAT with public repo **Contents** + **Metadata** read.
2. In BusWatch → **API Token** → paste → **Save Token**.
3. **Clear Token** removes it from `sessionStorage` immediately.

---

## Project layout

```text
.
├── index.html   # UI shell
├── app.js       # ingestion, scoring, XSS-safe rendering, sharing
└── README.md
```

## License

MIT — use, fork, and audit freely.
