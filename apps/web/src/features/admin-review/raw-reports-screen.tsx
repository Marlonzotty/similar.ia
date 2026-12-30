"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { MetricValue, StatePanel } from "../../components/ui/states";
import {
  approveRawReport,
  createLaudoImportAuthorization,
  revokeLaudoImportAuthorization,
  revokeLaudoImportPublication,
  listEditorialBacklogs,
  prepareEditorialBacklog,
  type EditorialBacklog,
  downloadRawReportPdf,
  enrichRawReportPreview,
  getIngestionStatus,
  linkRawReportToCommercialReport,
  listRawReports,
  type IngestionStatusResponse,
  type RawReportItem
} from "../../lib/api-client";
import { getStoredSessionToken } from "../../lib/auth";
import { useSessionUser } from "../../lib/use-session-user";

export function RawReportsScreen() {
  const [items, setItems] = useState<RawReportItem[]>([]);
  const [status, setStatus] = useState<IngestionStatusResponse | null>(null);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metricsError, setMetricsError] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [previewMessages, setPreviewMessages] = useState<Record<string, string>>({});
  const [jobBusy,setJobBusy]=useState(false);
  const [backlogs,setBacklogs]=useState<EditorialBacklog[]>([]);
  const [editorialEnabled,setEditorialEnabled]=useState<boolean|null>(null);
  const [jobMessage,setJobMessage]=useState<string|null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const pageSize = 20;
  const storedUser = useSessionUser();
  const isAdmin = storedUser?.role === "admin";
  const isInternal = storedUser?.role === "admin" || storedUser?.role === "reviewer";

  const load = useCallback(async () => {
    const token = getStoredSessionToken();
    if (!token) {
      setError("Sessão administrativa obrigatória.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const reportsResponse = await listRawReports(token, activeQuery, page, pageSize);
      setItems(reportsResponse.items);
      setTotal(reportsResponse.pagination.total);
      if (isInternal) {
        try {
          setStatus(await getIngestionStatus(token));
          setMetricsError(false);
        } catch {
          setMetricsError(true);
        }
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Falha ao carregar a base bruta.");
    } finally {
      setLoading(false);
    }
  }, [activeQuery, isInternal, page]);

  useEffect(() => {
    if (storedUser !== undefined) void load();
  }, [load, storedUser]);

  async function openPdf(item: RawReportItem) {
    setDownloadError(null);
    setActionId(item.id);
    try {
      const blob = await downloadRawReportPdf(item.id, getStoredSessionToken());
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = item.filename || "laudo.pdf";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setDownloadError("Não foi possível baixar o PDF. Tente novamente.");
    } finally {
      setActionId(null);
    }
  }

  async function enrichPreview(item: RawReportItem) {
    if (!isAdmin || actionId !== null) return;
    if (!window.confirm("Revisar a prévia deste laudo com IA? Somente categorias encontradas no OCR serão enviadas ao provedor. A revisão pode consumir tokens; não altera aprovação nem créditos.")) return;
    setActionId(item.id);
    try {
      const result = await enrichRawReportPreview(item.id, getStoredSessionToken());
      setPreviewMessages((current) => ({ ...current, [item.id]: result.message }));
    } catch (actionError) {
      setPreviewMessages((current) => ({ ...current, [item.id]: actionError instanceof Error ? actionError.message : "Não foi possível revisar a prévia." }));
    } finally {
      setActionId(null);
    }
  }

  async function approve(item: RawReportItem) {
    if (!isAdmin || item.approvalStatus === "approved") {
      return;
    }

    if (!window.confirm("Aprovar a ingestão deste PDF para revisão editorial? Isso não publica o laudo para clientes.")) {
      return;
    }

    setActionId(item.id);
    setError(null);
    try {
      await approveRawReport(item.id, getStoredSessionToken());
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, approvalStatus: "approved", approvedAt: new Date().toISOString() } : entry));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível aprovar o laudo.");
    } finally {
      setActionId(null);
    }
  }

  async function linkCommercialReport(item: RawReportItem) {
    if (!isAdmin || item.approvalStatus !== "approved" || item.commercialReportId) return;
    const reportId = window.prompt("Informe o ID do registro comercial criado no admin:");
    if (!reportId?.trim()) return;
    setActionId(item.id);
    setError(null);
    try {
      await linkRawReportToCommercialReport(item.id, reportId.trim(), getStoredSessionToken());
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, commercialReportId: reportId.trim() } : entry));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Nao foi possivel vincular o registro comercial.");
    } finally {
      setActionId(null);
    }
  }

  async function loadBacklogs() {
    try{
      const result=await listEditorialBacklogs(getStoredSessionToken());
      setBacklogs(result.jobs);setEditorialEnabled(result.enabled);
    }catch{setJobMessage("Não foi possível consultar os lotes.");}
  }

  async function prepareBacklog(job:EditorialBacklog) {
    if(!isAdmin||jobBusy||!editorialEnabled||job.publicationRevoked)return;
    const value=job.creditCost===null?window.prompt("Quantos créditos por laudo elegível? (1 a 100)"):String(job.creditCost);
    if(value===null)return;
    const cost=Number(value);
    if(!Number.isInteger(cost)||cost<1||cost>100){setJobMessage("Informe um custo inteiro de 1 a 100 créditos.");return;}
    if(!window.confirm(`Autorizar publicação dos laudos elegíveis deste lote por ${cost} crédito(s), somente após direitos de publicação, anonimização, aprovação editorial e scan limpo? Os brutos permanecem privados.`))return;
    setJobBusy(true);setJobMessage(null);
    try{
      let count=0;
      for(let i=0;i<15;i++){
        const result=await prepareEditorialBacklog(getStoredSessionToken(),job.id,cost);
        count+=result.created;setJobMessage(`${count} rascunhos preparados; ${result.remaining} restantes. Nenhum bruto publicado.`);
        if(result.remaining===0||result.created===0)break;
      }
      await loadBacklogs();await load();
    }catch(e){setJobMessage(e instanceof Error?e.message:"Não foi possível preparar o lote.");}
    finally{setJobBusy(false);}
  }

  async function authorizeImport() {
    if(!isAdmin||jobBusy)return;
    if(!window.confirm("Autorizar um importador por 48 horas para inserir PDFs originais e OCR? O acesso anterior do importador será encerrado, sem cancelar políticas de publicação já autorizadas. Não permite publicar, acessar laudos existentes ou alterar créditos."))return;
    const autoPublish=window.confirm("Ativar publicação automática deste lote somente para laudos aprovados na revisão editorial, anonimizados e com verificação de segurança OK? A política continua após as 48 horas do importador até ser cancelada.");
    let cost:number|null=null;
    if(autoPublish){
      const value=window.prompt("Quantos créditos cada laudo apto deverá custar? (1 a 100)");
      if(value===null)return;
      cost=Number(value);
      if(!Number.isInteger(cost)||cost<1||cost>100){setJobMessage("Informe um custo inteiro de 1 a 100 créditos.");return;}
    }
    setJobBusy(true);setJobMessage(null);
    try{
      const config=await createLaudoImportAuthorization(getStoredSessionToken(),cost);
      const url=URL.createObjectURL(new Blob([JSON.stringify(config,null,2)],{type:"application/json"}));
      const link=document.createElement("a");link.href=url;link.download="similar-import-autorizacao.json";link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      setJobMessage("Autorização baixada. Mantenha o arquivo privado; ele permite somente importar novos laudos por 48 horas.");
    }catch{setJobMessage("Não foi possível autorizar o importador.");}
    finally{setJobBusy(false);}
  }
  async function revokeImport() {
    if(!isAdmin||jobBusy||!window.confirm("Encerrar o acesso do importador? Isso não interrompe a publicação automática já autorizada de laudos elegíveis."))return;
    setJobBusy(true);setJobMessage(null);
    try{await revokeLaudoImportAuthorization(getStoredSessionToken());setJobMessage("Acesso do importador encerrado. Políticas de publicação existentes foram mantidas.");}
    catch{setJobMessage("Não foi possível revogar a autorização.");}
    finally{setJobBusy(false);}
  }

  async function revokePublication() {
    if(!isAdmin||jobBusy||!window.confirm("Cancelar a publicação automática de todos os lotes autorizados pela sua conta? Laudos já publicados não serão alterados. Laudos pendentes continuarão disponíveis para revisão e publicação manual."))return;
    setJobBusy(true);setJobMessage(null);
    try{await revokeLaudoImportPublication(getStoredSessionToken());setJobMessage("Publicação automática cancelada para seus lotes; o acesso do importador não foi alterado.");}
    catch{setJobMessage("Não foi possível cancelar a publicação automática.");}
    finally{setJobBusy(false);}
  }

  const totals = status?.totals;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <AppShell
      description="Consulte a extração de texto dos PDFs e acompanhe a aprovação para revisão editorial."
      title={isAdmin ? "Base de laudos brutos" : "Laudos disponíveis"}
    >
      {isInternal && metricsError && <p role="status" className="mb-4 text-sm text-ink-charcoal">Os indicadores da importação estão indisponíveis. Você ainda pode usar a lista de laudos.</p>}
      {isInternal && status && !metricsError ? (
      <dl aria-label="Indicadores da importação" className="grid grid-cols-2 gap-4 border-b border-border-muted pb-5 sm:grid-cols-3 lg:grid-cols-6">
        <MetricValue label="Documentos" value={totals?.total ?? "—"} />
        <MetricValue label="Extraídos" value={totals?.extracted ?? "—"} />
        <MetricValue label="OCR pronto" value={totals?.ocrDone ?? "—"} />
        <MetricValue label="Qualidade OK" value={totals?.passed ?? "—"} />
        <MetricValue label="Revisar" value={totals?.needsReview ?? "—"} />
        <MetricValue label="Falhas" value={totals?.failed ?? "—"} />
      </dl>
      ) : null}

      {isAdmin && <section aria-label="Importação automática" className="mt-5 border-b border-border-muted pb-5">
        <h2 className="text-base font-semibold text-bordeaux">Importação em lote</h2>
        <p className="mt-1 text-sm text-ink-charcoal/75">Autorize o importador seguro para enviar PDFs privados e extrair OCR automaticamente. A publicação exige revisão editorial. Encerrar o importador não cancela a política de publicação dos lotes anteriores; use o botão específico para isso.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button disabled={jobBusy} onClick={()=>void authorizeImport()} type="button" className="rounded-md bg-bordeaux px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Autorizar importador</button>
          <button disabled={jobBusy} onClick={()=>void revokeImport()} type="button" className="rounded-md border border-bordeaux px-4 py-2 text-sm text-bordeaux disabled:opacity-50">Encerrar importador</button>
          <button disabled={jobBusy} onClick={()=>void revokePublication()} type="button" className="rounded-md border border-bordeaux px-4 py-2 text-sm text-bordeaux disabled:opacity-50">Cancelar publicação automática</button>
        </div>
        <div className="mt-4">
          <button type="button" onClick={()=>void loadBacklogs()} disabled={jobBusy} className="rounded-md border border-bordeaux px-4 py-2 text-sm text-bordeaux disabled:opacity-50">Consultar fila editorial dos lotes</button>
          {editorialEnabled===false&&<p className="mt-2 text-sm">A persistência editorial não está habilitada. O acervo bruto continua privado.</p>}
          {backlogs.length>0&&<ul className="mt-3 divide-y divide-border-muted">{backlogs.map(job=><li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div><p className="font-semibold">{new Date(job.createdAt).toLocaleString("pt-BR")}</p><p>{job.imported} importados · {job.pending} aguardando rascunho</p></div>
            <button type="button" disabled={!editorialEnabled||jobBusy||job.publicationRevoked||job.pending===0} onClick={()=>void prepareBacklog(job)} className="rounded-md border border-bordeaux px-3 py-2 text-bordeaux disabled:opacity-50">{job.publicationRevoked?"Publicação cancelada":"Preparar fila editorial"}</button>
          </li>)}</ul>}
        </div>
        {jobMessage&&<p role="status" className="mt-2 text-sm">{jobMessage}</p>}
      </section>}
      <form
        className="mt-5 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setActiveQuery(query.trim());
        }}
      >
        <input
          aria-label="Buscar no texto extraído dos laudos"
          className="min-w-0 flex-1 rounded-md border border-border-muted bg-white px-4 py-3 text-sm"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar no texto extraído dos laudos"
          value={query}
        />
        <button className="rounded-md bg-bordeaux px-6 py-3 text-sm font-semibold text-white" type="submit">
          Pesquisar
        </button>
      </form>

      {loading ? <p className="mt-6 text-sm text-ink-charcoal/70">Carregando base persistente...</p> : null}
      {error ? (
        <div className="mt-6"><StatePanel description={error} title="Base bruta indisponível" tone="danger" /></div>
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <div className="mt-6"><StatePanel description="Aguarde a ingestão ou altere o termo pesquisado." title="Nenhum laudo encontrado" /></div>
      ) : null}

      {downloadError && <p role="alert" className="mt-4 text-sm text-danger-wine">{downloadError}</p>}
      {!loading && !error && items.length ? (
        <section className="mt-5 divide-y divide-border-muted border-y border-border-muted" aria-label="Laudos importados">
          {items.map((item) => (
            <article className="py-4 sm:py-5" key={item.id}>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <h2 className="break-words font-semibold text-bordeaux">{item.filename}</h2>
                  <p className="mt-2 text-sm text-bordeaux-soft">
                    {item.pageCount ?? "—"} {item.pageCount === 1 ? "página" : "páginas"}, {item.extractionStatus === "failed" ? "OCR pendente de recuperação" : item.ocrApplied ? "com OCR" : "com texto original"}
                  </p>
                  <p className="mt-1 text-sm">Qualidade: {item.qualityStatus}</p>
                  <span className={`mt-3 inline-flex rounded-md px-3 py-1 text-xs font-semibold ${item.approvalStatus === "approved" ? "bg-success-deep/12 text-success-deep" : "bg-accent-gold/20 text-bordeaux"}`}>
                    {item.approvalStatus === "approved" ? (item.commercialReportId ? "Ingestão aprovada, com registro vinculado" : "Ingestão aprovada, aguardando registro comercial") : "Aguardando aprovação do Admin"}
                  </span>
                  <p className="mt-3 text-xs text-ink-charcoal/65">{item.commercialReportId ? `Registro comercial: ${item.commercialReportId}` : "Sem registro comercial vinculado"}</p>
                  {previewMessages[item.id] && <p role="status" className="mt-2 text-sm text-bordeaux">{previewMessages[item.id]}</p>}
                  <p className="mt-3 line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-ink-charcoal/75">{item.snippet}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end">
                  <button
                    className="rounded-md border border-bordeaux px-4 py-2 text-sm font-semibold text-bordeaux hover:bg-bordeaux/5"
                    disabled={actionId !== null}
                    onClick={() => void openPdf(item)}
                    type="button"
                  >
                    Baixar PDF
                  </button>
                  {isAdmin && item.extractionStatus !== "failed" && <button
                    className="rounded-md border border-bordeaux px-4 py-2 text-sm font-semibold text-bordeaux disabled:opacity-50"
                    disabled={actionId !== null}
                    onClick={() => void enrichPreview(item)}
                    type="button"
                  >Revisar prévia com IA</button>}
                  {isAdmin && item.approvalStatus !== "approved" && item.extractionStatus !== "failed" ? (
                    <button
                      className="rounded-md bg-success-deep px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={actionId === item.id}
                      onClick={() => void approve(item)}
                      type="button"
                    >
                      {actionId === item.id ? "Aprovando..." : "Aprovar ingestão"}
                    </button>
                  ) : null}
                  {isAdmin && item.approvalStatus === "approved" && !item.commercialReportId ? (
                    <button className="rounded-md bg-bordeaux px-4 py-2 text-sm font-semibold text-white" disabled={actionId === item.id} onClick={() => void linkCommercialReport(item)} type="button">
                      Vincular registro comercial
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <button disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} type="button">Anterior</button>
            <span>Página {page} de {pageCount} ({total} resultados)</span>
            <button disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} type="button">Próxima</button>
          </div>
        </section>
      ) : null}
    </AppShell>
  );
}
