
## Audit summary

Current state after prior turns:

- **UX flow** (`VideoChatPage` → PermissionGate → FilterSetup → SearchingState → VideoCallView) works and stays.
- **Guest identity**: `localStorage` only (`guest.id.v1`, `guest.filters.v1`, plus new stats/history/safety-ack keys).
- **Matchmaking**: `src/services/matchmakingService.ts` — LOCAL MOCK using `BroadcastChannel` (tabs on same browser only).
- **Signaling**: `src/services/signalingService.ts` — LOCAL MOCK, same channel.
- **WebRTC**: `src/services/webRTCService.ts` — real `RTCPeerConnection`, provider-agnostic; ready for a real signaling adapter.
- **Moderation**: `src/routes/api/moderate-session.ts` server route (Grok) already exists and stays server-side.
- **Reports**: client `submitReport` + local `logReport`; not persisted server-side.
- **Retention layer (in progress)**: `guestSession.ts` helpers, `Reactions.tsx`, `Icebreaker.tsx`, `SafetyReminder.tsx`, `PostChatScreen.tsx` written; `useVideoChat.end()` preserves `match`; `VideoCallView` renders reactions + icebreaker. **Not yet wired: `VideoChatPage` doesn't show `SafetyReminder` or `PostChatScreen`.**

No backend is enabled yet. Cloud (Supabase) needs to be turned on before any of the DB work below.

---

## Plan

### 0. Finish pending retention wiring (small)

Update `VideoChatPage.tsx` to:
- Show `SafetyReminder` once before first search (`hasAcknowledgedSafety` / `acknowledgeSafety`).
- Replace the inline "Session ended" branch with `PostChatScreen` (Find New / Adjust Filters / Report User → opens `ReportModal`).

### 1. Enable Lovable Cloud

Call `supabase--enable`. Gets us Postgres, Realtime, Edge Functions, Storage, Auth (unused for now — kept anonymous), and `LOVABLE_API_KEY`.

### 2. Database schema (one migration)

Normalized tables per spec, all in `public`. RLS **enabled**, explicit `GRANT`s.

```text
guest_sessions        anonymous_id (uuid, unique), country, language,
                      gender, preferred_gender, age_range, interests text[],
                      status enum(online|searching|matched|busy|offline),
                      current_queue uuid null, last_seen timestamptz,
                      created_at timestamptz

matchmaking_queue     session_id fk, joined_at, search_preferences jsonb,
                      searching bool, last_ping timestamptz
                      (unique on session_id — prevents duplicate joins)

active_matches        session_a fk, session_b fk, started_at, ended_at,
                      status enum(pending|connected|ended|failed)

reports               reporter fk, reported fk, session fk (active_matches),
                      reason text, grok_score numeric null, created_at

moderation_actions    report_id fk, action text, confidence numeric,
                      reviewed bool, created_at
```

**Access model** — guests are unauthenticated (`anon` role). RLS is deliberately narrow:
- `guest_sessions`: `anon` can `INSERT` and can `SELECT`/`UPDATE` **only their own row** (matched by `anonymous_id` passed as a header/RPC arg — enforced via a `security definer` RPC, not a broad `TO anon` policy).
- `matchmaking_queue`, `active_matches`, `reports`: **no direct anon writes**. All mutations go through `SECURITY DEFINER` RPCs owned by the DB (see §3). Anon gets `SELECT` only on rows where they participate (via RPC-scoped views or filtered SELECT policies keyed on their session id).
- `moderation_actions`: no anon access; edge functions only via service role.

### 3. Server-authoritative matchmaking (Postgres RPCs)

Client never inserts into `matchmaking_queue` or `active_matches` directly. Three `SECURITY DEFINER` RPCs:

- `register_guest(anonymous_id, filters) → session_id` — upsert `guest_sessions`, validates `age_range`, `preferred_gender`.
- `join_queue(session_id) → void` — sets status `searching`, upserts queue row, refreshes `last_ping`. Rejects if already in an active match.
- `leave_queue(session_id)` — sets status `online`, deletes queue row.
- `report_user(session_id, reported_session, reason, notes) → report_id` — inserts row, kicks Grok via edge function (async).
- `end_match(session_id, match_id)` — sets `ended_at`, status `ended`, both participants back to `online`.

