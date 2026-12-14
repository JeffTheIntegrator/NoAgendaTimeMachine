/**
 * Playback monitor for long-running production validation tests.
 * Drives tasks 15 (live-edge soak), 16 (random skips), and 17 (extended stress).
 *
 * All functions operate via page.evaluate() against the app's window.__state
 * and window.__natmLogs debug hooks.
 */

// ── Tuning constants ──────────────────────────────────────────────
const SAMPLE_DELTA_MIN = -3;      // seconds — tolerate slight clock skew
const SAMPLE_DELTA_MAX = 12;      // seconds — allow for segment-load gaps
const PAUSED_SAMPLES_ALLOWED = 1; // reload-gap samples tolerated
const ACTION_ADJACENT_MS = 3000;  // exclude samples within this window after an action
const SAMPLE_INTERVAL_MS = 2000;  // time between samples

// ── Log pattern classification ────────────────────────────────────

const SUSPICIOUS_PATTERNS = [
    /\[PLAYBACK\].*error/i,
    /LIVE_RELOAD_FALLBACK/,
    /health_check_stuck/,
    /buffer_depleted/,
    /Max recovery attempts reached/,
    /unable to recover/i,
    /Playback error/i,
    /Invalid segment index/i,
    /live_reload_no_segment/,
    /null_segment/,
    /autoplay_blocked/i,
    /FETCH_ERROR/,
    /Playlist error/i,
    /Cannot read/i,              // TypeError guard
    /undefined is not/i,         // TypeError guard
];

const BENIGN_PATTERNS = [
    /STATE: PLAY_SEGMENT/,
    /STATE: HANDLE_ENDED/,
    /STATE: LIVE_RELOAD/,
    /STATE: TOGGLE_PLAY/,
    /STATE: GO_LIVE/,
    /STATE: OVERLAY_CLICK/,
    /STATE: END_OF_PLAYLIST/,
    /Live edge reload - not close enough/,
    /Auto-resuming at new live edge/,
    /Playlist updated/,
    /NETWORK: FETCH_/,
    /Source already loaded/,
    /Recovery attempt/,
    /Play aborted/,
    /\[USER\]/,
    /BUFFER:/,
    /POLL:/,
    /HEARTBEAT:/,
    /HEALTH:/,
    /Switching to player/,
    /Preloading/,
    /Seek to/,
    /Live segment - reloading/,
    /Fresh-duration offset/,
    /Short segment/,
    /waiting for live segment/,
    /Stream ended/,
    /Recovering playback/,
    /Buffering/,
    /waiting for data/,         // Normal browser buffering state
    /waiting/i,                 // Generic waiting state from player events
];

// ── Sampling ──────────────────────────────────────────────────────

/**
 * Take a playback snapshot. Returns null if state isn't ready.
 */
async function samplePlayback(page) {
    return page.evaluate(() => {
        const s = window.__state;
        if (!s || !s.segments || !s.segments.length) return null;
        const active = s.usePlayerA ? s.playerA : s.playerB;
        return {
            t: Date.now(),
            index: s.currentIndex,
            segmentsLen: s.segments.length,
            currentTime: s.currentTime,
            intent: s.playbackIntent,
            paused: active ? active.paused : null,
            readyState: active ? active.readyState : null,
            liveReloadCount: s.liveReloadCount,
            recoveryCounts: s.recoveryCounts
                ? { playerA: s.recoveryCounts.get('playerA') || 0, playerB: s.recoveryCounts.get('playerB') || 0 }
                : { playerA: 0, playerB: 0 },
        };
    });
}

// ── Anomaly detection ─────────────────────────────────────────────

/**
 * Classify log entries into suspicious, unexpected-warn, and benign.
 * Returns { suspiciousLogs, unexpectedWarns }.
 */
