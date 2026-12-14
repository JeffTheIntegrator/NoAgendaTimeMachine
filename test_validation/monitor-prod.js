// One-off production monitor: observe the live edge for N seconds.
// Captures console log timeline and MP3 network request sizes/timing.
const { chromium } = require('@playwright/test');

const BASE = 'https://alertcraft.com/noAgendaTimeMachine';
const DURATION_S = parseInt(process.argv[2] || '180', 10);

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();

    const events = [];
    const reqs = [];
    page.on('console', msg => {
        const t = Date.now();
        events.push({ t, m: msg.type(), text: msg.text() });
    });
    page.on('request', req => {
        if (req.url().includes('.mp3')) {
            reqs.push({
                t: Date.now(),
                url: req.url().replace(BASE, '').split('?')[0],
                started: true
            });
        }
    });
    page.on('response', resp => {
        if (resp.url().includes('.mp3')) {
            const url = resp.url().replace(BASE, '').split('?')[0];
            const r = reqs.find(x => x.started && !x.done && x.url === url);
            const entry = r || { t: Date.now(), url };
            entry.done = true;
            entry.status = resp.status();
            const len = resp.headers()['content-length'];
            if (len) entry.bytes = parseInt(len, 10);
            entry.respAt = Date.now();
            Object.assign(r || entry, entry);
            if (!r) reqs.push(entry);
        }
    });

    await page.goto(BASE + '/index.html');
    await page.click('.overlay');
    await page.waitForSelector('.overlay.hidden', { timeout: 10000 });
    await page.waitForFunction(() =>
        window.__state.segments && window.__state.segments.length > 0 &&
        window.__state.currentIndex === window.__state.segments.length - 1, null, { timeout: 20000 });

    // Go live explicitly so we start at the live edge
    await page.evaluate(() => window.goLive());

    const t0 = Date.now();
    const samples = [];
    for (let i = 0; i < DURATION_S; i++) {
        await page.waitForTimeout(1000);
        samples.push(await page.evaluate(() => {
            const st = window.__state;
            const active = st.usePlayerA ? st.playerA : st.playerB;
            const inactive = st.usePlayerA ? st.playerB : st.playerA;
            const bufEnd = active.buffered.length ? active.buffered.end(active.buffered.length - 1) : -1;
            const bufEndIn = inactive.buffered.length ? inactive.buffered.end(inactive.buffered.length - 1) : -1;
            return {
                idx: st.currentIndex,
                ct: +active.currentTime.toFixed(1),
                dur: +active.duration.toFixed(1),
                bufRemain: +(bufEnd - active.currentTime).toFixed(1),
                paused: active.paused,
                ended: active.ended,
                ready: active.readyState,
                intent: st.playbackIntent,
                reloads: st.liveReloadCount,
                inReady: inactive.readyState,
                inDur: +inactive.duration.toFixed(1),
                inBufEnd: +bufEndIn.toFixed(1),
                seg: st.segments.length
            };
        }));
    }
    const tEnd = Date.now();

    console.log('\n=== SAMPLES (1s) ===');
    console.log('t idx ct dur bufRemain paused ended ready intent reloads inDur inBufEnd inReady seg');
    samples.forEach((s, i) => {
        console.log(`${String(i).padStart(3)} ${String(s.idx).padStart(4)} ${String(s.ct).padStart(8)} ${String(s.dur).padStart(8)} ${String(s.bufRemain).padStart(9)} ${String(s.paused).padStart(6)} ${String(s.ended).padStart(5)} ${String(s.ready).padStart(5)} ${String(s.intent).padStart(6)} ${String(s.reloads).padStart(7)} ${String(s.inDur).padStart(7)} ${String(s.inBufEnd).padStart(9)} ${String(s.inReady).padStart(7)} ${s.seg}`);
    });

    console.log('\n=== KEY EVENTS ===');
    const key = ['HANDLE_ENDED', 'LIVE_RELOAD', 'PLAY_SEGMENT', 'LOAD_START', 'METADATA_LOADED', 'END_OF_PLAYLIST',
        'WAITING', 'STALLED', 'buffer depleted', 'Health check', 'reindexed', 'Auto-resuming', 'LIVE_RELOAD_WAIT', 'PLAYING', 'PAUSE'];
    for (const e of events) {
        if (key.some(k => e.text.includes(k))) {
            const rel = ((e.t - t0) / 1000).toFixed(1);
            const short = e.text.replace('[NATM] ', '').slice(0, 150);
            console.log(`${rel.padStart(6)}s [${e.m}] ${short}`);
        }
    }

    console.log('\n=== MP3 REQUESTS ===');
    reqs.sort((a, b) => a.t - b.t).forEach(r => {
        const rel = ((r.t - t0) / 1000).toFixed(1);
        const resp = r.respAt ? ((r.respAt - r.t) / 1000).toFixed(1) + 's' : 'no-resp';
        console.log(`${rel.padStart(6)}s ${r.url} bytes=${r.bytes ?? '?'} status=${r.status ?? '?'} resp=${resp}`);
    });
    console.log(`\nTotal mp3 requests: ${reqs.length}, window: ${((tEnd - t0) / 1000).toFixed(0)}s`);

    await browser.close();
})();
