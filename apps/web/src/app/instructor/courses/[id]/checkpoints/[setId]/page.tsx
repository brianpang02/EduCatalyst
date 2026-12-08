import type { Metadata } from "next";
import { CheckpointPage } from "@/components/instructor/questions/checkpoint-page";

export const metadata: Metadata = { title: "Checkpoint" };

// Draft review, live share or closed summary, by the checkpoint's status.
export default async function Page({ params }: { params: Promise<{ id: string; setId: string }> }) {
  const { id, setId } = await params;
  return <CheckpointPage courseId={id} setId={setId} />;
}
