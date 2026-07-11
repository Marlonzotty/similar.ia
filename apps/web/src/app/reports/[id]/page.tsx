import { ReportViewScreen } from "../../../features/reports/report-view-screen";

type ReportDetailPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function ReportDetailPage({ params }: ReportDetailPageProps) {
  const { id } = await params;

  return <ReportViewScreen reportId={id} />;
}
