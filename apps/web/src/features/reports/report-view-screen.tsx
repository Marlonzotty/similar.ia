"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { StatePanel } from "../../components/ui/states";
import { getStoredSessionToken, updateStoredSessionCredits } from "../../lib/auth";
import { useSessionUser } from "../../lib/use-session-user";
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
  const storedUser = useSessionUser();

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
          setMessage(result.creditsCharged === 0
            ? `Laudo já desbloqueado, sem nova cobrança. Saldo: ${result.creditsRemaining} crédito(s).`
            : result.creditsCharged !== undefined
              ? `Laudo desbloqueado: ${result.creditsCharged} crédito(s). Saldo: ${result.creditsRemaining} crédito(s).`
              : `Leitura registrada. Saldo restante: ${result.creditsRemaining} crédito(s).`);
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
          <section className="grid gap-6 border-b border-border-muted pb-6 lg:grid-cols-[1.45fr_0.55fr] lg:gap-10" aria-label="Ficha e arquivo do laudo">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h2 className="font-serif text-2xl text-bordeaux">{report.jobTitle}</h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border-muted pt-4 text-sm md:grid-cols-3">
                {[
                  ["Status", ({ published: "Publicado", draft: "Rascunho", pending_review: "Em revisão", in_review: "Em revisão", approved: "Aprovado", rejected: "Rejeitado", archived: "Arquivado", ingested: "Importado" } as Record<string, string>)[report.status] ?? report.status],
                  ["Ano", report.documentYear > 0 ? report.documentYear : "Não informado"], ["Estado", report.stateCode], ["Região", report.regionCode],
                  ["Documento", report.documentType], ["Tese", report.thesisType], ["CBO", report.cboCode],
                  ["CNAE", report.cnaeCode], ["Fonte", report.sourceName], ["Publicado em", formatDate(report.publishedAt)],
                  ["Custo do primeiro acesso", `${report.creditCost ?? 1} ${(report.creditCost ?? 1) === 1 ? "crédito" : "créditos"}`]
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="font-medium text-bordeaux">{label}</dt>
                    <dd className="mt-0.5">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <section className="min-w-0 border-t border-border-muted pt-4 [overflow-wrap:anywhere] lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0" aria-labelledby="report-pdf">
              <h2 id="report-pdf" className="font-serif text-xl text-bordeaux">Arquivo PDF</h2>
              <p className="mt-2 text-sm leading-6">
                {report.file.uploaded
                  ? `${report.file.originalFilename ?? "PDF sem nome"}${report.file.sizeBytes ? ` (${Math.round(report.file.sizeBytes / 1024)} KB)` : ""}`
                  : "Nenhum PDF disponível para este laudo."}
              </p>
              <button
                className="mt-3 min-h-11 rounded-md bg-bordeaux px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                disabled={downloading || !report.file.uploaded}
                onClick={() => void handleDownload()}
                type="button"
              >
                {downloading ? "Baixando…" : "Baixar PDF"}
              </button>
              <p className="mt-4 border-t border-border-muted pt-3 text-sm"><strong>Sessão:</strong> {storedUser?.email ?? "Não autenticado"}
                {storedUser && <span className="mt-1 block">{ { client: "Cliente", reviewer: "Revisão", admin: "Administração" }[storedUser.role]}</span>}
              </p>
            </section>
          </section>

          <section className="grid gap-6 border-b border-border-muted pb-6 lg:grid-cols-[1.25fr_0.75fr] lg:gap-10" aria-label="Conteúdo do laudo">
            <article className="min-w-0 [overflow-wrap:anywhere]">
              <h2 className="font-serif text-xl text-bordeaux">Atividade descrita</h2>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.workActivity}</p>

              <h3 className="mt-5 text-sm font-semibold text-bordeaux">Resumo técnico</h3>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.technicalSummary}</p>

              <h3 className="mt-5 text-sm font-semibold text-bordeaux">Conclusão técnica</h3>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.conclusionText}</p>
            </article>

            <article className="min-w-0 [overflow-wrap:anywhere]">
              <h2 className="font-serif text-xl text-bordeaux">Agentes nocivos</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {report.harmfulAgentIds.length ? (
                  report.harmfulAgentIds.map((agentId) => (
                    <span key={agentId} className="rounded-md border border-border-muted px-2 py-1 text-xs font-medium text-bordeaux">
                      {harmfulAgentLabels[agentId] ?? agentId}
                    </span>
                  ))
                ) : (
                  <p className="text-sm text-ink-charcoal/70">Nenhum agente nocivo informado.</p>
                )}
              </div>

              <h3 className="mt-5 text-sm font-semibold text-bordeaux">Nota editorial</h3>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{report.reviewNote ?? "Sem nota editorial publicada."}</p>

              <h3 className="mt-5 text-sm font-semibold text-bordeaux">Atualizado em</h3>
              <p className="mt-3 text-sm leading-7 text-ink-charcoal/80">{formatDate(report.updatedAt)}</p>
            </article>
          </section>

          <section className="min-w-0 [overflow-wrap:anywhere]">
            <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
              <div>
                <h2 className="font-serif text-xl text-bordeaux">Tópicos jurídicos assistivos</h2>
                <p className="mt-2 text-sm leading-7 text-ink-charcoal/75">
                  O retorno permanece ancorado no laudo selecionado e sempre exige revisão jurídica humana.
                </p>
                <textarea
                  aria-label="Objetivo para a redação assistida"
                  className="mt-4 min-h-28 w-full rounded-md border border-border-muted bg-white px-4 py-3 text-sm"
                  onChange={(event) => setObjective(event.target.value)}
                  placeholder="Objetivo para a redação assistida"
                  value={objective}
                />
                <button
                  className="mt-4 min-h-11 rounded-md bg-bordeaux px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-bordeaux/60"
                  disabled={generating}
                  onClick={() => void handleGenerateTopics()}
                  type="button"
                >
                  {generating ? "Gerando..." : "Gerar tópicos"}
                </button>
                {message ? (
                  <p role="status" className="mt-4 border-t border-border-muted pt-3 text-sm text-ink-charcoal/80">{message}</p>
                ) : null}
              </div>

              <div className="min-w-0 border-t border-border-muted pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <h3 className="text-sm font-semibold text-bordeaux">Saída assistiva</h3>
                {topics ? (
                  <div className="mt-4 space-y-5">
                    <div className="flex flex-wrap gap-2">
                      <span className={`rounded-md px-2.5 py-1 text-xs font-semibold ${topics.status === "fallback" ? "bg-danger-wine/10 text-danger-wine" : "bg-success-deep/10 text-success-deep"}`}>
                        {topics.status === "fallback" ? "Estrutura inicial" : "Análise concluída"}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-ink-charcoal/80">{topics.content}</pre>
                    <div>
                      <h3 className="text-sm font-semibold text-bordeaux">Trechos citados</h3>
                      <ul className="mt-3 space-y-2 text-sm text-ink-charcoal/75">
                        {topics.citations.map((citation, index) => (
                          <li key={`${citation.field}-${index}`} className="border-t border-border-muted pt-2 [overflow-wrap:anywhere]">
                            <strong className="font-semibold text-bordeaux">{citation.field}</strong>: {citation.excerpt}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-bordeaux">Alertas</h3>
                      <ul className="mt-3 space-y-2 text-sm text-ink-charcoal/75">
                        {topics.warnings.map((warning) => (
                          <li key={warning} className="border-t border-border-muted pt-2 [overflow-wrap:anywhere]">
                            {warning}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="border-l-2 border-bordeaux pl-3 text-sm text-bordeaux">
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
