import { useEffect } from "react";
import { ShieldCheck, Scale, Lock, X, type LucideIcon } from "lucide-react";
import { GlassButton } from "./GlassButton";

export type InfoTopic = "safety" | "rules" | "privacy";

interface Section {
  heading?: string;
  items: string[];
}

interface Content {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  sections: Section[];
  footnote?: string;
}

const CONTENT: Record<InfoTopic, Content> = {
  safety: {
    icon: ShieldCheck,
    eyebrow: "A quick reminder",
    title: "Stay safe on Orbit",
    sections: [
      {
        heading: "Protect yourself",
        items: [
          "Never share personal info — full name, address, phone, or socials.",
          "Don't send money or accept gifts from strangers.",
          "Trust your instincts. End any chat that feels off.",
        ],
      },
      {
        heading: "If something goes wrong",
        items: [
          "Tap Report — it's anonymous and reviewed quickly.",
          "Skip or End instantly ends the connection.",
          "Nothing is recorded. Video and audio are peer-to-peer.",
        ],
      },
    ],
    footnote: "Orbit is 18+ only.",
  },
  rules: {
    icon: Scale,
    eyebrow: "Community rules",
    title: "How we keep Orbit good",
    sections: [
      {
        heading: "Be a good human",
        items: [
          "Be respectful. No harassment, hate, or threats.",
          "No nudity, sexual content, or suggestive behavior.",
          "No violence, self-harm, or dangerous acts.",
        ],
      },
      {
        heading: "Keep it real",
        items: [
          "No impersonation, scams, or promotion.",
          "No minors — Orbit is strictly 18+.",
          "No recording, screenshotting, or sharing others without consent.",
        ],
      },
    ],
    footnote: "Breaking these rules can lead to an immediate, permanent ban.",
  },
  privacy: {
    icon: Lock,
    eyebrow: "Your privacy",
    title: "What we do — and don't — collect",
    sections: [
      {
        heading: "What stays private",
        items: [
          "Video and audio are peer-to-peer. We never see or store them.",
          "No account, no email, no phone number required.",
          "Chats are ephemeral — nothing is saved after you disconnect.",
        ],
      },
      {
        heading: "What we do use",
        items: [
          "An anonymous session ID to match you with someone.",
          "Basic filters you choose (region, interests) to improve matches.",
          "Aggregated safety signals to enforce the rules.",
        ],
      },
    ],
    footnote: "You can leave at any moment. There's nothing to delete.",
  },
};

interface Props {
  topic: InfoTopic;
  onClose: () => void;
}

export function InfoSheet({ topic, onClose }: Props) {
  const c = CONTENT[topic];
  const Icon = c.icon;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);


  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={`info-title-${topic}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-md sm:items-center animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-t-[28px] border border-white/[0.08] bg-neutral-950/95 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.6)] sm:rounded-3xl animate-scale-in"
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 transition-colors hover:bg-white/[0.08] hover:text-white/90"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>

        <div className="mb-5 flex items-center gap-3 pr-10">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06]"
            style={{ boxShadow: "var(--orbit-glow)" }}
          >
            <Icon className="h-5 w-5 text-white/85" strokeWidth={1.75} />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-white/40">
              {c.eyebrow}
            </p>
            <h3
              id={`info-title-${topic}`}
              className="text-lg font-semibold tracking-tight text-white"
            >
              {c.title}
            </h3>
          </div>
        </div>

        <div className="mb-5 max-h-[60vh] space-y-5 overflow-y-auto pr-1">
          {c.sections.map((section) => (
            <div key={section.heading ?? "s"}>
              {section.heading && (
                <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.18em] text-white/45">
                  {section.heading}
                </p>
              )}
              <ul className="space-y-2">
                {section.items.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-4 py-3 text-[14px] leading-snug text-white/80"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-white/50" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {c.footnote && (
            <p className="text-center text-[12px] text-white/40">{c.footnote}</p>
          )}
        </div>

        <GlassButton size="lg" className="w-full" onClick={onClose}>
          Got it
        </GlassButton>
      </div>
    </div>
  );
}
