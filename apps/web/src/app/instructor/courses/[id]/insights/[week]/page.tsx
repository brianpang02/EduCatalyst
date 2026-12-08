import { redirect } from "next/navigation";

// Old route, kept so existing links keep working.
export default async function OldInsightsPage({ params }: { params: Promise<{ id: string; week: string }> }) {
  const { id, week } = await params;
  redirect(`/instructor/courses/${id}/weeks/${week}/insights`);
}
