/**
 * TODO Task 15: 30-second live-edge soak.
 * Validates that playback at the live edge is smooth — no pauses, jumps,
 * or suspicious log messages — for a sustained 30-second window.
 *
 * This replaces the manual validation task from TODO.md.
 *
 * Run: NATM_BASE_URL=https://alertcraft.com/noAgendaTimeMachine npx playwright test --project=production production/task15
 */

const { test, expect } = require('@playwright/test');
const {
    setupConsoleCapture,
    getLogEntries,
    getAppState,
} = require('../helpers/player-sim');
const {
    samplePlayback,
    collectAnomalies,
    assertSmoothSeries,
    formatSampleDump,
} = require('../helpers/playback-monitor');

test.setTimeout(150000);

test('Task 15: 30 seconds at live edge — no pauses, jumps, or anomalies', async ({ page }) => {
    await page.goto('index.html');
    await setupConsoleCapture(page);

    // Dismiss overlay (may already be hidden from a previous session)
    const overlay = page.locator('#overlay');
    const isOverlayDisplayed = await overlay.evaluate(el =>
        window.getComputedStyle(el).display !== 'none'
    );
    if (isOverlayDisplayed) {
        await overlay.click();
    }

    // Wait for segments
    await page.waitForFunction(
        () => window.__state && window.__state.segments && window.__state.segments.length > 0,
        { timeout: 30000 }
    );

    // Check if stream is actually live
    const isLive = await page.evaluate(() => {
        const segs = window.__state.segments;
        return segs.length > 0 && segs[segs.length - 1].final === false;
    });

    if (!isLive) {
        test.skip(true, 'Stream is not currently live (last segment final=true) — live-edge test not applicable');
        return;
    }

    // Click Live button to navigate to live edge
    await page.locator('#live-btn').click();

    // Wait until we're at the last segment with playbackIntent
    await page.waitForFunction(
        () => {
            const s = window.__state;
            return s.playbackIntent && s.currentIndex === s.segments.length - 1;
        },
        { timeout: 30000 }
    );

    // Let playback settle for 2s at the live edge
    await page.waitForTimeout(2000);

    // Record samples every 2s for ~30s (15 samples)
    const samples = [];
    for (let i = 0; i < 15; i++) {
        const sample = await samplePlayback(page);
        samples.push(sample);
        await page.waitForTimeout(2000);
    }

    // Collect logs
    const entries = await getLogEntries(page);

    // ── Assertions ────────────────────────────────────────────
    const failures = [];

    // 1. Smooth series at live edge
    const smoothResult = assertSmoothSeries(samples, { atLiveEdge: true });
    if (!smoothResult.passed) {
        failures.push(...smoothResult.failures);
    }

    // 2. No suspicious logs
    const { suspiciousLogs, unexpectedWarns } = collectAnomalies(entries);
    if (suspiciousLogs.length > 0) {
        failures.push(
            `Suspicious log entries (${suspiciousLogs.length}):\n` +
            suspiciousLogs.map(l => `  [${l.method}] ${l.text}`).join('\n')
        );
    }
    if (unexpectedWarns.length > 0) {
        failures.push(
            `Unexpected warnings (${unexpectedWarns.length}):\n` +
            unexpectedWarns.map(l => `  ${l.text}`).join('\n')
        );
    }

    // 3. LiveReloadCount should not max out
    const maxLrc = Math.max(...samples.filter(Boolean).map(s => s.liveReloadCount));
    if (maxLrc >= 3) {
        failures.push(`liveReloadCount reached ${maxLrc} (MAX_LIVE_RELOADS=3)`);
    }

    // ── Report ────────────────────────────────────────────────
    if (failures.length > 0) {
        const dump = [
            `\n=== TASK 15 FAILURE REPORT ===`,
            ``,
            `Failures (${failures.length}):`,
            ...failures.map((f, i) => `  ${i + 1}. ${f}`),
            ``,
            `Sample series (${samples.filter(Boolean).length} samples):`,
            formatSampleDump(samples),
            ``,
            suspiciousLogs.length > 0 ? `Suspicious logs (${suspiciousLogs.length}):\n` + suspiciousLogs.map(l => `  [${l.method}] ${l.text}`).join('\n') : '',
            ``,
            `===========================`,
        ].join('\n');
        expect(failures).toEqual([]); // will print the dump on failure
    }
});
