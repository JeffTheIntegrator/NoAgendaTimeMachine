const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const sim = require('./helpers/player-sim');

const PLAYLIST_PATH = path.join(__dirname, '..', 'audio', 'playlist.json');
const FIXTURE_MP3 = path.join(__dirname, '..', 'audio', 'test_fixture_90s.mp3');
const STALL_FIXTURE_MP3 = path.join(__dirname, '..', 'audio', 'test_fixture_6s.mp3');

function readPlaylistSegments() {
    return JSON.parse(fs.readFileSync(PLAYLIST_PATH, 'utf8')).segments;
}

test.describe('v1.6.6 Regression: playlist shrink & seamless live edge', () => {

    test.beforeEach(async ({ page }) => {
        await page.goto('index.html');
        await sim.setupConsoleCapture(page);
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        // Wait for init() to finish: segments loaded AND currentIndex set to last
        await page.waitForFunction(() =>
            window.__state.segments && window.__state.segments.length > 0 &&
            window.__state.currentIndex === window.__state.segments.length - 1);
    });

    // ── Bug A (TestResult0026/0027/xx28): playback stopped when the ──
    // ── recorder prunes an expired segment and indices shift down.  ──

    test('playlist shrink rebases currentIndex to the same segment', async ({ page }) => {
        const segs = readPlaylistSegments();
        const before = await page.evaluate(() => ({
            idx: window.__state.currentIndex,
            count: window.__state.segments.length,
            url: window.__state.segments[window.__state.currentIndex].url
        }));
        // Player starts at the last segment
        expect(before.idx).toBe(before.count - 1);

        // Serve a playlist missing the OLDEST segment (recorder retention)
        const shrunk = {
            generated_at: Date.now() / 1000 + 500,
            segments: segs.slice(1)
        };
        await page.route('**/playlist.json*', route => route.fulfill({ json: shrunk }));

        await page.waitForFunction((oldIdx) => window.__state.currentIndex !== oldIdx,
            before.idx, { timeout: 20000 });

        const after = await page.evaluate(() => ({
            idx: window.__state.currentIndex,
            count: window.__state.segments.length,
            url: window.__state.segments[window.__state.currentIndex].url
        }));
        expect(after.count).toBe(before.count - 1);
        expect(after.idx).toBe(before.idx - 1);
        // Same audio file is now at the shifted index
        expect(after.url).toBe(before.url);
        // Still last (live) segment
        expect(after.idx).toBe(after.count - 1);
    });

    test('ended on live segment after shrink reloads live — no END_OF_PLAYLIST', async ({ page }) => {
        const segs = readPlaylistSegments();
        // Force the shrink first and wait for the rebase
        await page.route('**/playlist.json*', route => route.fulfill({
            json: { generated_at: Date.now() / 1000 + 500, segments: segs.slice(1) }
        }));
        await page.waitForFunction((oldIdx) => window.__state.currentIndex !== oldIdx,
            await page.evaluate(() => window.__state.currentIndex), { timeout: 20000 });

        sim.clearLogs(page);

        // Simulate the live view ending 45s into the segment
        await page.evaluate(() => {
            const active = window.__state.usePlayerA ? window.__state.playerA : window.__state.playerB;
            Object.defineProperty(active, 'currentTime', { value: 45, configurable: true, writable: true });
            active.dispatchEvent(new Event('ended'));
        });
        await page.waitForTimeout(800);

        const logs = await sim.getLogs(page);
        expect(logs.some(l => l.includes('HANDLE_ENDED'))).toBe(true);
        expect(logs.some(l => l.includes('"isLast":true'))).toBe(true);
        expect(logs.some(l => l.includes('END_OF_PLAYLIST'))).toBe(false);
        expect(logs.some(l => l.includes('LIVE_RELOAD'))).toBe(true);

        // Live reload resumed exactly where playback ended (offset 45)
        const args = await page.evaluate(() => window.__state.lastPlaySegmentArgs);
        expect(args).toBeTruthy();
        expect(args.liveEdgeMode).toBe(true);
        expect(args.offset).toBe(45);
    });

    test('END_OF_PLAYLIST sets wait flag and auto-resumes when playlist grows', async ({ page }) => {
        const segs = readPlaylistSegments();

        // Mark the live segment final (recorder restart) and end playback on it
        await page.evaluate(() => {
            window.__state.playbackIntent = true;
            const last = window.__state.segments[window.__state.segments.length - 1];
            last.final = true;
            const active = window.__state.usePlayerA ? window.__state.playerA : window.__state.playerB;
            active.dispatchEvent(new Event('ended'));
        });
        await page.waitForFunction(() => window.__state.awaitingNewSegment === true);
        expect(await sim.getLogs(page)).toContainEqual(expect.stringContaining('END_OF_PLAYLIST'));

        // Recorder publishes a new live segment
        const last = segs[segs.length - 1];
        const grown = {
            generated_at: Date.now() / 1000 + 600,
            segments: [...segs, {
                url: 'audio/segments/track_1999999999.mp3',
                start: last.end + 1,
                end: last.end + 61,
                title: 'New Live Segment',
                final: false
            }]
        };
        await page.route('**/playlist.json*', route => route.fulfill({ json: grown }));

        await page.waitForFunction(() => {
            const logs = window.__natmLogs || [];
            return logs.some(l => l.text.includes('Auto-resuming at new live edge after playlist growth'));
        }, null, { timeout: 20000 });

        // Wait flag cleared and playback targeted the new last segment, ~30s behind its end
        expect(await page.evaluate(() => window.__state.awaitingNewSegment)).toBe(false);
        const args = await page.evaluate(() => window.__state.lastPlaySegmentArgs);
        expect(args.index).toBe(grown.segments.length - 1);
        expect(args.liveEdgeMode).toBe(true);
        expect(args.offset).toBe(30);  // (61s sidecar duration) - 30s offset
    });

    test('user navigation clears the wait flag (no surprise auto-jump)', async ({ page }) => {
        await page.evaluate(() => {
            window.__state.awaitingNewSegment = true;
            window.__state.playbackIntent = true;
        });

        const target = await page.evaluate(() => window.__state.segments[2].start);
        await sim.invokeSeekToTime(page, target);
        await page.waitForTimeout(300);

        expect(await page.evaluate(() => window.__state.awaitingNewSegment)).toBe(false);
    });

    // ── Bug B (TestResultxx28): live reload repeated/skipped audio.  ──
    // ── The seek target must equal the ended position, never a       ──
    // ── recomputed "freshDuration - 30".                             ──

    test('live reload seek target equals the ended position (no repeat, no skip)', async ({ page }) => {
        // Serve a known 90s MP3 for every segment load so METADATA_LOADED fires
        await page.route('**/audio/segments/*.mp3*', route =>
            route.fulfill({ path: FIXTURE_MP3, contentType: 'audio/mpeg' }));

        sim.clearLogs(page);

        // Clear both players' sources so the reload must perform a fresh
        // load (otherwise a preloaded view may seek in place and never fire
        // METADATA_LOADED, making the test non-deterministic).
        await page.evaluate(() => {
            window.__state.lastSeekTarget = null;
            window.__state.playerA.removeAttribute('src');
            window.__state.playerA.load();
            window.__state.playerB.removeAttribute('src');
            window.__state.playerB.load();
        });

        // End playback 45s into the live segment
        await page.evaluate(() => {
            window.__state.playbackIntent = true;
            const active = window.__state.usePlayerA ? window.__state.playerA : window.__state.playerB;
            Object.defineProperty(active, 'currentTime', { value: 45, configurable: true, writable: true });
            active.dispatchEvent(new Event('ended'));
        });

        // Wait for the reload's metadata to load and record the seek target
        await page.waitForFunction(() => window.__state.lastSeekTarget !== null,
            null, { timeout: 10000 });

        // Old buggy code computed max(45, 90-30) = 60 → skip forward 15s.
        // Correct behavior resumes at 45 exactly.
        const target = await page.evaluate(() => window.__state.lastSeekTarget);
        expect(target).toBeCloseTo(45, 1);

        // Only entries from playSegment's handler carry a "target" field;
        // the per-player state listeners log "STATE: playerB METADATA_LOADED"
        // without one.
        const metaLogs = (await sim.getLogsMatching(page, 'METADATA_LOADED'))
            .filter(l => l.includes('"target"'));
        expect(metaLogs.length).toBeGreaterThan(0);
        const targetMatch = metaLogs[metaLogs.length - 1].match(/"target":"([\d.]+)"/);
        expect(targetMatch).toBeTruthy();
        expect(parseFloat(targetMatch[1])).toBeCloseTo(45, 1);
    });

    test('short live segment resumes at the ended position (no wait when audio exists)', async ({ page }) => {
        await page.route('**/audio/segments/*.mp3*', route =>
            route.fulfill({ path: FIXTURE_MP3, contentType: 'audio/mpeg' }));

        sim.clearLogs(page);

        // End playback only 5s into a young live segment
        await page.evaluate(() => {
            window.__state.playbackIntent = true;
            const active = window.__state.usePlayerA ? window.__state.playerA : window.__state.playerB;
            Object.defineProperty(active, 'currentTime', { value: 5, configurable: true, writable: true });
            active.dispatchEvent(new Event('ended'));
        });

        // The 90s fixture has plenty of audio past position 5, so the reload
        // resumes immediately at 5 in resumeMode (no wait, no restart from 0).
        await page.waitForFunction(() => window.__state.lastPlaySegmentArgs &&
            window.__state.lastPlaySegmentArgs.offset === 5 &&
            window.__state.lastPlaySegmentArgs.resumeMode === true,
            null, { timeout: 8000 });

        const waitLogs = await sim.getLogsMatching(page, 'LIVE_RELOAD_WAIT');
        expect(waitLogs.length).toBe(0);
    });

    // ── v1.6.7: production freeze regression. ───────────────────────
    // ── Live-edge ENTRY beyond the view end must position 30s behind ──
    // ── the view end, never clamp to duration-0.5 (which collapsed   ──
    // ── playback into ~3s reload cycles with constant freezes).      ──

    test('live edge entry beyond view end positions 30s behind (no end-chasing)', async ({ page }) => {
        await page.route('**/audio/segments/*.mp3*', route =>
            route.fulfill({ path: FIXTURE_MP3, contentType: 'audio/mpeg' }));

        // Clear both players and the target probe, then go live.
        await page.evaluate(() => {
            window.__state.lastSeekTarget = null;
            window.__state.playerA.removeAttribute('src');
            window.__state.playerA.load();
            window.__state.playerB.removeAttribute('src');
            window.__state.playerB.load();
        });

        sim.clearLogs(page);
        // goLive targets sidecar-based (wall-clock) segEnd - 30, which is far
        // beyond the 90s fixture's duration — exactly like production where the
        // sidecar exceeds the file's actual audio by reconnection gaps.
        await page.evaluate(() => window.goLive());

        await page.waitForFunction(() => window.__state.lastSeekTarget !== null,
            null, { timeout: 10000 });

        // Buggy v1.6.6 behavior: min(offset, duration-0.5) = 89.5 → chase the
        // end → 0.5s cycles. Correct: 90 - 30 = 60.
        const target = await page.evaluate(() => window.__state.lastSeekTarget);
        expect(target).toBeCloseTo(60, 1);

        const metaLogs = (await sim.getLogsMatching(page, 'METADATA_LOADED'))
            .filter(l => l.includes('"target"'));
        expect(metaLogs.length).toBeGreaterThan(0);
        const targetMatch = metaLogs[metaLogs.length - 1].match(/"target":"([\d.]+)"/);
        expect(targetMatch).toBeTruthy();
        expect(parseFloat(targetMatch[1])).toBeCloseTo(60, 1);
    });

    test('stalled recorder: resume waits and retries instead of tight reload loops', async ({ page }) => {
        // 6s fixture: resuming at 5s leaves < 2s of new audio → stall path
        await page.route('**/audio/segments/*.mp3*', route =>
            route.fulfill({ path: STALL_FIXTURE_MP3, contentType: 'audio/mpeg' }));

        sim.clearLogs(page);

        // Clear both players so the resume performs a fresh load of the
        // 6s fixture (otherwise a preloaded real view may seek in place
        // and never reach the stall check).
        await page.evaluate(() => {
            window.__state.playerA.removeAttribute('src');
            window.__state.playerA.load();
            window.__state.playerB.removeAttribute('src');
            window.__state.playerB.load();
        });

        await page.evaluate(() => {
            window.__state.playbackIntent = true;
            const active = window.__state.usePlayerA ? window.__state.playerA : window.__state.playerB;
            Object.defineProperty(active, 'currentTime', { value: 5, configurable: true, writable: true });
            active.dispatchEvent(new Event('ended'));
        });

        // Wait for the stall wait log
        await page.waitForFunction(() => {
            const logs = window.__natmLogs || [];
            return logs.some(l => l.text.includes('LIVE_RELOAD_WAIT'));
        }, null, { timeout: 8000 });

        const waitLogs = await sim.getLogsMatching(page, 'LIVE_RELOAD_WAIT');
        expect(waitLogs.length).toBeGreaterThan(0);
        const status = await sim.getStatusText(page);
        expect(status).toContain('Waiting for live segment');

        // The retry (after ~3s) resumes at the same position in resumeMode
        await page.waitForFunction(() => {
            const a = window.__state.lastPlaySegmentArgs;
            return a && a.offset === 5 && a.resumeMode === true;
        }, null, { timeout: 10000 });
    });
});
