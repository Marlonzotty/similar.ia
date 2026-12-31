"use client";

import { clearStoredSession, getStoredSessionToken, type SessionUser } from "./auth";
import { CRM_DOCUMENT_MAX_BYTES, CRM_DOCUMENT_MIME_BY_EXTENSION, crmDocumentMimeForFilename } from "@similiaria/domain";
import type { LegalTopicsResponse, ReportDetail, SearchFilters, SearchResultItem } from "@similiaria/domain";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3333";

type ApiRequestOptions = {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  token?: string | null;
};

type ApiErrorPayload = {
  message?: string;
  issues?: Array<{
    path?: string;
    message?: string;
  }>;
};

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiRequestError";
  }
}

async function request<T>(path: string, options: ApiRequestOptions = {}) {
  const headers: Record<string, string> = {
    ...(options.token ? { authorization: `Bearer ${options.token}` } : {})
  };

  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store"
  });

  if (response.status === 401 && options.token && options.token === getStoredSessionToken()) {
    clearStoredSession();
  }

  if (!response.ok) {
    let message = "Falha ao comunicar com a API.";

    try {
      const payload = (await response.json()) as ApiErrorPayload;
      if (payload.message) {
        message = payload.message;
      }

      if (payload.issues?.length) {
        const issueText = payload.issues
          .map((issue) => {
            if (issue.path && issue.message) {
              return `${issue.path}: ${issue.message}`;
            }

            return issue.message ?? issue.path ?? "";
          })
          .filter(Boolean)
          .join(" | ");

        if (issueText) {
          message = `${message} (${issueText})`;
        }
      }
    } catch {
      // noop
    }

    throw new ApiRequestError(message, response.status);
  }

  if (response.status === 204) {
    return null as T;
  }

  return (await response.json()) as T;
}

export type AdminReport = {
  id: string;
  title: string;
  status: string;
  stateCode: string;
  regionCode: string;
  documentYear: number;
  jobTitle: string;
  cboCode: string;
  cnaeCode: string;
  workActivity: string;
  documentType: string;
  thesisType: string;
  sourceName: string;
  technicalSummary: string;
  conclusionText: string;
  harmfulAgentIds: string[];
  isSensitive: boolean;
  hasPersonalData: boolean;
  anonymizationStatus: "not_required" | "pending" | "sanitized" | "blocked";
  reviewNote: string | null;
  qualityScore: number | null;
  qualityNotes: string | null;
  creditCost?: number;
  reviewedBy: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  file: {
    uploaded: boolean;
    malwareScanStatus: "pending" | "clean" | "flagged" | "failed";
    id?: string | null;
    originalFilename?: string | null;
    mimeType?: string | null;
    sizeBytes?: number | null;
  };
};

export type LoginResponse = {
  user: SessionUser;
  session: {
    token: string;
  };
};

export type SignupResponse = {
  message: string;
  email: string;
  emailVerified: boolean;
  user?: SessionUser;
  session?: { token: string };
};

export async function login(email: string, password: string) {
  return request<LoginResponse>("/api/v1/auth/login", {
    method: "POST",
    body: { email, password }
  });
}

export async function signup(name: string, email: string, password: string) {
  return request<SignupResponse>("/api/v1/auth/signup", {
    method: "POST",
    body: { name, email, password }
  });
}

export async function verifyEmail(token: string) {
  return request<{ message: string }>("/api/v1/auth/verify-email", {
    method: "POST",
    body: { token }
  });
}

export async function changePassword(token: string | null, currentPassword: string, newPassword: string) {
  return request<void>("/api/v1/auth/change-password", {
    method: "POST",
    token,
    body: { currentPassword, newPassword }
  });
}

export async function logout(token: string | null) {
  return request("/api/v1/auth/logout", {
    method: "POST",
    token
  });
}

export async function getMe(token: string | null) {
  return request<{ user: SessionUser }>("/api/v1/auth/me", {
    token
  });
}