function collectAnomalies(entries) {
    const suspiciousLogs = [];
    const unexpectedWarns = [];

    for (const entry of entries) {
        const text = entry.text;

        // Check suspicious first
        let matched = false;
        for (const pat of SUSPICIOUS_PATTERNS) {
            if (pat.test(text)) {
                suspiciousLogs.push(entry);
                matched = true;
                break;
            }
        }
        if (matched) continue;

        // Unexpected warns: console.warn that aren't benign
        if (entry.method === 'warn' && text.includes('[NATM]')) {
            let benign = false;
            for (const pat of BENIGN_PATTERNS) {
                if (pat.test(text)) {
                    benign = true;
                    break;
                }
            }
            if (!benign) {
                unexpectedWarns.push(entry);
            }
        }
    }

    return { suspiciousLogs, unexpectedWarns };
}

// ── Smoothness assertion ──────────────────────────────────────────

/**
 * Validate a sample series for smooth playback.
 * Returns { passed, failures[] } — the caller wraps in expect().
 * @param {Array} samples — array of sample objects from samplePlayback()
 * @param {Object} opts
 * @param {Array} opts.actionTimestamps — ms timestamps of transport actions (samples near these are excluded from delta checks)
 * @param {boolean} opts.atLiveEdge — if true, expect index === segmentsLen-1 throughout
 */
function assertSmoothSeries(samples, opts = {}) {
    const { actionTimestamps = [], atLiveEdge = false } = opts;
    const failures = [];
    const seenIndices = new Set();
    let pausedCount = 0;

    if (!samples || samples.length < 2) {
        failures.push('Not enough samples for smoothness check (need ≥2)');
        return { passed: false, failures };
    }

    for (let i = 1; i < samples.length; i++) {
        const prev = samples[i - 1];
        const curr = samples[i];
        if (!prev || !curr) continue;

        const timeDelta = curr.currentTime - prev.currentTime;
        const elapsedSec = (curr.t - prev.t) / 1000;

        // Skip delta check if within action-adjacent window
        const nearAction = actionTimestamps.some(ts =>
            Math.abs(curr.t - ts) < ACTION_ADJACENT_MS
        );

        if (!nearAction && elapsedSec > 0.5) {
            const perSecondDelta = timeDelta / elapsedSec;
            if (perSecondDelta < SAMPLE_DELTA_MIN || perSecondDelta > SAMPLE_DELTA_MAX) {
                failures.push(
                    `Time jump at sample ${i}: delta=${timeDelta.toFixed(1)}s over ${elapsedSec.toFixed(1)}s ` +
                    `(${(perSecondDelta).toFixed(1)}s/s, expected ${SAMPLE_DELTA_MIN}–${SAMPLE_DELTA_MAX}). ` +
                    `prevTime=${prev.currentTime?.toFixed(1)} currTime=${curr.currentTime?.toFixed(1)}`
                );
            }
        }

        if (curr.paused) pausedCount++;
        if (curr.intent === false) {
            failures.push(`playbackIntent=false at sample ${i} (t=${new Date(curr.t).toISOString()})`);
        }
        seenIndices.add(curr.index);
    }

    if (pausedCount > PAUSED_SAMPLES_ALLOWED) {
        failures.push(`Player paused in ${pausedCount}/${samples.length} samples (max allowed: ${PAUSED_SAMPLES_ALLOWED})`);
    }

    // Live edge guard: index should stay at last segment
    if (atLiveEdge && samples.length > 0) {
        const lastSample = samples[samples.length - 1];
        const lastIdx = lastSample.segmentsLen - 1;
        const offEdge = samples.filter(s => s && s.index !== lastIdx);
        if (offEdge.length > 1) {
            failures.push(
                `Live edge drift: ${offEdge.length}/${samples.length} samples not at last segment (expected index=${lastIdx}). ` +
                `Indices seen: ${[...seenIndices].sort((a, b) => a - b).join(', ')}`
            );
        }
    }

    // LiveReloadCount guard
    if (samples.length > 0) {
        const maxLrc = Math.max(...samples.map(s => s ? s.liveReloadCount : 0));
        if (maxLrc >= 3) {
            failures.push(`liveReloadCount reached ${maxLrc} (MAX_LIVE_RELOADS=3)`);
        }
    }

    return { passed: failures.length === 0, failures };
}

