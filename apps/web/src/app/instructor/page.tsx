import type { Metadata } from "next";
import { CourseList } from "@/components/instructor/course-list";

export const metadata: Metadata = { title: "Your courses" };

export default function CoursesPage() {
  return <CourseList />;
}
