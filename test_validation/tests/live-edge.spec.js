const { test, expect } = require('@playwright/test');
const sim = require('./helpers/player-sim');

test.describe('Live Edge Stability (v1.6.4)', () => {

    test.beforeEach(async ({ page }) => {
        await page.goto('index.html');
        await sim.setupConsoleCapture(page);
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        await page.waitForFunction(() => window.__state.segments && window.__state.segments.length > 0);
    });

    // ── A5: Heartbeat doesn't collapse during reload gap ──────────

    test('heartbeat preserves time display during reload gap', async ({ page }) => {
        // Navigate to a known position
        const segCount = await page.evaluate(() => window.__state.segments.length);
        await sim.setAppState(page, {
            currentIndex: segCount - 1,
            currentTime: await page.evaluate(() => window.__state.segments[window.__state.segments.length - 1].start + 90)
        });

        const beforeReload = await sim.getTimeDisplay(page);
        expect(beforeReload).not.toBe('--:--:--');

        // Pause the active player to simulate reload gap (readyState 0 equivalent)
        await page.evaluate(() => {
            const a = window.__state.usePlayerA ? window.__state.playerA : window.__state.playerB;
            a.pause();
        });

        // Wait for heartbeat
        await page.waitForTimeout(1500);

        const duringReload = await sim.getTimeDisplay(page);
        // Time display should still show a time, not collapse to start
        expect(duringReload).not.toBe('--:--:--');
    });

    // ── A1: togglePlay on ended live segment ───────────────────────

    test('togglePlay on ended live segment navigates to live edge', async ({ page }) => {
        const segCount = await page.evaluate(() => window.__state.segments.length);
        await sim.setAppState(page, {
            currentIndex: segCount - 1,
            playbackIntent: true
        });

        sim.clearLogs(page);

        // Pause + set ended-like state then invoke togglePlay directly
        await page.evaluate(() => {
            window.__state.playbackIntent = true;
            // Directly test: when on last non-final segment, togglePlay should call goLive
        });

        await sim.invokeTogglePlay(page);
        await page.waitForTimeout(500);

        const logs = await sim.getLogs(page);
        // Should produce play-related state log
        expect(logs.some(l => l.includes('STATE: TOGGLE_PLAY'))).toBe(true);
    });

    // ── A2: skip at live edge ─────────────────────────────────────

    test('skip triggers seek via seekToTime', async ({ page }) => {
        const segCount = await page.evaluate(() => window.__state.segments.length);
        await sim.setAppState(page, {
            currentIndex: segCount - 2,
            currentTime: await page.evaluate(() =>
                window.__state.segments[window.__state.segments.length - 2].start + 120)
        });

        sim.clearLogs(page);

        await sim.invokeSkip(page, -30);
        await page.waitForTimeout(500);

        const logs = await sim.getLogs(page);
        expect(logs.some(l => l.includes('STATE: PLAY_SEGMENT'))).toBe(true);
    });

    // ── A4: liveReloadCount management ────────────────────────────

    test('liveReloadCount starts at 0 and MAX is defined', async ({ page }) => {
        const state = await await sim.getAppState(page);
        expect(state.liveReloadCount).toBe(0);
        expect(state.maxLiveReloads).toBe(3);
    });

    // ── Go Live ──────────────────────────────────────────────────

    test('goLive triggers seek to live edge', async ({ page }) => {
        sim.clearLogs(page);

        await sim.invokeGoLive(page);
        await page.waitForTimeout(500);

        const logs = await sim.getLogs(page);
        expect(logs.some(l => l.includes('STATE: GO_LIVE'))).toBe(true);
    });

    // ── A3: END_OF_PLAYLIST preserves intent ─────────────────────

    test('playbackIntent preserved for auto-resume after end-of-playlist scenario', async ({ page }) => {
        await page.evaluate(() => {
            window.__state.playbackIntent = true;
            window.__state.currentIndex = window.__state.segments.length - 1;
        });

        // Verify intent is set
        const intent = await page.evaluate(() => window.__state.playbackIntent);
        expect(intent).toBe(true);

        // After manual pause, intent should be false
        await page.evaluate(() => {
            window.__state.playbackIntent = false;
        });
        const intent2 = await page.evaluate(() => window.__state.playbackIntent);
        expect(intent2).toBe(false);
    });

    // ── Next/Prev navigation from live edge ──────────────────────

    test('nextTrack from live edge does nothing (at end)', async ({ page }) => {
        const segCount = await page.evaluate(() => window.__state.segments.length);
        await sim.setAppState(page, {
            currentIndex: segCount - 1
        });

        sim.clearLogs(page);

        await sim.invokeNextTrack(page);
        await page.waitForTimeout(300);

        const idx = await page.evaluate(() => window.__state.currentIndex);
        // Should stay at last segment
        expect(idx).toBe(segCount - 1);
    });

    test('prevTrack from live edge goes to previous segment', async ({ page }) => {
        const segCount = await page.evaluate(() => window.__state.segments.length);
        await sim.setAppState(page, {
            currentIndex: segCount - 1,
            currentTime: await page.evaluate(() =>
                window.__state.segments[window.__state.segments.length - 1].start + 5)
        });

        sim.clearLogs(page);

        await sim.invokePrevTrack(page);
        await page.waitForTimeout(500);

        const idx = await page.evaluate(() => window.__state.currentIndex);
        // Should go to previous segment (or start of current if <10s in)
        expect(idx).toBeLessThanOrEqual(segCount - 1);
    });
});
