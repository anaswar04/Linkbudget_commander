// App flow: start screen → (login) → level select → countdown → mission → debrief.
// Free play keeps scores on the device; event mode reserves/submits attempts on Supabase.
import { $, show, hide } from './utils/dom.js';
import { showToast, escapeHtml } from './utils/helpers.js';
import { state, freshStats, isEventMode } from './state.js';
import { MISSIONS, LEVEL_COUNT, DEFAULT_RF_SETUP } from './config/missions.js';
import { calculateScoreBreakdown } from './engine/scoring.js';
import * as backend from './services/backend.js';
import { loadFreeBests, saveFreeBest, loadEventSession, saveEventSession, clearEventSession } from './services/localStore.js';
import { AudioFX } from './audio.js';
import { resizeCanvases } from './render/canvas.js';
import { refreshPlayerChip } from './ui/hud.js';
import { applyRfSetup } from './ui/controls.js';
import { showDebrief, setDebriefStatus, setDebriefActions } from './ui/debrief.js';
import { setStartMode, setLoginError, renderLevelSelect } from './ui/screens.js';

const STATUS_POLL_MS = 5000;
let statusPoll = null;
let busy = false;
let countdownTimer = null;

const token = () => state.app.participant?.token;
const attemptsPerLevel = () => state.app.settings?.attempts_per_level || 2;

// =============================================================================
// Settings & participant status
// =============================================================================
function applySettings(settings) {
  state.app.settings = settings;
  state.app.mode = settings?.mode === 'event' ? 'event' : 'free';
  setStartMode(settings, backend.backendConfigured());
  refreshPlayerChip();
}

function applyStatus(st) {
  state.app.progress = st.levels;
  state.app.settings = {
    ...(state.app.settings || {}),
    mode: st.mode, event_open: st.event_open, attempts_per_level: st.attempts_per_level, event_name: st.event_name
  };
  state.app.mode = st.mode === 'event' ? 'event' : 'free';
  if (state.app.participant) state.app.participant.name = st.name;
  refreshPlayerChip();
}

async function loadParticipant(session) {
  const st = await backend.participantStatus(session.token);
  state.app.participant = { token: session.token, reg_id: st.reg_id, name: st.name };
  applyStatus(st);
}

/** Refresh progress from the server. Returns false if the session is gone. */
async function refreshStatus({ quiet = true } = {}) {
  if (!state.app.participant) return false;
  try {
    applyStatus(await backend.participantStatus(token()));
    if (!$('levelModal').classList.contains('hidden')) renderLevels();
    return true;
  } catch (err) {
    if (/session/i.test(err.message)) { forceRelogin(err.message); return false; }
    if (!quiet) showToast(err.message, true);
    return true;
  }
}

function forceRelogin(msg) {
  clearEventSession();
  state.app.participant = null;
  state.app.progress = null;
  stopPoll();
  hide('levelModal');
  hide('debriefModal');
  refreshPlayerChip();
  show('loginModal');
  setLoginError(msg);
}

function startPoll() {
  stopPoll();
  statusPoll = setInterval(() => {
    if ($('levelModal').classList.contains('hidden')) { stopPoll(); return; }
    refreshStatus();
  }, STATUS_POLL_MS);
}
function stopPoll() { clearInterval(statusPoll); statusPoll = null; }

// =============================================================================
// Start screen & login
// =============================================================================
export async function initApp() {
  refreshPlayerChip();
  show('startScreen');
  applySettings(await backend.fetchSettings());
}

async function onStartClicked() {
  const btn = $('btnStart');
  btn.disabled = true;
  btn.textContent = 'Connecting…';
  AudioFX.playClick(760);
  applySettings(await backend.fetchSettings());
  btn.disabled = false;
  btn.textContent = '▶ Click here to start';
  hide('startScreen');

  if (!isEventMode()) { openLevelSelect(); return; }

  const saved = loadEventSession();
  if (saved) {
    try { await loadParticipant(saved); openLevelSelect(); return; }
    catch { clearEventSession(); }
  }
  showLogin();
}

function showLogin() {
  $('loginEventName').textContent = state.app.settings?.event_name || 'Event';
  setLoginError('');
  show('loginModal');
  setTimeout(() => $('loginNameInput').focus(), 50);
}

async function onLoginSubmit() {
  const name = $('loginNameInput').value.trim();
  const regId = $('loginIdInput').value.trim();
  if (name.length < 2 || regId.length < 2) { setLoginError('Enter your full name and registration ID.'); return; }

  const btn = $('btnLogin');
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    const res = await backend.participantLogin(regId, name);
    const session = { token: res.token, reg_id: res.reg_id, name: res.name };
    saveEventSession(session);
    await loadParticipant(session);
    hide('loginModal');
    showToast(`Welcome, ${res.name}!`);
    openLevelSelect();
  } catch (err) {
    setLoginError(err.message);
    if (/not active/i.test(err.message)) applySettings(await backend.fetchSettings());
  } finally {
    btn.disabled = false;
    btn.textContent = 'Log in';
  }
}

