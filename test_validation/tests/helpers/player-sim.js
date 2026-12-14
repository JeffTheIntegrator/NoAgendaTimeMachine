/**
 * Minimal test helper for VoidZero Community Radio DVR.
 * Uses page.evaluate() to read/mutate app state and collect console logs.
 * Does NOT try to shadow Audio element properties (browsers block this).
 */
function setupConsoleCapture(page) {
    return page.evaluate(() => {
        window.__vzcrLogs = [];
        const orig = {};
        ['info', 'warn', 'error', 'debug'].forEach(m => {
            orig[m] = console[m];
            console[m] = function(...args) {
                const text = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
                window.__vzcrLogs.push({ method: m, text, time: Date.now() });
                orig[m].apply(console, args);
            };
        });
    });
}

function getLogs(page) {
    return page.evaluate(() => (window.__vzcrLogs || []).map(l => l.text));
}

function clearLogs(page) {
    return page.evaluate(() => { window.__vzcrLogs = []; });
}

function getLogsMatching(page, pattern) {
    return page.evaluate((pat) => {
        const regex = new RegExp(pat);
        return (window.__vzcrLogs || []).filter(l => regex.test(l.text)).map(l => l.text);
    }, pattern);
}

// App state inspection
function getAppState(page) {
    return page.evaluate(() => ({
        currentIndex: window.__state.currentIndex,
        currentTime: window.__state.currentTime,
        playbackIntent: window.__state.playbackIntent,
        segmentsCount: window.__state.segments ? window.__state.segments.length : 0,
        usePlayerA: window.__state.usePlayerA,
        liveReloadCount: window.__state.liveReloadCount,
        maxLiveReloads: window.__state.MAX_LIVE_RELOADS
    }));
}

function getTimeDisplay(page) {
    return page.evaluate(() => document.getElementById('time-display').textContent);
}

function getTrackTitle(page) {
    return page.evaluate(() => document.getElementById('track-title').textContent);
}

function getStatusText(page) {
    return page.evaluate(() => document.getElementById('status-indicator').textContent);
}

// Direct function invocation via page.evaluate
function invokeTogglePlay(page) {
    return page.evaluate(() => { window.togglePlay(); });
}

function invokeGoLive(page) {
    return page.evaluate(() => { window.goLive(); });
}

function invokeNextTrack(page) {
    return page.evaluate(() => { window.nextTrack(); });
}

function invokePrevTrack(page) {
    return page.evaluate(() => { window.prevTrack(); });
}

function invokeSkip(page, seconds) {
    return page.evaluate((s) => { window.skip(s); }, seconds);
}

function invokeSeekToTime(page, time) {
    return page.evaluate((t) => { window.seekToTime(t); }, time);
}

// Set app state for testing
function setAppState(page, state) {
    return page.evaluate((s) => {
        if (s.currentIndex !== undefined) window.__state.currentIndex = s.currentIndex;
        if (s.currentTime !== undefined) window.__state.currentTime = s.currentTime;
        if (s.playbackIntent !== undefined) window.__state.playbackIntent = s.playbackIntent;
        if (s.liveReloadCount !== undefined) window.__state.liveReloadCount = s.liveReloadCount;
    }, state);
}

// Raw log entries (with method and timestamp)
function getLogEntries(page) {
    return page.evaluate(() => (window.__vzcrLogs || []).map(l => ({
        method: l.method,
        text: l.text,
        time: l.time
    })));
}

// Active player paused state
function getPaused(page) {
    return page.evaluate(() => {
        const active = window.__state.usePlayerA ? window.__state.playerA : window.__state.playerB;
        return active ? active.paused : null;
    });
}

module.exports = {
    setupConsoleCapture, getLogs, clearLogs, getLogsMatching,
    getLogEntries, getPaused,
    getAppState, getTimeDisplay, getTrackTitle, getStatusText,
    invokeTogglePlay, invokeGoLive, invokeNextTrack, invokePrevTrack,
    invokeSkip, invokeSeekToTime, setAppState
};
