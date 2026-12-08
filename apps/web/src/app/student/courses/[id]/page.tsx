import { StudentCourseDetail } from "@/components/student/course-detail";

export const metadata = { title: "Course" };

export default async function StudentCourse({ params }: { params: Promise<{ id: string }> }) {
  return <StudentCourseDetail courseId={(await params).id} />;
}
