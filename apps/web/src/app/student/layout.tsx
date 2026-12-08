import type { Metadata } from "next";
import { PlainShell } from "@/components/ui";
import { StudentLayoutHeader } from "@/components/ui/student-header";

export const metadata: Metadata = { description: "EduCatalyst student portal" };

export default function StudentLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <PlainShell header={<StudentLayoutHeader />}>{children}</PlainShell>;
}
