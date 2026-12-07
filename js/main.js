// Entry point: wires up buttons, then runs the game loop.
import { $, show, hide } from './utils/dom.js';
import { DEFAULT_RF_SETUP } from './config/missions.js';
import { AudioFX } from './audio.js';
import { stepSimulation } from './engine/simulation.js';
import { resizeCanvases } from './render/canvas.js';
import { drawConstellation } from './render/constellation.js';
import { drawChannelRadar } from './render/channel.js';
import { updateLiveUI } from './ui/hud.js';
import { updateCoach } from './ui/coach.js';
import { applyRfSetup, bindControls } from './ui/controls.js';
import { bindAppUi, initApp, finishMission } from './game.js';

function bindGuideAndMute() {
  $('btnGuide').addEventListener('click', () => { AudioFX.playClick(580); show('guideModal'); });
  $('btnCloseGuide').addEventListener('click', () => hide('guideModal'));
  // Phones: the I/Q constellation panel is collapsed until requested
  $('btnToggleIq').addEventListener('click', () => {
    document.body.classList.toggle('show-iq');
    resizeCanvases();
  });
  $('btnMute').addEventListener('click', () => {
    AudioFX.muted = !AudioFX.muted;
    $('btnMute').textContent = AudioFX.muted ? '🔇' : '🔊';
  });
}

// ---- Main loop ----
// The simulation advances in fixed 1/30 s steps based on REAL elapsed time, so a
// slow laptop or a hidden tab cannot slow the mission clock down (fair for all).
const STEP_S = 1 / 30;
const MAX_CATCHUP_S = 600;
let lastTs = performance.now();
let accumulator = 0;

function gameLoop(now) {
  accumulator += Math.min(MAX_CATCHUP_S, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  while (accumulator >= STEP_S) {
    accumulator -= STEP_S;
    const outcome = stepSimulation(STEP_S);
    if (outcome) { finishMission(outcome); accumulator = 0; break; }
  }

  updateLiveUI();
  updateCoach(now);
  drawConstellation();
  drawChannelRadar(now);

  requestAnimationFrame(gameLoop);
}

// ---- Boot ----
bindControls();
bindAppUi();
bindGuideAndMute();
window.addEventListener('resize', resizeCanvases);

window.addEventListener('load', () => {
  applyRfSetup(DEFAULT_RF_SETUP);
  resizeCanvases();
  initApp();
  lastTs = performance.now();
  requestAnimationFrame(gameLoop);
});
