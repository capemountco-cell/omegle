// Best-effort presence + graceful disconnect for guest sessions.
// Fires mark_offline on tab unload so the server can clean up promptly.
import { supabase } from "@/integrations/supabase/client";
import type { GuestIdentity } from "./guestRegistration";

let installed = false;
let installedIdentity: GuestIdentity | null = null;

export function attachPresence(identity: GuestIdentity) {
  if (typeof window === "undefined") return () => {};
  installedIdentity = identity;

  if (!installed) {
    installed = true;
    // pagehide fires reliably on mobile (unlike beforeunload).
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);
  }
  return () => {
    // Do not detach — presence should follow the tab, not the component.
  };
}

function handleUnload() {
  const id = installedIdentity;
  if (!id) return;
  // Fire-and-forget RPC. Body must be JSON for supabase-js keepalive.
  try {
    void supabase.rpc("mark_offline", {
      p_session_id: id.sessionId,
      p_session_token: id.sessionToken,
    });
  } catch {
    /* ignore */
  }
}
