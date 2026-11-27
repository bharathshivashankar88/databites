import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTopics } from "@/lib/data";
import { Leaderboard } from "@/components/Leaderboard";
import { Brand, Shell } from "@/components/Shell";

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const { topic } = await params;
  const t = (await getTopics()).find((x) => x.id === topic);
  return { title: t ? `${t.name} leaderboard` : "Leaderboard" };
}

export default async function BoardPage({ params }: { params: Promise<{ topic: string }> }) {
  const { topic: id } = await params;
  const topics = (await getTopics()).filter((t) => t.is_live);
  const topic = topics.find((t) => t.id === id);
  if (!topic) notFound();
  return (
    <Shell colour={topic.colour} dark={topic.dark_colour}>
      <div className="top"><Brand /><span className="small">Live leaderboard</span></div>
      <h2>{topic.name}</h2>
      <nav className="chips" aria-label="Topics">
        {topics.map((t) => <Link key={t.id} href={`/leaderboard/${t.id}`} className="chip" aria-current={t.id === id}>{t.name}</Link>)}
      </nav>
      <Leaderboard topicId={topic.id} topicName={topic.name} />
    </Shell>
  );
}
