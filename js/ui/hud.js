// Live HUD, telemetry readouts and participant identity chip.
import { $ } from '../utils/dom.js';
import { state, isEventMode } from '../state.js';
import { calculateScoreBreakdown } from '../engine/scoring.js';

let lastMobileTelemetry = '';

export function updateLiveUI() {
  const m = state.mission;

  if (!m.official) {
    $('hudDataText').textContent = 'SANDBOX';
    $('hudDataBar').style.width = '100%';
    $('hudBatText').textContent = '∞';
    $('hudBatBar').style.width = '100%';
    $('hudBatBar').style.backgroundColor = '#38bdf8';
    $('hudTimeText').textContent = '∞';
    $('hudTimeText').className = 'val text-cyan';
    $('hudProjScore').innerHTML = 'LAB <span style="font-size:10px;color:#94a3b8;">MODE</span>';
  } else {
    $('hudDataText').textContent = `${Math.floor(state.dataMB)} / ${m.quotaMB} MB`;
    $('hudDataBar').style.width = `${Math.min(100, (state.dataMB / m.quotaMB) * 100)}%`;

    $('hudBatText').textContent = `${Math.ceil(state.battery)}%`;
    $('hudBatBar').style.width = `${state.battery}%`;
    $('hudBatBar').style.backgroundColor = state.battery > 40 ? '#10b981' : state.battery > 20 ? '#f59e0b' : '#ef4444';

    $('hudTimeText').textContent = `${state.timeLeft.toFixed(1)}s`;
    $('hudTimeText').className = `val ${state.timeLeft < 10 ? 'text-crimson animate-alert' : ''}`;

    // Live Projected Score (shows what player would score if completing right now vs partial)
    const proj = calculateScoreBreakdown(state, state.dataMB >= m.quotaMB);
    $('hudProjScore').innerHTML = `${proj.total} <span style="font-size:10px;color:#94a3b8;">/1000</span>`;
  }

  // Link status badge
  const badge = $('linkStatusBadge');
  if (state.linkDropped) {
    badge.textContent = 'LINK DROP';
    badge.className = 'badge badge-crimson animate-alert';
    $('linkDropOverlay').classList.remove('hidden');
  } else if (state.ber >= 1e-3) {
    badge.textContent = 'HIGH BER';
    badge.className = 'badge badge-amber';
    $('linkDropOverlay').classList.add('hidden');
  } else {
    badge.textContent = 'LINK LOCKED';
    badge.className = 'badge badge-emerald';
    $('linkDropOverlay').classList.add('hidden');
  }

  // Active hazard indicator
  const hTag = $('activeHazardTag');
  if (state.activeEvent) {
    hTag.textContent = `⚠ ${state.activeEvent.label.toUpperCase()}`;
    hTag.className = 'badge badge-crimson';
  } else {
    hTag.textContent = m.official ? 'CHANNEL: CLEAR' : 'SANDBOX: MANUAL';
    hTag.className = 'badge badge-cyan';
  }

  // Telemetry values
  $('telSnr').textContent = `${state.snrDb.toFixed(1)} dB`;
  $('telBer').textContent = state.ber < 1e-8 ? '<1e-8' : state.ber.toExponential(1);
  $('telBer').className = `v ${state.ber >= 1e-2 ? 'text-crimson' : state.ber >= 1e-3 ? 'text-amber' : 'text-emerald'}`;
  $('telGoodput').textContent = `${state.goodputMbps.toFixed(1)} Mbps`;
  $('telShannon').textContent = `${state.shannonMbps.toFixed(1)} Mbps`;

  // Phone layout: compact one-line summary + flag for "mission in progress"
  document.body.classList.toggle('in-mission', state.running || state.countingDown);
  const linkWord = state.linkDropped ? '<b class="text-crimson">DROP</b>'
    : state.ber >= 1e-3 ? '<b class="text-amber">HIGH BER</b>' : '<b class="text-emerald">LOCKED</b>';
  const mt = `Link ${linkWord} · SNR <b>${state.snrDb.toFixed(1)}</b> dB · BER <b>${state.ber < 1e-8 ? '<1e-8' : state.ber.toExponential(0)}</b> · <b>${state.goodputMbps.toFixed(1)}</b> Mbps`;
  if (mt !== lastMobileTelemetry) { $('mobileTelemetry').innerHTML = mt; lastMobileTelemetry = mt; }

  $('telPrx').textContent = `${state.prxDbm.toFixed(1)} dBm`;
  $('telNoise').textContent = `${state.noiseDbm.toFixed(1)} dBm`;
  $('telLoss').textContent = `-${state.totalLossDb.toFixed(1)} dB`;
  $('telEffSnr').textContent = `${state.effSnrDb.toFixed(1)} dB`;
}

// Participant chip in the HUD: logged-in participant (event) or "Free play".
export function refreshPlayerChip() {
  const p = state.app.participant;
  if (isEventMode() && p) {
    const initials = p.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    $('hudAvatar').textContent = initials || 'P';
    $('hudPlayerName').textContent = p.name;
    $('hudPlayerId').textContent = p.reg_id;
    $('btnLogout').classList.remove('hidden');
  } else {
    $('hudAvatar').textContent = '▶';
    $('hudPlayerName').textContent = 'Free play';
    $('hudPlayerId').textContent = 'Scores stay on this device';
    $('btnLogout').classList.add('hidden');
  }
}
