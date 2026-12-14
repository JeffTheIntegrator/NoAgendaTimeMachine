# No Agenda Time Machine v1.6.7

**Release Date:** 2026-08-13
**Previous Version:** v1.6.6
**Test Suite:** 110 tests passing, 1 skipped (108 previous + 2 new)

## Overview

v1.6.6 fixed the reported "playback stopped" and "repeated/skipped audio" bugs
(TestResult0026/0027/xx28), but production testing at
`https://alertcraft.com/noAgendaTimeMachine/` showed a new symptom: **constant
freezes at the live edge** — playback reloaded the growing segment every ~3
seconds (production monitor measured 125 reloads in 151s, each requesting the
~60MB live file) with 1–2 second frozen stretches on every cycle.

## Root Cause

The recorder's sidecar timestamps are wall-clock based and include reconnection
gaps, so `seg.end − seg.start` can exceed the file's actual audio content by
minutes (measured: 4522s sidecar vs 4389s actual audio). At live-edge **entry**
(page load, Go Live), v1.6.6's authoritative-offset rule clamped the target to
the fresh view's estimated end (`duration − 0.5`) whenever the sidecar-based
target exceeded it. The player then started ~0.5s from the end of its view:

- plays 0.5s → `ended` → resume at the end position
- the fresh view extends only by the ~2–3s of file growth during the reload
- plays 2–3s → `ended` → reload …

Every cycle: a full ~60MB fetch, a buffering gap, and a freeze. The resume
logic was correct; the **entry** had to position 30s behind the view's end to
restore the intended live-edge headroom.

## Fixes

### Live-edge entry positions 30s behind the fresh view end
`playSegment()` gained a `resumeMode` flag distinguishing the two live-edge
intents:

- **Entry** (`liveEdgeMode` only — init, Go Live, Live-adjacent seeks, recovery,
  auto-resume): if the requested target lands beyond the freshly-loaded view's
  estimated end, seek to `duration − LIVE_EDGE_OFFSET` (≥ 0) instead of clamping
  to the end. Playback now starts with ~30s of headroom and cycles stay ~30s
  long (the file grows ~1:1 with playback, so each reload view extends ~30s
  beyond the resume point).
- **Resume** (`resumeMode` — after a live view exhausts): the ended position
  stays authoritative (`target = min(offset, duration − 0.5)`) — no repeat, no
  skip, as in v1.6.6.
- Init now passes `liveEdgeMode` for a live (non-final) last segment, so the
  page-load entry gets the same protection as Go Live.

### Stalled-recorder wait instead of tight reload loops
If a resume finds the fresh view has < 2s of new audio past the resume point
(recorder stalled, or the reload outran file growth), the player now waits
quietly and retries from the same position (3s × 3 attempts, then every 10s)
instead of playing a 0.5s sliver and entering a tight reload loop. When the
recorder catches up, playback resumes seamlessly from the exact position.

## Validation

- **Local regression suite:** 110 tests passing, 1 skipped (8 v166-regression
  tests updated: live-edge entry target = `duration − 30`, stall wait-retry,
  resume-at-ended-position).
- **Production-data simulation:** new index.html served locally with
  playlist.json + audio proxied from alertcraft.com (150s soak):
  - position advanced 149.5s over 151s wall (1:1 playback)
  - buffer headroom 73–222s (no end-chasing)
  - 1 frozen sample out of 150, 0 `HANDLE_ENDED` events, 0 reload loops
- Compare: deployed v1.6.6 measured 125 reloads / 151s with repeated
  `readyState=0` freezes.

## All Code Changes

| File | Changes |
|------|---------|
| `index.html` | `resumeMode` param on `playSegment()`; entry positions `duration − 30` when the target is beyond the view; resume stays authoritative; stalled-resume wait-retry (3s × 3, then 10s); init passes `liveEdgeMode` for live segments; version bump to v1.6.7 |
| `tests/v166-regression.spec.js` | +2 tests: live-edge entry positioning, stalled-recorder wait-retry; updated short-segment resume test |
| `audio/test_fixture_6s.mp3` | New — 6s fixture for stall-path tests |
| `tests/abort-error.spec.js`, `tests/production/smoke.spec.js` | Version assertions → v1.6.7 |

## Test Results

```
110 passed, 0 failed, 1 skipped
```

## Upgrade Notes

1. Replace `index.html` on the server
2. No recorder restart needed (frontend-only change)
3. No configuration changes
