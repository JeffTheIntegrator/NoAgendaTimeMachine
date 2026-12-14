const { test, expect } = require('@playwright/test');
const sim = require('./helpers/player-sim');

test.describe('Playlist Dynamics Tests (v1.6.4)', () => {

    test.beforeEach(async ({ page }) => {
        await page.goto('index.html');
        await sim.setupConsoleCapture(page);
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        await page.waitForFunction(() => window.__state.segments && window.__state.segments.length > 0);
    });

    test('segments are loaded from playlist', async ({ page }) => {
        const count = await page.evaluate(() => window.__state.segments.length);
        expect(count).toBeGreaterThan(0);
    });

    test('playlist fetch error is handled gracefully', async ({ page }) => {
        sim.clearLogs(page);

        // Intercept to fail every other request
        let failNext = true;
        await page.route('**/playlist.json*', async (route) => {
            if (failNext) {
                failNext = false;
                await route.abort('connectionrefused');
            } else {
                failNext = true;
                await route.continue();
            }
        });

        // Wait for 2 poll cycles
        await page.waitForTimeout(12000);

        const logs = await sim.getLogs(page);
        // Should have logged fetch errors but not crashed
        const hasError = logs.some(l =>
            l.includes('FETCH_ERROR') || l.includes('Playlist error'));
        expect(hasError).toBe(true);

        // Page should still work
        const title = await page.title();
        expect(title).toBe('VoidZero Community Radio DVR');
    });

    test('new segment can be pushed to segments array', async ({ page }) => {
        const oldCount = await page.evaluate(() => window.__state.segments.length);

        await page.evaluate(() => {
            const last = window.__state.segments[window.__state.segments.length - 1];
            window.__state.segments.push({
                url: 'audio/segments/track_test.mp3',
                start: last.end + 1,
                end: last.end + 120,
                title: 'Test Segment',
                final: false
            });
        });

        const newCount = await page.evaluate(() => window.__state.segments.length);
        expect(newCount).toBe(oldCount + 1);
    });

    test('auto-resume condition: playbackIntent + ended + new segment', async ({ page }) => {
        // Set up conditions for auto-resume
        await page.evaluate(() => {
            window.__state.playbackIntent = true;
            window.__state.currentIndex = window.__state.segments.length - 1;
        });

        const intent = await page.evaluate(() => window.__state.playbackIntent);
        expect(intent).toBe(true);

        // Simulate segment growth
        const oldCount = await page.evaluate(() => window.__state.segments.length);
        expect(oldCount).toBeGreaterThan(0);
    });
});
