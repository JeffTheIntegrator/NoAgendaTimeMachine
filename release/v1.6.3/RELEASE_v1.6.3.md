# No Agenda Time Machine v1.6.3

**Release Date:** 2026-08-02
**Previous Version:** v1.6.2
**Test Suite:** 76 tests passing, 1 skipped

## Overview

v1.6.3 fixes three live-edge playback bugs that caused audio dropouts, stalls, and track-skipping. All three traced to the same root cause: cache-busting query parameters prevented same-source detection, forcing unnecessary full reloads that discarded the audio buffer.

## Bug Fixes

### Live-edge audio dropout (TestResult0023)
When a live segment ended naturally, reloading the same growing segment at a new offset triggered a full source reload — discarding the buffer and causing a brief WAITING/audio gap. Fixed by comparing URL pathnames (not full URLs with `?t=` cache-busters) in same-source detection, so a natural end still does a fresh reload (required to see newly-written file data), while the live-edge recompute targets the fresh duration to minimize gap duration.

### Live-edge skip-back & stall (TestResult0024)
After live-edge reload, the offset was computed from the stale pre-reload duration (browsers never update `duration` for growing MP3s). This caused playback to seek ~29s backward from where the user was listening, and with only 9% buffer, it stalled immediately. Fixed by adding `liveEdgeMode` which recomputes the target from the fresh duration using `Math.max(offset, freshDuration - 30)`, ensuring playback never moves backward.

### Go Live interruption & wrong-track jump (TestResult0025)
Clicking "Go Live" while already on the live segment triggered a full source reload (same `?t=` issue), which caused a stall, which triggered a premature segment-end. By then a new segment had appeared in the playlist, so `isLive` was false and playback advanced to the wrong track. Fixed by same-source pathname detection — Go Live on the current live segment is now a lightweight seek within the existing buffer.

### Short-segment retry loop eliminated
When a new segment was shorter than the 30s live-edge offset, the code entered a recursive retry loop that re-read the browser's static `duration` — which could never change. The retries were 6 seconds of silence followed by a fallback. Now the player starts playback immediately; the `liveEdgeMode` parameter recomputes to the fresh live edge if the file grew past 30s.

## Changes

| File | Change |
|------|--------|
| `index.html` | Same-source detection by pathname with live-segment guards (lines 895-918) |
| `index.html` | `liveEdgeMode` parameter added to `playSegment()` for fresh-duration recompute (lines 857, 993-995) |
| `index.html` | Retry loop replaced with immediate play-from-start (lines 1272-1282) |
| `index.html` | Removed unused `liveBufferRetryCount` state variable |
| `index.html` | Version bump v1.6.2 → v1.6.3 |

### Technical Details

**Same-source detection now compares URL pathnames** (ignoring `?t=` cache-busters) with two live-segment guards:
- `viewExhausted` — when the browser has played to the end of its static view of a growing file, a fresh reload is still required to see newly-written data
- `offsetBeyondView` — when seeking past the end of known data, reload for a fresh view

This means Go Live clicks and skip buttons on the live segment are instant (lightweight seek), while natural segment endings still reload correctly.

**`liveEdgeMode`** is passed as `true` from all live-edge reload paths. In `onloadedmetadata`, it recomputes the target as `Math.max(staleOffset, freshDuration - LIVE_EDGE_OFFSET)`, ensuring the offset derived from the stale pre-reload duration is never used if the fresh duration reveals more data.

## Test Results

```
76 passed, 1 skipped, 0 failed
```

All existing regression tests pass. No test regressions.

## Upgrade Notes

1. Replace `index.html` on the server
2. No recorder restart needed (frontend-only change)
3. No configuration changes
