"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { StatePanel } from "../../components/ui/states";
import { getStoredSessionToken, getStoredSessionUser, updateStoredSessionCredits } from "../../lib/auth";
import { downloadReportPdf, generateLegalTopics, getReportDetail } from "../../lib/api-client";
import type { LegalTopicsResponse, ReportDetail } from "@similiaria/domain";

type ReportViewScreenProps = {
  reportId: string;
};

const harmfulAgentLabels: Record<string, string> = {
  noise: "Ruido",
  heat: "Calor",
  fumes: "Fumos metalicos"
};

function formatDate(value: string | null) {
  if (!value) {
    return "Nao publicado";
  }

  return new Date(value).toLocaleString("pt-BR");
}

export function ReportViewScreen({ reportId }: ReportViewScreenProps) {
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [topics, setTopics] = useState<LegalTopicsResponse | null>(null);
  const [objective, setObjective] = useState("Gerar topicos iniciais para peticao trabalhista");
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const storedUser = getStoredSessionUser();

  useEffect(() => {
    const token = getStoredSessionToken();

    if (!token) {
      setError("Sessao obrigatoria. Entre novamente para visualizar o laudo.");
      setLoading(false);
      return;
    }

    getReportDetail(reportId, token)
      .then((result) => {
        setReport(result);
        if (result.creditsRemaining !== undefined) {
          updateStoredSessionCredits(result.creditsRemaining);
          setMessage(`Leitura registrada. Saldo restante: ${result.creditsRemaining} crédito(s).`);
        }
      })
      .catch((loadError) => {
        setError(loadError instanceof Error ? loadError.message : "Falha ao carregar o laudo.");
      })
      .finally(() => setLoading(false));
  }, [reportId]);

  async function handleDownload() {
    const token = getStoredSessionToken();

    if (!token) {
      setMessage("Sessao obrigatoria.");
      return;
    }

    setDownloading(true);
    setMessage(null);

    try {
      const result = await downloadReportPdf(reportId, token);
      const href = window.URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = result.filename;
      anchor.click();
      window.URL.revokeObjectURL(href);
      setMessage("Download iniciado.");
    } catch (downloadError) {
      setMessage(downloadError instanceof Error ? downloadError.message : "Falha ao baixar o PDF.");
    } finally {
      setDownloading(false);
    }
  }

  async function handleGenerateTopics() {
    const token = getStoredSessionToken();

    if (!token) {
      setMessage("Sessao obrigatoria.");
      return;
    }

    setGenerating(true);
    setMessage(null);

    try {
      const response = await generateLegalTopics(reportId, token, {
        objective
      });

      setTopics(response);
      setMessage(response.status === "fallback" ? "Fallback controlado acionado." : "Topicos gerados.");
    } catch (generationError) {
      setMessage(generationError instanceof Error ? generationError.message : "Falha ao gerar topicos.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <AppShell
      description="Resumo tecnico, conclusao, metadados-chave, download controlado do PDF e painel assistivo de topicos juridicos."
      eyebrow="Detalhe do laudo"
      title={report?.title ?? "Carregando laudo"}
    >
      {loading ? (
        <StatePanel
          description="Estamos recuperando metadados, disponibilidade do PDF e o painel assistivo do laudo."
          title="Carregando detalhe do laudo"
        />
      ) : null}
      {error ? (
        <StatePanel description={error} title="Nao foi possivel abrir o laudo" tone="danger" />
      ) : null}

      {report ? (
        <div className="space-y-6">
          <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-[28px] border border-border-muted bg-white p-6 shadow-panel">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Enquadramento</p>
              <h2 className="mt-3 font-serif text-3xl text-ink-charcoal">{report.jobTitle}</h2>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-charcoal/70">
                <span className="rounded-full bg-surface-cream px-3 py-2">Status: {report.status}</span>
                <span className="rounded-full bg-surface-cream px-3 py-2">Ano: {report.documentYear}</span>
                <span className="rounded-full bg-surface-cream px-3 py-2">Estado: {report.stateCode}</span>
                <span className="rounded-full bg-surface-cream px-3 py-2">Regiao: {report.regionCode}</span>
                <span className="rounded-full bg-surface-cream px-3 py-2">Documento: {report.documentType}</span>
                <span className="rounded-full bg-surface-cream px-3 py-2">Tese: {report.thesisType}</span>
                <span className="rounded-full bg-accent-gold/20 px-3 py-2 text-bordeaux">Custo desta leitura: {report.creditCost ?? 1} crédito(s)</span>
              </div>
              <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-border-muted bg-surface-warm/70 p-4">
                  <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">CBO</dt>
                  <dd className="mt-2 text-sm text-ink-charcoal/80">{report.cboCode}</dd>
                </div>
                <div className="rounded-2xl border border-border-muted bg-surface-warm/70 p-4">
                  <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">CNAE</dt>
                  <dd className="mt-2 text-sm text-ink-charcoal/80">{report.cnaeCode}</dd>
                </div>
                <div className="rounded-2xl border border-border-muted bg-surface-warm/70 p-4">
                  <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Fonte</dt>
                  <dd className="mt-2 text-sm text-ink-charcoal/80">{report.sourceName}</dd>
                </div>
                <div className="rounded-2xl border border-border-muted bg-surface-warm/70 p-4">
                  <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Publicado em</dt>
                  <dd className="mt-2 text-sm text-ink-charcoal/80">{formatDate(report.publishedAt)}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-[28px] border border-border-muted bg-surface-warm/70 p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Arquivo e sessao</p>
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl border border-border-muted bg-white p-4">
                  <p className="text-sm font-semibold text-bordeaux">PDF controlado</p>
                  <p className="mt-2 text-sm text-ink-charcoal/75">
                    {report.file.uploaded
                      ? `${report.file.originalFilename ?? "PDF sem nome"} ${report.file.sizeBytes ? `- ${Math.round(report.file.sizeBytes / 1024)} KB` : ""}`
                      : "Nenhum PDF disponivel para este laudo."}
                  </p>
                  <button
                    className="mt-4 rounded-full bg-bordeaux px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-bordeaux/60"
                    disabled={downloading || !report.file.uploaded}
                    onClick={() => void handleDownload()}
                    type="button"
                  >
                    {downloading ? "Baixando..." : "Baixar PDF"}
                  </button>
                </div>
                <div className="rounded-2xl border border-border-muted bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Sessao atual</p>
                  <p className="mt-2 text-sm font-semibold text-ink-charcoal">{storedUser?.email ?? "Nao autenticado"}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.16em] text-bordeaux-soft">{storedUser?.role ?? "guest"}</p>
                </div>
                <Link className="inline-flex text-sm font-semibold text-bordeaux underline-offset-4 hover:underline" href="/search">
                  Voltar para resultados
                </Link>
              </div>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-[1fr_1fr]">
            <article className="rounded-[28px] border border-border-muted bg-white p-6 shadow-panel">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Atividade real</p>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.workActivity}</p>

              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Resumo tecnico</p>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.technicalSummary}</p>

              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Conclusao tecnica</p>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.conclusionText}</p>
            </article>

            <article className="rounded-[28px] border border-border-muted bg-white p-6 shadow-panel">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Agentes nocivos</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {report.harmfulAgentIds.length ? (
                  report.harmfulAgentIds.map((agentId) => (
                    <span key={agentId} className="rounded-full bg-bordeaux/10 px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-bordeaux">
                      {harmfulAgentLabels[agentId] ?? agentId}
                    </span>
                  ))
                ) : (
                  <p className="text-sm text-ink-charcoal/70">Nenhum agente nocivo informado.</p>
                )}
              </div>

              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Nota editorial</p>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.reviewNote ?? "Sem nota editorial publicada."}</p>

              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Atualizado em</p>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{formatDate(report.updatedAt)}</p>
            </article>
          </section>

          <section className="rounded-[28px] border border-border-muted bg-surface-warm/70 p-6">
            <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
              <div>
                <p className="text-sm font-semibold text-bordeaux">Topicos juridicos assistivos</p>
                <p className="mt-2 text-sm leading-7 text-ink-charcoal/75">
                  O retorno permanece ancorado no laudo selecionado e sempre exige revisao juridica humana.
                </p>
                <textarea
                  className="mt-4 min-h-28 w-full rounded-2xl border border-border-muted bg-white px-4 py-3 text-sm"
                  onChange={(event) => setObjective(event.target.value)}
                  placeholder="Objetivo para a redacao assistida"
                  value={objective}
                />
                <button
                  className="mt-4 rounded-full bg-bordeaux px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-bordeaux/60"
                  disabled={generating}
                  onClick={() => void handleGenerateTopics()}
                  type="button"
                >
                  {generating ? "Gerando..." : "Gerar topicos"}
                </button>
                {message ? (
                  <p className="mt-4 rounded-2xl border border-border-muted bg-white px-4 py-3 text-sm text-ink-charcoal/80">{message}</p>
                ) : null}
              </div>

              <div className="rounded-[24px] border border-border-muted bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Saida assistiva</p>
                {topics ? (
                  <div className="mt-4 space-y-5">
                    <div className="flex flex-wrap gap-2">
                      <span className={`rounded-full px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] ${topics.status === "fallback" ? "bg-danger-wine/10 text-danger-wine" : "bg-success-deep/10 text-success-deep"}`}>
                        {topics.status}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-ink-charcoal/80">{topics.content}</pre>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Citas internas</p>
                      <ul className="mt-3 space-y-2 text-sm text-ink-charcoal/75">
                        {topics.citations.map((citation, index) => (
                          <li key={`${citation.field}-${index}`} className="rounded-2xl border border-border-muted bg-surface-warm/60 px-4 py-3">
                            <strong className="font-semibold text-bordeaux">{citation.field}</strong>: {citation.excerpt}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Alertas</p>
                      <ul className="mt-3 space-y-2 text-sm text-ink-charcoal/75">
                        {topics.warnings.map((warning) => (
                          <li key={warning} className="rounded-2xl border border-border-muted bg-surface-warm/60 px-4 py-3">
                            {warning}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="rounded-2xl border border-bordeaux/10 bg-bordeaux/5 px-4 py-3 text-sm text-bordeaux">
                      {topics.disclaimer}
                    </p>
                  </div>
                ) : (
                  <p className="mt-4 text-sm leading-7 text-ink-charcoal/70">
                    Gere os topicos para montar uma estrutura inicial de argumentos baseada apenas nos campos permitidos do laudo.
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
