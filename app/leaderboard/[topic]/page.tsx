import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTopics } from "@/lib/data";
import { Leaderboard } from "@/components/Leaderboard";
import { Header } from "@/components/Header";
import { Shell } from "@/components/Shell";
import { Atom, Swoosh } from "@/components/art";
import { Crumbs } from "@/components/Crumbs";

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const { topic } = await params;
  const t = (await getTopics()).find((x) => x.id === topic);
  return { title: t ? `${t.name} leaderboard` : "Leaderboard" };
}

export default async function BoardPage({ params }: { params: Promise<{ topic: string }> }) {
  const { topic: id } = await params;
  const topics = (await getTopics()).filter((t) => t.is_live && (t.kind === "category" || t.kind === "extra"));
  const topic = topics.find((t) => t.id === id);
  if (!topic) notFound();
  return (
    <Shell fit>
      <Header board="/leaderboard" />
      <Crumbs className="deskOnly" back={{ href: "/leaderboard", label: "All boards" }} next={{ href: `/play/${id}`, label: "Play this topic" }} />
      <div className="titleBlock">
        <div style={{ flex: 1 }}><h1>Leaderboard</h1><Swoosh /></div>
        <Atom className="atom" />
      </div>
      <Leaderboard topicId={topic.id} topicName={topic.name} topics={topics.map((t) => ({ id: t.id, name: t.name }))} />
    </Shell>
  );
}