export async function listAdminReports(token: string | null) {
  return request<{ items: AdminReport[]; availableStatuses: string[] }>("/api/v1/admin/reports", {
    token
  });
}

export async function getAdminReport(id: string, token: string | null) {
  return request<AdminReport>(`/api/v1/admin/reports/${id}`, {
    token
  });
}

export async function createAdminReport(token: string | null, body: Record<string, unknown>) {
  return request<{ id: string; status: string }>("/api/v1/admin/reports", {
    method: "POST",
    token,
    body
  });
}

export async function updateAdminReport(id: string, token: string | null, body: Record<string, unknown>) {
  return request<AdminReport>(`/api/v1/admin/reports/${id}`, {
    method: "PATCH",
    token,
    body
  });
}

export async function uploadAdminReportFile(
  id: string,
  token: string | null,
  file: { filename: string; mimeType: string; sizeBytes: number; contentBase64: string; scanReceipt?: unknown }
) {
  return request<{ fileId: string; ocrStatus: string; scanStatus: string }>(`/api/v1/admin/reports/${id}/file`, {
    method: "POST",
    token,
    body: file
  });
}

export async function transitionAdminReport(
  id: string,
  action: "submit-review" | "approve" | "reject" | "request-complement" | "publish",
  token: string | null,
  body: { note?: string; reason?: string }
) {
  return request<{ status: string; publishedAt?: string }>(`/api/v1/admin/reports/${id}/${action}`, {
    method: "POST",
    token,
    body
  });
}

export async function ensureAuthenticatedRole() {
  const token = getStoredSessionToken();

  if (!token) {
    return null;
  }

  return getMe(token);
}

export type SearchFiltersResponse = {
  cboCodes: string[];
  cnaeCodes: string[];
  stateCodes: string[];
  years: number[];
  documentTypes: string[];
  thesisTypes: string[];
  harmfulAgents: Array<{ id: string; label: string }>;
};

export type SearchResponse = {
  items: SearchResultItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
  };
};

export async function getSearchFilters(token: string | null) {
  return request<SearchFiltersResponse>("/api/v1/search/filters", {
    token
  });
}

export async function searchReports(
  token: string | null,
  body: {
    query: string;
    filters: Partial<SearchFilters>;
    page?: number;
    pageSize?: number;
  }
) {
  return request<SearchResponse>("/api/v1/search", {
    method: "POST",
    token,
    body
  });
}

export type ReportDetailResponse = ReportDetail & { sourceUrl?: string | null };

export async function getReportDetail(id: string, token: string | null) {
  return request<ReportDetailResponse>(`/api/v1/reports/${id}`, {
    token
  });
}

export async function downloadReportPdf(id: string, token: string | null) {
  const response = await fetch(`${API_BASE_URL}/api/v1/reports/${id}/download`, {
    method: "GET",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    cache: "no-store"
  });

  if (response.status === 401) {
    clearStoredSession();
  }

  if (!response.ok) {
    let message = "Falha ao baixar o PDF.";

    try {
      const payload = (await response.json()) as { message?: string };
      if (payload.message) {
        message = payload.message;
      }
    } catch {
      // noop
    }

    throw new Error(message);
  }

  return {
    blob: await response.blob(),
    filename: response.headers.get("content-disposition")?.match(/filename="?(.*?)"?$/)?.[1] ?? `${id}.pdf`
  };
}

export async function generateLegalTopics(
  id: string,
  token: string | null,
  body: { objective: string }
) {
  return request<LegalTopicsResponse>(`/api/v1/reports/${id}/legal-topics`, {
    method: "POST",
    token,
    body
  });
}

export type RawReportItem = {
  id: string;
  filename: string;
  pageCount: number;
  ocrApplied: boolean;
  qualityStatus: string;
  approvalStatus: "pending" | "approved";
  commercialReportId: string | null;
  approvedAt: string | null;
  characterCount: string;
  analysisStatus: string;
  extractionStatus?: string;
  score: number;
  snippet: string;
  createdAt: string;
};

