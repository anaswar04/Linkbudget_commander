// Single shared, mutable application state.
import { MISSIONS, DEFAULT_RF_SETUP } from './config/missions.js';

export function freshStats() {
  return { ticks: 0, cleanTicks: 0, dropTicks: 0, overPowerTicks: 0, highModDropTicks: 0, specEffSum: 0 };
}

export const state = {
  running: false,       // mission clock is ticking
  countingDown: false,  // 3-2-1 countdown on screen
  hasPlayed: false,     // at least one mission started this visit
  mission: MISSIONS[0],
  elapsed: 0,
  timeLeft: 60,
  dataMB: 0,
  battery: 100,

  // Controls
  ...DEFAULT_RF_SETUP,

  // Sandbox manual sliders
  sbPathLoss: 120,
  sbFadeDb: 0,
  sbJamDb: 0,
  sbMulti: 0,

  // Current channel conditions { pathLoss, fadeDb, jamDb, multi }
  channel: { pathLoss: 120, fadeDb: 0, jamDb: 0, multi: 0 },

  // Live RF Telemetry
  prxDbm: -80,
  noiseDbm: -98,
  totalLossDb: 120,
  snrDb: 18,
  effSnrDb: 19.5,
  ber: 1e-7,
  goodputMbps: 15,
  shannonMbps: 60,
  linkDropped: false,
  prevLinkDropped: false,
  activeEvent: null,
  multipathLevel: 0,

  // Mission Analytics
  stats: freshStats(),

  // App / event mode
  app: {
    mode: 'free',          // 'free' | 'event' (set by organizer, read from Supabase)
    settings: null,        // { mode, event_open, attempts_per_level, event_name } or null when offline
    participant: null,     // { token, reg_id, name } when logged in (event mode)
    progress: null,        // [{ level, used, best }] from participant_status()
    attempt: null          // { id, no, of, level, submitted } for the running event attempt
  }
};

export const isEventMode = () => state.app.mode === 'event';
