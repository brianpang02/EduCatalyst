import { LoginForm } from "@/components/auth/login-form";
import { Suspense } from "react";
export const metadata = { title: "Instructor login" };
export default function InstructorLoginPage() { return <Suspense><LoginForm role="instructor" /></Suspense>; }
