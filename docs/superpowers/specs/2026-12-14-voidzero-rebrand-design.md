# VoidZero Rebrand — Design

**Date:** 2026-12-14
**Status:** Approved and implemented; product name amended 2026-12-14
**Scope:** In-repo content only; no release package

> **Amendment (2026-12-14):** the product name was changed from "VoidZero Community Radio DVR" to **VoidZero.Stream PVR** to match the deployed site. The station name "Void Zero Community Radio" remains the stream/fallback name.

## Intent and why

The No Agenda Show ended after co-host John C. Dvorak's death, and the 24/7 stream/community moved to Void Zero Community Radio (`listen.voidzero.stream`). The deployed instance at `https://alertcraft.com/voidZeroStream/` already records that stream, but this repo still brands itself "No Agenda Time Machine" and its recorder still points at the defunct No Agenda stream. The repo should match production and contain no active references to No Agenda.

## Goals

- Recorder records `https://listen.voidzero.stream/radio?type=.mp3`.
- Product is branded **VoidZero.Stream PVR** in UI, docs, and tests.
- No active No Agenda references remain in source, tests, docs, or tracked test data.
- Player behavior, features, and test coverage are unchanged.

## Non-goals (user decisions)

- Do not rename the GitHub repo, local working folder, or git remote.
- Do not rewrite frozen `release/v1.0.0`–`v1.6.7` packages (historical artifacts).
- Do not create a new release package (source/docs commit only, then push).
- Do not deploy to `alertcraft.com` as part of this change (offer separately).
- Do not rewrite git history or rename the screen session on the live server.

## Design

### Source

- `validation/production/index.html`
  - `<title>`, overlay `<h2>`, and logo text → "VoidZero.Stream PVR"
  - Fallback segment titles `'No Agenda Stream'` → `'VoidZero Community Radio'`
  - Init log label, CSS palette comment, and any remaining brand strings updated
  - Keep the displayed version at `v1.6.7` (no release package)
- `validation/production/audio/recorderd.py`
  - Docstring/header → VoidZero.Stream PVR
  - `STREAM_URL` → `https://listen.voidzero.stream/radio?type=.mp3`
  - `current_title` → `"VoidZero Community Radio"`
  - `WEB_DIR` fallback → `/var/www/html/voidZeroStream` (fallback only; deployed layout uses the script's own `audio/` directory)
  - Run-as comments updated to `recorderd.py`
- `validation/production/audio/start.sh`
  - Header/log strings rebranded; `SESSION_NAME` → `voidzerorecorder`
  - Docs for stopping/attaching the recorder use the new session name

### Tests and test data

- Title assertions → `'VoidZero.Stream PVR'` (`smoke-new`, `playlist-dynamics`, `stress`, production `smoke` ×2)
- `playwright.config.js`: env var `NATM_BASE_URL` → `VZ_BASE_URL` (no backward-compat alias; old name is a No Agenda reference)
- Production specs, `PRODUCTION_TESTING.md`, `monitor-prod.js`, `monitor-fix.js`: deployment URL → `https://alertcraft.com/voidZeroStream`
- Tracked `test_validation/audio/playlist.json`: the one title containing "The No Agenda Stream" → "VoidZero Community Radio" (no test asserts fixture titles)
- Ignored audio sidecars are not touched

### Docs

- `README.md`: rebrand title, overview, capabilities, structure, testing, status; replace the No Agenda stream link with Void Zero Community Radio; remove the GitHub repository link rather than leave the old name; replace absolute local paths with relative ones
- `.claude/CLAUDE.md`: rebrand project overview, architecture, configuration, canonical-source guidance, and stream URL; relative paths instead of the old absolute folder name; historical release notes otherwise preserved
- `TODO.md`: rebrand active headings/references
- `README` version history and frozen release notes remain as historical record (no brand rewrites of past releases)

### Approach considered

One mechanical rebrand pass over active files (chosen) versus a partial stream-URL-only change (rejected: leaves the product name contradicting the request) and a full historical scrub including frozen releases and git history (rejected by the user: destroys release artifacts and history).

## Verification

1. `grep -ri 'no.agenda\\|noagenda'` over active source, tests, and docs returns no hits (excluding `release/`, `.git/`, ignored audio segments, and local settings).
2. `node --check` the monitor/config scripts; Python compile `recorderd.py`.
3. Start `python3 -m http.server 8081` in `test_validation/` and run `npx playwright test --project=local --reporter=list` — all local tests pass with the new title assertions.
4. Commit the rebrand (including this design doc) and push to `origin/main`.
