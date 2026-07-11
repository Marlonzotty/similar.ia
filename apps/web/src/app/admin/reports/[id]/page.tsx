import { ReportDetailScreen } from "../../../../features/admin-review/report-detail-screen";

type ReportDetailPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function ReportDetailPage({ params }: ReportDetailPageProps) {
  const { id } = await params;
  return <ReportDetailScreen reportId={id} />;
}
