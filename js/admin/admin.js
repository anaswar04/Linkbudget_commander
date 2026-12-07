// Organizer console: Supabase Auth login, game mode control, live results, participant list.
import { SUPABASE_URL, SUPABASE_KEY, SUPABASE_JS_CDN } from '../config/backend.js';
import { $, show, hide } from '../utils/dom.js';
import { showToast, escapeHtml, csvCell, downloadFile } from '../utils/helpers.js';
import { MISSIONS, LEVEL_COUNT } from '../config/missions.js';

const AUTO_REFRESH_MS = 10000;
const PAGE = 1000;

let sb = null;
let settings = null;
let results = [];
let autoTimer = null;

// =============================================================================
// Auth
// =============================================================================
async function init() {
  if (!SUPABASE_KEY || SUPABASE_KEY.startsWith('PASTE_')) { show('cfgWarning'); return; }
  try {
    const { createClient } = await import(SUPABASE_JS_CDN);
    sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  } catch {
    show('cfgWarning');
    $('cfgWarning').querySelector('p').textContent = 'Could not load the Supabase library. Check your internet connection and reload.';
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (session) await enter(session);
  else { show('loginPanel'); $('loginEmail').focus(); }
}

async function signIn() {
  const email = $('loginEmail').value.trim();
  const password = $('loginPassword').value;
  if (!email || !password) { $('loginErr').textContent = 'Enter email and password.'; return; }
  $('btnSignIn').disabled = true;
  $('loginErr').textContent = '';
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  $('btnSignIn').disabled = false;
  if (error) { $('loginErr').textContent = error.message; return; }
  await enter(data.session);
}

async function enter(session) {
  hide('loginPanel');
  $('adminWho').textContent = session.user.email;
  show('btnSignOut');

  const { data: isOrg, error } = await sb.rpc('is_organizer');
  if (error || !isOrg) {
    $('notOrgEmail').textContent = session.user.email;
    show('notOrganizerPanel');
    return;
  }
  show('dashboard');
  await loadSettings();
  await loadResults();
  setAutoRefresh($('autoRefresh').checked);
}

async function signOut() {
  await sb.auth.signOut();
  location.reload();
}

// =============================================================================
// Settings
// =============================================================================
async function loadSettings() {
  const { data, error } = await sb.from('event_settings').select('*').eq('id', 1).single();
  if (error) { showToast(`Settings: ${error.message}`, true); return; }
  settings = data;
  renderSettings();
}

function renderSettings() {
  const isEvent = settings.mode === 'event';
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === settings.mode));
  $('eventControls').classList.toggle('hidden', !isEvent);

  const badge = $('eventOpenBadge');
  badge.textContent = settings.event_open ? 'OPEN: participants can play' : 'CLOSED';
  badge.className = `badge ${settings.event_open ? 'badge-emerald' : 'badge-amber'}`;
  $('eventOpenHint').textContent = settings.event_open
    ? 'Close it to stop new attempts (running attempts can still finish).'
    : 'Participants can log in and wait; nobody can start a level yet.';
  const btn = $('btnToggleOpen');
  btn.textContent = settings.event_open ? '■ Close event' : '▶ Open event';
  btn.className = `btn btn-lg ${settings.event_open ? 'btn-danger' : 'btn-emerald'}`;

  if (document.activeElement !== $('cfgEventName')) $('cfgEventName').value = settings.event_name;
  if (document.activeElement !== $('cfgAttempts')) $('cfgAttempts').value = settings.attempts_per_level;
  $('settingsSaved').textContent = `Last change: ${new Date(settings.updated_at).toLocaleString()}`;
}

async function updateSettings(patch, okMsg) {
  const { data, error } = await sb.from('event_settings')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', 1).select().single();
  if (error) { showToast(error.message, true); return false; }
  settings = data;
  renderSettings();
  renderResults();
  showToast(okMsg);
  return true;
}

