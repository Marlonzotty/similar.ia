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
    <div className={`rounded-lg border p-5 ${toneClassName[tone]}`}>
      <div className="space-y-2">
        <h2 className="font-serif text-2xl">{title}</h2>
        <p className="max-w-2xl text-sm leading-7 opacity-85">{description}</p>
      </div>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function MetricValue({
  label,
  value
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-sm font-semibold text-ink-charcoal">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums text-bordeaux">{value}</dd>
    </div>
  );
}
