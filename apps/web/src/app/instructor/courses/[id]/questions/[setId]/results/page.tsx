import { KeepHashRedirect } from "./keep-hash";

// Old route, kept so existing links keep working, including a #question-N on the end.
export default async function OldResultsPage({ params }: { params: Promise<{ id: string; setId: string }> }) {
  const { id, setId } = await params;
  return <KeepHashRedirect href={`/instructor/courses/${id}/checkpoints/${setId}/results`} />;
}