function logout() {
  if (state.running || state.countingDown) { showToast('Finish the current level first.', true); return; }
  clearEventSession();
  state.app.participant = null;
  state.app.progress = null;
  stopPoll();
  ['levelModal', 'debriefModal', 'loginModal'].forEach(hide);
  refreshPlayerChip();
  show('startScreen');
}

// =============================================================================
// Level select
// =============================================================================
function renderLevels() {
  const event = isEventMode() && state.app.participant;
  renderLevelSelect(event
    ? {
        mode: 'event',
        progress: state.app.progress,
        attemptsPerLevel: attemptsPerLevel(),
        eventOpen: !!state.app.settings?.event_open,
        participant: state.app.participant,
        eventName: state.app.settings?.event_name || 'Event'
      }
    : { mode: 'free', freeBests: loadFreeBests() },
  startLevel);
  $('btnCloseLevelModal').classList.toggle('hidden', !state.hasPlayed);
}

export function openLevelSelect() {
  if (isEventMode() && (state.running || state.countingDown)) {
    showToast('Finish the current level first.', true);
    return;
  }
  if (isEventMode() && !state.app.participant) { showLogin(); return; }
  hide('debriefModal');
  renderLevels();
  show('levelModal');
  if (isEventMode()) { refreshStatus(); startPoll(); }
}

// =============================================================================
// Mission lifecycle
// =============================================================================
async function startLevel(index) {
  const m = MISSIONS[index];
  if (busy) return;

  if (isEventMode()) {
    if (!m.official) { showToast('Practice is disabled during the event.', true); return; }
    if (!state.app.participant) { showLogin(); return; }
    busy = true;
    try {
      const r = await backend.startAttempt(token(), index);
      state.app.attempt = { id: r.attempt_id, no: r.attempt_no, of: r.attempts_per_level, level: index, submitted: false, pending: null };
    } catch (err) {
      showToast(err.message, true);
      if (/session/i.test(err.message)) forceRelogin(err.message);
      else await refreshStatus();
      return;
    } finally {
      busy = false;
    }
  } else {
    state.app.attempt = null;
  }
  beginMission(m);
}

function beginMission(m) {
  AudioFX.playClick(760);
  stopPoll();
  clearTimeout(countdownTimer);

  state.mission = m;
  state.elapsed = 0;
  state.timeLeft = m.duration;
  state.dataMB = 0;
  state.battery = 100;
  state.running = false;
  state.countingDown = false;
  state.linkDropped = false;
  state.prevLinkDropped = false;
  state.stats = freshStats();
  state.hasPlayed = true;

  // Fair, neutral start for everybody
  applyRfSetup(DEFAULT_RF_SETUP);

  const a = state.app.attempt;
  $('hudMissionName').textContent = `${m.level}: ${m.name}`;
  $('hudModeBadge').textContent = a ? `${m.badge} • ${a.no}/${a.of}` : m.badge;
  $('hudModeBadge').className = `badge ${m.badgeClass}`;
  $('sandboxControls').classList.toggle('hidden', m.official);

  ['levelModal', 'debriefModal', 'loginModal'].forEach(hide);
  resizeCanvases();

  if (!m.official) { state.running = true; return; } // practice bench: no clock
  runCountdown(m);
}

function runCountdown(m) {
  const a = state.app.attempt;
  state.countingDown = true;
  $('cdLevel').textContent = a ? `${m.level} • Attempt ${a.no} of ${a.of}` : m.level;
  $('cdGoal').innerHTML = `Deliver <b>${m.quotaMB} MB</b> in <b>${m.duration} s</b> before the battery runs out`;
  show('countdownOverlay');

  let n = 3;
  const tick = () => {
    if (n > 0) {
      $('cdNum').textContent = String(n);
      AudioFX.playClick(880);
      n--;
      countdownTimer = setTimeout(tick, 1000);
    } else {
      $('cdNum').textContent = 'GO!';
      AudioFX.playLockChime();
      state.countingDown = false;
      state.running = true;
      countdownTimer = setTimeout(() => hide('countdownOverlay'), 600);
    }
  };
  tick();
}

const breakdownPayload = (sc) => ({
  data: sc.dataPts, reliability: sc.relPts, power: sc.powPts, time: sc.timePts,
  quotaPct: sc.quotaPct, cleanPct: sc.cleanPct, batteryPct: sc.batPct
});

