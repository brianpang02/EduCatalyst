import type { Metadata } from "next";
import { WeekPage } from "@/components/instructor/week-page";

type Props = { params: Promise<{ id: string; week: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Week ${(await params).week}` };
}

export default async function WeekRoute({ params }: Props) {
  const { id, week } = await params;
  return <WeekPage courseId={id} week={Number(week)} />;
}