// ── Random transport actions ──────────────────────────────────────

/**
 * Pick and execute a random transport action via page.evaluate.
 * Returns { action, t } describing what was done and when.
 * Skips actions that don't make sense (e.g. prevTrack at segment 0).
 */
async function randomTransportAction(page) {
    return page.evaluate(() => {
        const s = window.__state;
        const idx = s.currentIndex;
        const lastIdx = s.segments.length - 1;

        const available = [];

        // prevTrack — always safe (handles edge internally)
        available.push({ name: 'prevTrack', fn: () => window.prevTrack() });

        // nextTrack — safe unless at end (no-op there, but still safe)
        available.push({ name: 'nextTrack', fn: () => window.nextTrack() });

        // skip backward — always safe
        available.push({ name: 'skip(-30)', fn: () => window.skip(-30) });
        available.push({ name: 'skip(-600)', fn: () => window.skip(-600) });
        available.push({ name: 'skip(-3600)', fn: () => window.skip(-3600) });

        // skip forward — only if not at live edge
        if (idx < lastIdx) {
            available.push({ name: 'skip(+30)', fn: () => window.skip(30) });
            available.push({ name: 'skip(+600)', fn: () => window.skip(600) });
            available.push({ name: 'skip(+3600)', fn: () => window.skip(3600) });
        }

        // Also allow seeking to a random past segment
        if (idx > 0) {
            const targetIdx = Math.floor(Math.random() * idx);
            const targetSeg = s.segments[targetIdx];
            if (targetSeg) {
                available.push({
                    name: `seekTo(${targetIdx})`,
                    fn: () => window.seekToTime(targetSeg.start + 10)
                });
            }
        }

        const pick = available[Math.floor(Math.random() * available.length)];
        pick.fn();
        return { action: pick.name, t: Date.now() };
    });
}

/**
 * Navigate to a middle segment (30s offset) to avoid the live edge.
 */
async function navigateToMiddle(page) {
    return page.evaluate(() => {
        const s = window.__state;
        const midIdx = Math.floor(s.segments.length / 2);
        const seg = s.segments[midIdx];
        // playSegment(index, offset, shouldPlay, liveEdgeMode)
        window.playSegment(midIdx, 30, true, false);
        return { index: midIdx, start: seg.start };
    });
}

/**
 * Format a sample series as a human-readable dump for failure messages.
 */
function formatSampleDump(samples) {
    if (!samples || samples.length === 0) return '(no samples)';
    const lines = samples.map((s, i) => {
        if (!s) return `  [${i}] null`;
        const t = new Date(s.t).toISOString().substr(11, 12); // HH:MM:SS.mmm
        const delta = i > 0 && samples[i - 1] && s
            ? (s.currentTime - samples[i - 1].currentTime).toFixed(1)
            : '--';
        const p = s.paused ? 'PAUSED' : 'play';
        return `  [${i}] ${t} idx=${s.index}/${s.segmentsLen - 1} time=${s.currentTime?.toFixed(1)} delta=${delta}s ${p} intent=${s.intent} lrc=${s.liveReloadCount}`;
    });
    return lines.join('\n');
}

module.exports = {
    SUSPICIOUS_PATTERNS,
    BENIGN_PATTERNS,
    SAMPLE_DELTA_MIN,
    SAMPLE_DELTA_MAX,
    PAUSED_SAMPLES_ALLOWED,
    ACTION_ADJACENT_MS,
    SAMPLE_INTERVAL_MS,
    samplePlayback,
    collectAnomalies,
    assertSmoothSeries,
    randomTransportAction,
    navigateToMiddle,
    formatSampleDump,
};
