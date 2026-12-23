import { notFound } from "next/navigation";
import { ReelScreen } from "../../../features/reels/reel-screen";

export default function ReelsPage() {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_CRM_ENABLED !== "true") notFound();
  return <ReelScreen />;
}
