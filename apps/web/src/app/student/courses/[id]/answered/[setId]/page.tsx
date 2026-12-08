import { StudentAnsweredCheckpoint } from "@/components/student/answered-checkpoint";

export const metadata = { title: "Your answers" };

export default async function AnsweredCheckpoint({ params }: { params: Promise<{ id: string; setId: string }> }) {
  const { id, setId } = await params;
  return <StudentAnsweredCheckpoint courseId={id} setId={setId} />;
}