**Matching itself** runs in a Postgres function `try_match_pair()` triggered on `queue` insert / on a short `pg_cron` job (every 2s): finds the oldest compatible pair, deletes both queue rows atomically inside a transaction, inserts an `active_matches` row (status `pending`), and Realtime pushes it to both clients.

Compatibility rules stay simple for v1: mutual `preferred_gender` fit, same `age_range` bucket, country filter (`all` matches anything), interest overlap tie-break; loosens after N seconds via `joined_at`.

### 4. Realtime channels

- `matchmaking:{session_id}` — server sends `matched` event with `match_id`, `peer_session_id`, `is_caller`.
- `signaling:{match_id}` — SDP offer/answer + ICE candidates exchanged as Realtime broadcast messages (no DB write). Both sides subscribe on match.
- `presence` (global) — Realtime Presence tracks online/searching/matched/busy per `anonymous_id`. Auto `offline` on disconnect. Drives the queue's `last_ping`; `pg_cron` job deletes queue rows with `last_ping` older than 20s and marks orphaned matches `failed`.

### 5. New service adapters (replace mocks)

- `src/services/supabaseMatchmakingService.ts` — RPC `join_queue`, subscribes to `matchmaking:{session_id}`, resolves with `MatchResult` when server pushes.
- `src/services/supabaseSignalingService.ts` — implements existing `SignalingAdapter` on the `signaling:{match_id}` broadcast channel. `webRTCService.ts` is unchanged.
- `src/services/presenceService.ts` — thin Realtime Presence wrapper.
- `src/services/guestRegistration.ts` — one-time `register_guest` at app boot, syncs filters to server on save. `anonymous_id` continues to live in `localStorage`.

`useVideoChat` picks the Supabase adapters instead of mock ones. State machine and cleanup semantics stay the same, so `VideoCallView` / `SearchingState` / `PostChatScreen` don't change.

### 6. Edge Function: Grok moderation

Move `src/routes/api/moderate-session.ts` logic behind a server-triggered flow: `report_user` RPC → Postgres trigger → `net.http_post` to an edge function (or a lightweight server function) that calls Grok with `LOVABLE_API_KEY`, then writes `moderation_actions`. Client never holds the key.

### 7. Cleanup / stale sessions

- Realtime presence disconnect → RPC `mark_offline`.
- `pg_cron` every 30s: expire `matchmaking_queue.last_ping > 20s`, expire `active_matches` where either participant offline > 60s.
- `beforeunload` still calls `leave_queue` + `end_match` best-effort via `navigator.sendBeacon`-friendly RPC (uses `keepalive` fetch).

### 8. Preserve invariants

- No accounts, no login prompt, no profiles.
- No video/audio ever leaves the peers; server sees only signaling + metadata.
- Filters continue to live in `localStorage`; server copy is a mirror used for matching only.
- Age confirmation validated in `register_guest` RPC (rejects if false).

---

## Out of scope (won't touch)

- Auth UI, accounts, profiles, friends, messaging, payments, admin dashboard.
- UI redesign — all existing components keep their look.
- Storage bucket contents (schema-only for future avatars/screenshots of reports).
- TURN server config — v1 uses public STUN; TURN can be added later without code changes to the adapters.

---

## Technical details

- Bearer/auth: no user JWT. All RPCs are `SECURITY DEFINER` and take `anonymous_id` as an explicit arg; each RPC verifies the caller owns that session by checking a short-lived `session_token` returned from `register_guest` and stored in `localStorage`. This is the anti-spoof layer (still guest-first, no login).
- Realtime broadcast channels are opened using the publishable key (`VITE_SUPABASE_PUBLISHABLE_KEY`) — safe for the client.
- All new DB tables get explicit `GRANT`s (`anon`: only what RPCs need; `service_role`: `ALL`).
- Client changes are additive files under `src/services/`; the mock services (`matchmakingService.ts`, `signalingService.ts`) get deleted after the swap.

## Confirmation needed

1. **Enable Lovable Cloud now?** Everything above depends on it.
2. **Session-token anti-spoof**: OK to store a short server-issued token in `localStorage` next to `anonymous_id`? (Alternative: fully unauthenticated RPCs — simpler but trivially spoofable.)
