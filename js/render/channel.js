// RF link animation (top) + 10-second hazard forecast timeline (bottom).
import { state } from '../state.js';
import { chanCanvas, chanCtx } from './canvas.js';

export function drawChannelRadar(nowMs) {
  const w = chanCanvas.clientWidth;
  const h = chanCanvas.clientHeight;
  if (!w || !h) return;

  const ctx = chanCtx;
  ctx.clearRect(0, 0, w, h);

  const splitY = Math.round(h * 0.54);

  // --- TOP SECTION: Ground Station <-> Target Animated RF Beam ---
  const gsX = 44, gsY = splitY * 0.65;
  const tgtX = w - 52, tgtY = splitY * 0.34 + Math.sin(nowMs * 0.0022) * 5;

  const beamColor = state.linkDropped ? '#ef4444' : (state.ber >= 1e-3 ? '#f59e0b' : '#10b981');
  ctx.strokeStyle = beamColor;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  const steps = 60;
  const waveFreq = 0.22 + (state.bandwidthMHz / 20) * 0.42;
  const amp = state.linkDropped ? 9 : 4.5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = gsX + (tgtX - gsX) * t;
    const yBase = gsY + (tgtY - gsY) * t;
    const jitter = state.linkDropped ? (Math.random() - 0.5) * 6 : 0;
    const y = yBase + Math.sin(i * waveFreq - nowMs * 0.013) * amp + jitter;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Ground Station Dish
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(gsX, gsY, 10, Math.PI * 0.8, Math.PI * 1.85);
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(gsX - 4, gsY + 4, 8, 12);
  ctx.font = '10px ui-monospace, monospace';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('GND', gsX - 10, gsY + 28);

  // Target Node
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(tgtX - 12, tgtY - 6, 24, 12);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(tgtX - 24, tgtY - 3, 10, 6);
  ctx.fillRect(tgtX + 14, tgtY - 3, 10, 6);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(state.mission.targetLabel, tgtX - 22, tgtY + 22);

  // Weather / Jammer Particles
  const showHazardFx = state.activeEvent || state.sbFadeDb > 3 || state.sbJamDb > 3;
  if (showHazardFx) {
    const isJam = (state.activeEvent && state.activeEvent.type === 'jam') || state.sbJamDb > 3;
    ctx.strokeStyle = isJam ? 'rgba(239, 68, 68, 0.55)' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 16; i++) {
      const px = ((i * 59 + nowMs * 0.12) % Math.max(40, w - 80)) + 40;
      const py = ((i * 31 + nowMs * 0.18) % Math.max(20, splitY - 16)) + 8;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 4, py + 9); ctx.stroke();
    }
  }

  // --- BOTTOM SECTION: 10-Second Scrolling Forecast Timeline ---
  ctx.fillStyle = 'rgba(13, 21, 38, 0.94)';
  ctx.fillRect(0, splitY, w, h - splitY);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.beginPath(); ctx.moveTo(0, splitY); ctx.lineTo(w, splitY); ctx.stroke();

  const nowX = 52;
  const horizonSec = 10;
  const pxPerSec = (w - nowX - 14) / horizonSec;

  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px ui-monospace, monospace';
  ctx.fillText('FORECAST (+10s WINDOW)', nowX + 8, splitY + 15);

  if (!state.mission.official) {
    ctx.fillStyle = '#38bdf8';
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillText('RF BENCH SANDBOX — Adjust hazard sliders below', 16, splitY + (h - splitY) * 0.62);
    return;
  }

  // Draw tick marks (+2s, +4s, +6s, +8s, +10s)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.font = '9px ui-monospace, monospace';
  for (let s = 2; s <= 10; s += 2) {
    const tx = nowX + s * pxPerSec;
    ctx.beginPath(); ctx.moveTo(tx, splitY + 20); ctx.lineTo(tx, h); ctx.stroke();
    ctx.fillText(`+${s}s`, tx - 8, h - 5);
  }

  // Draw deterministic upcoming/active hazard blocks
  const barY = splitY + 24;
  const barH = Math.max(24, h - splitY - 42);
  for (const ev of state.mission.events) {
    const x1 = nowX + (ev.start - state.elapsed) * pxPerSec;
    const x2 = nowX + (ev.end - state.elapsed) * pxPerSec;
    if (x2 < 0 || x1 > w) continue;

    const drawX = Math.max(0, x1);
    const drawW = Math.min(w, x2) - drawX;

    ctx.fillStyle = ev.color + '33';
    ctx.strokeStyle = ev.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(drawX, barY, Math.max(6, drawW), barH, 6);
    else ctx.rect(drawX, barY, Math.max(6, drawW), barH);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px ui-monospace, monospace';
    const impact = ev.jamDb > 0 ? `+${ev.jamDb}dB JAM` : `-${ev.fadeDb}dB`;
    ctx.fillText(`${ev.label} (${impact})`, drawX + 6, barY + barH / 2 + 4);
  }

  // NOW line
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(nowX, splitY); ctx.lineTo(nowX, h); ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 10px ui-monospace, monospace';
  ctx.fillText('NOW', nowX - 28, splitY + 15);
}
