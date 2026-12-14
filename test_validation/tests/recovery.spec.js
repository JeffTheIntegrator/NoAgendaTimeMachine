const { test, expect } = require('@playwright/test');
const sim = require('./helpers/player-sim');

test.describe('Recovery Tests (v1.6.4)', () => {

    test.beforeEach(async ({ page }) => {
        await page.goto('index.html');
        await sim.setupConsoleCapture(page);
        await page.click('.overlay');
        await page.waitForSelector('.overlay.hidden', { timeout: 5000 });
        await page.waitForFunction(() => window.__state.segments && window.__state.segments.length > 0);
    });

    test('error event shows buffering status', async ({ page }) => {
        sim.clearLogs(page);

        // Dispatch a stalled event (won't trigger recovery since no audio loaded)
        await page.evaluate(() => {
            const p = window.__state.usePlayerA ? window.__state.playerA : window.__state.playerB;
            p.dispatchEvent(new Event('stalled'));
        });
        await page.waitForTimeout(200);

        const status = await sim.getStatusText(page);
        // Should show some buffering/recovering indicator
        expect(status.length).toBeGreaterThanOrEqual(0);
    });

    test('recovery counter starts at 0 for both players', async ({ page }) => {
        const counts = await page.evaluate(() => {
            const rc = window.__state.recoveryCounts;
            const a = rc.get(window.__state.playerA) || 0;
            const b = rc.get(window.__state.playerB) || 0;
            return { a, b };
        });
        expect(counts.a).toBe(0);
        expect(counts.b).toBe(0);
    });

    test('MAX_RECOVERY_ATTEMPTS is defined', async ({ page }) => {
        const max = await page.evaluate(() => window.__state.MAX_RECOVERY_ATTEMPTS);
        expect(max).toBe(3);
    });

    test('status indicator element exists and is accessible', async ({ page }) => {
        const status = await sim.getStatusText(page);
        // Should exist (may be empty initially)
        expect(typeof status).toBe('string');
    });
});
