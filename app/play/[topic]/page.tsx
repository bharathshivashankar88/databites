import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPackForTopic, getTopic, getTopics } from "@/lib/data";
import { Play } from "@/components/Play";
import { Shell } from "@/components/Shell";
import { Header } from "@/components/Header";

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const t = await getTopic((await params).topic);
  return t ? { title: t.name, description: `${t.hook}. Five quick questions on real data. How do you rank?` } : {};
}

export default async function PlayPage({ params }: { params: Promise<{ topic: string }> }) {
  const { topic: id } = await params;
  const topic = await getTopic(id);
  if (!topic || !topic.is_live) notFound();
  const pack = await getPackForTopic(id);
  if (!pack || pack.questions.length === 0) notFound();
  return (
    <Shell wide fit>
      <Header board={`/leaderboard/${topic.id}`} />
      <Play topic={topic} pack={pack} nextTopics={(await getTopics()).filter((t) => t.is_live).map((t) => ({ id: t.id, name: t.name }))} />
    </Shell>
  );
}
