import { RegisterForm } from "@/components/auth/register-form";
import { Suspense } from "react";
export const metadata = { title: "Student registration" };
export default function StudentRegisterPage() { return <Suspense><RegisterForm /></Suspense>; }
