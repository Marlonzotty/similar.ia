"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { StatePanel } from "../../components/ui/states";
import { getStoredSessionToken, getStoredSessionUser, updateStoredSessionCredits } from "../../lib/auth";
import { downloadReportPdf, generateLegalTopics, getReportDetail, type ReportDetailResponse } from "../../lib/api-client";
import type { LegalTopicsResponse } from "@similiaria/domain";

type ReportViewScreenProps = {
  reportId: string;
};

const harmfulAgentLabels: Record<string, string> = {
  noise: "Ruído",
  heat: "Calor",
  fumes: "Fumos metálicos"
};

function formatDate(value: string | null) {
  if (!value) {
    return "Não publicado";
  }

  return new Date(value).toLocaleString("pt-BR");
}

function getSourceUrl(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function ReportViewScreen({ reportId }: ReportViewScreenProps) {
  const [report, setReport] = useState<ReportDetailResponse | null>(null);
  const [topics, setTopics] = useState<LegalTopicsResponse | null>(null);
  const [objective, setObjective] = useState("Gerar tópicos iniciais para petição trabalhista");
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const storedUser = getStoredSessionUser();

  useEffect(() => {
    const token = getStoredSessionToken();

    if (!token) {
      setError("Sessão obrigatória. Entre novamente para visualizar o laudo.");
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
      setMessage("Sessão obrigatória.");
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
      setMessage("Sessão obrigatória.");
      return;
    }

    setGenerating(true);
    setMessage(null);

    try {
      const response = await generateLegalTopics(reportId, token, {
        objective
      });

      setTopics(response);
      setMessage(response.status === "fallback" ? "Foi usada a resposta alternativa." : "Tópicos gerados.");
    } catch (generationError) {
      setMessage(generationError instanceof Error ? generationError.message : "Falha ao gerar tópicos.");
    } finally {
      setGenerating(false);
    }
  }

  const external = report?.thesisType === "referencia_externa";
  const sourceUrl = getSourceUrl(report?.sourceUrl);

  return (
    <AppShell
      creditsRemaining={report?.creditsRemaining}
      description={external
        ? "Ficha com metadados da referência. O documento original não está hospedado na SimilarIA."
        : "Confira os dados, a fonte e a conclusão técnica do laudo."}
      eyebrow={external ? "Referência externa" : "Detalhe do laudo"}
      title={report?.title ?? (loading ? "Carregando laudo" : "Laudo indisponível")}
    >
      {loading ? (
        <StatePanel
          description="Estamos recuperando metadados, disponibilidade do PDF e o painel assistivo do laudo."
          title="Carregando detalhe do laudo"
        />
      ) : null}
      {error ? (
        <StatePanel description={error} title="Não foi possível abrir o laudo" tone="danger" />
      ) : null}

      {report && external ? (
        <section className="space-y-5 border-y border-border-muted bg-white p-5 sm:p-7">
          <h2 className="font-serif text-2xl font-bold text-bordeaux">Fonte do documento</h2>
          {message ? <p role="status" className="text-sm">{message}</p> : null}
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-sm font-semibold">Instituição</dt><dd>{report.sourceName || "Não informada"}</dd></div>
            {report.stateCode ? <div><dt className="text-sm font-semibold">Estado</dt><dd>{report.stateCode}</dd></div> : null}
            {report.documentYear > 0 ? <div><dt className="text-sm font-semibold">Ano</dt><dd>{report.documentYear}</dd></div> : null}
            {report.documentType ? <div><dt className="text-sm font-semibold">Documento</dt><dd>{({ laudo_pericial: "Laudo pericial", ppp: "PPP", ltcat: "LTCAT" } as Record<string, string>)[report.documentType] ?? report.documentType}</dd></div> : null}
          </dl>
          {sourceUrl ? <a className="inline-flex rounded-xl bg-bordeaux px-5 py-3 font-semibold" style={{ color: "var(--color-surface-cream)" }} href={sourceUrl} target="_blank" rel="noopener noreferrer">Abrir documento original (nova aba)</a>
            : <p className="text-sm">Link do documento original não informado.</p>}
        </section>
      ) : null}
      {report && !external ? (
        <div className="space-y-6">
          <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="min-w-0 break-words border border-border-muted bg-white p-5 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Enquadramento</p>
              <h2 className="mt-3 font-serif text-3xl text-ink-charcoal">{report.jobTitle}</h2>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-charcoal/70">
                <span className="rounded-full bg-surface-cream px-3 py-2">Status: {({ published: "Publicado", draft: "Rascunho", in_review: "Em revisão", approved: "Aprovado", rejected: "Rejeitado", archived: "Arquivado", ingested: "Importado" } as Record<string, string>)[report.status] ?? report.status}</span>
                <span className="rounded-full bg-surface-cream px-3 py-2">Ano: {report.documentYear}</span>
                <span className="rounded-full bg-surface-cream px-3 py-2">Estado: {report.stateCode}</span>
                <span className="rounded-full bg-surface-cream px-3 py-2">Região: {report.regionCode}</span>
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

            <div className="min-w-0 break-words border border-border-muted bg-surface-warm p-5 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Arquivo e sessão</p>
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl border border-border-muted bg-white p-4">
                  <p className="text-sm font-semibold text-bordeaux">PDF controlado</p>
                  <p className="mt-2 text-sm text-ink-charcoal/75">
                    {report.file.uploaded
                      ? `${report.file.originalFilename ?? "PDF sem nome"} ${report.file.sizeBytes ? `- ${Math.round(report.file.sizeBytes / 1024)} KB` : ""}`
                      : "Nenhum PDF disponível para este laudo."}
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
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Sessão atual</p>
                  <p className="mt-2 text-sm font-semibold text-ink-charcoal">{storedUser?.email ?? "Não autenticado"}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.16em] text-bordeaux-soft">{storedUser ? { client: "Cliente", reviewer: "Revisão", admin: "Administração" }[storedUser.role] : "Visitante"}</p>
                </div>
              </div>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-[1fr_1fr]">
            <article className="min-w-0 break-words border border-border-muted bg-white p-5 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Atividade real</p>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.workActivity}</p>

              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Resumo técnico</p>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.technicalSummary}</p>

              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Conclusão técnica</p>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.conclusionText}</p>
            </article>

            <article className="min-w-0 break-words border border-border-muted bg-white p-5 sm:p-6">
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

          <section className="min-w-0 break-words border border-border-muted bg-surface-warm p-5 sm:p-6">
            <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
              <div>
                <p className="text-sm font-semibold text-bordeaux">Tópicos jurídicos assistivos</p>
                <p className="mt-2 text-sm leading-7 text-ink-charcoal/75">
                  O retorno permanece ancorado no laudo selecionado e sempre exige revisão jurídica humana.
                </p>
                <textarea
                  className="mt-4 min-h-28 w-full rounded-2xl border border-border-muted bg-white px-4 py-3 text-sm"
                  onChange={(event) => setObjective(event.target.value)}
                  placeholder="Objetivo para a redação assistida"
                  value={objective}
                />
                <button
                  className="mt-4 rounded-full bg-bordeaux px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-bordeaux/60"
                  disabled={generating}
                  onClick={() => void handleGenerateTopics()}
                  type="button"
                >
                  {generating ? "Gerando..." : "Gerar tópicos"}
                </button>
                {message ? (
                  <p className="mt-4 rounded-2xl border border-border-muted bg-white px-4 py-3 text-sm text-ink-charcoal/80">{message}</p>
                ) : null}
              </div>

              <div className="rounded-[24px] border border-border-muted bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Saída assistiva</p>
                {topics ? (
                  <div className="mt-4 space-y-5">
                    <div className="flex flex-wrap gap-2">
                      <span className={`rounded-full px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] ${topics.status === "fallback" ? "bg-danger-wine/10 text-danger-wine" : "bg-success-deep/10 text-success-deep"}`}>
                        {topics.status}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-ink-charcoal/80">{topics.content}</pre>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bordeaux-soft">Trechos citados</p>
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
                    Gere os tópicos para montar uma estrutura inicial de argumentos baseada apenas nos campos permitidos do laudo.
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      ) : null}
      <div className="mt-6"><Link className="inline-flex text-sm font-semibold text-bordeaux underline underline-offset-4" href="/search">Voltar para a busca</Link></div>
    </AppShell>
  );
}
