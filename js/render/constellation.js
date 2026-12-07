// I/Q constellation scatter plot.
import { state } from '../state.js';
import { MODULATIONS, FEC_RATES, randn } from '../engine/rf.js';
import { constCanvas, constCtx } from './canvas.js';

export function drawConstellation() {
  const w = constCanvas.clientWidth;
  const h = constCanvas.clientHeight;
  if (!w || !h) return;

  const ctx = constCtx;
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2, cy = h / 2;
  const scale = Math.min(w, h) * 0.37;

  // Concentric reference rings
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  [0.45, 0.9, 1.35].forEach(r => {
    ctx.beginPath();
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
    ctx.stroke();
  });

  // I/Q Axes
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.beginPath();
  ctx.moveTo(0, cy); ctx.lineTo(w, cy);
  ctx.moveTo(cx, 0); ctx.lineTo(cx, h);
  ctx.stroke();

  ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
  ctx.font = '10px ui-monospace, monospace';
  ctx.fillText('I (In-Phase)', w - 74, cy - 6);
  ctx.fillText('Q', cx + 6, 14);

  const mod = MODULATIONS[state.modulation];

  // Decision boundary dashed lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.17)';
  ctx.setLineDash([4, 4]);
  for (const g of mod.gridLines) {
    const px = cx + g * scale;
    const py = cy - g * scale;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
    if (mod.name !== 'BPSK') {
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  // Scatter 128 received noisy symbols. Spread uses SNR + FEC coding gain so that
  // choosing a stronger FEC visibly tightens the clusters (multipath is shown as rotation).
  const fecGainDb = FEC_RATES[state.fecKey].gainDb;
  const snrLin = Math.max(0.05, Math.pow(10, (state.snrDb + fecGainDb) / 10));
  const sigma = 1 / Math.sqrt(2 * snrLin);
  const phaseStd = state.multipathLevel * 0.36;

  for (let k = 0; k < 128; k++) {
    const refIdx = k % mod.points.length;
    const [refI, refQ] = mod.points[refIdx];

    const theta = phaseStd > 0 ? randn() * phaseStd : 0;
    const rotI = refI * Math.cos(theta) - refQ * Math.sin(theta);
    const rotQ = refI * Math.sin(theta) + refQ * Math.cos(theta);

    const rxI = rotI + randn() * sigma;
    const rxQ = rotQ + randn() * sigma;

    // Nearest-neighbor symbol error detection
    let nearest = refIdx, minD2 = Infinity;
    for (let j = 0; j < mod.points.length; j++) {
      const di = rxI - mod.points[j][0];
      const dq = rxQ - mod.points[j][1];
      const d2 = di * di + dq * dq;
      if (d2 < minD2) { minD2 = d2; nearest = j; }
    }
    const err = nearest !== refIdx;

    ctx.fillStyle = err ? 'rgba(239, 68, 68, 0.94)' : 'rgba(56, 189, 248, 0.78)';
    ctx.beginPath();
    ctx.arc(cx + rxI * scale, cy - rxQ * scale, err ? 2.6 : 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ideal constellation targets
  ctx.strokeStyle = 'rgba(240, 249, 255, 0.72)';
  ctx.lineWidth = 1.2;
  for (const [ri, rq] of mod.points) {
    ctx.beginPath();
    ctx.arc(cx + ri * scale, cy - rq * scale, 4.3, 0, Math.PI * 2);
    ctx.stroke();
  }
}