export function finishMission({ completed, reason }) {
  state.running = false;
  AudioFX.playFanfare(completed);

  const m = state.mission;
  const sc = calculateScoreBreakdown(state, completed);
  const base = {
    mission: m, completed, reason, score: sc,
    dataMB: state.dataMB, timeLeft: state.timeLeft, battery: state.battery, stats: { ...state.stats }
  };

  const a = state.app.attempt;
  if (isEventMode() && a && !a.submitted) {
    const prevBest = state.app.progress?.[m.id]?.best || 0;
    a.pending = { total: sc.total, completed, breakdown: breakdownPayload(sc) };
    showDebrief({
      ...base,
      attemptLabel: `Attempt ${a.no} of ${a.of}`,
      bestPts: Math.max(prevBest, sc.total),
      isNewBest: a.no > 1 && sc.total > prevBest
    });
    submitAttempt(a);
  } else {
    const { isNew, best } = saveFreeBest(m.id, sc.total);
    showDebrief({ ...base, attemptLabel: 'Free play', bestPts: best, isNewBest: isNew });
    setDebriefActions(freeActions(m));
  }
}

async function submitAttempt(a) {
  setDebriefStatus('⏳ Sending your score…', 'pending');
  setDebriefActions([]);
  try {
    await backend.finishAttempt(token(), a.id, a.pending.total, a.pending.completed, a.pending.breakdown);
    a.submitted = true;
    await refreshStatus();
    const p = state.app.progress?.[a.level] || { used: a.no, best: a.pending.total };
    const levelDone = p.used >= attemptsPerLevel();
    setDebriefStatus(levelDone
      ? `✓ ${MISSIONS[a.level].level} complete. Best score submitted: <b>${p.best}</b>`
      : `✓ Score saved (attempt ${a.no} of ${a.of}). Your best attempt counts.`, 'ok');
    setDebriefActions(eventActions(a.level));
  } catch (err) {
    if (/already closed/i.test(err.message)) {
      a.submitted = true;
      await refreshStatus();
      setDebriefStatus('This attempt was already closed on the server.', 'error');
      setDebriefActions(eventActions(a.level));
    } else {
      setDebriefStatus(`✗ Could not send your score: ${escapeHtml(err.message)}`, 'error');
      setDebriefActions([{ label: '↻ Retry sending score', style: 'primary', onClick: () => submitAttempt(a) }]);
    }
  }
}

function eventActions(level) {
  const ap = attemptsPerLevel();
  const p = state.app.progress?.[level] || { used: ap };
  const actions = [];
  if (p.used < ap) actions.push({ label: `↻ Attempt ${p.used + 1} of ${ap}`, style: 'primary', onClick: () => startLevel(level) });
  else if (level < LEVEL_COUNT - 1) actions.push({ label: `▶ Next: ${MISSIONS[level + 1].level}`, style: 'primary', onClick: () => startLevel(level + 1) });
  else actions.push({ label: '🏁 See final result', style: 'emerald', onClick: openLevelSelect });
  actions.push({ label: '☰ Levels', onClick: openLevelSelect });
  return actions;
}

function freeActions(m) {
  const actions = [{ label: '↻ Retry', style: 'primary', onClick: () => startLevel(m.id) }];
  if (m.id < LEVEL_COUNT - 1) actions.push({ label: `▶ Next: ${MISSIONS[m.id + 1].level}`, style: 'emerald', onClick: () => startLevel(m.id + 1) });
  actions.push({ label: '☰ Levels', onClick: openLevelSelect });
  return actions;
}

// If the tab closes mid-attempt, keep the score so far (or the unsent final score).
function onPageHide() {
  const a = state.app.attempt;
  if (!isEventMode() || !a || a.submitted || !state.app.participant) return;
  if (state.running || state.countingDown) {
    const sc = calculateScoreBreakdown(state, false);
    backend.finishAttemptOnUnload(token(), a.id, sc.total, false, breakdownPayload(sc));
  } else if (a.pending) {
    backend.finishAttemptOnUnload(token(), a.id, a.pending.total, a.pending.completed, a.pending.breakdown);
  } else return;
  a.submitted = true;
}

// =============================================================================
// Bindings
// =============================================================================
export function bindAppUi() {
  $('btnStart').addEventListener('click', onStartClicked);
  $('btnLogin').addEventListener('click', onLoginSubmit);
  ['loginNameInput', 'loginIdInput'].forEach(id =>
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter') onLoginSubmit(); }));
  $('btnLoginBack').addEventListener('click', () => { hide('loginModal'); show('startScreen'); });

  $('btnMissions').addEventListener('click', () => { AudioFX.playClick(520); openLevelSelect(); });
  $('btnLogout').addEventListener('click', logout);
  $('btnCloseLevelModal').addEventListener('click', () => { hide('levelModal'); stopPoll(); });
  $('btnLvlRefresh').addEventListener('click', () => refreshStatus({ quiet: false }));

  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('beforeunload', (e) => {
    if (isEventMode() && state.app.attempt && !state.app.attempt.submitted && (state.running || state.countingDown)) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}
