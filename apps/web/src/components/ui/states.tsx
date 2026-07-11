"use client";

type StatePanelProps = {
  title: string;
  description: string;
  tone?: "neutral" | "danger" | "success";
  action?: React.ReactNode;
};

const toneClassName: Record<NonNullable<StatePanelProps["tone"]>, string> = {
  neutral: "border-border-muted bg-white text-ink-charcoal",
  danger: "border-danger-wine/20 bg-danger-wine/10 text-danger-wine",
  success: "border-success-deep/20 bg-success-deep/10 text-success-deep"
};

export function StatePanel({
  title,
  description,
  tone = "neutral",
  action
}: StatePanelProps) {
  return (
    <div className={`rounded-[28px] border p-6 shadow-panel/40 ${toneClassName[tone]}`}>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] opacity-70">Estado da tela</p>
        <h2 className="font-serif text-2xl">{title}</h2>
        <p className="max-w-2xl text-sm leading-7 opacity-85">{description}</p>
      </div>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  hint
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-[24px] border border-border-muted bg-white p-5 shadow-panel/40">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-bordeaux-soft">{label}</p>
      <p className="mt-3 font-serif text-4xl text-bordeaux">{value}</p>
      {hint ? <p className="mt-2 text-sm text-ink-charcoal/65">{hint}</p> : null}
    </div>
  );
}
