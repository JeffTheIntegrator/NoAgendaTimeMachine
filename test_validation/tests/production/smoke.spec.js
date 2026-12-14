/**
 * Production smoke test — deployment health check.
 * Validates that the deployed VoidZero Community Radio DVR at VZ_BASE_URL is alive,
 * serving a live playlist, and functional at a basic level.
 *
 * Run: VZ_BASE_URL=https://alertcraft.com/voidZeroStream npx playwright test --project=production production/smoke
 */

const { test, expect } = require('@playwright/test');

const EXPECTED_VERSION = 'v1.6.7';

test.describe('Production Smoke Tests', () => {

    test('1. Page loads, overlay click works, segments appear', async ({ page }) => {
        test.setTimeout(60000);
        await page.goto('index.html');
        await expect(page).toHaveTitle('VoidZero Community Radio DVR');

        // Click overlay to start (it may already have class "hidden" from a
        // previous session — only click if it's actually displayed)
        const overlay = page.locator('#overlay');
        const isOverlayDisplayed = await overlay.evaluate(el =>
            window.getComputedStyle(el).display !== 'none'
        );
        if (isOverlayDisplayed) {
            await overlay.click();
        }

        // Wait for segments to load (real network, generous timeout)
        await page.waitForFunction(
            () => window.__state && window.__state.segments && window.__state.segments.length > 0,
            { timeout: 30000 }
        );

        const count = await page.evaluate(() => window.__state.segments.length);
        expect(count).toBeGreaterThan(0);
    });

    test('2. Deployed version matches expected', async ({ page }) => {
        await page.goto('index.html');
        const versionText = await page.locator('.version-info').textContent();
        expect(versionText.trim()).toBe(EXPECTED_VERSION);
    });

    test('3. Playlist is live and fresh', async ({ page }) => {
        await page.goto('index.html');
        // Wait for segments
        await page.waitForFunction(
            () => window.__state && window.__state.segments && window.__state.segments.length > 0,
            { timeout: 30000 }
        );

        const status = await page.evaluate(() => {
            const segs = window.__state.segments;
            const last = segs[segs.length - 1];
            const now = Date.now() / 1000;
            return {
                count: segs.length,
                lastFinal: last.final,
                lastEnd: last.end,
                ageHours: (now - last.end) / 3600,
            };
        });

        // At least 5 segments
        expect(status.count).toBeGreaterThanOrEqual(5);

        // Last segment should be live (not final)
        expect(status.lastFinal).toBe(false);

        // Last segment end should be within 24 hours
        expect(status.ageHours).toBeLessThan(24);
    });

    test('4. No console errors or page errors during load', async ({ page }) => {
        const errors = [];
        page.on('pageerror', err => errors.push(`PAGE: ${err.message}`));
        page.on('console', msg => {
            if (msg.type() === 'error') errors.push(`CONSOLE: ${msg.text()}`);
        });

        await page.goto('index.html');
        // Wait for overlay then click
        const overlay = page.locator('#overlay');
        await expect(overlay).toBeVisible({ timeout: 10000 });
        await overlay.click();

        // Give time for initial playlist fetch and any startup errors
        await page.waitForTimeout(3000);

        // Filter out known benign errors (AbortError from navigation during load is expected)
        const realErrors = errors.filter(e => !e.includes('AbortError'));
        expect(realErrors).toEqual([]);
    });

    test('5. All transport controls clickable without errors', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', err => pageErrors.push(err.message));

        await page.goto('index.html');
        const overlay = page.locator('#overlay');
        await expect(overlay).toBeVisible({ timeout: 10000 });
        await overlay.click();

        // Wait for segments
        await page.waitForFunction(
            () => window.__state && window.__state.segments && window.__state.segments.length > 0,
            { timeout: 30000 }
        );

        // Click all skip buttons
        const skipButtons = page.locator('[data-skip]');
        const skipCount = await skipButtons.count();
        for (let i = 0; i < skipCount; i++) {
            await skipButtons.nth(i).click();
            await page.waitForTimeout(100);
        }

        // Click transport buttons
        await page.locator('#prev-btn').click();
        await page.waitForTimeout(100);
        await page.locator('#next-btn').click();
        await page.waitForTimeout(100);
        await page.locator('#play-btn').click();
        await page.waitForTimeout(100);
        await page.locator('#live-btn').click();
        await page.waitForTimeout(100);

        // Hamburger
        await page.locator('#hamburger-btn').click();
        await page.waitForTimeout(200);
        await page.locator('#hamburger-btn').click();

        // Page should still be functional
        await expect(page).toHaveTitle('VoidZero Community Radio DVR');
        expect(pageErrors).toEqual([]);
    });

    test('6. Time and date display populated', async ({ page }) => {
        await page.goto('index.html');
        const overlay = page.locator('#overlay');
        await expect(overlay).toBeVisible({ timeout: 10000 });
        await overlay.click();

        // Wait for time display to populate (heartbeat fires every 1s)
        await page.waitForFunction(
            () => {
                const td = document.getElementById('time-display');
                return td && td.textContent !== '--:--:--' && td.textContent.trim() !== '';
            },
            { timeout: 15000 }
        );

        const timeText = await page.locator('#time-display').textContent();
        expect(timeText).toMatch(/(AM|PM|Noon|Midnight)/);

        const dateText = await page.locator('#date-display').textContent();
        expect(dateText.trim().length).toBeGreaterThan(0);
    });

    test('7. Current segment is fetchable', async ({ page }) => {
        await page.goto('index.html');
        const overlay = page.locator('#overlay');
        await expect(overlay).toBeVisible({ timeout: 10000 });
        await overlay.click();

        await page.waitForFunction(
            () => window.__state && window.__state.segments && window.__state.segments.length > 0,
            { timeout: 30000 }
        );

        const status = await page.evaluate(async () => {
            const segs = window.__state.segments;
            // Try the last segment URL
            const lastUrl = segs[segs.length - 1].url;
            try {
                const resp = await fetch(lastUrl, { method: 'HEAD' });
                return { url: lastUrl, status: resp.status };
            } catch (e) {
                return { url: lastUrl, status: 0, error: e.message };
            }
        });

        expect(status.status).toBe(200);
    });

});
