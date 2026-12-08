import { Suspense } from "react";
import type { Metadata } from "next";
import { SchedulePage } from "@/components/instructor/schedule-page";

export const metadata: Metadata = { title: "Scheduled drafts" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The page reads ?week=N, which needs a Suspense boundary.
  return (
    <Suspense>
      <SchedulePage courseId={id} />
    </Suspense>
  );
}
