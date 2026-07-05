"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

// ─── Button ───────────────────────────────────────────────────────────────────

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-accent-ink font-semibold hover:brightness-110 disabled:bg-surface-3 disabled:text-faint",
  secondary:
    "bg-surface-2 text-ink border border-line-strong hover:bg-surface-3 disabled:text-faint",
  ghost: "bg-transparent text-muted hover:text-ink hover:bg-surface-2",
  danger: "bg-stop/15 text-stop border border-stop/30 hover:bg-stop/25",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
}) {
  const sizes = {
    sm: "text-xs px-3 py-1.5 rounded-lg",
    md: "text-sm px-4 py-2.5 rounded-xl",
    lg: "text-[15px] px-5 py-3.5 rounded-xl w-full",
  };
  return (
    <button
      className={`${BUTTON_STYLES[variant]} ${sizes[size]} transition-colors disabled:cursor-default cursor-pointer ${className}`}
      {...props}
    />
  );
}

// ─── Card ─────────────────────────────────────────────────────────────────────

export function Card({
  children,
  className = "",
  onClick,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`bg-surface border border-line rounded-2xl ${onClick ? "cursor-pointer hover:border-line-strong transition-colors" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

// ─── Section label ────────────────────────────────────────────────────────────

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint mb-2">
      {children}
    </div>
  );
}

// ─── Chip ─────────────────────────────────────────────────────────────────────

export function Chip({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "go" | "hold" | "stop";
}) {
  const tones = {
    neutral: "bg-surface-2 text-muted border-line",
    accent: "bg-accent/10 text-accent border-accent/25",
    go: "bg-go/10 text-go border-go/25",
    hold: "bg-hold/10 text-hold border-hold/25",
    stop: "bg-stop/10 text-stop border-stop/25",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

// ─── Traffic light ────────────────────────────────────────────────────────────

export type Light = "green" | "yellow" | "red";

const LIGHT_META: Record<Light, { tone: "go" | "hold" | "stop"; label: string }> = {
  green: { tone: "go", label: "Green" },
  yellow: { tone: "hold", label: "Yellow" },
  red: { tone: "stop", label: "Red" },
};

export function TrafficLight({ light, label }: { light: Light; label?: string }) {
  const meta = LIGHT_META[light];
  return (
    <Chip tone={meta.tone}>
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          light === "green" ? "bg-go" : light === "yellow" ? "bg-hold" : "bg-stop"
        }`}
      />
      {label ?? meta.label}
    </Chip>
  );
}

// ─── Stat ─────────────────────────────────────────────────────────────────────

export function Stat({
  value,
  label,
  sub,
}: {
  value: ReactNode;
  label: string;
  sub?: string;
}) {
  return (
    <div>
      <div className="num text-2xl font-semibold text-ink leading-none">{value}</div>
      <div className="text-[11px] text-muted mt-1.5">{label}</div>
      {sub && <div className="text-[11px] text-faint">{sub}</div>}
    </div>
  );
}

// ─── Segmented control ────────────────────────────────────────────────────────

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex bg-surface-2 border border-line rounded-xl p-1 gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 text-[13px] py-1.5 rounded-lg transition-colors cursor-pointer ${
            value === o.value
              ? "bg-surface-3 text-ink font-semibold"
              : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ─── Form primitives ──────────────────────────────────────────────────────────

export const inputClass =
  "w-full bg-surface-2 border border-line rounded-xl px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent-dim transition-colors";

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs text-muted mb-1.5">{label}</span>
      {children}
    </label>
  );
}

// ─── Check row (tappable checklist item) ──────────────────────────────────────

export function CheckRow({
  checked,
  onToggle,
  title,
  dose,
  note,
  index,
}: {
  checked: boolean;
  onToggle: () => void;
  title: string;
  dose?: string;
  note?: string;
  index?: number;
}) {
  return (
    <div
      onClick={onToggle}
      className={`flex gap-3 items-start p-3 rounded-xl border cursor-pointer transition-colors mb-2 ${
        checked
          ? "bg-go/5 border-go/25"
          : "bg-surface border-line hover:border-line-strong"
      }`}
    >
      <div
        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${
          checked ? "bg-go text-bg" : "bg-surface-3 text-muted"
        }`}
      >
        {checked ? "✓" : (index ?? "")}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold text-ink">
          {title}
          {dose && <span className="font-normal text-muted"> — {dose}</span>}
        </div>
        {note && <div className="text-xs text-muted mt-0.5 leading-relaxed">{note}</div>}
      </div>
    </div>
  );
}

// ─── Screen header (for sub-screens with back nav) ────────────────────────────

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 py-4">
      {onBack && (
        <button
          onClick={onBack}
          aria-label="Back"
          className="w-9 h-9 rounded-xl bg-surface-2 border border-line text-muted hover:text-ink flex items-center justify-center cursor-pointer shrink-0"
        >
          ←
        </button>
      )}
      <div className="flex-1 min-w-0">
        <h1 className="text-lg font-bold text-ink leading-tight truncate">{title}</h1>
        {subtitle && <div className="text-xs text-muted mt-0.5">{subtitle}</div>}
      </div>
      {right}
    </div>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="text-center py-12">
      <div className="text-sm text-muted">{title}</div>
      {hint && <div className="text-xs text-faint mt-1">{hint}</div>}
    </div>
  );
}

// ─── Spinner ──────────────────────────────────────────────────────────────────

export function Dots() {
  return (
    <span className="inline-flex gap-1 items-center">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="w-1.5 h-1.5 rounded-full bg-muted pulse-dot"
          style={{ animationDelay: `${i * 0.2}s` }}
        />
      ))}
    </span>
  );
}
