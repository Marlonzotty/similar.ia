"use client";

import { useEffect, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { getStoredSessionToken } from "../../lib/auth";
import { useSessionUser } from "../../lib/use-session-user";
import {
  getAdminReport,
  transitionAdminReport,
  type AdminReport,
  updateAdminReport,
  uploadAdminReportFile
} from "../../lib/api-client";
import { AdminReportForm, type AdminReportFormValues } from "./admin-report-form";

type ReportDetailScreenProps = {
  reportId: string;
};

type WorkflowAction = "submit-review" | "approve" | "reject" | "request-complement" | "publish";

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Não foi possível ler o PDF selecionado."));
    reader.readAsDataURL(file);
  });
}

function toFormValues(report: AdminReport): AdminReportFormValues {
  return {
    title: report.title,
    jobTitle: report.jobTitle,
    cboCode: report.cboCode,
    cnaeCode: report.cnaeCode,
    stateCode: report.stateCode,
    regionCode: report.regionCode,
    workActivity: report.workActivity,
    documentYear: report.documentYear,
    documentType: report.documentType,
    thesisType: report.thesisType,
    sourceName: report.sourceName,
    technicalSummary: report.technicalSummary,
    conclusionText: report.conclusionText,
    harmfulAgentIds: report.harmfulAgentIds,
    isSensitive: report.isSensitive,
    hasPersonalData: report.hasPersonalData,
    anonymizationStatus: report.anonymizationStatus,
    qualityScore: report.qualityScore,
    qualityNotes: report.qualityNotes,
    creditCost: report.creditCost ?? 1
  };
}