function onModeClick(mode) {
  if (mode === settings.mode) return;
  const msg = mode === 'event'
    ? 'Switch to EVENT mode?\n\nPlayers will need to log in, practice is disabled, and attempts are limited.\nThe event stays CLOSED until you press "Open event".'
    : 'Switch to FREE PLAY?\n\nAnyone can play without login. Event results stay saved in the database.';
  if (!confirm(msg)) return;
  updateSettings(mode === 'event' ? { mode, event_open: false } : { mode, event_open: false },
    mode === 'event' ? 'Event mode on (closed)' : 'Free play on');
}

function onToggleOpen() {
  const open = !settings.event_open;
  if (!open && !confirm('Close the event? Participants will not be able to start new attempts.')) return;
  updateSettings({ event_open: open }, open ? 'Event is OPEN' : 'Event closed');
}

function onSaveCfg() {
  const n = Number($('cfgAttempts').value);
  const name = $('cfgEventName').value.trim();
  if (!Number.isInteger(n) || n < 1 || n > 10) { showToast('Attempts must be 1–10.', true); return; }
  if (!name) { showToast('Event name cannot be empty.', true); return; }
  updateSettings({ attempts_per_level: n, event_name: name }, 'Settings saved');
}

// =============================================================================
// Results
// =============================================================================
async function fetchAll(table, columns, orderCol) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from(table).select(columns).order(orderCol).range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < PAGE) return out;
  }
}

async function loadResults() {
  try {
    const [participants, attempts] = await Promise.all([
      fetchAll('participants', 'reg_id, name, created_at', 'reg_id'),
      fetchAll('attempts', 'id, reg_id, level, attempt_no, status, score, completed, started_at, finished_at', 'id')
    ]);
    results = summarize(participants, attempts);
    renderResults();
  } catch (err) {
    showToast(`Results: ${err.message}`, true);
  }
}

function summarize(participants, attempts) {
  const byReg = new Map(participants.map(p => [p.reg_id, {
    ...p,
    levels: Array.from({ length: LEVEL_COUNT }, () => ({ used: 0, best: 0, running: false, lastAt: null })),
    total: 0, playing: false, lastAt: null
  }]));
  for (const a of attempts) {
    const r = byReg.get(a.reg_id);
    if (!r || a.level >= LEVEL_COUNT) continue;
    const L = r.levels[a.level];
    L.used++;
    L.best = Math.max(L.best, a.score);
    if (a.status === 'running') { L.running = true; r.playing = true; }
    const t = a.finished_at || a.started_at;
    if (!L.lastAt || t > L.lastAt) L.lastAt = t;
    if (!r.lastAt || t > r.lastAt) r.lastAt = t;
  }
  for (const r of byReg.values()) r.total = r.levels.reduce((s, L) => s + L.best, 0);
  return [...byReg.values()];
}

function statusOf(r) {
  const ap = settings?.attempts_per_level || 2;
  const used = r.levels.reduce((s, L) => s + L.used, 0);
  if (used === 0) return { text: 'Not started', cls: 'text-dim', done: false };
  const cur = r.levels.findIndex(L => L.used < ap);
  if (cur === -1) return { text: '✓ Finished', cls: 'text-emerald', done: true };
  const L = r.levels[cur];
  return { text: `${r.playing ? '▶ Playing ' : ''}${MISSIONS[cur].level} ${L.used}/${ap}`, cls: r.playing ? 'text-cyan' : 'text-amber', done: false };
}

function rankedResults() {
  return results
    .map(r => ({ ...r, status: statusOf(r) }))
    .sort((a, b) =>
      (b.total - a.total) ||
      (Number(b.status.done) - Number(a.status.done)) ||
      String(a.lastAt || '9').localeCompare(String(b.lastAt || '9')) ||
      a.reg_id.localeCompare(b.reg_id));
}

