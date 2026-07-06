import { useState } from "react";
import type { GuestFilters } from "@/lib/guestSession";
import { COUNTRY_OPTIONS, INTEREST_OPTIONS } from "@/lib/guestSession";
import { FilterChips } from "./FilterChips";
import { GlassButton } from "./GlassButton";
import { GlassPanel } from "./GlassPanel";

interface Props {
  initial: GuestFilters;
  onStart: (f: GuestFilters) => void;
}

export function FilterSetup({ initial, onStart }: Props) {
  const [f, setF] = useState<GuestFilters>(initial);
  const update = <K extends keyof GuestFilters>(k: K, v: GuestFilters[K]) =>
    setF((prev) => ({ ...prev, [k]: v }));

  const toggleInterest = (v: string) => {
    setF((prev) => ({
      ...prev,
      interests: prev.interests.includes(v)
        ? prev.interests.filter((i) => i !== v)
        : [...prev.interests, v],
    }));
  };

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-5 pb-32 pt-6">
      <h1 className="text-3xl font-semibold text-white">Set your preferences</h1>
      <p className="text-white/60">Tell us who you'd like to meet.</p>

      <GlassPanel className="flex flex-col gap-4 p-5">
        <Field label="I am">
          <FilterChips
            value={f.gender}
            onChange={(v) => update("gender", v as GuestFilters["gender"])}
            options={[
              { value: "male", label: "Male" },
              { value: "female", label: "Female" },
              { value: "other", label: "Other" },
            ]}
          />
        </Field>

        <Field label="Match with">
          <FilterChips
            value={f.matchWith}
            onChange={(v) => update("matchWith", v as GuestFilters["matchWith"])}
            options={[
              { value: "everyone", label: "Everyone" },
              { value: "male", label: "Male" },
              { value: "female", label: "Female" },
            ]}
          />
        </Field>

        <Field label="Age range">
          <FilterChips
            value={f.ageRange}
            onChange={(v) => update("ageRange", v as GuestFilters["ageRange"])}
            options={[
              { value: "18-24", label: "18–24" },
              { value: "25-34", label: "25–34" },
              { value: "35-44", label: "35–44" },
              { value: "45+", label: "45+" },
            ]}
          />
        </Field>

        <Field label="Country">
          <select
            value={f.country}
            onChange={(e) => update("country", e.target.value)}
            className="h-12 w-full rounded-full border border-white/15 bg-white/5 px-4 text-white outline-none focus:border-white/40"
          >
            {COUNTRY_OPTIONS.map((c) => (
              <option key={c.value} value={c.value} className="bg-neutral-900">
                {c.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Interests">
          <FilterChips
            multi
            value={f.interests}
            onChange={toggleInterest}
            options={INTEREST_OPTIONS.map((i) => ({ value: i, label: i }))}
          />
        </Field>
      </GlassPanel>

      <label className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/80">
        <input
          type="checkbox"
          checked={f.ageConfirmed}
          onChange={(e) => update("ageConfirmed", e.target.checked)}
          className="mt-1 h-5 w-5 accent-white"
        />
        <span>I confirm I am at least 18 years old.</span>
      </label>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/10 bg-black/60 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 backdrop-blur-xl">
        <div className="mx-auto max-w-lg">
          <GlassButton
            size="lg"
            className="w-full"
            disabled={!f.ageConfirmed}
            onClick={() => onStart(f)}
          >
            Start Searching
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium uppercase tracking-wider text-white/50">
        {label}
      </span>
      {children}
    </div>
  );
}
