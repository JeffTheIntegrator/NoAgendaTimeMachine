# VoidZero Community Radio DVR Rebrand — Implementation Plan

> **Post-execution note:** the final product name was changed to **VoidZero.Stream PVR** to match the deployed site (see the spec amendment). The task text below records the plan as executed; the station name remains Void Zero Community Radio.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebrand the repo's active source, tests, and docs from the ended No Agenda stream to Void Zero Community Radio, with the recorder pointed at `listen.voidzero.stream`.

**Architecture:** Mechanical rename in four passes — player UI (test-first), recorder/launcher, test infrastructure/production tests, then docs and a dead duplicate file. No behavior changes; frozen releases, git history, GitHub repo name, and local folder name stay untouched.

**Tech Stack:** Python 3 recorder, static HTML/JS player, Bash launcher, Playwright (Node) tests.

**Spec:** `docs/superpowers/specs/2026-12-14-voidzero-rebrand-design.md`

## Global Constraints

- Product display name: **VoidZero Community Radio DVR**
- Stream/fallback name: **VoidZero Community Radio**
- Stream URL: `https://listen.voidzero.stream/radio?type=.mp3`
- Deployment root: `/var/www/html/voidZeroStream`; deployed URL: `https://alertcraft.com/voidZeroStream`
- Screen session: `voidzerorecorder`; console/log tag: `[VZCR]`; Python logger: `vzcr`
- Playwright env var: `VZ_BASE_URL` (no `NATM_BASE_URL` alias)
- Keep displayed version `v1.6.7`; no release package, no version bump
- Do NOT touch: `release/v1.*/` (frozen), git history, GitHub repo/local folder names, `.claude/settings.local.json`, `.playwright-mcp/`, archived/historical docs (`validation/CLAUDE.md`, `validation/CODE_REVIEW.md`, `validation/TESTING.md`, `validation/production/docs/`, `validation/production/RELEASE_v*.md`, root `RELEASE_v1.1.0.md`)
- Every commit message ends with `Co-Authored-By: Claude Code <noreply@anthropic.com>`

## Review Focus

- **Production-project tests expect the new title/URL, but the deployed site keeps the old UI until redeployed.** Local-project tests must pass; production tests are expected to fail against `alertcraft.com/voidZeroStream` until that site is updated separately.
- **`[NATM]` → `[VZCR]` must be consistent across player, monitors, and `playback-monitor.js`** — a miss silently breaks console-log filtering and production monitor output.
- **`window.__natmLogs` → `window.__vzcrLogs` must be consistent** across `player-sim.js`, `playback-monitor.js`, and `v166-regression.spec.js` — a miss yields empty log arrays and false passes/failures.
- **`NATM_BASE_URL` → `VZ_BASE_URL`**: stale invocations silently fall back to `localhost:8081`.
- **Screen session rename affects only future starts**; docs must show `voidzerorecorder`, and an existing server session stays `noagendarecorder` until restarted.

---

### Task 1: Player UI Rebrand (test-first)

**Files:**
- Modify: `validation/production/index.html`
- Test: `test_validation/tests/smoke-new.spec.js`, `test_validation/tests/playlist-dynamics.spec.js`, `test_validation/tests/stress.spec.js`

**Interfaces:**
- Consumes: nothing
- Produces: page `<title>` and logo text `VoidZero Community Radio DVR`; console tag `[VZCR]`; fallback segment title `'VoidZero Community Radio'`

- [ ] **Step 1: Update the three local title expectations to the new name**

In each file, replace `expect(title).toBe('No Agenda Time Machine');` with:

```js
expect(title).toBe('VoidZero Community Radio DVR');
```

- [ ] **Step 2: Run the three specs to verify they fail against the old UI**

```bash
cd test_validation && python3 -m http.server 8081 &
npx playwright test --project=local smoke-new playlist-dynamics stress --reporter=list
```

Expected: FAIL — received `'No Agenda Time Machine'`.

- [ ] **Step 3: Rebrand `index.html`**

Apply these exact replacements:

