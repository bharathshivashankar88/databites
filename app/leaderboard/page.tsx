import type { Metadata } from "next";
import { Suspense } from "react";
import { getTopics } from "@/lib/data";
import { GlobalBoard } from "@/components/GlobalBoard";
import { Header } from "@/components/Header";
import { Shell } from "@/components/Shell";
import { Atom, Swoosh } from "@/components/art";
import { Crumbs } from "@/components/Crumbs";

export const revalidate = 300;
export const metadata: Metadata = { title: "Leaderboards" };

export default async function BoardsPage() {
  const topics = (await getTopics()).filter((t) => t.is_live && (t.kind === "category" || t.kind === "extra"));
  return (
    <Shell fit>
      <Header board="/leaderboard" />
      <Crumbs className="deskOnly" back={{ href: "/", label: "Home" }} next={{ href: "/daily", label: "Today’s bite" }} />
      <div className="titleBlock">
        <div style={{ flex: 1 }}><h1>Leaderboards</h1><Swoosh /></div>
        <Atom className="atom" />
      </div>
      <Suspense>
        <GlobalBoard topics={topics.map((t) => ({ id: t.id, name: t.name }))} />
      </Suspense>
    </Shell>
  );
}