function renderResults() {
  if (!settings) return;
  const ap = settings.attempts_per_level;
  const ranked = rankedResults();
  const q = $('resultsSearch').value.trim().toLowerCase();
  const shown = q ? ranked.filter(r => r.reg_id.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)) : ranked;

  const started = ranked.filter(r => r.status.text !== 'Not started').length;
  const finished = ranked.filter(r => r.status.done).length;
  const playing = ranked.filter(r => r.playing).length;
  $('resultsStats').innerHTML = `
    <span class="badge badge-cyan">REGISTERED: ${ranked.length}</span>
    <span class="badge badge-amber">STARTED: ${started}</span>
    <span class="badge badge-purple">PLAYING NOW: ${playing}</span>
    <span class="badge badge-emerald">FINISHED: ${finished}</span>`;

  const body = $('resultsBody');
  if (shown.length === 0) {
    body.innerHTML = `<tr><td colspan="9" class="text-dim" style="text-align:center;padding:20px;">${ranked.length ? 'No match.' : 'No participants yet. Add them below.'}</td></tr>`;
    return;
  }
  body.innerHTML = shown.map(r => {
    const rank = ranked.indexOf(r) + 1;
    const lvl = (L) => L.used === 0 ? '<span class="text-dim">—</span>'
      : `${L.best}<small>(${L.used}/${ap})</small>${L.running ? ' <span class="text-cyan">▶</span>' : ''}`;
    const reg = escapeHtml(r.reg_id);
    return `<tr>
      <td class="mono" style="font-weight:800;color:${rank === 1 && r.total > 0 ? '#fbbf24' : '#cbd5e1'};">${rank}</td>
      <td class="mono text-cyan">${reg}</td>
      <td style="font-weight:600;color:#fff;">${escapeHtml(r.name)}</td>
      ${r.levels.map(L => `<td class="lvl-cell">${lvl(L)}</td>`).join('')}
      <td class="mono" style="font-weight:800;color:#6ee7b7;">${r.total}</td>
      <td class="${r.status.cls}" style="font-size:12px;">${escapeHtml(r.status.text)}</td>
      <td><div class="row-actions">
        <select data-reset="${reg}" title="Delete attempts so the participant can replay">
          <option value="">Reset…</option>
          ${MISSIONS.slice(0, LEVEL_COUNT).map((m, i) => `<option value="${i}">${m.level}</option>`).join('')}
          <option value="all">All levels</option>
        </select>
        <button class="btn btn-danger" data-delete="${reg}" title="Remove participant">🗑</button>
      </div></td>
    </tr>`;
  }).join('');
}

async function resetAttempts(regId, which) {
  const label = which === 'all' ? 'ALL levels' : MISSIONS[Number(which)].level;
  if (!confirm(`Reset ${label} for ${regId}?\n\nTheir attempts (and scores) on ${label} will be deleted.`)) return;
  let q = sb.from('attempts').delete().eq('reg_id', regId);
  if (which !== 'all') q = q.eq('level', Number(which));
  const { error } = await q;
  if (error) { showToast(error.message, true); return; }
  showToast(`Reset ${label} for ${regId}`);
  loadResults();
}

async function deleteParticipant(regId) {
  if (!confirm(`Remove participant ${regId}?\n\nThis also deletes all of their attempts.`)) return;
  const { error } = await sb.from('participants').delete().eq('reg_id', regId);
  if (error) { showToast(error.message, true); return; }
  showToast(`Removed ${regId}`);
  loadResults();
}

