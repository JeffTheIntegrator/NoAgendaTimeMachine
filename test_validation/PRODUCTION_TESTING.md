# Production Testing Runbook

How to validate the VoidZero Community Radio DVR deployment at `https://alertcraft.com/voidZeroStream/`.

> **Title note:** the deployed site currently identifies itself as `VoidZero.Stream PVR`, while the production smoke tests expect `VoidZero Community Radio DVR` from this repo. Those title assertions will fail until the site is redeployed with the rebranded `validation/production/index.html`.

## Prerequisites

- Playwright (runs via `npx playwright test` — no `package.json` needed, npx downloads on demand)
- Chromium browser installed for Playwright (`npx playwright install chromium`)
- Network access to `alertcraft.com`

## Quick Start

```bash
cd test_validation

# Local regression (unchanged — runs against localhost:8081)
python3 -m http.server 8081 &
npx playwright test --project=local

# Production validation (all tests)
VZ_BASE_URL=https://alertcraft.com/voidZeroStream \
  npx playwright test --project=production

# Production smoke only (~1-2 min)
VZ_BASE_URL=https://alertcraft.com/voidZeroStream \
  npx playwright test --project=production production/smoke

# Individual task tests
VZ_BASE_URL=https://alertcraft.com/voidZeroStream \
  npx playwright test --project=production production/task15

VZ_BASE_URL=https://alertcraft.com/voidZeroStream \
  npx playwright test --project=production production/task16

VZ_BASE_URL=https://alertcraft.com/voidZeroStream \
  npx playwright test --project=production production/task17
```

## How URL Configuration Works

- Environment variable `VZ_BASE_URL` sets the target. Default: `http://localhost:8081`
- All test specs use relative `page.goto('index.html')` — Playwright prepends `baseURL`
- No leading slash on the relative path, so subdirectory deployments like `https://alertcraft.com/voidZeroStream` resolve correctly

## Two Projects

| Project | Command | Tests | Retries | Workers |
|---------|---------|-------|---------|---------|
| `local` | `npx playwright test --project=local` | ~103 (all except production/) | 1 | default |
| `production` | `VZ_BASE_URL=... npx playwright test --project=production` | ~79 | 0 | 1 |

## Production Test Inventory

### Curated from existing suite (69 tests)

| Spec | Tests | What it validates |
|------|-------|-------------------|
| `smoke-new.spec.js` | 3 | Segments exist, goLive runs, skip buttons trigger PLAY_SEGMENT |
| `live-edge.spec.js` | 8 | Heartbeat during reload, togglePlay on ended, skip triggers seek, liveReloadCount, goLive, playbackIntent preservation, nextTrack/prevTrack at edge |
| `skip-functional.spec.js` | 3 | All 6 jump buttons trigger PLAY_SEGMENT, rapid -1h clicks, skip-while-paused intent |
| `slider-improvements.spec.js` | 10 | Segment range, drag updates title+time, release seeks, button order, playback continuity, all segments accessible, rapid drag |
| `feature13.spec.js` | 7 | Slider drag updates title, time format during drag, no seek on input-only |
| `feature14.spec.js` | 15 | Hamburger open/close, newest-first, click/keyboard selection, click-outside/Escape, scroll, "Today" label, date format |
| `feature2.spec.js` | 5 | 12-hour clock, date display, time labels removed, no leading zero |
| `feature6.spec.js` | 7 | Live button exists, title, click handler, SVG icon, goLive defined, navigates to last segment, distinct styling |
| `bug3.spec.js` | 8 | Next track exists, segIndexForTime backwards, advances, end-of-playlist no-op, validation, title, icon |
| `abort-error.spec.js` | 3 | No AbortError on rapid prev, user input logged, version display |

### New production-specific tests (10 tests)

| Spec | Tests | What it validates |
|------|-------|-------------------|
| `production/smoke.spec.js` | 7 | Page load, version match, playlist liveness, no errors, transport clickable, time display, segment fetchable |
| `production/task15-live-edge-30s.spec.js` | 1 | 30s live-edge soak — smooth playback, no anomalies |
| `production/task16-random-skips-60s.spec.js` | 1 | 60s random track skipping — stable playback |
| `production/task17-random-skips-120s.spec.js` | 1 | 120s bidirectional skipping — no reload loops, polling/recovery guards |

### Excluded from production (34 tests, with rationale)

| Spec | Tests | Reason excluded |
|------|-------|-----------------|
| `feature8.spec.js` | 6 | Pure CSS verification (button colors) — not a deployment health concern |
| `feature9.spec.js` | 6 | Pure CSS verification (button sizes) — not a deployment health concern |
| `feature10.spec.js` | 6 | Pure CSS verification (slider size) — not a deployment health concern |
| `playlist-dynamics.spec.js` | 4 | Aborts real playlist fetches via route interception — would inject failures into the live page |
| `code-review-xss.spec.js` | 4 | Injects XSS payloads and empties segment list — destructive to page state |
| `recovery.spec.js` | 4 | Dispatches synthetic error/stalled events on real players — regression-only value |
| `stress.spec.js` | 4 | Rapid-fire transport hammering of a shared production server + redundant with tasks 16–17 |

## Anomaly-to-Bug Mapping

When a production test fails, correlate the log output:

| Log pattern | Historical bug | What to check |
|-------------|---------------|---------------|
| `buffer_depleted` | Bug 1 — Live Edge Stalling | handleEnded() proximity logic, buffered range |
| `LIVE_RELOAD_FALLBACK` | Live-edge reload failures | fresh-duration recompute in playSegment() |
| `health_check_stuck` | Playback intent/paused desync | isPlaying() derivation, togglePlay() ended handling |
| High MP3 request count (task17) | Bug 4 — Infinite Reload Loop | switchPlayer() handler cleanup, onloadedmetadata/onerror clearing |
| `Max recovery attempts reached` | Recovery exhaustion | attemptRecovery() counter, player error events |
| `Cannot read` / `undefined is not` | TypeError guard | null-safety on segment/player access |

## No-Mutation Guarantee

All production tests make only GET and HEAD HTTP requests against the deployed site. State mutations via `setAppState()` and `window.__state` writes are confined to the test's own browser context — they do not affect the server or other users. No POST, PUT, DELETE, or PATCH requests are made.

## Interpreting Task Failure Dumps

Tasks 15–17 produce structured failure reports on assertion failure:

- **Sample series**: per-sample timeline showing index, currentTime, delta, paused state, playbackIntent, liveReloadCount. Look for large time jumps, paused stretches, or intent=false.
- **Suspicious logs**: log entries matching known regression patterns, with method and full text.
- **Unexpected warns**: `[VZCR]` console.warn entries that don't match known benign patterns — these may indicate new regressions.
- **Guards** (task17 only): MP3 request count (Bug 4), playlist poll count (adaptive polling health), recovery counts (per-player error handling).

## Run Timing

| Test suite | Approximate duration |
|------------|---------------------|
| `production/smoke` | 1–2 min |
| `production/task15` | ~45 s |
| `production/task16` | ~75 s |
| `production/task17` | ~2.5 min |
| Full `--project=production` | 6–8 min |
| `--project=local` | ~2–3 min |
