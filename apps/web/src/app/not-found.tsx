import Link from "next/link";
import { StatusScreen } from "@/components/auth/status-screen";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main id="main" className="status-page">
      <StatusScreen title="We couldn't find that page" body="The link may be out of date, or the page may have moved.">
        <Link className="button primary large" href="/">Go to the home page</Link>
      </StatusScreen>
    </main>
  );
}