| Old | New |
|---|---|
| `<title>No Agenda Time Machine</title>` | `<title>VoidZero Community Radio DVR</title>` |
| `<h2>No Agenda Time Machine</h2>` | `<h2>VoidZero Community Radio DVR</h2>` |
| `<div class="logo">No Agenda Time Machine</div>` | `<div class="logo">VoidZero Community Radio DVR</div>` |
| `/* Match NoAgenda.stream color palette */` | `/* Match Void Zero Community Radio color palette */` |
| `const TAG = '[NATM]';` | `const TAG = '[VZCR]';` |
| `'No Agenda Stream'` (3 occurrences) | `'VoidZero Community Radio'` |
| `'Initializing No Agenda Time Machine player'` | `'Initializing VoidZero Community Radio DVR player'` |
| `console.log('[NATM] Interaction test framework loaded');` | `console.log('[VZCR] Interaction test framework loaded');` |

- [ ] **Step 4: Re-run the three specs to verify they pass**

```bash
npx playwright test --project=local smoke-new playlist-dynamics stress --reporter=list
```

Expected: PASS (no `No Agenda` title).

- [ ] **Step 5: Commit**

```bash
git add validation/production/index.html test_validation/tests/smoke-new.spec.js test_validation/tests/playlist-dynamics.spec.js test_validation/tests/stress.spec.js
git commit -m "rebrand: VoidZero Community Radio DVR player UI" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 2: Recorder and Launcher Rebrand

**Files:**
- Modify: `validation/production/audio/recorderd.py`
- Modify: `validation/production/audio/start.sh`

**Interfaces:**
- Consumes: nothing
- Produces: `STREAM_URL = "https://listen.voidzero.stream/radio?type=.mp3"`; session name `voidzerorecorder`; logger name `vzcr`; `WEB_DIR = "/var/www/html/voidZeroStream"`

- [ ] **Step 1: Rebrand `recorderd.py`**

Apply these exact replacements:

| Old | New |
|---|---|
| `No Agenda Time Machine - Production Recorder` | `VoidZero Community Radio DVR - Production Recorder` |
| `Captures the No Agenda ICY stream` | `Captures the Void Zero Community Radio ICY stream` |
| `Run as: python3 noAgendaTimeMachine.py` | `Run as: python3 recorderd.py` |
| `Or in screen: screen -S natm python3 noAgendaTimeMachine.py` | `Or in screen: screen -S voidzerorecorder python3 recorderd.py` |
| `# For production: script runs from /var/www/html/noAgendaTimeMachine/audio/` | `# For production: script runs from /var/www/html/voidZeroStream/audio/` |
| `WEB_DIR = "/var/www/html/noAgendaTimeMachine"` | `WEB_DIR = "/var/www/html/voidZeroStream"` |
| `STREAM_URL = "https://listen.noagendastream.com/noagenda?type=.mp3"` | `STREAM_URL = "https://listen.voidzero.stream/radio?type=.mp3"` |
| `logging.getLogger("natm")` | `logging.getLogger("vzcr")` |
| `"natm starting dir=%s stream=%s max_age_h=%.1f"` | `"vzcr starting dir=%s stream=%s max_age_h=%.1f"` |
| `current_title = "No Agenda Stream"` | `current_title = "VoidZero Community Radio"` |

- [ ] **Step 2: Rebrand `start.sh`**

| Old | New |
|---|---|
| `# No Agenda Time Machine - Screen Launcher` | `# VoidZero Community Radio DVR - Screen Launcher` |
| `SESSION_NAME="noagendarecorder"` | `SESSION_NAME="voidzerorecorder"` |
| `"Starting No Agenda Time Machine recorder..."` | `"Starting VoidZero Community Radio DVR recorder..."` |

- [ ] **Step 3: Verify syntax and no residual references**

```bash
python3 -m py_compile validation/production/audio/recorderd.py
bash -n validation/production/audio/start.sh
grep -niE 'no.?agenda|natm' validation/production/audio/recorderd.py validation/production/audio/start.sh
```

