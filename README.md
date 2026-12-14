# VoidZero Community Radio DVR

A Python-based DVR for the Void Zero Community Radio stream with time-shifted web playback.

![Version](https://img.shields.io/badge/version-v1.6.7-blue)
![Status](https://img.shields.io/badge/status-production--ready-green)
![Tests](https://img.shields.io/badge/tests-110%20passing-success)

## Overview

**VoidZero Community Radio DVR** is a 24/7 DVR for [Void Zero Community Radio](https://voidzero.stream/). Like a DVR for radio, it continuously records the live stream and lets you rewind and listen to any point in the last 7 days through a clean web interface.

**Key Concept**: Time-shifted playback - jump back to hear what you missed, skip past commercials, or replay your favorite segments.

## Features

All 15 planned features complete:

| # | Feature | Description |
|---|---------|-------------|
| 1 | Remove green bar | Clean timeline without buffer indicator |
| 2 | 12-hour clock format | Time with AM/PM + date (e.g., "9:30:15 AM" on "Sat Jul 11") |
| 3 | Fixed title height | Reserved 3-row space prevents button shifting |
| 4 | Prevent page zoom | Mobile-friendly, no zoom on double-tap |
| 5 | Remove status text | Cleaner UI without "Playing"/"Paused" |
| 6 | Live button | One-click jump to near-live playback |
| 7 | Updated branding | "VoidZero Community Radio DVR" heading |
| 8 | White button text | High-contrast controls (white on gold) |
| 9 | Equal button sizes | All 64×64px for consistent touch targets |
| 10 | Larger slider | 28px thumb for mobile touch interaction |
| 11 | Light theme | Matches the Void Zero Community Radio site palette |
| 12 | Bug validation | Complete regression test suite |
| 13 | Slider drag preview | Title shows segment at dragged position |
| 14a | Slider improvements | Segment-based slider with finer control |
| 14 | Hamburger menu | Dropdown panel showing all segments with start time and date |

**Core Capabilities**:
- **Continuous 24/7 recording** of the Void Zero Community Radio ICY stream
- **Automatic segmentation** based on metadata (StreamTitle) changes
- **7-day retention** of audio segments
- **Dual-buffer audio** for smooth segment transitions
- **Live edge handling** with fixed 30-second offset
- **Adaptive playlist polling** (5s → 60s when unchanged)
- **Security hardening** — XSS-safe DOM rendering, no inline handlers

## Quick Start

### Requirements

- Python 3.8+
- screen (for detached session management)
- Web server (nginx, apache, or Python's http.server)

### Quick Deploy (from canonical source)

```bash
# Create deployment directory
sudo mkdir -p /var/www/html/voidZeroStream/audio/segments

# Copy the canonical frontend and recorder
sudo cp validation/production/index.html /var/www/html/voidZeroStream/
sudo cp validation/production/audio/recorderd.py validation/production/audio/start.sh /var/www/html/voidZeroStream/audio/

# Set permissions
sudo chown -R www-data:www-data /var/www/html/voidZeroStream
chmod +x /var/www/html/voidZeroStream/audio/*.sh

# Start the recorder
cd /var/www/html/voidZeroStream/audio
./start.sh
```

Frozen `release/v1.x/` packages are historical, pre-rebrand artifacts and are not deployment sources.

### Access the Web Player

Navigate to: `http://your-server/voidZeroStream/`

**Player Controls:**
- ▶️ Play/Pause
- ⏮️ Previous track
- ⏭️ Next track
- Seek slider - drag to any position
- Jump buttons: -1h, -10m, -30s, +30s, +10m, +1h
- Live button - jump near live
- ☰ Hamburger menu - segment list

## Architecture

```
Python Recorder (recorderd.py - 393 lines)
    writes
/var/www/html/voidZeroStream/
    ├── playlist.json          # Segment list (minimal state)
    └── audio/segments/
        ├── track_*.mp3        # Audio files
        └── track_*.json       # Metadata sidecars

Browser (index.html - ~1,875 lines)
    fetches
playlist.json → segments/*.json → segments/*.mp3 → Audio playback
```

**Data Flow**:
1. Python connects to ICY stream with `Icy-MetaData: 1` header
2. Reads audio chunks, parses metadata for title changes
3. On metadata change: closes current segment, opens new one
4. Writes MP3 + JSON sidecar (start/end/title/final flags)
5. Updates playlist.json (5s–60s adaptive polling)
6. Frontend fetches playlist and sidecar JSON files
7. Dual-buffer players (playerA/playerB) alternate for smooth transitions

## Configuration

Edit `/var/www/html/voidZeroStream/audio/recorderd.py`:

```python
STREAM_URL = "https://listen.voidzero.stream/radio?type=.mp3"
WEB_DIR = "/var/www/html/voidZeroStream"
MAX_AGE = 7 * 24 * 3600       # 7 days retention
MAX_CHUNK_DUR = 4 * 3600      # 4 hours max per segment
METADATA_IGNORE_MIN = 5       # Ignore title flips < 5s
```

**Frontend constants** (in `index.html`):
- `LIVE_EDGE_OFFSET`: 30 seconds (fixed offset from live edge)
- `PLAYLIST_URL`: `'playlist.json'`
- `POLL_INTERVAL`: 5000ms (initial poll interval)
- `ADAPTIVE_INTERVALS`: 5000, 10000, 30000, 60000ms (backs off when playlist unchanged)

## Managing the Recorder

```bash
# Attach to view logs
screen -r voidzerorecorder

# Detach (leave running)
# Press: Ctrl+A, then D

# Stop the recorder
screen -S voidzerorecorder -X quit
```

**Upgrading from an older version?** List sessions and stop any existing recorder session before starting this one, so two recorders do not write to the same playlist:

```bash
screen -list
screen -S <old-session-name> -X quit
```

## Project Structure

```
VoidZeroDVR/
├── README.md                          # This file
├── TODO.md                            # Feature tracking (15/15 complete)
├── .claude/CLAUDE.md                  # Development guidance
├── release/                           # Release packages (frozen artifacts)
│   ├── v1.0.0/ through v1.6.7/       # Versioned releases
│   └── README.md
├── validation/                        # Development & canonical source
│   ├── production/                    # CANONICAL SOURCE (edit here)
│   │   ├── index.html                 # THE frontend (~1,875 lines)
│   │   └── audio/
│   │       ├── recorderd.py           # THE recorder (393 lines)
│   │       └── start.sh               # THE launcher (72 lines)
│   ├── docs/                          # Design documentation
│   ├── TESTING.md                     # Testing report
│   ├── CODE_REVIEW.md                 # Code review findings
│   └── CLAUDE.md                      # Development guide
└── test_validation/                   # Playwright browser tests
    ├── index.html → ../validation/production/index.html (symlink)
    ├── playwright.config.js           # local + production projects
    ├── tests/                         # 18 local specs, 111 tests
    │   ├── helpers/                   # Player simulation & monitor helpers
    │   └── production/                # Tests for deployed instances
    ├── PRODUCTION_TESTING.md          # Production test report
    └── audio/                         # Test data + MP3 fixtures
```

**Canonical source**: `validation/production/`

## Testing

**111 Playwright tests (110 passing, 1 skipped)**:

| Spec | Tests | Coverage |
|------|-------|----------|
| `feature2.spec.js` | 5 | 12-hour clock format |
| `feature6.spec.js` | 7 | Live button |
| `feature8.spec.js` | 6 | White button text/icons |
| `feature9.spec.js` | 6 | Equal button sizes |
| `feature10.spec.js` | 6 | Larger slider button |
| `feature13.spec.js` | 7 | Slider drag updates title |
| `feature14.spec.js` | 15 | Hamburger segment list with date display |
| `slider-improvements.spec.js` | 10 | Segment-based slider improvements |
| `bug3.spec.js` | 8 | Next Track navigation validation |
| `abort-error.spec.js` | 3 | Abort/error handling |
| `code-review-xss.spec.js` | 4 | XSS hardening (DOM API rendering) |
| `live-edge.spec.js` | 8 | Live-edge playback stability |
| `playlist-dynamics.spec.js` | 4 | Playlist shrink / index rebasing |
| `recovery.spec.js` | 4 | Playback recovery |
| `skip-functional.spec.js` | 3 | Skip controls |
| `smoke-new.spec.js` | 3 | Smoke tests |
| `stress.spec.js` | 4 | Stress tests |
| `v166-regression.spec.js` | 8 | v1.6.6 playback stop / repeat / skip regressions |

Additional tests in `tests/production/` target a deployed instance (`smoke`, live-edge, and random-skip tasks) and run through the `production` project when `VZ_BASE_URL` is set.

```bash
cd test_validation
python3 -m http.server 8081                 # serve player + test data
npx playwright test --project=local --reporter=list

# Against a deployed instance:
VZ_BASE_URL=https://alertcraft.com/voidZeroStream \
  npx playwright test --project=production production/smoke --reporter=list
```

## Status

| Component | Status |
|-----------|--------|
| Bug Fixes | ✅ Complete (6/6) |
| Features | ✅ Complete (15/15) |
| Production Ready | ✅ Yes |

**Latest Version**: v1.6.7 (2026-08-13)

**Version History**:
- v1.0.0 (2026-07-11): Initial production release
- v1.1.0 (2026-07-11): Light theme (Feature 11)
- v1.2.0 (2026-07-11): UI improvements (7 features)
- v1.3.0 (2026-07-11): Complete feature set (12 features)
- v1.4.0 (2026-07-12): Feature 13 + simplification (45 tests)
- v1.4.3 (2026-07-28): Slider improvements (57 tests)
- v1.5.0 (2026-07-29): Hamburger segment list (67 tests)
- v1.5.1 (2026-07-29): Playback stall fix
- v1.5.2 (2026-07-29): Infinite reload loop fix
- v1.5.3 (2026-07-30): Time display stalled & playback skip fixes
- v1.5.4 (2026-08-01): Date display in hamburger menu (72 tests)
- v1.6.0 (2026-08-02): Security & quality release (76 tests)
- v1.6.1 (2026-08-02): Extended retention to 7 days
- v1.6.2 (2026-08-02): Same-segment seek fix
- v1.6.3 (2026-08-02): Live-edge stability phase 1
- v1.6.4 (2026-08-02): Live-edge stability phase 2 (102 tests)
- v1.6.5 (2026-08-09): Live-edge stability phase 3
- v1.6.6 (2026-08-13): Playback stop + repeat/skip fixes (108 tests)
- v1.6.7 (2026-08-13): Live-edge entry headroom fix (110 passing, 1 skipped)

**Fixed Bugs**:
1. ✅ Live Edge Stalling - Audio stops while UI shows playing
2. ✅ Previous Track Freezing - Audio freezes after clicking previous track
3. ✅ Next Track Button - Does not advance to next segment
4. ✅ Infinite Reload Loop - 130MB/s data transfer after hamburger navigation
5. ✅ Time Display Stalled - Time freezes while audio continues playing
6. ✅ Playback Skip During Live Reload - Audio skips back ~30s at live edge

**Recent Stability Fixes** (v1.6.3–v1.6.7):
- Live-edge dropouts, stalls, and segment skipping (v1.6.3–v1.6.5)
- Playback stopping after playlist shrink; repeated/skipped audio at the live edge (v1.6.6)
- Constant freezes at the live edge from sidecar/audio duration mismatch (v1.6.7)

## Development

**Canonical source location**: `validation/production/`

```bash
# Edit files in validation/production/
# Test via test_validation/ (symlink to canonical)
# Deploy from validation/production/ to server
```

## License

This project is provided as-is for personal use with the Void Zero Community Radio stream.

## Credits

- Inspired by [Void Zero Community Radio](https://voidzero.stream/)
- Built with [Claude Code](https://claude.ai/code)

---