function exportCsv() {
  const ranked = rankedResults();
  if (!ranked.length) { showToast('Nothing to export.', true); return; }
  const header = ['Rank', 'Reg ID', 'Name'];
  MISSIONS.slice(0, LEVEL_COUNT).forEach(m => header.push(`${m.level} best`, `${m.level} attempts`));
  header.push('Total', 'Status', 'Last activity');
  const rows = ranked.map((r, i) => [
    i + 1, r.reg_id, r.name,
    ...r.levels.flatMap(L => [L.best, L.used]),
    r.total, r.status.text, r.lastAt ? new Date(r.lastAt).toLocaleString() : ''
  ].map(csvCell).join(','));
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  downloadFile(`LBC_results_${stamp}.csv`, [header.map(csvCell).join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
  showToast('Results exported');
}

function setAutoRefresh(on) {
  clearInterval(autoTimer);
  autoTimer = on ? setInterval(() => { loadSettings(); loadResults(); }, AUTO_REFRESH_MS) : null;
}

// =============================================================================
// Participants
// =============================================================================
const normRegId = (s) => String(s || '').trim().toUpperCase();
const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ');

async function upsertParticipants(list) {
  const { error } = await sb.from('participants').upsert(list, { onConflict: 'reg_id' });
  if (error) throw error;
}

async function addOne() {
  const reg_id = normRegId($('addRegId').value);
  const name = normName($('addName').value);
  if (!reg_id || !name) { showToast('Enter both registration ID and name.', true); return; }
  try {
    await upsertParticipants([{ reg_id, name }]);
    $('addRegId').value = '';
    $('addName').value = '';
    $('addRegId').focus();
    showToast(`Saved ${reg_id}`);
    loadResults();
  } catch (err) { showToast(err.message, true); }
}

async function bulkImport() {
  const lines = $('bulkInput').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rows = new Map();
  const bad = [];
  lines.forEach((line, i) => {
    const parts = line.includes('\t') ? line.split('\t') : line.split(',');
    const reg_id = normRegId(parts[0]);
    const name = normName(parts.slice(1).join(' '));
    if (i === 0 && /reg|id/i.test(parts[0]) && /name/i.test(parts.slice(1).join(' '))) return; // header row
    if (!reg_id || !name) { bad.push(i + 1); return; }
    rows.set(reg_id, { reg_id, name });
  });
  if (!rows.size) { $('bulkResult').textContent = 'Nothing to import.'; return; }
  try {
    await upsertParticipants([...rows.values()]);
    $('bulkResult').textContent = `Imported ${rows.size} participant(s).${bad.length ? ` Skipped line(s): ${bad.join(', ')}` : ''}`;
    $('bulkInput').value = '';
    loadResults();
  } catch (err) {
    $('bulkResult').textContent = `Import failed: ${err.message}`;
  }
}

// =============================================================================
// Bindings
// =============================================================================
$('btnSignIn').addEventListener('click', signIn);
$('loginPassword').addEventListener('keydown', e => { if (e.key === 'Enter') signIn(); });
$('btnSignOut').addEventListener('click', signOut);
document.querySelectorAll('.mode-btn').forEach(b => b.addEventListener('click', () => onModeClick(b.dataset.mode)));
$('btnToggleOpen').addEventListener('click', onToggleOpen);
$('btnSaveCfg').addEventListener('click', onSaveCfg);
$('btnRefresh').addEventListener('click', () => { loadSettings(); loadResults(); });
$('btnExportCsv').addEventListener('click', exportCsv);
$('autoRefresh').addEventListener('change', e => setAutoRefresh(e.target.checked));
$('resultsSearch').addEventListener('input', renderResults);
$('btnAddOne').addEventListener('click', addOne);
$('addName').addEventListener('keydown', e => { if (e.key === 'Enter') addOne(); });
$('btnBulkImport').addEventListener('click', bulkImport);
$('resultsBody').addEventListener('change', e => {
  const sel = e.target.closest('select[data-reset]');
  if (sel && sel.value) { const v = sel.value; sel.value = ''; resetAttempts(sel.dataset.reset, v); }
});
$('resultsBody').addEventListener('click', e => {
  const btn = e.target.closest('button[data-delete]');
  if (btn) deleteParticipant(btn.dataset.delete);
});

init();
