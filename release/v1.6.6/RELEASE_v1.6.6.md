# No Agenda Time Machine v1.6.6

**Release Date:** 2026-08-13
**Previous Version:** v1.6.5
**Test Suite:** 108 tests passing, 1 skipped (102 previous + 6 new)

## Overview

v1.6.6 fixes the three playback defects reported in TestResult0026, TestResult0027,
and TestResultxx28:

1. **Playback stopped while streaming** (0026, 0027) — the recorder removes
   7-day-old segments on every playlist write, which shrinks `playlist.json` and
   shifts every segment index down by one. The player kept its stale
   `currentIndex`, which then pointed past the end of the list. When the live
   segment ended, `handleEnded()` misread the state as "not last / not live" and
   stopped playback permanently ("Stream ended — waiting for new segment...").
2. **Playback skipped back (repeating audio), then jumped forward (missing
   content), then stopped** (xx28) — the live-edge reload recomputed its seek
   target from the freshly-loaded view's duration (`duration - 30`) instead of
   resuming where playback actually ended. Because the segment file grows
   continuously, the recomputed target moved relative to the end position:
   repeats when the view grew < 30s, skips when it grew > 30s.
3. A stale event handler on the preloaded (inactive) player could fire with an
   old index/offset closure — seeking the inactive player and even calling
   `play()` on it while the other player was playing (visible in the xx28 log as
   stray `STALLED` events on the inactive player).

## Bug Fixes

### Playlist index rebase (Bug A — TestResult0026/0027/xx28)
**Symptom:** Playback stopped permanently while streaming at the live edge.
**Root cause:** `cleanup_old_segments()` in the recorder removes expired segments
on each 5-second playlist write. The playlist shrinks (e.g. 386 → 385) and every
index shifts down. `currentIndex` became out of range, so `handleEnded()`
concluded the playing segment was neither last nor live and stopped playback.
The v1.6.4 auto-resume check (`currentIndex === prevCount - 1`) also failed after
the shift, and the health check couldn't recover because `segments[currentIndex]`
was `undefined`.
**Fix:** `fetchPlaylist()` now rebases `currentIndex` after every playlist update
by re-locating the currently-playing file (by URL, with the active player's src
as a fallback, then by time). The playing segment stays tracked through shrinks,
so `handleEnded()` sees `isLast/isLive` correctly and performs a live reload
instead of stopping.

### Auto-resume after END_OF_PLAYLIST (Bug A)
**Symptom:** When the recorder marks the last segment `final: true` (stream
restart/blip), playback stopped and never resumed when the new segment appeared.
**Root cause:** The v1.6.4 resume condition was index arithmetic that broke when
the playlist shifted between the end and the growth.
**Fix:** `handleEnded()` sets an explicit `awaitingNewSegment` flag at
END_OF_PLAYLIST. `fetchPlaylist()` resumes at the new live edge whenever the
flag is set, `playbackIntent` is true, and the playlist grew. The flag is
cleared by the auto-resume itself and by any user navigation (`seekToTime`,
`togglePlay`, `goLive`, prev/next, segment list), so it can never cause a
surprise jump.

### Live-edge reload resumes at the exact end position (Bug B — TestResultxx28)
**Symptom:** At the live edge, audio repeated (~12–30s) or skipped forward
(~31–64s) on each segment reload.
**Root cause:** `onloadedmetadata` recomputed the seek target as
`max(offset, freshDuration - 30)`. The fresh view's duration reflects file growth
since the previous view ended, so the target no longer matched the position where
playback actually ended.
**Fix:** The passed offset is now authoritative in every mode —
`target = min(offset, duration - 0.5)`. `handleEnded()` passes the exact ended
position (`active.currentTime`). Since the file only grows at the end, that
position holds the same audio in every newer view, so playback resumes seamlessly
with no repeat and no skip. For segments still shorter than the 30s live-edge
offset, the player waits 3s for the recorder to write more audio and then resumes
at the same position (the stall counter resets while the recorder is still
writing, so a normally-growing short segment is never needlessly replayed).

### Stale handlers on the preloaded player cleared (Bug C — TestResultxx28)
**Symptom:** Stray `STALLED` events from the inactive player; inactive player
seeking/playing from stale closures; test-visible seeks to wrong targets.
**Root cause:** `preloadLiveEdge()`/`preloadNext()` set `src` on the inactive
player without clearing its old `onloadedmetadata`/`onerror` handlers, which
capture the old index/offset (and `shouldPlay`) in their closure.
**Fix:** Both preload functions clear the inactive player's handlers before
touching its `src`. `handleEnded()` now uses `switchPlayer()` (which clears
handlers on both players) instead of flipping `usePlayerA` directly.

### Health check recovery for ended live segments
**Symptom:** If a live reload ever wedged with the player ended on the live
segment, the health check skipped recovery entirely.
**Fix:** The health check now skips recovery only when ended on the last
**final** segment (where auto-resume is the correct recovery). Ended on a live
(non-final) last segment, it attempts recovery.

## New Automated Tests (6 tests, 1 spec)

| Spec | Tests | Coverage |
|------|-------|----------|
| `v166-regression.spec.js` | 6 | Playlist shrink rebase; ended-after-shrink does live reload (no END_OF_PLAYLIST); END_OF_PLAYLIST flag + auto-resume on growth; user navigation clears the flag; live reload target equals ended position (90s fixture, target 45.0 — old code would seek to 60); short-segment wait then resume at ended position |

**Coverage of the reported TestResults:**

| Failure Mode | TestResults | Covered By |
|---|---|---|
| Playback stopped (playlist shrink index shift) | 0026, 0027, xx28 | shrink-rebase + ended-after-shrink tests |
| Permanent stop after recorder restart (final last segment) | 0026, 0027 | END_OF_PLAYLIST auto-resume test |
| Repeated/skipped audio at live edge | xx28 | seek-target-equals-ended-position test |
| Stray inactive-player playback (stalled events) | xx28 | fixed via preload handler clearing; covered by seek-target test |

## All Code Changes

| File | Changes |
|------|---------|
| `index.html` | Playlist rebase, `awaitingNewSegment` flag + auto-resume, live reload resumes at ended position, authoritative offset in `playSegment`, preload handler clearing, `switchPlayer()` in `handleEnded`, health check condition, test instrumentation (`lastPlaySegmentArgs`, `lastSeekTarget`), version bump to v1.6.6 |
| `tests/v166-regression.spec.js` | New — 6 regression tests |
| `audio/test_fixture_90s.mp3` | New — 90s silent MP3 fixture for deterministic duration tests |
| `tests/abort-error.spec.js` | Updated version assertion to v1.6.6 |

## Test Results

```
108 passed, 0 failed, 1 skipped
(102 previous + 6 new)
```

## Upgrade Notes

1. Replace `index.html` on the server
2. No recorder restart needed (frontend-only change)
3. No configuration changes
