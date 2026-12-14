/**
 * TODO Task 16: 60 seconds of random track skipping.
 * Validates that playback remains stable while randomly skipping back and forth
 * across tracks. Monitors for unusual log messages, playback stopping,
 * or playing at the wrong time.
 *
 * This replaces the manual validation task from TODO.md.
 *
 * Run: NATM_BASE_URL=https://alertcraft.com/noAgendaTimeMachine npx playwright test --project=production production/task16
 */

const { test, expect } = require('@playwright/test');
const {
    setupConsoleCapture,
    getLogEntries,
    getAppState,
    invokeTogglePlay,
} = require('../helpers/player-sim');
const {
    samplePlayback,
    collectAnomalies,
    assertSmoothSeries,
    randomTransportAction,
    navigateToMiddle,
    formatSampleDump,
} = require('../helpers/playback-monitor');

test.setTimeout(150000);

test('Task 16: 60 seconds random track skipping — no anomalies, playback stable', async ({ page }) => {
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

    // Navigate to middle to avoid live edge
    await navigateToMiddle(page);
    await page.waitForTimeout(1500);

    const actionTimestamps = [];
    const samples = [];
    let actionCount = 0;
    const startTime = Date.now();
    const duration = 60000; // 60 seconds

    // Main loop: alternate between sampling and actions
    while (Date.now() - startTime < duration) {
        // Take a sample
        const sample = await samplePlayback(page);
        samples.push(sample);

        // Every ~4s, perform a random action
        if (actionCount < 15 && samples.length % 2 === 0) {
            const result = await randomTransportAction(page);
            actionTimestamps.push(result.t);
            actionCount++;
        }

        await page.waitForTimeout(2000);
    }

    // Wait 2s for settling after last action
    await page.waitForTimeout(2000);

    // Collect logs
    const entries = await getLogEntries(page);
    const finalState = await getAppState(page);

    // ── Assertions ────────────────────────────────────────────
    const failures = [];

    // 1. Smooth series (excluding action-adjacent samples)
    const smoothResult = assertSmoothSeries(samples, { actionTimestamps });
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

    // 3. PlaybackIntent should still be true at end
    if (!finalState.playbackIntent) {
        failures.push('playbackIntent is false at end of test — playback stopped');
    }

    // 4. Current index should be valid
    if (finalState.currentIndex < 0 || finalState.currentIndex >= finalState.segmentsCount) {
        failures.push(
            `currentIndex out of range: ${finalState.currentIndex} (segments: ${finalState.segmentsCount})`
        );
    }

    // 5. At least 12 of 15 actions should have executed
    const userActionCount = entries.filter(e => e.text.includes('[USER]') || e.text.includes('STATE: PLAY_SEGMENT')).length;
    if (actionCount < 12) {
        failures.push(`Only ${actionCount}/15 actions executed (minimum 12 required)`);
    }

    // ── Report ────────────────────────────────────────────────
    if (failures.length > 0) {
        const dump = [
            `\n=== TASK 16 FAILURE REPORT ===`,
            ``,
            `Actions performed: ${actionCount}/15`,
            `User-action log lines: ${userActionCount}`,
            ``,
            `Failures (${failures.length}):`,
            ...failures.map((f, i) => `  ${i + 1}. ${f}`),
            ``,
            `Final state: idx=${finalState.currentIndex}/${finalState.segmentsCount - 1} intent=${finalState.playbackIntent} lrc=${finalState.liveReloadCount}`,
            ``,
            `Sample series (${samples.filter(Boolean).length} samples):`,
            formatSampleDump(samples),
            ``,
            `Action timestamps: ${actionTimestamps.map(t => new Date(t).toISOString().substr(11, 12)).join(', ')}`,
            ``,
            suspiciousLogs.length > 0 ? `Suspicious logs (${suspiciousLogs.length}):\n` + suspiciousLogs.map(l => `  [${l.method}] ${l.text}`).join('\n') : '',
            ``,
            `===========================`,
        ].join('\n');
        expect(failures).toEqual([]);
    }
});
