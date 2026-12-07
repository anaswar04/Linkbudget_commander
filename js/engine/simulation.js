// RF physics & simulation tick.
import { state } from '../state.js';
import { MODULATIONS, FEC_RATES, thermalNoiseDbm } from './rf.js';
import { AudioFX } from '../audio.js';

export const CLEAN_BER = 1e-3;  // "link locked" threshold
export const DROP_BER = 1e-2;   // packet collapse threshold

/** Channel conditions of an official mission at time t (seconds). Deterministic. */
export function channelAt(m, t) {
  // Gentle orbital/drone distance oscillation (+/- 2 dB)
  const ch = { pathLoss: m.basePathLoss + Math.sin(t * 0.25) * 2.0, fadeDb: 0, jamDb: 0, multi: 0, event: null };
  for (const ev of m.events) {
    if (t >= ev.start && t <= ev.end) {
      ch.event = ev;
      const rampIn = Math.min(1, (t - ev.start) / 1.1);
      const rampOut = Math.min(1, (ev.end - t) / 1.1);
      const factor = Math.min(rampIn, rampOut);
      ch.fadeDb += ev.fadeDb * factor;
      ch.jamDb += ev.jamDb * factor;
      ch.multi = Math.max(ch.multi, ev.multi * factor);
    }
  }
  return ch;
}

/**
 * Pure link-budget calculation for a radio setup over a channel.
 * setup: { txPowerDbm, bandwidthMHz, modulation, fecKey }
 * channel: { pathLoss, fadeDb, jamDb, multi }
 */
export function computeLink(setup, channel, gSys) {
  const totalLossDb = channel.pathLoss + channel.fadeDb;
  // 1. Link Budget: P_rx = P_tx + G_sys - L_path - L_fade
  const prxDbm = setup.txPowerDbm + gSys - totalLossDb;
  // 2. Thermal Noise + Jammer: N = -174 + 10*log10(B_Hz) + NF + I_jam
  const noiseDbm = thermalNoiseDbm(setup.bandwidthMHz) + channel.jamDb;
  // 3. Channel SNR
  const snrDb = prxDbm - noiseDbm;
  const snrLin = Math.pow(10, snrDb / 10);
  // 4. Effective SNR (+ FEC Gain, - Multipath Phase Penalty)
  const fec = FEC_RATES[setup.fecKey];
  const mod = MODULATIONS[setup.modulation];
  const multiPenalty = channel.multi * (mod.bits >= 6 ? 5.2 : mod.bits >= 4 ? 3.8 : 1.2);
  const effSnrDb = snrDb + fec.gainDb - multiPenalty;
  const effSnrLin = Math.max(1e-6, Math.pow(10, effSnrDb / 10));
  // 5. Analytical BER (erfc / Q-function)
  const ber = Math.min(0.5, Math.max(1e-9, mod.ber(effSnrLin)));
  // 6. Goodput vs Shannon Capacity (Mbps)
  const rawRateMbps = setup.bandwidthMHz * mod.bits * fec.rate;
  const per = 1 - Math.pow(1 - ber, 1000); // 1000-bit packets
  const linkDropped = ber >= DROP_BER;
  const goodputMbps = linkDropped ? rawRateMbps * 0.015 : rawRateMbps * (1 - per);
  const shannonMbps = setup.bandwidthMHz * Math.log2(1 + snrLin);
  return { totalLossDb, prxDbm, noiseDbm, snrDb, effSnrDb, ber, linkDropped, goodputMbps, shannonMbps, mod };
}

/**
 * Advance the simulation by dt seconds (called with a fixed step).
 * Returns null while the mission continues, or { completed, reason } when an
 * official mission has just ended.
 */
export function stepSimulation(dt) {
  const m = state.mission;

  const channel = m.official
    ? channelAt(m, state.elapsed)
    : { pathLoss: state.sbPathLoss, fadeDb: state.sbFadeDb, jamDb: state.sbJamDb, multi: state.sbMulti / 100, event: null };

  const link = computeLink(state, channel, m.gSys);

  state.channel = channel;
  state.activeEvent = channel.event;
  state.multipathLevel = channel.multi;
  state.totalLossDb = link.totalLossDb;
  state.prxDbm = link.prxDbm;
  state.noiseDbm = link.noiseDbm;
  state.snrDb = link.snrDb;
  state.effSnrDb = link.effSnrDb;
  state.ber = link.ber;
  state.prevLinkDropped = state.linkDropped;
  state.linkDropped = link.linkDropped;
  state.goodputMbps = link.goodputMbps;
  state.shannonMbps = link.shannonMbps;

  // Audio cue when recovering link lock
  if (state.running && state.prevLinkDropped && !state.linkDropped && state.ber < CLEAN_BER) {
    AudioFX.playLockChime();
  }

  // Mission Progression (Official Missions Only)
  if (!(state.running && m.official)) return null;

  state.elapsed += dt;
  state.timeLeft = Math.max(0, m.duration - state.elapsed);

  // Exact MB/s = Goodput_Mbps / 8
  state.dataMB = Math.min(m.quotaMB, state.dataMB + (state.goodputMbps / 8) * dt);

  // Nonlinear PA Battery Drain: P_watts = 10^((P_tx - 30)/10)
  const txWatts = Math.pow(10, (state.txPowerDbm - 30) / 10);
  const drainPerSec = (0.24 + txWatts * 1.12) * m.batteryScale;
  state.battery = Math.max(0, state.battery - drainPerSec * dt);

  // Scoring & debrief telemetry (fixed step → every tick is the same length of time)
  state.stats.ticks++;
  if (state.ber < CLEAN_BER && !state.linkDropped) state.stats.cleanTicks++;
  if (state.linkDropped) {
    state.stats.dropTicks++;
    if (link.mod.bits >= 4) state.stats.highModDropTicks++;
    AudioFX.playWarningPulse();
  }
  if (state.txPowerDbm >= 31 && state.effSnrDb > 26) state.stats.overPowerTicks++;
  state.stats.specEffSum += (state.goodputMbps / state.bandwidthMHz);

  // Win / Loss Checks
  if (state.dataMB >= m.quotaMB) return { completed: true, reason: 'Quota Delivered!' };
  if (state.battery <= 0) return { completed: false, reason: 'Battery Depleted' };
  if (state.timeLeft <= 0) return { completed: false, reason: 'Mission Window Expired' };
  return null;
}