export type IngestionStatusResponse = {
  totals?: {
    total: string;
    ocrDone: string;
    extracted: string;
    passed: string;
    needsReview: string;
    failed: string;
    analysisPending: string;
  };
  latestRun: Record<string, unknown> | null;
};

export async function createLaudoImportAuthorization(token: string | null, autoPublishCreditCost: number | null) {
  const result=await request<{id:string;token:string;expires_at:string;maxDocuments:number;maxBytes:number}>("/api/v1/admin/import-jobs",{method:"POST",token,body:{autoPublishCreditCost}});
  return {...result,apiBaseUrl:new URL(API_BASE_URL).origin};
}
export type EditorialBacklog={id:string;createdAt:string;creditCost:number|null;publicationRevoked:boolean;imported:number;pending:number};
export async function listEditorialBacklogs(token:string|null){
  return request<{enabled:boolean;jobs:EditorialBacklog[]}>("/api/v1/admin/import-jobs",{token});
}
export async function prepareEditorialBacklog(token:string|null,id:string,creditCost:number){
  return request<{kind:"prepared";created:number;remaining:number}>(`/api/v1/admin/import-jobs/${encodeURIComponent(id)}/prepare-editorial`,{method:"POST",token,body:{authorizePublication:true,creditCost,limit:100}});
}
export async function revokeLaudoImportAuthorization(token: string | null) {
  return request<{revoked:boolean}>("/api/v1/admin/import-jobs/revoke",{method:"POST",token});
}

export async function revokeLaudoImportPublication(token: string | null) {
  return request<{revoked:boolean}>("/api/v1/admin/import-jobs/revoke-publication",{method:"POST",token});
}

export async function getIngestionStatus(token: string | null) {
  return request<IngestionStatusResponse>("/api/v1/admin/ingestion/status", { token });
}

export async function listRawReports(token: string | null, query = "", page = 1, pageSize = 20) {
  const parameters = new URLSearchParams({ query, page: String(page), pageSize: String(pageSize) });
  return request<{
    items: RawReportItem[];
    pagination: { page: number; pageSize: number; total: number };
  }>(`/api/v1/admin/raw-reports?${parameters.toString()}`, { token });
}

export async function enrichRawReportPreview(id: string, token: string | null) {
  return request<{ message: string; aiReviewed: boolean }>(`/api/v1/admin/raw-reports/${id}/enrich-preview`, {
    method: "POST", token
  });
}

export async function approveRawReport(id: string, token: string | null) {
  return request<{ id: string; approvalStatus: "approved"; approvedAt: string }>(`/api/v1/admin/raw-reports/${id}/approve`, {
    method: "POST",
    token
  });
}

export async function linkRawReportToCommercialReport(id: string, reportId: string, token: string | null) {
  return request<{ id: string; commercialReportId: string; approvalStatus: "approved"; message: string }>(`/api/v1/admin/raw-reports/${id}/link-commercial-report`, {
    method: "POST",
    token,
    body: { reportId }
  });
}

