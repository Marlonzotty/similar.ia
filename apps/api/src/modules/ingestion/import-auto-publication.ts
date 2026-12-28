import { env } from "../../config/env";
import { queryDatabase } from "../../db/client";
import { transitionReportService } from "../reports/service";
import type { Report } from "@similiaria/domain";

// This is an admin-approved policy, never a permission carried by the worker token.
// It runs only after the regular editorial approval and uses the same publication checks.
export async function publishEligibleImportedReport(report:Report,publish:typeof transitionReportService=transitionReportService) {
  if(env.EDITORIAL_STORE!=="database" || report.status!=="approved" || report.hasPersonalData || report.isSensitive ||
     report.anonymizationStatus!=="sanitized" || !report.file.uploaded || report.file.malwareScanStatus!=="clean")return null;
  try{
    const eligible=await queryDatabase<{admin_id:string;name:string;auto_publish_credit_cost:number}>(`SELECT j.admin_id,u.name,j.auto_publish_credit_cost
      FROM raw_laud_documents r JOIN raw_laud_import_jobs j ON r.metadata_json->>'importJobId'=j.id::text
      JOIN app_users u ON u.id=j.admin_id JOIN app_user_staff s ON s.user_id=u.id
      WHERE r.commercial_report_id=$1 AND r.approval_status='approved' AND r.extraction_status='done'
        AND r.quality_status='passed' AND j.revoked_at IS NULL AND j.expires_at>NOW()
        AND j.auto_publish_credit_cost IS NOT NULL AND u.status='active' AND u.email_verified AND s.role='admin'`,[report.id]);
    const policy=eligible.rows[0];if(!policy||report.creditCost!==policy.auto_publish_credit_cost)return null;
    // Re-enter the ordinary service (storage HEAD, workflow, scan, privacy and cost constraints).
    const result=await publish(report.id,"publish",{id:policy.admin_id,name:policy.name,role:"admin"},"Publicação automática autorizada no lote, após revisão editorial.",{updatedAt:report.updatedAt,creditCost:policy.auto_publish_credit_cost});
    return result.kind==="success"?result.report:null;
  }catch{return null;}
}
