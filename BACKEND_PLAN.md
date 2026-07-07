# Backend Plan — Cloudflare Workers

The frontend already computes everything: plan picking, prescriptions, progression,
streak close, heat map/recovery, meal generation, macros, calorie estimates. The
backend's only job is to **persist what the device computed, and serve the few
things one device cannot know** (other users' streaks, the community feed, media).

Guiding rule for every endpoint below: *the client sends results, not requests for
computation*. The Worker validates shape/ownership, writes, and returns. Nothing on
the server runs an engine.

---

## 1. Identity (later, but shapes everything)

No login exists today. When it lands, keep it minimal:

- **Auth**: phone OTP or email magic-link → signed session JWT (stateless, verified
  in the Worker with a secret from Workers Secrets). No session table needed.
- `userId` = ULID issued at signup. `gymId` claims baked into the JWT (feed scope =
  gym).

---

## 2. Data inventory → storage mapping

| Data | Shape/size | Access pattern | Store |
|---|---|---|---|
| Static content: 16 plans, exercise library, food DB, silhouettes | ~700 KB JSON, versioned, read-only | Bundled in the app; server copy only for OTA data updates | **KV** (`content:plans:v3` …), long TTL + immutable versioned keys |
| User profile: onboarding answers, settings, assigned plan + rationale | <4 KB JSON blob | Read on login/restore, write on change | **KV** `user:{id}:profile` (single-blob read/write, no queries needed) |
| Per-plan engine state (`lifts`, `exerciseState`, dayCursor) | ~5–30 KB per plan, whole-blob replace | Write after each session; read on restore | **KV** `user:{id}:plan:{planKey}` — the client owns the merge; last-write-wins is fine for a single-owner blob |
| Workout sessions (append-only log) | ~2–6 KB each | Append; range reads by user+date; weekly aggregates | **D1** `sessions` table (relational: history screens, per-week queries, future analytics) |
| Streak state + closed weeks | tiny | Read/write weekly | **D1** `streak_state`, `streak_weeks` (needs to be queryable for leaderboard + audit of closes) |
| Meal logs + weigh-ins | small rows, per-day | Append + per-day read | **D1** `meal_logs`, `weigh_ins` (rows, not blobs — future adherence analytics) |
| Meal day-plans | regenerable deterministically from profile + date + seedSalt | — | **Don't store.** Persist only `seedSalt` and swaps (D1 `meal_plan_edits`) |
| Leaderboard (per gym) | top-N + your rank | Hot read, bursty writes on weekly close | **Durable Object** per gym (in-memory sorted list, periodic D1 snapshot) |
| Community feed (per gym) | posts, reactions, comments | Read timeline, write post/reaction | **D1** for posts/comments (durable, queryable) + **DO** per gym for fan-out/ordering + WebSocket live updates later |
| Media: progress photos, share cards | images ~100 KB–2 MB | Write once, read many via CDN | **R2** behind the Worker, keys `media/{userId}/{ulid}.jpg`, served with signed URLs / Cloudflare Images for resizing |
| Exercise videos/thumbnails | already on a CDN | read-only | Keep external for the pilot; mirror into **R2** when we own content |

Why this split: KV for single-owner blobs the client fully owns (cheapest reads,
no query needs) · D1 for anything listed, ranged, or aggregated · DO only where
coordination/ordering across users is genuinely needed (leaderboard, live feed) ·
R2 for bytes.

## 3. D1 schema (core tables)

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY, gym_id TEXT NOT NULL, alias TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,            -- client ULID (idempotency key)
  user_id TEXT NOT NULL, gym_id TEXT NOT NULL,
  date_iso TEXT NOT NULL,         -- local day, computed on device
  started_at INTEGER NOT NULL, duration_sec INTEGER NOT NULL,
  plan_key TEXT, day_name TEXT,
  credited INTEGER NOT NULL,      -- device-computed credit flag (v1 trusts it)
  volume_kg REAL, kcal_est INTEGER, pr_count INTEGER, cardio_min INTEGER,
  sets_json TEXT NOT NULL         -- full logged sets (source of truth for re-derives)
);
CREATE INDEX idx_sessions_user_date ON sessions(user_id, date_iso);

CREATE TABLE streak_state (
  user_id TEXT PRIMARY KEY,
  current INTEGER, longest INTEGER, shields INTEGER, success_count INTEGER,
  paused INTEGER, weekly_target INTEGER,
  plan_start_iso TEXT, last_closed_week_iso TEXT
);

CREATE TABLE streak_weeks (          -- archive of weekly closes
  user_id TEXT, week_start_iso TEXT, valid INTEGER, target INTEGER,
  outcome TEXT, prorated INTEGER, PRIMARY KEY (user_id, week_start_iso)
);

