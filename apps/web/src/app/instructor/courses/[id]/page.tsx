import type { Metadata } from "next";
import { CourseWeeks } from "@/components/instructor/course-weeks";

export const metadata: Metadata = { title: "Weeks" };

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  return <CourseWeeks id={(await params).id} />;
}
