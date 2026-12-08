import type { Metadata } from "next";
import { InstructorShell } from "@/components/instructor/shell";
import { UploadQueueProvider } from "@/components/instructor/upload-queue";

export const metadata: Metadata = {
  title: "Instructor",
  description: "EduCatalyst instructor workspace",
};

export default function InstructorLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <UploadQueueProvider>
      <InstructorShell>{children}</InstructorShell>
    </UploadQueueProvider>
  );
}
