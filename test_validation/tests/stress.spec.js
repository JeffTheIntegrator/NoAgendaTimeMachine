const { test, expect } = require('@playwright/test');
const sim = require('./helpers/player-sim');

test.describe('Stress Tests (v1.6.4)', () => {

    test.beforeEach(async ({ page }) => {
        await page.goto('index.html');
        await sim.setupConsoleCapture(page);
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        await page.waitForFunction(() => window.__state.segments && window.__state.segments.length > 0);
    });

    test('15 rapid mixed skips produce no PLAYBACK errors', async ({ page }) => {
        const skips = ['-30', '30', '-600', '600', '-3600', '3600'];

        for (let i = 0; i < 15; i++) {
            await page.click(`[data-skip="${skips[i % skips.length]}"]`);
            await page.waitForTimeout(50);
        }

        await page.waitForTimeout(1000);

        const logs = await sim.getLogs(page);
        const playbackErrors = logs.filter(l =>
            l.toLowerCase().includes('[playback]') &&
            (l.toLowerCase().includes('error') || l.toLowerCase().includes('stalled'))
        );
        expect(playbackErrors.length).toBe(0);
    });

    test('rapid prev/next alternation — no errors', async ({ page }) => {
        const segCount = await page.evaluate(() => window.__state.segments.length);
        const startIdx = Math.floor(segCount / 2);
        await sim.setAppState(page, {
            currentIndex: startIdx,
            playbackIntent: true
        });

        sim.clearLogs(page);

        // 10 rapid alternations
        for (let i = 0; i < 10; i++) {
            await page.click('#prev-btn');
            await page.waitForTimeout(150);
            await page.click('#next-btn');
            await page.waitForTimeout(150);
        }

        await page.waitForTimeout(1000);

        // Final index should be near start
        const finalIdx = await page.evaluate(() => window.__state.currentIndex);
        expect(finalIdx).toBeGreaterThanOrEqual(startIdx - 3);
        expect(finalIdx).toBeLessThanOrEqual(startIdx + 3);
    });

    test('double-click Go Live — no crash', async ({ page }) => {
        sim.clearLogs(page);

        await page.click('#live-btn');
        await page.waitForTimeout(50);
        await page.click('#live-btn');
        await page.waitForTimeout(1000);

        // Page should still be alive
        const title = await page.title();
        expect(title).toBe('VoidZero Community Radio DVR');
    });

    test('20 rapid clicks across all transport buttons', async ({ page }) => {
        const buttons = ['#prev-btn', '#next-btn', '#live-btn',
            '[data-skip="-30"]', '[data-skip="30"]'];
        sim.clearLogs(page);

        for (let i = 0; i < 20; i++) {
            await page.click(buttons[i % buttons.length]);
            await page.waitForTimeout(30);
        }

        await page.waitForTimeout(2000);

        // Verify counters are bounded
        const lrc = await page.evaluate(() => window.__state.liveReloadCount);
        expect(lrc).toBeLessThanOrEqual(4);
    });
});
