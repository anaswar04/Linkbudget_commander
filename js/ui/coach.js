// In-game coach. Amount of help depends on the level's `help` setting:
//   full → live tips that name the right setting + safe/unsafe dots on modulation buttons
//   some → hazard warnings, "too slow" warnings and finish-time estimate (no answers)
//   none → hidden
import { $ } from '../utils/dom.js';
import { state } from '../state.js';
import { MODULATIONS } from '../engine/rf.js';
import { computeLink, channelAt, CLEAN_BER } from '../engine/simulation.js';

const MOD_ORDER = ['64QAM', '16QAM', 'QPSK', 'BPSK']; // fastest first
const WARN_AHEAD_S = 4;
const UPDATE_MS = 200;
let lastUpdate = 0;

const modLabel = (k) => MODULATIONS[k].name;

/** Fastest modulation that keeps BER clean on `channel` with the current TX/BW/FEC, or null. */
function fastestSafeMod(channel) {
  for (const key of MOD_ORDER) {
    const link = computeLink({ ...pickSetup(), modulation: key }, channel, state.mission.gSys);
    if (link.ber < CLEAN_BER) return key;
  }
  return null;
}
const pickSetup = () => ({
  txPowerDbm: state.txPowerDbm, bandwidthMHz: state.bandwidthMHz, modulation: state.modulation, fecKey: state.fecKey
});
const isSafe = (modKey, channel) =>
  computeLink({ ...pickSetup(), modulation: modKey }, channel, state.mission.gSys).ber < CLEAN_BER;

function nextHazard(m) {
  for (const ev of m.events) {
    const dt = ev.start - state.elapsed;
    if (dt > 0 && dt <= WARN_AHEAD_S) return { ev, inS: Math.ceil(dt) };
  }
  return null;
}

function setModDots(enabled) {
  document.querySelectorAll('#modButtons button').forEach(btn => {
    btn.classList.remove('mod-safe', 'mod-risky');
    if (enabled) btn.classList.add(isSafe(btn.dataset.mod, state.channel) ? 'mod-safe' : 'mod-risky');
  });
}

function render(text, tone, eta) {
  $('coachText').innerHTML = text;
  $('coachBar').dataset.tone = tone; // ok | warn | bad | info
  $('coachEta').innerHTML = eta || '';
}

export function hideCoach() {
  $('coachBar').classList.add('hidden');
  setModDots(false);
}

export function updateCoach(nowMs) {
  const m = state.mission;
  const help = m.help || 'none';
  const visible = help !== 'none' && (state.running || state.countingDown || !m.official);
  $('coachBar').classList.toggle('hidden', !visible);
  if (!visible) { setModDots(false); return; }
  if (nowMs - lastUpdate < UPDATE_MS) return;
  lastUpdate = nowMs;

  const full = help === 'full';
  setModDots(full);

  // ---- Practice bench: explain what the sliders did ----
  if (!m.official) {
    const best = fastestSafeMod(state.channel);
    if (!best) render('Even BPSK fails here. Raise <b>TX power</b>, pick a <b>narrower bandwidth</b> or use <b>FEC 1/2</b>.', 'bad');
    else if (best !== state.modulation && !isSafe(state.modulation, state.channel)) render(`${modLabel(state.modulation)} is too fragile for this channel. <b>${modLabel(best)}</b> would be clean.`, 'warn');
    else render(`Fastest clean modulation right now: <b>${modLabel(best)}</b>. Green dots = safe, red = errors.`, 'info');
    return;
  }

  if (state.countingDown) {
    render(full
      ? 'Tip: open the <b>bandwidth</b> and try <b>16-QAM</b> in clear sky. Drop to <b>QPSK</b> before rain hits the NOW line.'
      : 'Watch the forecast strip: hazards scroll toward the NOW line.', 'info');
    return;
  }

  // ---- Finish-time estimate ----
  const remainingMB = m.quotaMB - state.dataMB;
  const rateMBs = state.goodputMbps / 8;
  const etaS = rateMBs > 0.05 ? remainingMB / rateMBs : Infinity;
  const onTrack = etaS <= state.timeLeft;
  const etaText = Number.isFinite(etaS) && etaS < 999
    ? `Finish in <b class="${onTrack ? 'text-emerald' : 'text-crimson'}">${Math.ceil(etaS)}s</b> · ${Math.ceil(state.timeLeft)}s left`
    : `<b class="text-crimson">Not delivering</b> · ${Math.ceil(state.timeLeft)}s left`;

  // ---- Pick the most important message ----
  const upcoming = nextHazard(m);
  if (upcoming) {
    const { ev, inS } = upcoming;
    const peak = channelAt(m, (ev.start + ev.end) / 2);
    if (full) {
      const safe = fastestSafeMod(peak);
      if (isSafe(state.modulation, peak)) render(`⚠ <b>${ev.label}</b> in ${inS}s. Your ${modLabel(state.modulation)} will survive it. Hold steady.`, 'ok', etaText);
      else if (safe) render(`⚠ <b>${ev.label}</b> in ${inS}s. Switch to <b>${modLabel(safe)}</b> now!`, 'warn', etaText);
      else render(`⚠ <b>${ev.label}</b> in ${inS}s. Too strong even for BPSK. Raise <b>TX power</b> or use <b>FEC 1/2</b>.`, 'bad', etaText);
    } else {
      render(`⚠ <b>${ev.label}</b> arriving in ${inS}s.`, 'warn', etaText);
    }
    return;
  }

  if (state.linkDropped || state.ber >= CLEAN_BER) {
    if (full) {
      const safe = fastestSafeMod(state.channel);
      render(safe
        ? `Link is failing! Switch to <b>${modLabel(safe)}</b>.`
        : 'Link is failing even with BPSK. Raise <b>TX power</b> or pick a <b>narrower bandwidth</b>.', 'bad', etaText);
    } else {
      render('Link is failing: too many bit errors on this channel.', 'bad', etaText);
    }
    return;
  }

  if (full && state.battery < 35 && state.txPowerDbm > 26) {
    render('Battery is getting low. Lower <b>TX power</b> to make it last.', 'warn', etaText);
    return;
  }

  if (!onTrack) {
    if (full) {
      const safe = fastestSafeMod(state.channel);
      const faster = safe && MODULATIONS[safe].bits > MODULATIONS[state.modulation].bits;
      if (faster) render(`Too slow to finish in time. <b>${modLabel(safe)}</b> is safe right now. Go faster!`, 'warn', etaText);
      else if (state.bandwidthMHz < 20) render('Too slow to finish in time. Try a <b>wider bandwidth</b> for more Mbps.', 'warn', etaText);
      else render('Too slow. Raise <b>TX power</b> a little so a faster modulation becomes safe.', 'warn', etaText);
    } else {
      render('At this speed you will not finish in time.', 'warn', etaText);
    }
    return;
  }

  if (full && state.txPowerDbm >= 30 && state.effSnrDb > 26) {
    render('Lots of spare signal. Lower <b>TX power</b> to save battery (more points).', 'info', etaText);
    return;
  }

  render(full ? 'Link healthy ✓ Keep an eye on the forecast.' : 'Link healthy.', 'ok', etaText);
}
