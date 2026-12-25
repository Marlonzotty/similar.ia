"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { MetricValue, StatePanel } from "../../components/ui/states";
import { getStoredSessionToken } from "../../lib/auth";
import { useSessionUser } from "../../lib/use-session-user";
import { listAdminReports, type AdminReport } from "../../lib/api-client";

function statusLabel(status: string) {
  return ({ draft: "Rascunho", pending_review: "Em revisão", needs_complement: "A complementar",
    approved: "Aprovado", rejected: "Rejeitado", published: "Publicado", archived: "Arquivado" } as Record<string, string>)[status] ?? status;
}

function statusBadgeClass(status: string) {
  if (status === "pending_review") {
    return "bg-accent-gold/15 text-bordeaux";
  }

  if (status === "approved" || status === "published") {
    return "bg-success-deep/12 text-success-deep";
  }

  if (status === "rejected" || status === "archived") {
    return "bg-danger-wine/10 text-danger-wine";
  }

  return "bg-bordeaux/10 text-bordeaux";
}

export function AdminReportsDashboard() {
  const [items, setItems] = useState<AdminReport[]>([]);
  const [availableStatuses, setAvailableStatuses] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const storedUser = useSessionUser();

  useEffect(() => {
    const token = getStoredSessionToken();

    if (!token) {
      setError("Entre com uma conta autorizada para acessar a fila editorial.");
      setLoading(false);
      return;
    }

    listAdminReports(token)
      .then((result) => {
        setItems(result.items);
        setAvailableStatuses(result.availableStatuses);
      })
      .catch((loadError) => {
        setError(loadError instanceof Error ? loadError.message : "Falha ao carregar a fila editorial.");
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredItems = items.filter((item) => {
    const matchesStatus = statusFilter === "all" ? true : item.status === statusFilter;
    const haystack = `${item.title} ${item.jobTitle} ${item.stateCode} ${item.documentYear}`.toLowerCase();
    return matchesStatus && haystack.includes(searchTerm.toLowerCase());
  });

  return (
    <AppShell
      description="Filtre os laudos e abra os registros que precisam de revisão."
      title="Fila editorial"
    >
      <section aria-label="Resumo e filtros da fila" className="space-y-4 border-b border-border-muted pb-5">
        <dl className="grid grid-cols-2 gap-4 sm:max-w-md">
          <MetricValue label="Laudos" value={loading || error ? "—" : items.length} />
          <MetricValue label="Pendentes de revisão" value={loading || error ? "—" : items.filter((item) => item.status === "pending_review").length} />
        </dl>
        <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
          <label className="grid min-w-0 gap-1 text-sm font-semibold">
            Buscar na fila
            <input className="min-w-0 rounded-md border border-border-muted bg-white px-3 py-2.5 text-base font-normal"
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Título, cargo, UF ou ano" value={searchTerm} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-semibold">
            Status
            <select className="min-w-0 rounded-md border border-border-muted bg-white px-3 py-2.5 text-base font-normal"
              onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
              <option value="all">Todos os status</option>
              {availableStatuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
            </select>
          </label>
        </div>
        <p className="text-sm [overflow-wrap:anywhere]">Sessão: {storedUser?.email ?? "Não iniciada"}{storedUser && <> ({ { client: "Cliente", reviewer: "Revisão", admin: "Administração" }[storedUser.role]})</>}</p>
      </section>

      {loading ? <p className="mt-6 text-sm text-ink-charcoal/70">Carregando fila editorial...</p> : null}
      {error ? (
        <div className="mt-6">
          <StatePanel
            action={
              <Link className="inline-flex rounded-md bg-bordeaux px-5 py-3 text-sm font-semibold text-white" href="/login">
                Abrir login
              </Link>
            }
            description={error}
            title="A fila editorial não foi carregada"
            tone="danger"
          />
        </div>
      ) : null}

      {!loading && !error && filteredItems.length === 0 ? (
        <div className="mt-6">
          <StatePanel
            description="Altere o termo ou remova o filtro de status para reencontrar itens da fila."
            title="Nenhum laudo corresponde aos filtros atuais"
          />
        </div>
      ) : null}

      {!loading && !error && filteredItems.length > 0 ? (
        <section className="mt-6 overflow-hidden rounded-lg border border-border-muted bg-white">
          <div className="overflow-x-auto">
            <table role="table" className="block w-full text-left text-sm md:table">
              <thead role="rowgroup" className="sr-only bg-surface-warm/55 text-xs text-bordeaux md:not-sr-only md:table-header-group">
                <tr role="row">
                  <th role="columnheader" scope="col" className="px-5 py-4">Laudo</th>
                  <th role="columnheader" scope="col" className="px-5 py-4">Status</th>
                  <th role="columnheader" scope="col" className="px-5 py-4">Local</th>
                  <th role="columnheader" scope="col" className="px-5 py-4">Arquivo</th>
                  <th role="columnheader" scope="col" className="px-5 py-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="block md:table-row-group">
                {filteredItems.map((item) => (
                  <tr role="row" key={item.id} className="block border-t border-border-muted py-2 first:border-t-0 md:table-row md:py-0">
                    <td role="cell" className="block min-w-0 px-4 py-1.5 [overflow-wrap:anywhere] md:table-cell md:border-b md:border-border-muted md:py-4">
                      <div className="space-y-1">
                        <p className="font-semibold text-ink-charcoal">{item.title}</p>
                        <p className="text-sm text-ink-charcoal/60">
                          {item.jobTitle}, {item.documentYear > 0 ? item.documentYear : "Ano não informado"}
                        </p>
                      </div>
                    </td>
                    <td role="cell" className="block min-w-0 px-4 py-1.5 [overflow-wrap:anywhere] md:table-cell md:border-b md:border-border-muted md:py-4">
                      <span className={`rounded-md px-3 py-1 text-xs font-semibold ${statusBadgeClass(item.status)}`}>
                        {statusLabel(item.status)}
                      </span>
                    </td>
                    <td role="cell" className="block min-w-0 px-4 py-1.5 text-ink-charcoal/80 [overflow-wrap:anywhere] md:table-cell md:border-b md:border-border-muted md:py-4">
                      <span className="font-medium md:hidden">Local: </span>{item.stateCode}, {item.regionCode}
                    </td>
                    <td role="cell" className="block min-w-0 px-4 py-1.5 text-ink-charcoal/80 [overflow-wrap:anywhere] md:table-cell md:border-b md:border-border-muted md:py-4">
                      <span className="font-medium md:hidden">Arquivo: </span>{item.file.uploaded ? item.file.originalFilename ?? "PDF anexado" : "Sem PDF"}
                    </td>
                    <td role="cell" className="block px-4 py-1.5 md:table-cell md:border-b md:border-border-muted md:py-4 md:text-right">
                      <Link
                        className="inline-flex rounded-md border border-bordeaux px-4 py-2 font-semibold text-bordeaux hover:bg-bordeaux/5"
                        href={`/admin/reports/${item.id}`}
                      >
                        Revisar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </AppShell>
  );
}
