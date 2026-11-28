import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getChallenge, getPackById, getTopic, getTopics } from "@/lib/data";
import { Play } from "@/components/Play";
import { Shell } from "@/components/Shell";
import { Header } from "@/components/Header";

// Challenge links always open the exact pack the sender played.
export const dynamic = "force-dynamic";

async function load(id: string) {
  const ch = await getChallenge(id);
  if (!ch) return null;
  const [topic, pack] = await Promise.all([getTopic(ch.topic_id), getPackById(ch.pack_id)]);
  return topic && pack ? { ch, topic, pack } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const d = await load((await params).id);
  if (!d) return { title: "Challenge" };
  const title = `Can you beat ${d.ch.sender_name}? ${d.ch.sender_score}/100 on ${d.topic.name}`;
  return { title, description: "Same five questions. Real data. Your turn.", openGraph: { title, description: "Same five questions. Real data. Your turn." } };
}

export default async function ChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const d = await load((await params).id);
  if (!d) notFound();
  return (
    <Shell wide fit>
      <Header board={`/leaderboard/${d.topic.id}`} />
      <Play topic={d.topic} pack={d.pack} challenge={d.ch} nextTopics={(await getTopics()).filter((t) => t.is_live).map((t) => ({ id: t.id, name: t.name }))} />
    </Shell>
  );
}
