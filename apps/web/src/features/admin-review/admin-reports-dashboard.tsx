"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { MetricCard, StatePanel } from "../../components/ui/states";
import { getStoredSessionToken, getStoredSessionUser } from "../../lib/auth";
import { listAdminReports, type AdminReport } from "../../lib/api-client";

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
  const storedUser = getStoredSessionUser();

  useEffect(() => {
    const token = getStoredSessionToken();

    if (!token) {
      setError("Sessao obrigatoria. Entre com um usuario seed para acessar a fila editorial.");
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
      description="Fila editorial integrada ao backend, com filtros, indicadores de status e atalho direto para cadastro e revisao."
      eyebrow="Area administrativa"
      title="Admin de laudos"
    >
      <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-[28px] border border-border-muted bg-surface-warm/80 p-5">
          <div className="grid gap-3 md:grid-cols-[1fr_220px]">
            <input
              className="rounded-2xl border border-border-muted bg-white px-4 py-3 text-sm"
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Buscar por titulo, cargo, UF ou ano"
              value={searchTerm}
            />
            <select
              className="rounded-2xl border border-border-muted bg-white px-4 py-3 text-sm"
              onChange={(event) => setStatusFilter(event.target.value)}
              value={statusFilter}
            >
              <option value="all">Todos os status</option>
              {availableStatuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          <MetricCard label="Laudos" value={items.length} />
          <MetricCard label="Pendentes" value={items.filter((item) => item.status === "pending_review").length} />
          <MetricCard
            hint={storedUser?.email ?? "Sem sessao autenticada."}
            label="Sessao"
            value={storedUser?.role ?? "guest"}
          />
        </div>
      </section>

      {loading ? <p className="mt-6 text-sm text-ink-charcoal/70">Carregando fila editorial...</p> : null}
      {error ? (
        <div className="mt-6">
          <StatePanel
            action={
              <Link className="inline-flex rounded-full bg-bordeaux px-5 py-3 text-sm font-semibold text-white" href="/login">
                Abrir login
              </Link>
            }
            description={error}
            title="A fila editorial nao foi carregada"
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
        <section className="mt-6 overflow-hidden rounded-[28px] border border-border-muted bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-[760px] w-full border-separate border-spacing-0 text-left text-sm">
              <thead className="bg-surface-warm/55 text-xs uppercase tracking-[0.18em] text-bordeaux-soft">
                <tr>
                  <th className="px-5 py-4">Laudo</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Local</th>
                  <th className="px-5 py-4">Arquivo</th>
                  <th className="px-5 py-4 text-right">Acao</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => (
                  <tr key={item.id} className="border-t border-border-muted/80">
                    <td className="px-5 py-5">
                      <div className="space-y-1">
                        <p className="font-semibold text-ink-charcoal">{item.title}</p>
                        <p className="text-xs uppercase tracking-[0.14em] text-ink-charcoal/60">
                          {item.jobTitle} • {item.documentYear}
                        </p>
                      </div>
                    </td>
                    <td className="px-5 py-5">
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] ${statusBadgeClass(item.status)}`}>
                        {item.status}
                      </span>
                    </td>
                    <td className="px-5 py-5 text-ink-charcoal/70">
                      {item.stateCode} • {item.regionCode}
                    </td>
                    <td className="px-5 py-5 text-ink-charcoal/70">
                      {item.file.uploaded ? item.file.originalFilename ?? "PDF anexado" : "Sem PDF"}
                    </td>
                    <td className="px-5 py-5 text-right">
                      <Link
                        className="inline-flex rounded-full border border-bordeaux px-4 py-2 font-semibold text-bordeaux hover:bg-bordeaux/5"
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
