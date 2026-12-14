/**
 * TODO Task 17: 120 seconds of random bidirectional skipping.
 * Extended stress test with additional regression guards:
 * - Bug 4 guard: MP3 segment request count (infinite reload loop detection)
 * - Polling guard: playlist.json request cap
 * - Recovery guard: per-player recovery counter cap
 *
 * Run: NATM_BASE_URL=https://alertcraft.com/noAgendaTimeMachine npx playwright test --project=production production/task17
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
    randomTransportAction,
    navigateToMiddle,
    formatSampleDump,
} = require('../helpers/playback-monitor');

test.setTimeout(240000);

test('Task 17: 120 seconds random bidirectional skipping — no anomalies, no reload loops', async ({ page }) => {
    // ── Request counters (Bug 4 guard) ────────────────────────
    let mp3RequestCount = 0;
    let playlistRequestCount = 0;

    page.on('request', req => {
        const pathname = new URL(req.url()).pathname;
        if (pathname.includes('/audio/segments/') && pathname.endsWith('.mp3')) {
            mp3RequestCount++;
        }
        if (pathname.endsWith('playlist.json') || pathname.includes('playlist.json?')) {
            playlistRequestCount++;
        }
    });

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
    const duration = 120000; // 120 seconds

    // Main loop
    while (Date.now() - startTime < duration) {
        const sample = await samplePlayback(page);
        samples.push(sample);

        // Every ~4s, perform a random action (target 30 actions)
        if (actionCount < 30 && samples.length % 2 === 0) {
            const result = await randomTransportAction(page);
            actionTimestamps.push(result.t);
            actionCount++;
        }

        await page.waitForTimeout(2000);
    }

    // Wait 2s for settling
    await page.waitForTimeout(2000);

    // Collect logs and final state
    const entries = await getLogEntries(page);
    const finalState = await getAppState(page);

    // Also check recovery counts
    const recoveryState = await page.evaluate(() => {
        const rc = window.__state.recoveryCounts;
        return {
            playerA: rc ? (rc.get('playerA') || 0) : 0,
            playerB: rc ? (rc.get('playerB') || 0) : 0,
        };
    });

    // ── Assertions ────────────────────────────────────────────
    const failures = [];

    // 1. Smooth series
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

    // 3. PlaybackIntent
    if (!finalState.playbackIntent) {
        failures.push('playbackIntent is false at end of test');
    }

    // 4. Valid index
    if (finalState.currentIndex < 0 || finalState.currentIndex >= finalState.segmentsCount) {
        failures.push(`currentIndex out of range: ${finalState.currentIndex}/${finalState.segmentsCount}`);
    }

    // 5. Bug 4 guard: MP3 segment requests must not explode
    const maxMp3Requests = actionCount + 25; // generous headroom
    if (mp3RequestCount > maxMp3Requests) {
        failures.push(
            `BUG 4 GUARD: ${mp3RequestCount} MP3 segment requests (max expected: ${maxMp3Requests}). ` +
            `Infinite reload loop suspected — check handleEnded/switchPlayer logic.`
        );
    }

    // 6. Polling guard: playlist.json requests
    const maxPlaylistRequests = 40; // adaptive polling caps at 60s interval
    if (playlistRequestCount > maxPlaylistRequests) {
        failures.push(
            `POLLING GUARD: ${playlistRequestCount} playlist.json requests (max expected: ${maxPlaylistRequests})`
        );
    }

    // 7. Recovery guard
    if (recoveryState.playerA > 3) {
        failures.push(`RECOVERY GUARD: playerA recovery count = ${recoveryState.playerA} (max 3)`);
    }
    if (recoveryState.playerB > 3) {
        failures.push(`RECOVERY GUARD: playerB recovery count = ${recoveryState.playerB} (max 3)`);
    }

    // 8. At least 25/30 actions executed
    if (actionCount < 25) {
        failures.push(`Only ${actionCount}/30 actions executed (minimum 25 required)`);
    }

    // ── Report ────────────────────────────────────────────────
    if (failures.length > 0) {
        const dump = [
            `\n=== TASK 17 FAILURE REPORT ===`,
            ``,
            `Actions performed: ${actionCount}/30`,
            `MP3 requests: ${mp3RequestCount} (max allowed: ${maxMp3Requests})`,
            `Playlist requests: ${playlistRequestCount} (max allowed: ${maxPlaylistRequests})`,
            `Recovery counts: playerA=${recoveryState.playerA} playerB=${recoveryState.playerB}`,
            ``,
            `Failures (${failures.length}):`,
            ...failures.map((f, i) => `  ${i + 1}. ${f}`),
            ``,
            `Final state: idx=${finalState.currentIndex}/${finalState.segmentsCount - 1} intent=${finalState.playbackIntent} lrc=${finalState.liveReloadCount}`,
            ``,
            `Sample series (${samples.filter(Boolean).length} samples):`,
            formatSampleDump(samples),
            ``,
            suspiciousLogs.length > 0 ? `Suspicious logs (${suspiciousLogs.length}):\n` + suspiciousLogs.map(l => `  [${l.method}] ${l.text}`).join('\n') : '',
            ``,
            `===========================`,
        ].join('\n');
        expect(failures).toEqual([]);
    }
});