export function ReportDetailScreen({ reportId }: ReportDetailScreenProps) {
  const [report, setReport] = useState<AdminReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workflowMessage, setWorkflowMessage] = useState<string | null>(null);
  const [workflowNote, setWorkflowNote] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedScanReceipt, setSelectedScanReceipt] = useState<File | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const storedUser = useSessionUser();

  const canSubmitReview = Boolean(report && (report.status === "draft" || report.status === "needs_complement") && report.file.uploaded);
  const canApprove = report?.status === "pending_review";
  const canRequestComplement = report?.status === "pending_review";
  const canReject = report?.status === "pending_review";
  const canPublish = Boolean(
    report &&
      storedUser?.role === "admin" &&
      report.status === "approved" &&
      report.anonymizationStatus === "sanitized" &&
      !report.isSensitive &&
      !report.hasPersonalData &&
      report.file.malwareScanStatus === "clean"
  );

  useEffect(() => {
    const token = getStoredSessionToken();

    if (!token) {
      setError("Sessao obrigatoria. Entre com admin ou reviewer para revisar laudos.");
      setLoading(false);
      return;
    }

    getAdminReport(reportId, token)
      .then((result) => setReport(result))
      .catch((loadError) => {
        setError(loadError instanceof Error ? loadError.message : "Falha ao carregar o laudo.");
      })
      .finally(() => setLoading(false));
  }, [reportId]);

  async function refreshReport() {
    const token = getStoredSessionToken();

    if (!token) {
      throw new Error("Sessao perdida.");
    }

    const updated = await getAdminReport(reportId, token);
    setReport(updated);
  }

  async function handleSave(values: AdminReportFormValues) {
    const token = getStoredSessionToken();

    if (!token) {
      throw new Error("Sessao obrigatoria.");
    }

    await updateAdminReport(reportId, token, values);
    await refreshReport();
    setWorkflowMessage("Metadados atualizados.");
  }

  async function handleFileUpload() {
    if (!selectedFile) {
      setWorkflowMessage("Selecione um PDF antes de anexar.");
      return;
    }

    if (selectedFile.type !== "application/pdf") {
      setWorkflowMessage("A tela admin aceita apenas PDFs nesta etapa.");
      return;
    }

    const token = getStoredSessionToken();

    if (!token) {
      setWorkflowMessage("Sessao obrigatoria.");
      return;
    }

    setBusyAction("upload");

    try {
      const contentBase64 = await readFileAsDataUrl(selectedFile);
      let scanReceipt: unknown;
      if (selectedScanReceipt) {
        if (selectedScanReceipt.size > 8192) throw new Error("Comprovante de scan inválido.");
        try { scanReceipt = JSON.parse(await selectedScanReceipt.text()); }
        catch { throw new Error("Selecione o comprovante JSON emitido pela estação de verificação."); }
      }
      const attached = await uploadAdminReportFile(reportId, token, {
        filename: selectedFile.name,
        mimeType: selectedFile.type,
        sizeBytes: selectedFile.size,
        contentBase64,
        ...(selectedScanReceipt ? { scanReceipt } : {})
      });
      await refreshReport();
      setWorkflowMessage(attached.scanStatus === "clean"
        ? "PDF anexado ao laudo."
        : "PDF anexado. A publicação fica bloqueada até a verificação de segurança do arquivo.");
      setSelectedFile(null);
      setSelectedScanReceipt(null);
    } catch (uploadError) {
      setWorkflowMessage(uploadError instanceof Error ? uploadError.message : "Falha ao anexar o PDF.");
    } finally {
      setBusyAction(null);
    }
  }

  function getTransitionBlockReason(action: WorkflowAction) {
    if (!report) {
      return "Laudo ainda nao carregado.";
    }

    if (action === "submit-review" && !canSubmitReview) {
      return "Para enviar para revisao, o laudo precisa estar em draft ou needs_complement e com PDF anexado.";
    }

    if (action === "approve" && !canApprove) {
      return `A aprovacao so e permitida em pending_review. Status atual: ${report.status}.`;
    }

    if (action === "request-complement") {
      if (!canRequestComplement) {
        return `A solicitacao de complemento so e permitida em pending_review. Status atual: ${report.status}.`;
      }

      if (!workflowNote.trim()) {
        return "Informe um motivo antes de solicitar complemento.";
      }
    }

    if (action === "reject") {
      if (!canReject) {
        return `A rejeicao so e permitida em pending_review. Status atual: ${report.status}.`;
      }

      if (!workflowNote.trim()) {
        return "Informe um motivo antes de rejeitar.";
      }
    }

    if (action === "publish" && !canPublish) {
      if (storedUser?.role !== "admin") {
        return "Apenas admin pode publicar.";
      }

      if (report.status !== "approved") {
        return `A publicacao so e permitida em approved. Status atual: ${report.status}.`;
      }

      if (report.anonymizationStatus !== "sanitized") {
        return "Somente laudos com anonymizationStatus = sanitized podem ser publicados.";
      }

      if (report.hasPersonalData) return "Remova dados pessoais do PDF e revise os metadados antes de publicar.";

      if (report.isSensitive) {
        return "Documentos sensiveis nao podem ser publicados.";
      }

      if (report.file.malwareScanStatus !== "clean") {
        return "A verificação de segurança do PDF precisa ser concluída para publicar.";
      }
    }

    return null;
  }

  async function handleTransition(action: WorkflowAction) {
    const token = getStoredSessionToken();

    if (!token) {
      setWorkflowMessage("Sessao obrigatoria.");
      return;
    }

    const blockedReason = getTransitionBlockReason(action);

    if (blockedReason) {
      setWorkflowMessage(blockedReason);
      return;
    }

    setBusyAction(action);

    try {
      await transitionAdminReport(reportId, action, token, {
        note: workflowNote || undefined,
        reason: workflowNote || undefined
      });
      await refreshReport();
      setWorkflowMessage(`Acao ${action} concluida.`);
      setWorkflowNote("");
    } catch (transitionError) {
      setWorkflowMessage(transitionError instanceof Error ? transitionError.message : "Falha ao mover o workflow.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <AppShell
      description="Edite o laudo, anexe o PDF e acompanhe a revisão editorial."
      title={report ? report.title : "Carregando laudo"}
    >
      {loading ? <p className="text-sm text-ink-charcoal/70">Carregando detalhe do laudo...</p> : null}
      {error ? <p className="rounded-md border border-danger-wine/20 bg-danger-wine/10 px-4 py-3 text-sm text-danger-wine">{error}</p> : null}

      {report ? (
        <div className="space-y-6">
          <section className="space-y-4 border-b border-border-muted pb-5 [overflow-wrap:anywhere]" aria-label="Situação editorial">
            <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
              <div><dt className="font-semibold text-bordeaux">Status</dt><dd className="mt-1">{
                ({ draft: "Rascunho", pending_review: "Em revisão", needs_complement: "A complementar",
                  approved: "Aprovado", rejected: "Rejeitado", published: "Publicado", archived: "Arquivado" } as Record<string, string>)[report.status] ?? report.status
              }</dd></div>
              <div><dt className="font-semibold text-bordeaux">Arquivo</dt><dd className="mt-1">{report.file.uploaded ? report.file.originalFilename : "Nenhum PDF anexado"}</dd></div>
              <div><dt className="font-semibold text-bordeaux">Revisado por</dt><dd className="mt-1">{report.reviewedBy ?? "Ainda sem revisor"}</dd></div>
              <div><dt className="font-semibold text-bordeaux">Publicação</dt><dd className="mt-1">{report.publishedAt ?? "Não publicado"}</dd></div>
            </dl>
            <p className="text-sm"><strong>Sessão:</strong> {storedUser?.email ?? "Não autenticado"}
              {storedUser && <> ({ { client: "Cliente", reviewer: "Revisão", admin: "Administração" }[storedUser.role]})</>}
            </p>
          </section>

          <AdminReportForm
            helperText="Salve as alterações antes de enviar o laudo para revisão."
            initialValues={toFormValues(report)}
            onSubmit={handleSave}
            submitLabel="Salvar alterações"
          />

          <section className="grid gap-6 border-t border-border-muted pt-5 lg:grid-cols-[0.8fr_1.2fr] lg:gap-10">
            <div className="min-w-0">
              <h2 className="font-serif text-xl text-bordeaux">Anexar PDF</h2>
              <p className="mt-2 text-sm leading-7 text-ink-charcoal/75">
                Anexe o PDF revisado para o laudo. A publicação exige verificação de segurança e anonimização.
              </p>
              <div className="mt-4 space-y-3">
                <input
                  aria-label="Selecionar PDF"
                  accept="application/pdf"
                  className="block w-full text-sm"
                  onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                  type="file"
                />
                <div>
                  <label className="block text-sm font-medium" htmlFor="editorial-scan-receipt">Comprovante de scan (opcional)</label>
                  <p className="mb-2 text-xs leading-relaxed text-ink-charcoal/75">
                    Quando não houver scanner no servidor, selecione o JSON assinado pela estação de verificação autorizada para este laudo e PDF. Não é prova de anonimização.
                  </p>
                  <input id="editorial-scan-receipt" type="file" accept="application/json,.json" className="block w-full text-sm"
                    onChange={(event) => setSelectedScanReceipt(event.target.files?.[0] ?? null)} />
                </div>
                <button
                  className="min-h-11 rounded-md bg-bordeaux px-5 py-3 text-sm font-semibold text-white"
                  disabled={busyAction === "upload"}
                  onClick={handleFileUpload}
                  type="button"
                >
                  {busyAction === "upload" ? "Anexando..." : "Anexar PDF"}
                </button>
              </div>
            </div>

            <div className="min-w-0 border-t border-border-muted pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              <h2 className="font-serif text-xl text-bordeaux">Revisão editorial</h2>
              <p className="mt-2 text-sm leading-7 text-ink-charcoal/75">
                Revisores podem aprovar, rejeitar ou pedir complementação. Somente administradores podem publicar.
              </p>
              <textarea
                className="mt-4 min-h-24 w-full rounded-md border border-border-muted bg-white px-4 py-3 text-sm"
                onChange={(event) => setWorkflowNote(event.target.value)}
                aria-label="Nota editorial ou motivo da decisão"
                placeholder="Nota editorial ou motivo da decisão"
                value={workflowNote}
              />
              <div className="mt-4 flex flex-wrap gap-3">
                <button className="min-h-11 rounded-md border border-bordeaux px-4 py-2 text-sm font-semibold text-bordeaux disabled:cursor-not-allowed disabled:opacity-45" disabled={busyAction === "submit-review" || !canSubmitReview} onClick={() => handleTransition("submit-review")} type="button">
                  Enviar para revisão
                </button>
                <button className="min-h-11 rounded-md border border-bordeaux px-4 py-2 text-sm font-semibold text-bordeaux disabled:cursor-not-allowed disabled:opacity-45" disabled={busyAction === "approve" || !canApprove} onClick={() => handleTransition("approve")} type="button">
                  Aprovar
                </button>
                <button className="min-h-11 rounded-md border border-bordeaux px-4 py-2 text-sm font-semibold text-bordeaux disabled:cursor-not-allowed disabled:opacity-45" disabled={busyAction === "request-complement" || !canRequestComplement} onClick={() => handleTransition("request-complement")} type="button">
                  Solicitar complemento
                </button>
                <button className="min-h-11 rounded-md border border-danger-wine px-4 py-2 text-sm font-semibold text-danger-wine disabled:cursor-not-allowed disabled:opacity-45" disabled={busyAction === "reject" || !canReject} onClick={() => handleTransition("reject")} type="button">
                  Rejeitar
                </button>
                {storedUser?.role === "admin" ? (
                  <button className="min-h-11 rounded-md bg-success-deep px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45" disabled={busyAction === "publish" || !canPublish} onClick={() => handleTransition("publish")} type="button">
                    Publicar
                  </button>
                ) : null}
              </div>
              {!canSubmitReview && report?.status !== "pending_review" ? (
                <p className="mt-4 text-xs text-ink-charcoal/65">Para enviar para revisao, o laudo precisa estar em `draft` ou `needs_complement` e com PDF anexado.</p>
              ) : null}
              {storedUser?.role === "admin" && !canPublish ? (
                <p className="mt-2 text-xs text-ink-charcoal/65">A publicacao so libera quando o laudo estiver `approved`, anonimizado como `sanitized`, sem flag de sensibilidade e com arquivo `clean`.</p>
              ) : null}
              {workflowMessage ? (
                <p className="mt-4 rounded-md border border-border-muted bg-white px-4 py-3 text-sm text-ink-charcoal/80">{workflowMessage}</p>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
