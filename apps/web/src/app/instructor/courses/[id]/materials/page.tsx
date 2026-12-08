import { Suspense } from "react";
import type { Metadata } from "next";
import { MaterialsPage } from "@/components/instructor/materials-page";

export const metadata: Metadata = { title: "Materials" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The page reads ?week=N, which needs a Suspense boundary.
  return (
    <Suspense>
      <MaterialsPage courseId={id} />
    </Suspense>
  );
}