CREATE TABLE meal_logs (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, date_iso TEXT NOT NULL,
  item_id INTEGER, name TEXT, portions REAL,
  kcal INTEGER, protein_g REAL, carbs_g REAL, fat_g REAL, source TEXT
);
CREATE INDEX idx_meal_logs_user_date ON meal_logs(user_id, date_iso);

CREATE TABLE weigh_ins (
  user_id TEXT, date_iso TEXT, weight_kg REAL,
  PRIMARY KEY (user_id, date_iso)
);

CREATE TABLE posts (
  id TEXT PRIMARY KEY, gym_id TEXT NOT NULL, user_id TEXT NOT NULL,
  kind TEXT NOT NULL,              -- progress|announcement|milestone|recap|manual
  text TEXT, badge TEXT, recap_json TEXT, media_key TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_posts_gym_time ON posts(gym_id, created_at DESC);

CREATE TABLE reactions (
  post_id TEXT, user_id TEXT, kind TEXT,   -- like|fire|flex
  PRIMARY KEY (post_id, user_id, kind)
);

CREATE TABLE comments (
  id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL,
  text TEXT NOT NULL, created_at INTEGER NOT NULL
);
```

## 4. Worker API surface

One Worker, Hono-style routing, JWT middleware. All writes idempotent via
client-generated ULIDs.

### Sync / restore
- `GET /v1/me/bootstrap` → profile blob + all plan-state blobs + streak state +
  last 90 days of sessions + meal seedSalt/edits. One round-trip restore onto a
  fresh device.
- `PUT /v1/me/profile` → replace profile blob (KV).
- `PUT /v1/me/plan-state/:planKey` → replace engine-state blob (KV).

### Training
- `POST /v1/sessions` → insert session row (device sends the finished, computed
  session; `credited` included). Batched variant `POST /v1/sessions:batch` for
  offline catch-up.
- `PUT /v1/me/streak` → device-computed streak state + newly closed weeks. On a
  week close that changed `current`, the Worker pokes the gym's leaderboard DO.
  (v1 trusts the client — the deferred verification tier slots in here later as a
  server-side re-derive of `credited` from `sets_json`, which is why we store it.)

### Meals
- `POST /v1/meal-logs` (batch per day) · `POST /v1/weigh-ins`
- `PUT /v1/me/meal-edits/:date` → seedSalt bumps + swap list (regeneration stays
  on-device and deterministic).

### Leaderboard (Durable Object per gym)
- `GET /v1/gyms/:id/leaderboard?n=50` → DO returns cached sorted top-N + caller's
  rank. DO state: `Map<userId, {alias, streak, headline}>`, rebuilt from D1 on cold
  start, snapshotted back periodically.
- Internal `POST` from streak writes updates one entry — O(log n), no global sort
  jobs, no cron.

### Community
- `GET /v1/gyms/:id/feed?cursor=` → keyset-paginated posts + my reactions.
- `POST /v1/posts` (kind, text, badge/recap payload, optional `media_key`).
- `POST /v1/posts/:id/reactions` (toggle) · `POST /v1/posts/:id/comments`.
- Later: `GET /v1/gyms/:id/feed/ws` — WebSocket on the gym DO for live updates.

### Media
- `POST /v1/media/upload-url` → short-lived signed R2 PUT URL + `media_key`.
  Client uploads directly to R2 (Worker never proxies bytes). Reads via
  `GET /media/:key` → R2 with cache-control, or Cloudflare Images variants.

### Content updates
- `GET /v1/content/manifest` → `{plans: "v3", foods: "v2", …}`; client fetches
  changed KV blobs and hot-swaps its bundled data. No app-store release needed for
  plan/food edits.

## 5. Cost posture

- Every hot read (leaderboard, feed page, bootstrap) is ≤1 KV get / ≤2 D1 queries /
  1 DO fetch — pennies at pilot scale, still tiny at 100k users.
- No queues, no cron, no server-side engines. The only always-warm state is one DO
  per active gym.
- Media bytes never transit the Worker (signed-URL upload, CDN reads).

## 6. Later (explicitly deferred, matching the product spec)

- Verification tier: server re-derives `credited` from `sets_json` + timer
  provenance → `verified_streak` column becomes the leaderboard key.
- Adaptive meal adjustment already runs on-device (`adjustFromWeighIns`); server
  only stores weigh-ins, so nothing to build.
- Wearable ingest → overwrite `kcal_est` (labelled source).
- Moderation hooks on posts (Workers AI text/image screen before insert).
