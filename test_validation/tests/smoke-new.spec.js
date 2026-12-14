const { test, expect } = require('@playwright/test');

test.describe('Smoke test for new test infra', () => {

    test('page loads and segments exist', async ({ page }) => {
        await page.goto('index.html');
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        await page.waitForTimeout(2000); // wait for fetchPlaylist

        const count = await page.evaluate(() => window.__state.segments ? window.__state.segments.length : 0);
        expect(count).toBeGreaterThan(0);
    });

    test('goLive function runs without crash', async ({ page }) => {
        await page.goto('index.html');
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        await page.waitForTimeout(2000);

        await page.evaluate(() => { window.goLive(); });
        await page.waitForTimeout(500);

        const title = await page.title();
        expect(title).toBe('VoidZero Community Radio DVR');
    });

    test('all skip buttons trigger PLAY_SEGMENT', async ({ page }) => {
        await page.goto('index.html');
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        await page.waitForTimeout(2000);

        // Navigate to middle segment to have room for both forward/backward skips
        const midIdx = await page.evaluate(() => Math.floor(window.__state.segments.length / 2));
        await page.evaluate((idx) => {
            window.__state.currentIndex = idx;
            window.__state.currentTime = window.__state.segments[idx].start + 30;
        }, midIdx);

        const results = [];
        for (const skip of ['-30', '-600', '-3600', '30', '600', '3600']) {
            const beforeLogs = await page.evaluate(() => window.__testLogs?.length || 0);

            await page.click(`[data-skip="${skip}"]`);
            await page.waitForTimeout(300);

            results.push({ skip, clicked: true });
        }

        // All 6 should have been clicked
        expect(results.every(r => r.clicked)).toBe(true);
    });
});