Expected: compile and `bash -n` exit 0; grep prints nothing.

- [ ] **Step 4: Commit**

```bash
git add validation/production/audio/recorderd.py validation/production/audio/start.sh
git commit -m "rebrand: recorder and launcher for Void Zero stream" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 3: Test Infrastructure, Hooks, and Production Specs

**Files:**
- Modify: `test_validation/playwright.config.js`
- Modify: `test_validation/monitor-fix.js`, `test_validation/monitor-prod.js`
- Modify: `test_validation/tests/helpers/player-sim.js`, `test_validation/tests/helpers/playback-monitor.js`
- Modify: `test_validation/tests/v166-regression.spec.js`
- Modify: `test_validation/tests/production/smoke.spec.js`, `task15-live-edge-30s.spec.js`, `task16-random-skips-60s.spec.js`, `task17-random-skips-120s.spec.js`
- Modify: `test_validation/PRODUCTION_TESTING.md`
- Modify: `test_validation/audio/playlist.json`

**Interfaces:**
- Consumes: Task 1's `[VZCR]` console tag and `VoidZero Community Radio DVR` title
- Produces: `VZ_BASE_URL` env var; `window.__vzcrLogs` debug hook; production title assertions `VoidZero Community Radio DVR`

- [ ] **Step 1: Rename the env var in `playwright.config.js`**

Replace `process.env.NATM_BASE_URL` with `process.env.VZ_BASE_URL`.

- [ ] **Step 2: Rename the debug hook and tag in test helpers/specs**

- In `player-sim.js` and `v166-regression.spec.js`: replace every `window.__natmLogs` with `window.__vzcrLogs`; change the header comment `Minimal test helper for NoAgendaTimeMachine.` to `Minimal test helper for VoidZero Community Radio DVR.`
- In `playback-monitor.js`: replace `window.__natmLogs` with `window.__vzcrLogs` and `text.includes('[NATM]')` with `text.includes('[VZCR]')`.

- [ ] **Step 3: Update monitor scripts**

In `monitor-fix.js` and `monitor-prod.js`:
- `https://alertcraft.com/noAgendaTimeMachine` → `https://alertcraft.com/voidZeroStream`
- `'[NATM] '` → `'[VZCR] '`

- [ ] **Step 4: Update production specs and `PRODUCTION_TESTING.md`**

Global replacements in these files:
- `NATM_BASE_URL` → `VZ_BASE_URL`
- `https://alertcraft.com/noAgendaTimeMachine` → `https://alertcraft.com/voidZeroStream`
- `NoAgendaTimeMachine` → `VoidZero Community Radio DVR`
- `[NATM]` → `[VZCR]`
- `cd /home/jeff/ClaudeCode/noAgendaTimeMachine/test_validation` → `cd test_validation`
- In `production/smoke.spec.js`, both `toHaveTitle('No Agenda Time Machine')` assertions become `toHaveTitle('VoidZero Community Radio DVR')`.

- [ ] **Step 5: Update the tracked fixture title**

In `test_validation/audio/playlist.json`, replace `The No Agenda Stream` with `VoidZero Community Radio` (the JSON-escaped `Â§` prefix is unchanged).

- [ ] **Step 6: Verify**

```bash
node --check test_validation/playwright.config.js
for f in test_validation/monitor-fix.js test_validation/monitor-prod.js test_validation/tests/helpers/player-sim.js test_validation/tests/helpers/playback-monitor.js test_validation/tests/v166-regression.spec.js test_validation/tests/production/*.spec.js; do node --check "$f" || exit 1; done
cd test_validation && npx playwright test --list --project=local
grep -rniE 'no.?agenda|natm' test_validation/playwright.config.js test_validation/monitor-fix.js test_validation/monitor-prod.js test_validation/PRODUCTION_TESTING.md test_validation/tests test_validation/audio/playlist.json
```

Expected: all `node --check` pass; Playwright lists **111 tests in 18 files**; grep prints nothing.

- [ ] **Step 7: Commit**

