const { test, expect } = require('@playwright/test');
const sim = require('./helpers/player-sim');

test.describe('Skip Button Functional Tests (v1.6.4)', () => {

    test.beforeEach(async ({ page }) => {
        await page.goto('index.html');
        await sim.setupConsoleCapture(page);
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        await page.waitForFunction(() => window.__state.segments && window.__state.segments.length > 0);
    });

    test('all 6 jump buttons trigger PLAY_SEGMENT', async ({ page }) => {
        const buttons = ['-30', '-600', '-3600', '30', '600', '3600'];
        const results = [];

        for (const skip of buttons) {
            sim.clearLogs(page);
            await page.click(`[data-skip="${skip}"]`);
            await page.waitForTimeout(500);

            const logs = await sim.getLogs(page);
            results.push({
                skip,
                hasPlaySegment: logs.some(l => l.includes('STATE: PLAY_SEGMENT'))
            });
        }

        // Verify all 6 triggered a seek
        const failed = results.filter(r => !r.hasPlaySegment);
        expect(failed).toEqual([]);
    });

    test('rapid -1h clicks all trigger seeks (TR 0020)', async ({ page }) => {
        // Move to position with room for multiple -1h
        const segCount = await page.evaluate(() => window.__state.segments.length);
        if (segCount > 5) {
            await sim.setAppState(page, {
                currentIndex: segCount - 3,
                currentTime: await page.evaluate(() =>
                    window.__state.segments[window.__state.segments.length - 3].start + 30)
            });
        }

        const seekCounts = [];
        for (let i = 0; i < 3; i++) {
            sim.clearLogs(page);
            await page.click('[data-skip="-3600"]');
            await page.waitForTimeout(500);
            const logs = await sim.getLogs(page);
            seekCounts.push(logs.filter(l => l.includes('STATE: PLAY_SEGMENT')).length);
        }

        // Each click should produce at least 1 PLAY_SEGMENT
        expect(seekCounts.every(c => c >= 1)).toBe(true);
    });

    test('skip while paused does not change playbackIntent to true', async ({ page }) => {
        await page.evaluate(() => {
            window.__state.playbackIntent = false;
        });

        sim.clearLogs(page);

        await page.click('[data-skip="-30"]');
        await page.waitForTimeout(500);

        const intent = await page.evaluate(() => window.__state.playbackIntent);
        // Seek should not force play if user was paused
        expect(intent).toBe(false);
    });
});
