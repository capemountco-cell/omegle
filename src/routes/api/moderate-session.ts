import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Schema = z.object({
  sessionId: z.string().min(1).max(200),
  reporterUserId: z.string().min(1).max(200),
  reportedUserId: z.string().min(1).max(200),
  reason: z.string().min(1).max(80),
  notes: z.string().max(2000).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const Route = createFileRoute("/api/moderate-session")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }
        const parsed = Schema.safeParse(body);
        if (!parsed.success) {
          return new Response("Invalid input", { status: 400 });
        }
        const { analyzeReport } = await import("@/lib/grokModeration.server");
        const result = await analyzeReport(parsed.data);
        return Response.json(result);
      },
    },
  },
});
