import type { Metadata } from "next";
import { StudentsPage } from "@/components/instructor/students-page";

export const metadata: Metadata = { title: "Students" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StudentsPage courseId={(await params).id} />;
}
