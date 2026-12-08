import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WeekInsights } from "@/components/instructor/week-insights";

type Props = {
  params: Promise<{ id: string; week: string }>;
  searchParams: Promise<{ create?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Insights · Week ${(await params).week}` };
}

// ?create=1 opens the create dialog straight away (from "Close week and create insights").
export default async function WeekInsightsPage({ params, searchParams }: Props) {
  const { id, week } = await params;
  const { create } = await searchParams;
  const number = Number(week);
  if (!Number.isInteger(number) || number < 1 || number > 52) notFound();
  return <WeekInsights courseId={id} week={number} create={create === "1"} />;
}
