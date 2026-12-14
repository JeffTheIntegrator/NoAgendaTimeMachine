// Validate the v1.6.7 fix against REAL production data without deploying:
// serves the NEW index.html locally (localhost:8081) and rewrites all
// playlist.json + audio/segments/* requests to alertcraft.com.
const { chromium } = require('@playwright/test');

const PROD = 'https://alertcraft.com/noAgendaTimeMachine';
const DURATION_S = parseInt(process.argv[2] || '150', 10);

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();

    // Proxy data requests to production (server-side fetch, so http->https is fine)
    async function proxy(route) {
        const url = route.request().url().replace('http://localhost:8081', PROD);
        try {
            const resp = await route.fetch({ url });
            await route.fulfill({ response: resp });
        } catch (e) {
            await route.abort();
        }
    }
    await page.route('**/playlist.json*', proxy);
    await page.route('**/audio/segments/*', proxy);

    const events = [];
    page.on('console', msg => events.push({ t: Date.now(), m: msg.type(), text: msg.text() }));

    await page.goto('http://localhost:8081/index.html');
    await page.click('.overlay');
    await page.waitForSelector('.overlay.hidden', { timeout: 10000 });
    await page.waitForFunction(() =>
        window.__state.segments && window.__state.segments.length > 0 &&
        window.__state.currentIndex === window.__state.segments.length - 1, null, { timeout: 20000 });

    // Go live explicitly (entry path under test)
    await page.evaluate(() => window.goLive());

    const t0 = Date.now();
    const samples = [];
    let reloads = 0;
    for (let i = 0; i < DURATION_S; i++) {
        await page.waitForTimeout(1000);
        samples.push(await page.evaluate(() => {
            const st = window.__state;
            const active = st.usePlayerA ? st.playerA : st.playerB;
            const bufEnd = active.buffered.length ? active.buffered.end(active.buffered.length - 1) : -1;
            return {
                ct: +active.currentTime.toFixed(1),
                dur: +active.duration.toFixed(1),
                bufRemain: +(bufEnd - active.currentTime).toFixed(1),
                paused: active.paused,
                ended: active.ended,
                ready: active.readyState,
                intent: st.playbackIntent,
                reloads: st.liveReloadCount
            };
        }));
    }
    const tEnd = Date.now();

    // Summarize
    let endedEvents = 0, minBuf = Infinity, maxBuf = -Infinity, pauses = 0;
    const bufSeries = [];
    for (const s of samples) {
        if (isFinite(s.bufRemain) && s.bufRemain > 0) {
            minBuf = Math.min(minBuf, s.bufRemain);
            maxBuf = Math.max(maxBuf, s.bufRemain);
            bufSeries.push(s.bufRemain);
        }
        if (s.paused || s.ready < 2) pauses++;
    }
    const ctStart = samples[0]?.ct ?? 0;
    const ctEnd = samples[samples.length - 1]?.ct ?? 0;
    console.log(`\n=== SUMMARY over ${((tEnd - t0) / 1000).toFixed(0)}s ===`);
    console.log(`position: ${ctStart} -> ${ctEnd}  (delta ${(ctEnd - ctStart).toFixed(1)}s)`);
    console.log(`bufferRemaining: min ${minBuf.toFixed(1)}s, max ${maxBuf.toFixed(1)}s`);
    console.log(`frozen/paused sample count: ${pauses}/${samples.length}`);
    console.log(`liveReloadCount: ${samples[samples.length - 1]?.reloads}`);

    console.log('\n=== KEY EVENTS ===');
    const key = ['HANDLE_ENDED', 'LIVE_RELOAD', 'LIVE_RELOAD_WAIT', 'END_OF_PLAYLIST', 'reindexed', 'Auto-resuming', 'STALLED', 'buffer depleted', 'Health check'];
    let count = 0;
    for (const e of events) {
        if (key.some(k => e.text.includes(k))) {
            const rel = ((e.t - t0) / 1000).toFixed(1);
            console.log(`${rel.padStart(6)}s [${e.m}] ${e.text.replace('[NATM] ', '').slice(0, 130)}`);
            if (e.text.includes('HANDLE_ENDED')) endedEvents++;
            count++;
            if (count > 80) { console.log('... (truncated)'); break; }
        }
    }
    console.log(`\nHANDLE_ENDED events: ${endedEvents} over ${((tEnd - t0) / 1000).toFixed(0)}s (target ~1 per 30s)`);
    await browser.close();
})();
