// Bottom RF control deck (TX power, bandwidth, modulation, FEC) + sandbox sliders.
import { $ } from '../utils/dom.js';
import { state } from '../state.js';
import { MODULATIONS, FEC_RATES, thermalNoiseDbm } from '../engine/rf.js';
import { AudioFX } from '../audio.js';

export function setTxPower(dbm) {
  state.txPowerDbm = dbm;
  $('txPowerSlider').value = String(dbm);
  const watts = Math.pow(10, (dbm - 30) / 10);
  $('ctrlTxDbm').textContent = `${dbm} dBm`;
  $('ctrlTxWatt').textContent = `(${watts < 1 ? watts.toFixed(2) : watts.toFixed(1)} W)`;
  const drainEl = $('ctrlDrainRate');
  if (dbm <= 24) { drainEl.textContent = 'Drain: Low'; drainEl.className = 'text-emerald'; }
  else if (dbm <= 30) { drainEl.textContent = 'Drain: Med'; drainEl.className = 'text-amber'; }
  else { drainEl.textContent = 'Drain: HIGH'; drainEl.className = 'text-crimson'; }
}

export function setBandwidth(bw) {
  state.bandwidthMHz = bw;
  document.querySelectorAll('#bwButtons button').forEach(b => b.classList.toggle('active', Number(b.dataset.bw) === bw));
  $('ctrlBwNoiseNote').textContent = `N: ${thermalNoiseDbm(bw).toFixed(1)} dBm`;
}

export function setModulation(modKey) {
  state.modulation = modKey;
  document.querySelectorAll('#modButtons button').forEach(b => b.classList.toggle('active', b.dataset.mod === modKey));
  $('ctrlModBits').textContent = `${MODULATIONS[modKey].bits} bits/sym`;
}

export function setFec(fecKey) {
  state.fecKey = fecKey;
  document.querySelectorAll('#fecButtons button').forEach(b => b.classList.toggle('active', b.dataset.fec === fecKey));
  $('ctrlFecGain').textContent = `+${FEC_RATES[fecKey].gainDb.toFixed(1)} dB`;
}

// Apply a full radio setup at once, e.g. DEFAULT_RF_SETUP at mission start.
export function applyRfSetup({ txPowerDbm, bandwidthMHz, modulation, fecKey }) {
  setTxPower(txPowerDbm);
  setBandwidth(bandwidthMHz);
  setModulation(modulation);
  setFec(fecKey);
}

// Keyboard: 1–4 modulation · ←/→ TX power · ↑/↓ bandwidth · F cycles FEC
const MOD_KEYS = { '1': 'BPSK', '2': 'QPSK', '3': '16QAM', '4': '64QAM' };
const BW_STEPS = [1, 2, 5, 10, 20];
const FEC_CYCLE = ['0.5', '0.75', '1'];

function bindKeyboard() {
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    if (document.querySelector('.modal-backdrop:not(.hidden), .start-screen:not(.hidden)')) return;

    if (MOD_KEYS[e.key]) { setModulation(MOD_KEYS[e.key]); AudioFX.playClick(660); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const next = Math.max(10, Math.min(36, state.txPowerDbm + (e.key === 'ArrowRight' ? 1 : -1)));
      setTxPower(next);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const i = BW_STEPS.indexOf(state.bandwidthMHz) + (e.key === 'ArrowUp' ? 1 : -1);
      if (i >= 0 && i < BW_STEPS.length) { setBandwidth(BW_STEPS[i]); AudioFX.playClick(560); }
    } else if (e.key === 'f' || e.key === 'F') {
      setFec(FEC_CYCLE[(FEC_CYCLE.indexOf(state.fecKey) + 1) % FEC_CYCLE.length]);
      AudioFX.playClick(740);
    } else return;
    e.preventDefault();
  });
}

export function bindControls() {
  $('txPowerSlider').addEventListener('input', e => setTxPower(Number(e.target.value)));
  document.querySelectorAll('#bwButtons button').forEach(btn => {
    btn.addEventListener('click', () => { AudioFX.playClick(560); setBandwidth(Number(btn.dataset.bw)); });
  });
  document.querySelectorAll('#modButtons button').forEach(btn => {
    btn.addEventListener('click', () => { AudioFX.playClick(660); setModulation(btn.dataset.mod); });
  });
  document.querySelectorAll('#fecButtons button').forEach(btn => {
    btn.addEventListener('click', () => { AudioFX.playClick(740); setFec(btn.dataset.fec); });
  });

  bindKeyboard();

  // Sandbox (practice) hazard sliders
  $('sbPathSlider').addEventListener('input', e => { state.sbPathLoss = +e.target.value; $('sbPathVal').textContent = `${state.sbPathLoss} dB`; });
  $('sbFadeSlider').addEventListener('input', e => { state.sbFadeDb = +e.target.value; $('sbFadeVal').textContent = `${state.sbFadeDb} dB`; });
  $('sbJamSlider').addEventListener('input', e => { state.sbJamDb = +e.target.value; $('sbJamVal').textContent = `${state.sbJamDb} dB`; });
  $('sbMultiSlider').addEventListener('input', e => { state.sbMulti = +e.target.value; $('sbMultiVal').textContent = `${state.sbMulti}%`; });
}
