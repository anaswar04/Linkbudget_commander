// Start screen, participant login and level-select rendering (no game logic here).
import { $ } from '../utils/dom.js';
import { escapeHtml } from '../utils/helpers.js';
import { MISSIONS, LEVEL_COUNT } from '../config/missions.js';
import { getMissionGrade } from '../engine/scoring.js';

const HELP_LABEL = { full: '🧭 Full coaching', some: '🧭 Warnings only', none: '🚫 No help' };

/** settings: event_settings row or null. reachable=false → backend configured but offline. */
export function setStartMode(settings, configured) {
  const pill = $('startModePill');
  if (settings && settings.mode === 'event') {
    pill.textContent = `EVENT MODE • ${settings.event_name}`;
    pill.className = 'badge badge-amber';
    $('startHint').textContent = 'Log in with the name and registration ID you registered with.';
  } else {
    pill.textContent = configured && !settings ? 'FREE PLAY • offline' : 'FREE PLAY';
    pill.className = 'badge badge-emerald';
    $('startHint').textContent = 'No login needed. Play any level as often as you like.';
  }
}

export function setLoginError(msg) {
  $('loginError').textContent = msg || '';
}

/**
 * view (free):  { mode: 'free', freeBests: [n, n, n] }
 * view (event): { mode: 'event', progress: [{level, used, best}], attemptsPerLevel, eventOpen, participant, eventName }
 * onPick(levelIndex) is called when an enabled card is clicked.
 */
export function renderLevelSelect(view, onPick) {
  const isEvent = view.mode === 'event';
  const ap = view.attemptsPerLevel;
  const progress = view.progress || [];
  const allDone = isEvent && progress.length === LEVEL_COUNT && progress.every(p => p.used >= ap);
  const total = progress.reduce((s, p) => s + (p.best || 0), 0);

  $('lvlSub').textContent = isEvent
    ? `${view.eventName} • ${view.participant.name} (${view.participant.reg_id})`
    : 'Free play';
  $('btnLvlRefresh').classList.toggle('hidden', !isEvent);

  // Banner
  const banner = $('lvlBanner');
  if (!isEvent) {
    banner.innerHTML = '🎮 <b>Free play</b>: try any level as often as you like. The practice bench has no timer.';
    banner.dataset.tone = 'info';
  } else if (allDone) {
    banner.innerHTML = `🎉 <b>All levels complete!</b> Your total: <b>${total} / ${LEVEL_COUNT * 1000}</b>. Your results have been sent to the organizers.`;
    banner.dataset.tone = 'ok';
  } else if (!view.eventOpen) {
    banner.innerHTML = '⏳ <b>Waiting for the organizer to open the event…</b> This page checks automatically.';
    banner.dataset.tone = 'warn';
  } else {
    banner.innerHTML = `Play the levels <b>in order</b>. You get <b>${ap} attempts</b> per level and your <b>best</b> attempt counts.`;
    banner.dataset.tone = 'info';
  }

  // Cards
  const grid = $('levelGrid');
  grid.innerHTML = '';
  MISSIONS.forEach((m, i) => {
    if (!m.official && isEvent) return; // practice disabled during the event

    let left, right, disabled = false, lockText = '';
    if (!m.official) {
      left = '<span class="text-cyan">No timer, no score</span>';
      right = 'Practice';
    } else if (!isEvent) {
      const b = view.freeBests[i] || 0;
      left = `Best: <strong>${b > 0 ? `${b} (${getMissionGrade(b)})` : '—'}</strong>`;
      right = 'Unlimited tries';
    } else {
      const p = progress[i] || { used: 0, best: 0 };
      const prev = progress[i - 1];
      const locked = i > 0 && (!prev || prev.used < ap);
      const done = p.used >= ap;
      left = done ? `✓ Final best: <strong>${p.best}</strong>` : p.used > 0 ? `Best so far: <strong>${p.best}</strong>` : 'Best: —';
      right = `Attempts: <strong>${p.used} / ${ap}</strong>`;
      if (locked) { disabled = true; lockText = `🔒 Finish ${MISSIONS[i - 1].level} first`; }
      else if (done) { disabled = true; lockText = '✓ Completed'; }
      else if (!view.eventOpen) { disabled = true; lockText = '⏳ Not open yet'; }
    }

    const card = document.createElement('button');
    card.className = `mission-card${disabled ? ' is-disabled' : ''}`;
    card.disabled = disabled;
    card.innerHTML = `
      <div class="m-top">
        <span class="badge ${m.badgeClass}">${escapeHtml(m.level.toUpperCase())}</span>
        <span class="mono text-dim" style="font-size:11px;">${m.official ? `${m.quotaMB} MB / ${m.duration}s` : 'NO TIMER'}</span>
      </div>
      <div class="m-name">${escapeHtml(m.name)}</div>
      <div class="m-desc">${escapeHtml(m.desc)}</div>
      <div class="m-help mono">${HELP_LABEL[m.help] || ''}</div>
      <div class="m-best"><span class="text-dim">${left}</span><span class="text-dim">${right}</span></div>
      ${lockText ? `<div class="m-lock">${lockText}</div>` : ''}`;
    if (!disabled) card.addEventListener('click', () => onPick(i));
    grid.appendChild(card);
  });
}
