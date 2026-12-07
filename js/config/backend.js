// Supabase connection. Both values are PUBLIC and safe to ship in the browser:
// security comes from the Row Level Security rules in supabase/schema.sql.
//
// Get the key from: Supabase Dashboard → Project Settings → API Keys →
//   "Publishable key" (sb_publishable_...)  or the legacy "anon public" key.
// NEVER put the secret / service_role key here.

export const SUPABASE_URL = 'https://eklplwrenlqtjkuuhbgo.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_Y0vJ7TwhGSDS7oUO-lNyZw_2Lq6r0sn';

export const SUPABASE_JS_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
