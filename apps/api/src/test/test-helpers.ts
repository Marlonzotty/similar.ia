import { resetLegalTopicsRateLimitStore } from "../modules/agent/service";
import { resetAuditLogStore } from "../modules/audit/store";
import { resetCrmStore } from "../modules/crm/store";
import { resetAuthStore } from "../modules/auth/store";
import { resetReportFileStore } from "../modules/files/store";
import { resetReportsStore } from "../modules/reports/store";
import { resetSearchEmbeddingCache } from "../modules/search/service";
import { resetMetrics } from "../observability/metrics";

export function resetTestState() {
  resetAuthStore();
  resetReportsStore();
  resetReportFileStore();
  resetSearchEmbeddingCache();
  resetAuditLogStore();
  resetLegalTopicsRateLimitStore();
  resetCrmStore();
  resetMetrics();
}
