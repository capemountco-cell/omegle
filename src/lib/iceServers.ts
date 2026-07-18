// Central ICE server configuration for WebRTC.
//
// STUN alone only works when at least one peer has a permissive (cone) NAT.
// A large share of real users — mobile carriers (CGNAT), corporate/campus
// firewalls, symmetric NATs — CANNOT establish a direct path with STUN only,
// and the call ends up frozen / never connecting ("unusable"). A TURN relay is
// REQUIRED in production to cover those users.
//
// Configure TURN one of two ways (relay creds should be short-lived in prod):
//   1. Static, via build-time env:
//        VITE_TURN_URLS="turn:turn.example.com:3478,turns:turn.example.com:5349"
//        VITE_TURN_USERNAME="user"
//        VITE_TURN_CREDENTIAL="pass"
//   2. Dynamic short-lived creds, via an endpoint that returns an array of
//      RTCIceServer objects (recommended — no long-lived secret in the bundle):
//        VITE_TURN_CREDENTIALS_URL="https://<your-fn>/turn-credentials"

const STUN: RTCIceServer[] = [
  {
    urls: [
      "stun:stun.l.google.com:19302",
      "stun:stun1.l.google.com:19302",
    ],
  },
];

function turnFromEnv(): RTCIceServer[] {
  const urls = import.meta.env.VITE_TURN_URLS as string | undefined;
  if (!urls) return [];
  const username = import.meta.env.VITE_TURN_USERNAME as string | undefined;
  const credential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;
  return [
    {
      urls: urls
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean),
      username,
      credential,
    },
  ];
}

async function turnFromEndpoint(): Promise<RTCIceServer[]> {
  const url = import.meta.env.VITE_TURN_CREDENTIALS_URL as string | undefined;
  if (!url) return [];
  try {
    const res = await fetch(url, { credentials: "omit" });
    if (!res.ok) return [];
    const data = (await res.json()) as
      | RTCIceServer[]
      | { iceServers?: RTCIceServer[] };
    const servers = Array.isArray(data) ? data : data.iceServers;
    return Array.isArray(servers) ? servers : [];
  } catch (err) {
    console.warn("[ice] TURN credential fetch failed", err);
    return [];
  }
}

// Cache for the app session. TURN creds are typically valid for hours; a fresh
// page load re-fetches. (If you use very short TTLs, drop the cache.)
let cached: RTCIceServer[] | null = null;

export async function getIceServers(): Promise<RTCIceServer[]> {
  if (cached) return cached;
  const dynamic = await turnFromEndpoint();
  const turn = dynamic.length > 0 ? dynamic : turnFromEnv();
  if (turn.length === 0 && import.meta.env.DEV) {
    console.warn(
      "[ice] No TURN server configured — calls will fail for users behind " +
        "symmetric NAT / mobile / corporate networks. Set VITE_TURN_URLS or " +
        "VITE_TURN_CREDENTIALS_URL.",
    );
  }
  cached = [...STUN, ...turn];
  return cached;
}
