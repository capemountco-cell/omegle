import { cn } from "@/lib/utils";
import { Check } from "lucide-react";

interface Option {
  value: string;
  label: string;
}

interface Props {
  options: Option[];
  value: string | string[];
  onChange: (value: string) => void;
  multi?: boolean;
}

export function FilterChips({ options, value, onChange, multi }: Props) {
  const isActive = (v: string) =>
    Array.isArray(value) ? value.includes(v) : value === v;

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = isActive(o.value);
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium tracking-tight transition-all duration-200 active:scale-[0.97]",
              active
                ? "border-white bg-white text-black shadow-[0_6px_20px_-8px_rgba(255,255,255,0.5)]"
                : "border-white/10 bg-white/[0.04] text-white/75 hover:border-white/25 hover:bg-white/[0.08] hover:text-white",
            )}
          >
            {multi && active && <Check className="h-3.5 w-3.5" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
