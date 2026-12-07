// Browser storage: free-play personal bests + the participant's event login.

const KEY_FREE_BESTS = 'lbc_free_bests_v2';
const KEY_EVENT_SESSION = 'lbc_event_session_v2';

function readJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v ?? fallback;
  } catch { return fallback; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full / blocked */ }
}

// ---- Free play: best score per level on this device ----
export function loadFreeBests() {
  const b = readJson(KEY_FREE_BESTS, null);
  return Array.isArray(b) && b.length === 3 ? b : [0, 0, 0];
}
export function saveFreeBest(level, score) {
  const b = loadFreeBests();
  const isNew = score > (b[level] || 0);
  if (isNew) { b[level] = score; writeJson(KEY_FREE_BESTS, b); }
  return { isNew, best: b[level] };
}

// ---- Event mode: login session { token, reg_id, name } ----
export function loadEventSession() {
  const s = readJson(KEY_EVENT_SESSION, null);
  return s && s.token && s.reg_id ? s : null;
}
export function saveEventSession(s) { writeJson(KEY_EVENT_SESSION, s); }
export function clearEventSession() {
  try { localStorage.removeItem(KEY_EVENT_SESSION); } catch { /* ignore */ }
}
