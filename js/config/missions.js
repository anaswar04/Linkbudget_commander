// Level definitions. Edit this file to rebalance levels — hazard schedules are
// fixed (deterministic) so every participant faces exactly the same channel.
//
// help: 'full' → coach with live tips + safe/unsafe dots on modulation buttons
//       'some' → hazard warnings + finish-time estimate only
//       'none' → no coach at all

// Radio setup every mission starts from (fair, neutral start).
export const DEFAULT_RF_SETUP = { txPowerDbm: 24, bandwidthMHz: 10, modulation: 'QPSK', fecKey: '0.75' };

export const LEVEL_COUNT = 3; // official (scored) levels: MISSIONS[0..2]

export const MISSIONS = [
  {
    id: 0,
    official: true,
    code: 'L1',
    level: 'Beginner',
    name: 'Coastal Drone Recon',
    desc: 'Rain squalls and a cliff shadow. Go fast with QAM in clear sky, drop to QPSK when the rain hits.',
    help: 'full',
    badgeClass: 'badge-emerald',
    targetLabel: 'UAV-04',
    badge: 'BEGINNER',
    quotaMB: 240,
    duration: 60,
    basePathLoss: 120,
    gSys: 16,
    batteryScale: 0.95,
    // Exact deterministic hazard schedule for 100% fairness
    events: [
      { start: 11, end: 21, type: 'rain',   label: 'Rain Squall',  fadeDb: 9,  jamDb: 0, multi: 0.15, color: '#38bdf8' },
      { start: 29, end: 37, type: 'shadow', label: 'Cliff Shadow', fadeDb: 12, jamDb: 0, multi: 0.25, color: '#f59e0b' },
      { start: 45, end: 55, type: 'rain',   label: 'Heavy Squall', fadeDb: 13, jamDb: 0, multi: 0.20, color: '#38bdf8' }
    ]
  },
  {
    id: 1,
    official: true,
    code: 'L2',
    level: 'Intermediate',
    name: 'Mars Rover Dust Storm',
    desc: 'Deep fades and a small battery. Narrow the bandwidth to cut noise instead of maxing TX power.',
    help: 'some',
    badgeClass: 'badge-amber',
    targetLabel: 'ARES-7',
    badge: 'INTERMEDIATE',
    quotaMB: 280,
    duration: 75,
    basePathLoss: 122,
    gSys: 16,
    batteryScale: 1.35, // Tight battery budget!
    events: [
      { start: 9,  end: 19, type: 'dust',      label: 'Dust Plume',   fadeDb: 11, jamDb: 2, multi: 0.20, color: '#f59e0b' },
      { start: 26, end: 37, type: 'shadow',    label: 'Crater Deep',  fadeDb: 15, jamDb: 0, multi: 0.35, color: '#fb923c' },
      { start: 45, end: 58, type: 'dust',      label: 'Super Storm',  fadeDb: 14, jamDb: 4, multi: 0.40, color: '#f59e0b' },
      { start: 63, end: 72, type: 'multipath', label: 'Canyon Echo',  fadeDb: 7,  jamDb: 0, multi: 0.75, color: '#a855f7' }
    ]
  },
  {
    id: 2,
    official: true,
    code: 'L3',
    level: 'Expert',
    name: 'Orbital Jammer Crisis',
    desc: 'Wideband jammers and multipath jitter with a big data target. You are on your own — no hints.',
    help: 'none',
    badgeClass: 'badge-crimson',
    targetLabel: 'LEO-SAT',
    badge: 'EXPERT',
    quotaMB: 360,
    duration: 80,
    basePathLoss: 121,
    gSys: 17,
    batteryScale: 1.15,
    events: [
      { start: 8,  end: 18, type: 'jam',       label: 'RF Jammer',    fadeDb: 0,  jamDb: 12, multi: 0.20, color: '#ef4444' },
      { start: 24, end: 35, type: 'multipath', label: 'Ionosphere',   fadeDb: 6,  jamDb: 3,  multi: 0.85, color: '#a855f7' },
      { start: 42, end: 54, type: 'jam',       label: 'Wideband Jam', fadeDb: 4,  jamDb: 15, multi: 0.35, color: '#ef4444' },
      { start: 60, end: 73, type: 'jam',       label: 'Storm + Jam',  fadeDb: 10, jamDb: 9,  multi: 0.50, color: '#f43f5e' }
    ]
  },
  {
    id: 3,
    official: false,
    code: 'LAB',
    level: 'Practice',
    name: 'RF Bench Practice',
    desc: 'No timer. Move the path loss, rain, jammer and multipath sliders and watch what each control does.',
    help: 'full',
    badgeClass: 'badge-cyan',
    targetLabel: 'LAB-BENCH',
    badge: 'PRACTICE',
    quotaMB: 9999,
    duration: 999,
    basePathLoss: 120,
    gSys: 16,
    batteryScale: 0,
    events: []
  }
];
