// Server-only Grok API adapter. Never import from client code.
export interface GrokModerationInput {
  sessionId: string;
  reporterUserId: string;
  reportedUserId: string;
  reason: string;
  notes?: string;
  metadata?: Record<string, unknown>;
}

export interface GrokModerationResult {
  riskLevel: "low" | "medium" | "high";
  action: "none" | "warn" | "disconnect" | "ban_review";
  summary: string;
}

const HIGH_RISK = new Set(["nudity", "underage", "violence"]);
const MED_RISK = new Set(["harassment", "hate", "spam"]);

function heuristic(input: GrokModerationInput): GrokModerationResult {
  const r = input.reason.toLowerCase();
  if (HIGH_RISK.has(r))
    return {
      riskLevel: "high",
      action: "ban_review",
      summary: `High severity report (${r}) queued for human review.`,
    };
  if (MED_RISK.has(r))
    return {
      riskLevel: "medium",
      action: "disconnect",
      summary: `Medium severity report (${r}) — session disconnected.`,
    };
  return {
    riskLevel: "low",
    action: "warn",
    summary: `Report received (${r}). Logged for pattern analysis.`,
  };
}

export async function analyzeReport(
  input: GrokModerationInput,
): Promise<GrokModerationResult> {
  const apiKey = process.env.GROK_API_KEY;
  if (!apiKey) return heuristic(input);

  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-2-latest",
        messages: [
          {
            role: "system",
            content:
              'You are a trust & safety classifier for a random video chat app. Return strict JSON: {"riskLevel":"low|medium|high","action":"none|warn|disconnect|ban_review","summary":"short"}',
          },
          {
            role: "user",
            content: JSON.stringify(input),
          },
        ],
        temperature: 0,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return heuristic(input);
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content ?? "";
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return heuristic(input);
    const parsed = JSON.parse(match[0]) as Partial<GrokModerationResult>;
    return {
      riskLevel: parsed.riskLevel ?? "low",
      action: parsed.action ?? "warn",
      summary: parsed.summary ?? "Grok classification complete.",
    };
  } catch {
    return heuristic(input);
  }
}
