import { StudentInsightDetail } from "@/components/student/insight-detail";

export const metadata = { title: "Your review" };

export default async function StudentInsightPage({ params }: { params: Promise<{ id: string; week: string }> }) {
  const { id, week } = await params;
  return <StudentInsightDetail courseId={id} week={Number(week)} />;
}
