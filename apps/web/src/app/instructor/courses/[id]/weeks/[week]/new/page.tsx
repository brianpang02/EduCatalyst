import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DraftForm } from "@/components/instructor/questions/draft-form";

type Props = { params: Promise<{ id: string; week: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Draft questions · Week ${(await params).week}` };
}

export default async function DraftQuestionsPage({ params }: Props) {
  const { id, week } = await params;
  const number = Number(week);
  if (!Number.isInteger(number) || number < 1 || number > 52) notFound();
  return <DraftForm courseId={id} week={number} />;
}