```bash
git add test_validation/playwright.config.js test_validation/monitor-fix.js test_validation/monitor-prod.js test_validation/PRODUCTION_TESTING.md test_validation/tests test_validation/audio/playlist.json
git commit -m "rebrand: test infrastructure and production specs for VoidZero" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 4: Docs and Legacy Duplicate Removal

**Files:**
- Modify: `README.md`, `TODO.md`, `.claude/CLAUDE.md`, `.gitignore`
- Delete: `test_validation/audio/noAgendaTimeMachine.py` (unused legacy recorder copy; verified no references)
- Add: `docs/superpowers/specs/2026-12-14-voidzero-rebrand-design.md`, `docs/superpowers/plans/2026-12-14-voidzero-rebrand.md`

**Interfaces:**
- Consumes: the names/URLs/paths from Tasks 1–3
- Produces: docs that match the rebranded source; no active No Agenda references

- [ ] **Step 1: Rebrand `README.md`**

- Title → `# VoidZero Community Radio DVR`
- Intro → `A Python-based DVR for the Void Zero Community Radio stream with time-shifted web playback.`
- Overview link → `[Void Zero Community Radio](https://voidzero.stream/)`
- Feature 7 → `| 7 | Updated branding | "VoidZero Community Radio DVR" heading |`
- Feature 11 → `| 11 | Light theme | Matches the Void Zero Community Radio site palette |`
- Core capability → `- **Continuous 24/7 recording** of the Void Zero Community Radio ICY stream`
- All deploy paths `/var/www/html/noAgendaTimeMachine` → `/var/www/html/voidZeroStream`; web path `http://your-server/noAgendaTimeMachine/` → `http://your-server/voidZeroStream/`
- `STREAM_URL` → `https://listen.voidzero.stream/radio?type=.mp3`; `WEB_DIR` → `/var/www/html/voidZeroStream`
- Screen commands → `screen -r voidzerorecorder` / `screen -S voidzerorecorder -X quit`
- Project tree root `noAgendaTimeMachine/` → `VoidZeroDVR/`
- `NATM_BASE_URL` → `VZ_BASE_URL`; production URL → `https://alertcraft.com/voidZeroStream`
- Canonical source location absolute path → `validation/production/`
- License line → `...personal use with the Void Zero Community Radio stream.`
- Credits → `- Inspired by [Void Zero Community Radio](https://voidzero.stream/)`
- Delete the final `**Repository**: https://github.com/JeffTheIntegrator/NoAgendaTimeMachine` line

- [ ] **Step 2: Rebrand `TODO.md`**

- Header → `# VoidZero Community Radio DVR - TODO`
- Intro → `This file tracks feature requests and UI improvements for the VoidZero Community Radio DVR project.`
- Feature 7 description → `Rename the product heading`
- Feature 11 description → `Match CSS formatting from the stream site`
- S2 description → `Remove legacy duplicate recorder/launcher copies — canonical is validation/production/audio/`

- [ ] **Step 3: Rebrand `.claude/CLAUDE.md`**

