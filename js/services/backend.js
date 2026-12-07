// Supabase access for the GAME page (participants). The organizer page has its
// own client in js/admin/admin.js.
import { SUPABASE_URL, SUPABASE_KEY, SUPABASE_JS_CDN } from '../config/backend.js';

export const backendConfigured = () =>
  Boolean(SUPABASE_URL && SUPABASE_KEY && !SUPABASE_KEY.startsWith('PASTE_'));

let clientPromise = null;
function getClient() {
  if (!backendConfigured()) return Promise.reject(new Error('Backend not configured'));
  if (!clientPromise) {
    clientPromise = import(SUPABASE_JS_CDN).then(({ createClient }) =>
      // Participants never use Supabase Auth, so don't pick up an organizer session.
      createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
    );
    clientPromise.catch(() => { clientPromise = null; });
  }
  return clientPromise;
}

function withTimeout(promise, ms = 8000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Server not responding. Check your internet.')), ms))
  ]);
}

async function rpc(fn, args) {
  const sb = await getClient();
  const { data, error } = await withTimeout(sb.rpc(fn, args));
  if (error) throw new Error(error.message || 'Server error');
  return data;
}

/** Returns { mode, event_open, attempts_per_level, event_name } or null if unreachable. */
export async function fetchSettings() {
  if (!backendConfigured()) return null;
  try {
    const sb = await getClient();
    const { data, error } = await withTimeout(
      sb.from('event_settings').select('mode, event_open, attempts_per_level, event_name').eq('id', 1).single()
    );
    if (error) throw error;
    return data;
  } catch (err) {
    console.warn('[backend] settings unavailable, using free play:', err.message || err);
    return null;
  }
}

export const participantLogin = (regId, name) => rpc('participant_login', { p_reg_id: regId, p_name: name });
export const participantStatus = (token) => rpc('participant_status', { p_token: token });
export const startAttempt = (token, level) => rpc('start_attempt', { p_token: token, p_level: level });
export const finishAttempt = (token, attemptId, score, completed, breakdown) =>
  rpc('finish_attempt', { p_token: token, p_attempt_id: attemptId, p_score: score, p_completed: completed, p_breakdown: breakdown });

/**
 * Fire-and-forget submit that survives the page closing (fetch keepalive).
 * Used when a participant closes/refreshes the tab mid-run so the score so far is kept.
 */
export function finishAttemptOnUnload(token, attemptId, score, completed, breakdown) {
  if (!backendConfigured()) return;
  try {
    fetch(`${SUPABASE_URL}/rest/v1/rpc/finish_attempt`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify({ p_token: token, p_attempt_id: attemptId, p_score: score, p_completed: completed, p_breakdown: breakdown })
    });
  } catch { /* page is closing; nothing else we can do */ }
}
