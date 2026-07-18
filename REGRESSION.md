# Regression checklist — connection recovery

Run through this list after any change to `useVideoChat`, the matchmaking
service, the signaling adapter, or the PIN flow. Every scenario must end
in a usable state (never the old "That connection couldn't be completed"
dead-end screen).

Automated coverage lives in `src/hooks/__tests__/useVideoChat.test.ts`
(happy path, watchdog fail, Try-Again cleanup, PIN failure recovery).
Run with `bun run test`.

## 1. Happy path

1. Open the app, grant camera/mic, complete filter setup.
2. Tap **Start chatting**.
3. Expect Searching → Matched transition → Connected in ≤ 20 s.
4. Expect toast/HUD never shows an error.

## 2. Peer disappears mid-search

1. Start searching; before matching, close the other tab (or throttle
   network to 0).
2. Confirm HUD keeps counting; escalated copy shows at ~20 s and ~45 s.
3. Confirm the empty state appears at 75 s with a working retry.

## 3. Connection watchdog

1. Force a WebRTC failure (in DevTools: `Application → Service Workers →
   Offline`, or block STUN).
2. Expect "slow" copy at 8 s, auto-recover toast + fresh search at 20 s.
3. Confirm the app is back in Searching, not stuck on Connecting.

## 4. Try Again after End

1. Complete a chat, tap **End**.
2. From the post-chat screen, tap **Find someone new**.
3. Expect a clean Searching state (no `already_in_match` toast, no ghost
   preview from the previous peer).

## 5. Stale server match (self-heal)

1. In DevTools console, manually insert a stale row for the current
   session into `active_matches` (or refresh the page mid-connect).
2. Tap **Start chatting**.
3. Expect the retry loop to fire `release_stale_matches` and land on
   Searching without user intervention.

## 6. PIN direct-join failure

1. Open two devices. Copy PIN from device A.
2. On device B, enter the PIN and tap Join.
3. On device A, accept — then immediately kill the tab.
4. Device B should surface a friendly toast and slide back to Searching,
   never to an error page.

## 7. Cancel from Matched/Connecting

1. Tap **Cancel** while the app is in Matched or Connecting.
2. Expect an instant return to Idle with camera preview intact.
3. Starting a new search must not surface `already_in_match`.

## 8. Invariants

Runtime invariants in `src/lib/invariants.ts` guard the single-connection
state machine. In dev/test they throw; in production they warn and report
via `analytics.trackEvent("invariant_violation", …)`. Check the browser
console — any warning here indicates a recovery bug.