Apply the global replacements:
- `NoAgendaTimeMachine is a Python-based DVR for the No Agenda stream.` → `VoidZero Community Radio DVR is a Python-based DVR for the Void Zero Community Radio stream.`
- `noAgendaTimeMachine/` tree root → `VoidZeroDVR/`
- `/var/www/html/noAgendaTimeMachine` → `/var/www/html/voidZeroStream`
- `screen -r noagendarecorder` → `screen -r voidzerorecorder`; `screen -S noagendarecorder -X quit` → `screen -S voidzerorecorder -X quit`
- `STREAM_URL = "https://listen.noagendastream.com/noagenda?type=.mp3"` → `STREAM_URL = "https://listen.voidzero.stream/radio?type=.mp3"`
- `WEB_DIR = "/var/www/html/noAgendaTimeMachine"` → `WEB_DIR = "/var/www/html/voidZeroStream"`
- Absolute local paths (`/home/jeff/ClaudeCode/noAgendaTimeMachine/...`) → relative paths (`validation/production/...`, `test_validation/...`)
- `release/v1.4.0/*` deploy example → `release/v1.6.7/*`
- `curl http://localhost:8081/index.html | grep "No Agenda Time Machine"` → `... | grep "VoidZero Community Radio DVR"`
- Historical wording (apply exactly):
  - `Previous duplicate copies (`validation/index.html`, `validation/noAgendaTimeMachine.py`, `validation/start.sh`) were removed in v1.4.0.` → `Previous duplicate copies (frontend, recorder, launcher) were removed in v1.4.0.`
  - Both occurrences of `Removed `validation/index.html`, `validation/noAgendaTimeMachine.py`, `validation/start.sh`` → `Removed the duplicate frontend, recorder, and launcher copies`
  - Both occurrences of `Fixed `start.sh` to reference `recorderd.py` (was `noAgendaTimeMachine.py`)` → `Fixed `start.sh` to reference the current recorder filename (`recorderd.py`)`
  - `Changed "No Agenda DVR" to "No Agenda Time Machine"` → `Established the product heading`
  - `| **11** | Match NoAgenda.stream CSS | Light theme matching NoAgenda.stream color palette` → `| **11** | Match stream-site CSS | Light theme matching the stream site's color palette`
  - `Changed logo from "No Agenda DVR" to "No Agenda Time Machine"` → `Established the product logo text`
  - `**Feature #11 (Match NoAgenda.stream CSS):**` → `**Feature #11 (Match stream-site CSS):**`
  - `Updated CSS variables to match NoAgenda.stream:` → `Updated CSS variables to match the stream site:`
  - `(matching NoAgenda.stream)` → `(matching the stream site)`
  - `Light theme matching NoAgenda.stream` → `Light theme matching the stream site`
  - Tree entry `2025-07-04-no-agenda-time-machine-production-design.md` → `(archived design docs)`
  - Related Files entry `**Design Document**: `validation/production/docs/2025-07-04-no-agenda-time-machine-production-design.md`` → `**Design Document**: `validation/production/docs/` (archived design documentation)`

- [ ] **Step 4: Update `.gitignore`**

- `# No Agenda Time Machine - Git Ignore` → `# VoidZero Community Radio DVR - Git Ignore`
- `.no-agenda-time-machine/` → `.voidzero-dvr/`

- [ ] **Step 5: Delete the unused legacy recorder copy**

```bash
git rm test_validation/audio/noAgendaTimeMachine.py
```

- [ ] **Step 6: Verify no active references remain**

```bash
grep -rniE 'no.?agenda|dvorak|natm' \
  validation/production/index.html validation/production/audio/recorderd.py validation/production/audio/start.sh \
  test_validation/playwright.config.js test_validation/monitor-fix.js test_validation/monitor-prod.js \
  test_validation/PRODUCTION_TESTING.md test_validation/tests test_validation/audio/playlist.json \
  README.md TODO.md .claude/CLAUDE.md .gitignore
```

Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add README.md TODO.md .claude/CLAUDE.md .gitignore docs/superpowers
git commit -m "rebrand: docs and remove legacy No Agenda references" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 5: Full Verification and Push

**Files:** none (verification only)

**Interfaces:**
- Consumes: Tasks 1–4
- Produces: pushed `main` matching `origin/main`

- [ ] **Step 1: Run the full local Playwright suite**

Ensure the HTTP server from Task 1 is still running (otherwise start it):

```bash
cd test_validation
python3 -m http.server 8081 &
npx playwright test --project=local --reporter=list
```

Expected: **110 passed, 1 skipped** (111 total). Stop the HTTP server afterwards.

- [ ] **Step 2: Re-run the scoped reference grep from Task 4 Step 6**

Expected: no output.

- [ ] **Step 3: Confirm the tree is clean apart from local settings**

```bash
git status --short
git log --oneline -6
```

Expected: only `.claude/settings.local.json` may remain modified; four rebrand commits atop `v1.6.7`.

- [ ] **Step 4: Push**

```bash
git push origin main
git rev-parse HEAD origin/main
```

Expected: both hashes identical.
