import { notFound } from "next/navigation";
import { CrmScreen } from "../../features/crm/crm-screen";

export default function CrmPage() {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_CRM_ENABLED !== "true") notFound();
  return <CrmScreen />;
}
