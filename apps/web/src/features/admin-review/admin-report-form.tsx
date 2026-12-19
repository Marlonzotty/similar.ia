"use client";

import { useEffect, useState } from "react";

export type AdminReportFormValues = {
  title: string;
  jobTitle: string;
  cboCode: string;
  cnaeCode: string;
  stateCode: string;
  regionCode: string;
  workActivity: string;
  documentYear: number;
  documentType: string;
  thesisType: string;
  sourceName: string;
  technicalSummary: string;
  conclusionText: string;
  harmfulAgentIds: string[];
  isSensitive: boolean;
  hasPersonalData: boolean;
  anonymizationStatus: "not_required" | "pending" | "sanitized" | "blocked";
  qualityScore: number | null;
  qualityNotes: string | null;
  creditCost?: number;
};

type AdminReportFormProps = {
  initialValues: AdminReportFormValues;
  submitLabel: string;
  helperText: string;
  onSubmit: (values: AdminReportFormValues) => Promise<void>;
};

const FIELD_CLASSNAME =
  "w-full rounded-md border border-border-muted bg-white px-4 py-3 text-sm text-ink-charcoal outline-none transition focus:border-accent-gold";

export function AdminReportForm({
  initialValues,
  submitLabel,
  helperText,
  onSubmit
}: AdminReportFormProps) {
  const [values, setValues] = useState<AdminReportFormValues>(initialValues);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setValues(initialValues);
  }, [initialValues]);

  function setField<K extends keyof AdminReportFormValues>(field: K, value: AdminReportFormValues[K]) {
    setValues((current) => ({
      ...current,
      [field]: value
    }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await onSubmit({
        ...values,
        harmfulAgentIds: values.harmfulAgentIds.filter(Boolean)
      });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Nao foi possivel salvar o laudo.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      <section className="grid gap-4 lg:grid-cols-2 border-t border-border-muted pt-4" aria-label="Dados do laudo">
        <h2 className="font-serif text-xl text-bordeaux lg:col-span-full">Dados do laudo</h2>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Título</span>
          <input className={FIELD_CLASSNAME} minLength={3} onChange={(event) => setField("title", event.target.value)} required value={values.title} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Cargo</span>
          <input className={FIELD_CLASSNAME} minLength={3} onChange={(event) => setField("jobTitle", event.target.value)} required value={values.jobTitle} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">CBO</span>
          <input className={FIELD_CLASSNAME} minLength={3} onChange={(event) => setField("cboCode", event.target.value)} required value={values.cboCode} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">CNAE</span>
          <input className={FIELD_CLASSNAME} minLength={3} onChange={(event) => setField("cnaeCode", event.target.value)} required value={values.cnaeCode} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Estado</span>
          <input className={FIELD_CLASSNAME} maxLength={2} minLength={2} onChange={(event) => setField("stateCode", event.target.value.toUpperCase())} required value={values.stateCode} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Região</span>
          <input className={FIELD_CLASSNAME} minLength={2} onChange={(event) => setField("regionCode", event.target.value)} required value={values.regionCode} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Ano</span>
          <input
            className={FIELD_CLASSNAME}
            max={2100}
            min={2000}
            onChange={(event) => setField("documentYear", Number(event.target.value))}
            required
            type="number"
            value={values.documentYear}
          />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Origem</span>
          <input className={FIELD_CLASSNAME} minLength={2} onChange={(event) => setField("sourceName", event.target.value)} required value={values.sourceName} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Tipo de documento</span>
          <input className={FIELD_CLASSNAME} minLength={2} onChange={(event) => setField("documentType", event.target.value)} required value={values.documentType} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Tese</span>
          <input className={FIELD_CLASSNAME} minLength={2} onChange={(event) => setField("thesisType", event.target.value)} required value={values.thesisType} />
        </label>
        <label className="space-y-2 lg:col-span-2">
          <span className="text-sm font-semibold">Agentes nocivos</span>
          <input
            className={FIELD_CLASSNAME}
            onChange={(event) =>
              setField(
                "harmfulAgentIds",
                event.target.value
                  .split(",")
                  .map((item) => item.trim())
                  .filter(Boolean)
              )
            }
            value={values.harmfulAgentIds.join(", ")}
          />
        </label>
      </section>

      <section className="grid gap-4 border-t border-border-muted pt-4" aria-label="Atividade e conclusão">
        <h2 className="font-serif text-xl text-bordeaux lg:col-span-full">Atividade e conclusão</h2>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Atividade de trabalho</span>
          <textarea className={`${FIELD_CLASSNAME} min-h-28`} minLength={10} onChange={(event) => setField("workActivity", event.target.value)} required value={values.workActivity} />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Resumo técnico</span>
          <textarea
            className={`${FIELD_CLASSNAME} min-h-32`}
            minLength={10}
            onChange={(event) => setField("technicalSummary", event.target.value)}
            required
            value={values.technicalSummary}
          />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Conclusão</span>
          <textarea
            className={`${FIELD_CLASSNAME} min-h-32`}
            minLength={10}
            onChange={(event) => setField("conclusionText", event.target.value)}
            required
            value={values.conclusionText}
          />
        </label>
      </section>

      <section className="grid gap-4 lg:grid-cols-2 border-t border-border-muted pt-4" aria-label="Anonimização, qualidade e créditos">
        <h2 className="font-serif text-xl text-bordeaux lg:col-span-full">Anonimização, qualidade e créditos</h2>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Status de anonimização</span>
          <select
            className={FIELD_CLASSNAME}
            onChange={(event) => setField("anonymizationStatus", event.target.value as AdminReportFormValues["anonymizationStatus"])}
            value={values.anonymizationStatus}
          >
            <option value="pending">Pendente</option>
            <option value="not_required">Não necessária</option>
            <option value="sanitized">Anonimizado</option>
            <option value="blocked">Bloqueado</option>
          </select>
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Nota de qualidade</span>
          <input
            className={FIELD_CLASSNAME}
            max={10}
            min={0}
            onChange={(event) => setField("qualityScore", event.target.value ? Number(event.target.value) : null)}
            step="0.1"
            type="number"
            value={values.qualityScore ?? ""}
          />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold">Custo em créditos</span>
          <input
            className={FIELD_CLASSNAME}
            min={1}
            max={100}
            onChange={(event) => setField("creditCost", Number(event.target.value))}
            required
            type="number"
            value={values.creditCost ?? 1}
          />
        </label>
        <label className="space-y-2 lg:col-span-2">
          <span className="text-sm font-semibold">Observações de qualidade</span>
          <textarea
            className={`${FIELD_CLASSNAME} min-h-24`}
            onChange={(event) => setField("qualityNotes", event.target.value || null)}
            value={values.qualityNotes ?? ""}
          />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input checked={values.isSensitive} onChange={(event) => setField("isSensitive", event.target.checked)} type="checkbox" />
          Documento sensível
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input checked={values.hasPersonalData} onChange={(event) => setField("hasPersonalData", event.target.checked)} type="checkbox" />
          Contém dados pessoais
        </label>
      </section>

      {error ? (
        <p className="rounded-md border border-danger-wine/25 bg-danger-wine/10 px-4 py-3 text-sm text-danger-wine">{error}</p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-charcoal/70">{helperText}</p>
        <button className="min-h-11 rounded-md bg-bordeaux px-6 py-3 text-sm font-semibold text-white" disabled={submitting} type="submit">
          {submitting ? "Salvando..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
