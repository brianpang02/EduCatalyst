import { RegisterForm } from "@/components/auth/register-form";
import { Suspense } from "react";
export const metadata = { title: "Instructor registration" };
export default function InstructorRegisterPage() { return <Suspense><RegisterForm role="instructor" /></Suspense>; }
