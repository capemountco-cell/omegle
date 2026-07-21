import { createFileRoute } from "@tanstack/react-router";
import { VideoChatPage } from "@/components/chat/VideoChatPage";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Omegle — Random Video Chat" },
      {
        name: "description",
        content:
          "Meet people around the world instantly. Anonymous, 18+, no account required. Omegle is back!",
      },
      { property: "og:title", content: "Omegle — Random Video Chat" },
      {
        property: "og:description",
        content: "Meet people around the world instantly. Anonymous, 18+, no account required. Omegle is back!",
      },
    ],

  }),
  component: Index,
});

function Index() {
  return <VideoChatPage />;
}