export async function downloadRawReportPdf(id: string, token: string | null) {
  const response = await fetch(`${API_BASE_URL}/api/v1/admin/raw-reports/${id}/file`, {
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("Não foi possível abrir o PDF bruto.");
  }

  return response.blob();
}
// CRM do escritorio

export const crmSections = [
  "leads",
  "clients",
  "processes",
  "documents",
  "message-templates",
  "social-posts",
  "prompts",
  "playbook"
] as const;
export type CrmSection = (typeof crmSections)[number];

export type CrmItem = Record<string, unknown> & {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export async function listCrmItems(section: CrmSection, token: string | null) {
  return request<{ items: CrmItem[] }>(`/api/v1/crm/${section}`, { token });
}

export async function getCrmClientOverview(id: string, token: string | null) {
  return request<{ client: CrmItem; processes: CrmItem[]; documents: CrmItem[] }>(`/api/v1/crm/clients/${encodeURIComponent(id)}/overview`, { token });
}

export async function createCrmItem(section: CrmSection, body: Record<string, unknown>, token: string | null) {
  return request<CrmItem>(`/api/v1/crm/${section}`, { method: "POST", body, token });
}

export async function updateCrmItem(section: CrmSection, id: string, body: Record<string, unknown>, token: string | null) {
  return request<CrmItem>(`/api/v1/crm/${section}/${id}`, { method: "PATCH", body, token });
}

export const CRM_DOCUMENT_ACCEPT = Object.keys(CRM_DOCUMENT_MIME_BY_EXTENSION).map((extension) => `.${extension}`).join(",");

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function uploadCrmDocumentFile(id: string, file: File, token: string | null) {
  const mimeType = crmDocumentMimeForFilename(file.name);
  if (!mimeType) throw new Error("Tipo de arquivo não suportado. Use PDF, PNG, JPG ou DOCX.");
  if (file.type && file.type !== "application/octet-stream" && file.type !== mimeType) {
    throw new Error("A extensão do arquivo não corresponde ao formato. Confira o original e tente novamente.");
  }
  if (file.size === 0) throw new Error("O arquivo está vazio.");
  if (file.size > CRM_DOCUMENT_MAX_BYTES) throw new Error("Arquivo maior que 15 MB.");

  if (mimeType === "application/pdf" && await file.slice(0, 5).text() !== "%PDF-") {
    throw new Error("O arquivo não começa com um cabeçalho PDF válido. Confira o original.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  return request<CrmItem>(`/api/v1/crm/documents/${id}/file`, {
    method: "POST",
    body: {
      filename: file.name,
      mimeType,
      sizeBytes: file.size,
      contentBase64: bytesToBase64(bytes)
    },
    token
  });
}

export async function downloadCrmDocumentFile(id: string, token: string | null) {
  const response = await fetch(`${API_BASE_URL}/api/v1/crm/documents/${id}/file`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    cache: "no-store"
  });

  if (!response.ok) {
    let message = "Não foi possível baixar o arquivo.";
    try {
      const payload = (await response.json()) as ApiErrorPayload;
      if (payload.message) {
        message = payload.message;
      }
    } catch {
      // mantem a mensagem padrao
    }
    throw new Error(message);
  }

  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/u.exec(disposition);
  const filename = match?.[1] ?? "documento";
  return { blob: await response.blob(), filename };
}


export type ReelGoal = "educate" | "clarify" | "practical" | "myths";
export type ReelBrief = { niche: string; topic: string; audience?: string; context?: string; goal?: ReelGoal; language: "pt-BR" | "en" | "es"; format: "hook_caption" | "list" };

export function generateReelHooks(brief: ReelBrief, token: string | null) {
  return request<{ hooks: string[] }>("/api/v1/crm/reels/hooks", { method: "POST", body: brief, token });
}
export function generateReelCaption(brief: ReelBrief & { hook: string }, token: string | null) {
  return request<{ caption: string; items: string[] }>("/api/v1/crm/reels/caption", { method: "POST", body: brief, token });
}

export type CreditTransaction = {
  id: string; kind: string; amount: number; balanceBefore: number; balanceAfter: number;
  description: string | null; grantedBy: string | null; createdAt: string;
};
export type CreditAccount = {
  id: string; name: string; email: string; status: "active" | "suspended";
  emailVerified: boolean; emailVerifiedAt: string | null; balance: number; history: CreditTransaction[];
};
export type AdminCreditGrant = {
  accountId: string; email: string; amount: number; expectedBalance: number;
  operationId: string; reason: string;
};
export function lookupAdminCreditAccount(token: string, email: string) {
  return request<{ account: CreditAccount; verificationRequired: boolean }>("/api/v1/admin/credits/lookup", { method: "POST", token, body: { email } });
}
export function grantAdminCredits(token: string, input: AdminCreditGrant) {
  return request<{ balance: number; transaction: CreditTransaction; replayed: boolean }>("/api/v1/admin/credits/grant", { method: "POST", token, body: input });
}
