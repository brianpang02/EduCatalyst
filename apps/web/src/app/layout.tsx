import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import "katex/dist/katex.min.css";
import "./globals.css";
// One stylesheet per area, each filled by the screens it belongs to.
import "../styles/instructor-course.css";
import "../styles/instructor-materials.css";
import "../styles/instructor-questions.css";
import "../styles/instructor-results.css";
import "../styles/instructor-insights.css";
import "../styles/student.css";
import "../styles/public.css";
import { ToastProvider } from "@/components/ui/toast";

export const metadata: Metadata = {
  title: { default: "EduCatalyst", template: "%s | EduCatalyst" },
  description: "EduCatalyst course checkpoints",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#28745e",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
