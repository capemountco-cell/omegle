import { cn } from "@/lib/utils";

/**
 * Ambient aurora background used across landing, permission, and setup.
 * Two large blurred blobs breathe slowly for a "global connection" feel.
 * Purely decorative — pointer-events disabled.
 */
export function AuroraBackdrop({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
      )}
      aria-hidden
    >
      <div
        className="absolute -left-32 top-[-10%] h-[50vh] w-[50vh] rounded-full opacity-40 blur-[100px] animate-aurora"
        style={{ background: "var(--orbit-accent)" }}
      />
      <div
        className="absolute -right-24 bottom-[-15%] h-[55vh] w-[55vh] rounded-full opacity-30 blur-[110px] animate-aurora"
        style={{
          background: "var(--orbit-accent-2)",
          animationDelay: "-6s",
        }}
      />
      <div
        className="absolute left-1/2 top-1/2 h-[40vh] w-[40vh] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-15 blur-[120px]"
        style={{ background: "var(--orbit-accent-3)" }}
      />
    </div>
  );
}
