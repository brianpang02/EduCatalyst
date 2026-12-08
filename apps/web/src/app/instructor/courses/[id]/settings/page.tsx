import type { Metadata } from "next";
import { CourseSettings } from "@/components/instructor/course-settings";

export const metadata: Metadata = { title: "Course settings" };

export default async function SettingsPage({ params }: { params: Promise<{ id: string }> }) {
  return <CourseSettings id={(await params).id} />;
}
