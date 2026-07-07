import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { GuestFilters } from "@/lib/guestSession";
import { COUNTRY_OPTIONS, INTEREST_OPTIONS } from "@/lib/guestSession";
import type { CameraMode } from "@/lib/cameraMode";
import { FilterChips } from "./FilterChips";
import { GlassButton } from "./GlassButton";
import { GlassPanel } from "./GlassPanel";
import { CameraModePicker } from "./CameraModePicker";

interface Props {
  initial: GuestFilters;
  cameraMode: CameraMode;
  onCameraModeChange: (m: CameraMode) => void;
  onStart: (f: GuestFilters) => void;
}

export function FilterSetup({
  initial,
  cameraMode,
  onCameraModeChange,
  onStart,
}: Props) {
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
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-5 pb-36 pt-[max(2rem,env(safe-area-inset-top))] animate-float-up">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-white/40">
          Preferences
        </p>
        <h1 className="mt-2 text-[2rem] font-semibold leading-tight tracking-tight text-white">
          Who would you like to meet?
        </h1>
        <p className="mt-2 text-[14px] text-white/55">
          These help us find better conversations.
        </p>
      </div>

      <GlassPanel className="flex flex-col gap-6 p-5">
        <Field label="I am">
          <FilterChips
            value={f.gender}
            onChange={(v) => {
              const gender = v as GuestFilters["gender"];
              update("gender", gender);
              // Gender-based privacy default: female = privacy on, male = off.
              if (gender === "female") onCameraModeChange("privacy");
              else if (gender === "male") onCameraModeChange("open");
            }}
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
          <div className="relative">
            <select
              value={f.country}
              onChange={(e) => update("country", e.target.value)}
              className="h-12 w-full cursor-pointer appearance-none rounded-full border border-white/10 bg-white/[0.04] px-5 pr-10 text-[15px] font-medium text-white outline-none transition-colors focus:border-white/40"
            >
              {COUNTRY_OPTIONS.map((c) => (
                <option
                  key={c.value}
                  value={c.value}
                  className="bg-neutral-900"
                >
                  {c.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40"
              strokeWidth={2}
              aria-hidden
            />
          </div>
        </Field>

        <Field
          label="Interests"
          hint="Optional — helps us find better matches."
        >
          <FilterChips
            multi
            value={f.interests}
            onChange={toggleInterest}
            options={INTEREST_OPTIONS.map((i) => ({ value: i, label: i }))}
          />
        </Field>
      </GlassPanel>

      <GlassPanel className="flex flex-col gap-4 p-5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45">
            Camera visibility
          </span>
          <span className="text-xs text-white/35">
            Start privately. Reveal when ready.
          </span>
        </div>
        <CameraModePicker value={cameraMode} onChange={onCameraModeChange} />
      </GlassPanel>

      <label
        className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm transition-colors ${
          f.ageConfirmed
            ? "border-white/25 bg-white/[0.06] text-white"
            : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/20"
        }`}
      >
        <input
          type="checkbox"
          checked={f.ageConfirmed}
          onChange={(e) => update("ageConfirmed", e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-white"
        />
        <span className="leading-relaxed">
          I confirm I am at least 18 years old.
        </span>
      </label>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/[0.06] bg-black/70 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 backdrop-blur-2xl">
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
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45">
          {label}
        </span>
        {hint && <span className="text-xs text-white/35">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
