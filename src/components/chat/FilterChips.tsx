import { cn } from "@/lib/utils";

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
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full border px-4 py-2 text-sm transition-all",
            isActive(o.value)
              ? "border-white bg-white text-black"
              : "border-white/15 bg-white/5 text-white/80 hover:bg-white/10",
          )}
        >
          {multi && isActive(o.value) ? "✓ " : ""}
          {o.label}
        </button>
      ))}
    </div>
  );
}
