"use client";

import { useRouter } from "next/navigation";
import { AppShell } from "../../components/layout/app-shell";
import { createAdminReport } from "../../lib/api-client";
import { getStoredSessionToken } from "../../lib/auth";
import { AdminReportForm, type AdminReportFormValues } from "./admin-report-form";

const initialValues: AdminReportFormValues = {
  title: "",
  jobTitle: "",
  cboCode: "",
  cnaeCode: "",
  stateCode: "SP",
  regionCode: "sudeste",
  workActivity: "",
  documentYear: new Date().getFullYear(),
  documentType: "laudo",
  thesisType: "insalubridade",
  sourceName: "Base interna",
  technicalSummary: "",
  conclusionText: "",
  harmfulAgentIds: [],
  isSensitive: false,
  hasPersonalData: false,
  anonymizationStatus: "pending",
  qualityScore: null,
  qualityNotes: null,
  creditCost: 1
};

export function NewReportScreen() {
  const router = useRouter();

  async function handleSubmit(values: AdminReportFormValues) {
    const token = getStoredSessionToken();

    if (!token) {
      throw new Error("Sessao obrigatoria. Entre novamente antes de criar um laudo.");
    }

    const created = await createAdminReport(token, values);
    router.push(`/admin/reports/${created.id}`);
  }

  return (
    <AppShell
      description="Cadastro de laudo dividido em metadados, contexto tecnico e campos de LGPD, alinhado ao fluxo editorial do Spec."
      eyebrow="Novo documento"
      title="Cadastro administrativo"
    >
      <AdminReportForm
        helperText="Ao salvar, o laudo nasce em draft. O PDF e o envio para revisao acontecem na tela seguinte."
        initialValues={initialValues}
        onSubmit={handleSubmit}
        submitLabel="Criar laudo"
      />
    </AppShell>
  );
}
