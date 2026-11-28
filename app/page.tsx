import Link from "next/link";
import { getDailyBite, getTopics } from "@/lib/data";
import { Shell } from "@/components/Shell";
import { Header } from "@/components/Header";
import { Ticker } from "@/components/Ticker";
import { TopicArt } from "@/components/art";
import { DailyHero, PackMark } from "@/components/DailyHero";
import s from "./home.module.css";

export const revalidate = 60;

/** Short names that fit a small card. */
const SHORT: Record<string, string> = {
  world: "India vs the world", money: "Money & prices", cricket: "Cricket", movies: "Bollywood", food: "Food", tech: "Tech & AI",
};

export default async function Home() {
  const [topics, bite] = await Promise.all([getTopics(), getDailyBite()]);
  const cats = topics.filter((t) => t.is_live && t.kind === "category");
  const extras = topics.filter((t) => t.is_live && t.kind === "extra");
  return (
    <Shell wide fit>
      <Header board="/leaderboard" sub={<Ticker topics={topics.map((t) => ({ id: t.id, name: t.id === "daily" ? "Daily bite" : t.name }))} />} />

      <DailyHero number={bite?.bite_number ?? null} />

      <section className={s.board} id="packs" aria-labelledby="pick">
        <div className={s.pickRow}>
          <h2 id="pick" className={s.pick}>Category packs</h2>
          <span className={s.pickNote}>Extra play</span>
        </div>
        <div className={s.grid}>
          {cats.map((t, k) => (
            <Link key={t.id} href={`/play/${t.id}`} className={`${s.card} ${(k % 3 + Math.floor(k / 3)) % 2 ? s.orange : s.teal}`}>
              <span className={s.title}>{SHORT[t.id] ?? t.name}</span>
              <PackMark topicId={t.id} />
              <TopicArt id={t.id} className={s.art} />
            </Link>
          ))}
        </div>
        {extras.length > 0 && (
          <div className={s.extras}>
            <span>Bonus:</span>
            {extras.map((t) => <Link key={t.id} href={`/play/${t.id}`}>{t.name}</Link>)}
          </div>
        )}
      </section>

      <nav className={s.foot} aria-label="More">
        <Link href="/leaderboard">Leaderboards</Link>
        <Link href="/privacy">Privacy &amp; data</Link>
      </nav>
    </Shell>
  );
}
