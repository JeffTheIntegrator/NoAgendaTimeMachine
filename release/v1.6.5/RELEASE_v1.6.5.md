# No Agenda Time Machine v1.6.4

**Release Date:** 2026-08-02
**Previous Version:** v1.6.3
**Test Suite:** 102 tests passing, 1 skipped (76 original + 26 new)

## Overview

v1.6.4 is a stability release that fixes nine live-edge playback defects discovered during v1.6.3 validation, and adds a comprehensive automated test suite covering historical failure modes plus stress testing.

## Bug Fixes

### togglePlay no longer restarts from segment start (A1)
**Symptom:** Pressing Play/Pause during or after a live-edge reload gap would replay the segment from time 0 — "playback skipped back and replayed minutes."
**Root cause:** HTML spec requires `play()` on an `ended` element to seek to position 0. At the live edge, every natural view exhaustion leaves the player in an ended state.
**Fix:** When `active.ended`, togglePlay now navigates to the live edge (if on last segment), advances to the next segment, or plays from current segment start — never raw `active.play()`.

### Skip-forward at live edge no longer causes dropouts (A2)
**Symptom:** Clicking +30s at the live edge would seek to `duration - 0.5`, play 0.5s, then stall for 1-3s during reload. Felt like "skip unresponsive" or "audio drops out."
**Fix:** Added `nearLiveEdge` guard: when a forward skip lands within 30s of the live edge, a fresh reload with `liveEdgeMode` is triggered instead of a doomed seek-in-place.

### Auto-resume after END_OF_PLAYLIST (A3)
**Symptom:** When the recorder marked the last segment `final: true` (on stream restart/blip), playback stopped permanently. When a new live segment appeared on the next poll, nothing restarted playback.
**Fix:** (a) `fetchPlaylist` auto-resumes when a new segment appears and the player is ended; (b) `handleEnded` END_OF_PLAYLIST preserves `playbackIntent` instead of clearing it; (c) health check skips recovery for ended last-segment (auto-resume handles it).

### Short-segment liveReloadCount fixes (A4)
**Symptom:** When a segment stayed under 30s, `handleEnded` looped without the MAX_LIVE_RELOADS fallback ever triggering.
**Fix:** `liveReloadCount` now increments in the short-segment branch. After 3 attempts, falls back to segment start. Retry waits 3s then reloads with fresh segment duration from the playlist.

### Heartbeat preserves time display during reload gaps (A5)
**Symptom:** Between LOAD_START and METADATA_LOADED, `active.currentTime` is 0, collapsing the time display to segment start and corrupting skip targets.
**Fix:** Heartbeat only updates `currentTime`/display when `active.readyState >= 1`.

### Stale metadata timeout cleared (A6)
**Symptom:** A pending metadata timeout from a previous load could fire with stale index/offset, aborting the current load and jumping to the wrong track.
**Fix:** Fresh-load path clears any pending timeout on the active player before setting new `src`.

### Additional fixes (A7-A9)
- `seekToTime` passes `liveEdgeMode` for live-segment targets (A7)
- "Not close enough to edge" branch passes `liveEdgeMode=true` (A8)
- Recovery paths pass `liveEdgeMode` when at live edge (A9)

## New Automated Tests (26 tests, 6 specs)

| Spec | Tests | Coverage |
|------|-------|----------|
| `live-edge.spec.js` | 10 | Heartbeat gap, togglePlay, skip-at-edge, liveReloadCount, goLive, END_OF_PLAYLIST, next/prev from edge |
| `skip-functional.spec.js` | 3 | Skip button functional behavior, rapid -1h clicks (TR 0020), paused skip |
| `stress.spec.js` | 4 | 15 mixed skips, rapid prev/next, double-click Go Live, 20 rapid transport clicks |
| `recovery.spec.js` | 4 | Stalled status, recovery counters, MAX_ATTEMPTS, status element |
| `playlist-dynamics.spec.js` | 4 | Segments loaded, fetch error handling, segment push, auto-resume conditions |
| `smoke-new.spec.js` | 3 | Page load+segments, goLive, skip button functional |

**Coverage of historical TestResult failure modes:**

| Failure Mode | TestResults | Covered By |
|---|---|---|
| Live-edge drops/stalls/skips | 0001-0004, 0012-0013, 0017-0019, 0023-0025 | live-edge.spec.js |
| Skip button unresponsive | 0020, 0021, 0022 | skip-functional.spec.js |
| Back N tracks / navigation | 0002-0011 | skip-functional, stress (prev/next) |
| Infinite reload / log spam | 0014-0016 | stress (bounded LOAD_START, bounded counters) |
| Time display stopped | 0017, 0018 | live-edge (heartbeat gap test) |
| Wrong-track jump | 0025 | live-edge (auto-resume, stale timeout) |

## All Code Changes

| File | Changes |
|------|---------|
| `index.html` | 9 fixes (A1-A9), `window.__state` test helpers, version bump |
| `tests/helpers/player-sim.js` | New — test helper for console capture + state manipulation |
| `tests/live-edge.spec.js` | New — 10 live-edge stability tests |
| `tests/skip-functional.spec.js` | New — 3 skip button functional tests |
| `tests/stress.spec.js` | New — 4 stress tests |
| `tests/recovery.spec.js` | New — 4 recovery behavior tests |
| `tests/playlist-dynamics.spec.js` | New — 4 playlist dynamics tests |
| `tests/smoke-new.spec.js` | New — 3 smoke tests |
| `playwright.config.js` | New — Playwright configuration |
| `tests/abort-error.spec.js` | Updated version assertion |

## Test Results

```
102 passed, 0 failed, 1 skipped
(76 original regression + 26 new)
```

## Upgrade Notes

1. Replace `index.html` on the server
2. No recorder restart needed (frontend-only change)
3. No configuration changes
