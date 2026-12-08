import { StudentEnrolment } from "@/components/student/enrolment";

export const metadata = { title: "Join a course" };

export default async function StudentEnrolmentPage({ params }: { params: Promise<{ token: string }> }) {
  return <StudentEnrolment token={(await params).token} />;
}
