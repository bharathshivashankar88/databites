import type { Metadata } from "next";
import { getDailyBite, getTopics } from "@/lib/data";
import { Play } from "@/components/Play";
import { Shell } from "@/components/Shell";
import { Header } from "@/components/Header";
import Link from "next/link";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const pack = await getDailyBite();
  const n = pack?.bite_number;
  return {
    title: n ? `Data Bites #${n}` : "Today’s bite",
    description: "Five questions on real data, the same for everyone today. Play once, share your grid.",
  };
}

export default async function DailyPage() {
  const [pack, topics] = await Promise.all([getDailyBite(), getTopics()]);
  const daily = topics.find((t) => t.id === "daily") ?? { id: "daily", name: "Daily bite", kind: "daily" as const, colour: null, dark_colour: null, icon: null, hook: null, is_live: true, sort_order: 0 };
  const cats = Object.fromEntries(topics.map((t) => [t.id, t.name]));
  return (
    <Shell wide fit>
      <Header board="/leaderboard" />
      {pack && pack.questions.length === 5 ? (
        <Play topic={daily} pack={pack} cats={cats} />
      ) : (
        <div className="paper fill" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <h2>Today’s bite is on its way</h2>
          <p>A new bite drops every day at 7 AM India time. Try a category pack meanwhile.</p>
          <Link className="btn" href="/#packs">Category packs</Link>
        </div>
      )}
    </Shell>
  );
}
