"use client";

import { ErrorScreen } from "@/components/auth/status-screen";

export default function StudentError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorScreen error={error} retry={retry} home="/student" homeLabel="Back to my courses" />;
}
