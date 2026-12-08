"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Old links from the insights page named a question with #question-N. The server can't see
// that part of the address, so the browser carries it over to the new page.
export function KeepHashRedirect({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(href + window.location.hash);
  }, [router, href]);
  return null;
}
