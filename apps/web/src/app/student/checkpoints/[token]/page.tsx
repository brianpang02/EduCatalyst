import { StudentCheckpoint } from "@/components/student/checkpoint";

export const metadata = {
  title: "Checkpoint",
  robots: { index: false, follow: false },
};

export default async function StudentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <StudentCheckpoint token={(await params).token} />;
}
