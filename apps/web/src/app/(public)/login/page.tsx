import { LoginForm } from "@/components/auth/login-form";
import { Suspense } from "react";
export const metadata = { title: "Student login" };
export default function StudentLoginPage() { return <Suspense><LoginForm /></Suspense>; }
