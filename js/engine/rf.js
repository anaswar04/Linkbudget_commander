// ECE / RF math: erfc, Q-function, thermal noise, modulation BER curves, FEC.

export const RECEIVER_NF_DB = 6.0; // Realistic RF front-end Noise Figure (dB)

export function erfc(x) {
  // Abramowitz & Stegun 7.1.26 (max error ~1.5e-7)
  const z = Math.abs(x);
  const t = 1.0 / (1.0 + 0.5 * z);
  const ans = t * Math.exp(
    -z * z - 1.26551223 +
    t * (1.00002368 +
    t * (0.37409196 +
    t * (0.09678418 +
    t * (-0.18628806 +
    t * (0.27886807 +
    t * (-1.13520398 +
    t * (1.48851587 +
    t * (-0.82215223 +
    t * 0.17087277))))))))
  );
  return x >= 0 ? ans : 2.0 - ans;
}

export function qFunc(x) {
  return 0.5 * erfc(x / Math.SQRT2);
}

// Standard normal sample (Box–Muller). Used only for the constellation visual.
export function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// Exact formula: N = -174 + 10*log10(B_Hz) + NF
export function thermalNoiseDbm(bwMHz) {
  return -174 + 10 * Math.log10(bwMHz * 1e6) + RECEIVER_NF_DB;
}

export const MODULATIONS = {
  BPSK: {
    name: 'BPSK', bits: 1,
    points: [[-1, 0], [1, 0]],
    gridLines: [0],
    ber: (snrLin) => qFunc(Math.sqrt(2 * snrLin))
  },
  QPSK: {
    name: 'QPSK', bits: 2,
    points: [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, q]) => [i / Math.SQRT2, q / Math.SQRT2]),
    gridLines: [0],
    ber: (snrLin) => qFunc(Math.sqrt(snrLin))
  },
  '16QAM': {
    name: '16-QAM', bits: 4,
    points: (() => {
      const pts = [], vals = [-3, -1, 1, 3], sc = Math.sqrt(10);
      for (const i of vals) for (const q of vals) pts.push([i / sc, q / sc]);
      return pts;
    })(),
    gridLines: [-2, 0, 2].map(v => v / Math.sqrt(10)),
    ber: (snrLin) => 0.75 * qFunc(Math.sqrt(0.2 * snrLin))
  },
  '64QAM': {
    name: '64-QAM', bits: 6,
    points: (() => {
      const pts = [], vals = [-7, -5, -3, -1, 1, 3, 5, 7], sc = Math.sqrt(42);
      for (const i of vals) for (const q of vals) pts.push([i / sc, q / sc]);
      return pts;
    })(),
    gridLines: [-6, -4, -2, 0, 2, 4, 6].map(v => v / Math.sqrt(42)),
    ber: (snrLin) => (7 / 12) * qFunc(Math.sqrt((1 / 21) * snrLin))
  }
};

export const FEC_RATES = {
  '0.5':  { label: '1/2', rate: 0.5,  gainDb: 3.5 },
  '0.75': { label: '3/4', rate: 0.75, gainDb: 1.5 },
  '1':    { label: 'OFF', rate: 1.0,  gainDb: 0.0 }
};
