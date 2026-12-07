# Link Budget Commander

Static web game (HTML + CSS + ES modules, no build step) with a Supabase backend
for event mode.

| Page          | Who            | What                                                         |
|---------------|----------------|--------------------------------------------------------------|
| `index.html`  | Students       | Start screen → (login in event mode) → levels → play         |
| `admin.html`  | Organizers     | Switch Free play / Event mode, open/close event, results, CSV, participants |

## Modes (set by the organizer)

- **Free play** (default, for everyday use after the event): no login, all levels open,
  unlimited retries, practice bench on, best scores kept on the device.
- **Event mode**: participants log in with **name + registration ID** (checked against the
  `participants` table). Levels must be played in order Beginner → Intermediate → Expert,
  **2 attempts per level** (configurable), the **best attempt counts**, practice is off.
  Nobody can start until the organizer presses **Open event**.

Help per level: Beginner = full coaching + safe/unsafe dots on modulation buttons,
Intermediate = warnings only, Expert = no help.

If Supabase is unreachable (or paused), the game falls back to free play.

## One-time setup

1. **Database**: Supabase Dashboard → SQL Editor → paste all of `supabase/schema.sql` → Run.
   This creates the tables, security rules, server functions and two test participants:
   `TEST001 / Test Student One` and `TEST002 / Test Student Two`.
2. **Organizer account**: Authentication → Users → *Add user* (email + password, tick
   *Auto Confirm User*). Then in the SQL Editor:
   ```sql
   insert into public.organizers (user_id)
   select id from auth.users where email = 'you@example.com';
   ```
3. **Turn off public sign-ups**: Authentication → Sign In / Providers → disable
   *Allow new users to sign up* (organizers are added by you only).
4. **Key**: Project Settings → API Keys → copy the **publishable** key (`sb_publishable_…`,
   or the legacy *anon public* key) into `js/config/backend.js`. Never use the secret /
   service_role key.

## Event-day checklist

1. Organizer page → import the registration list (bulk paste `RegID, Name` lines).
2. Delete the two TEST participants.
3. Switch to **Event mode** (event stays closed), let students log in.
4. Press **Open event**. Watch results live; *Reset…* gives a student their attempts back
   after a technical problem.
5. Press **Close event**, **Export CSV**, then switch back to **Free play**.

## Run locally

ES modules do not load from `file://`, so serve the folder:

```
python -m http.server 8000      # then open http://localhost:8000
```

## Deploy

Upload the folder to any static host (Netlify drop, Vercel, Cloudflare Pages, GitHub Pages).
Do not upload `link_budget_commander_event_qualifier_edition.html` (old single-file version).

## Layout

```
index.html / admin.html
css/            base, layout, modals, screens (start/coach/levels), admin
supabase/schema.sql        tables, RLS, participant RPCs, test participants
js/
  main.js                  game entry: bindings + fixed-step game loop
  game.js                  app flow: start → login → levels → countdown → debrief → submit
  state.js                 shared state
  config/missions.js       level definitions, hazards, help level  ← tune levels here
  config/backend.js        Supabase URL + publishable key
  engine/                  RF math, simulation, scoring
  render/                  canvases
  ui/                      HUD, controls (+keyboard), coach, screens, debrief
  services/backend.js      Supabase calls for participants
  services/localStore.js   free-play bests + event login session
  admin/admin.js           organizer console
```
