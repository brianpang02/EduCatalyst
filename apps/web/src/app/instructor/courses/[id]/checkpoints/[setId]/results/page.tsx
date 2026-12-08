import type { Metadata } from "next";
import { CheckpointResults } from "@/components/instructor/checkpoint-results";

export const metadata: Metadata = { title: "Results" };

export default async function CheckpointResultsPage({ params }: { params: Promise<{ id: string; setId: string }> }) {
  const { id, setId } = await params;
  return <CheckpointResults courseId={id} setId={setId} />;
}
