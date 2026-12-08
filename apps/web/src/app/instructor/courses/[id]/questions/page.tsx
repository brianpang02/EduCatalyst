import { redirect } from "next/navigation";

// Old route. A link to one set (?set=…) opens that checkpoint, anything else the course home.
export default async function QuestionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ set?: string | string[] }>;
}) {
  const { id } = await params;
  const { set } = await searchParams;
  redirect(typeof set === "string" && set ? `/instructor/courses/${id}/checkpoints/${set}` : `/instructor/courses/${id}`);
}
