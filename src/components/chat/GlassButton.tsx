import { cn } from "@/lib/utils";
import { forwardRef, type ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variants: Record<Variant, string> = {
  primary:
    "bg-white text-black shadow-[0_10px_40px_-10px_rgba(255,255,255,0.4)] hover:bg-white/95 active:scale-[0.98] disabled:opacity-40 disabled:shadow-none",
  secondary:
    "bg-white/8 text-white orbit-hairline hover:bg-white/12 backdrop-blur-xl active:scale-[0.98]",
  ghost:
    "bg-transparent text-white/70 hover:text-white hover:bg-white/5 active:scale-[0.98]",
  danger:
    "bg-red-500/90 text-white shadow-[0_10px_30px_-10px_rgba(239,68,68,0.5)] hover:bg-red-500 active:scale-[0.98]",
};

const sizes: Record<Size, string> = {
  sm: "h-10 px-4 text-sm",
  md: "h-12 px-6 text-[15px]",
  lg: "h-14 px-8 text-base",
};

export const GlassButton = forwardRef<HTMLButtonElement, Props>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 rounded-full font-medium tracking-tight transition-all duration-200 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  ),
);
GlassButton.displayName = "GlassButton";
