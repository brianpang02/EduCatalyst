"use client";

import { ErrorScreen } from "@/components/auth/status-screen";

export default function InstructorError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorScreen error={error} retry={retry} home="/instructor" homeLabel="Back to your courses" />;
}
