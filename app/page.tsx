import Link from "next/link";
import { getTopics } from "@/lib/data";
import { Shell } from "@/components/Shell";
import { Header } from "@/components/Header";
import { Ticker } from "@/components/Ticker";
import { Atom, Swoosh, TopicArt } from "@/components/art";
import { BiteProgress } from "@/components/BiteProgress";
import s from "./home.module.css";

export const revalidate = 300;

export default async function Home() {
  const topics = await getTopics();
  const live = topics.filter((t) => t.is_live);
  const soon = topics.filter((t) => !t.is_live);
  const firstBoard = live[0] ? `/leaderboard/${live[0].id}` : "/leaderboard/gcc";
  return (
    <Shell wide fit>
      <Header board={firstBoard} sub={<Ticker topics={topics.map((t) => ({ id: t.id, name: t.name }))} />} />

      <section className={s.hero}>
        <h1>Small bites.<br />Big brain<br />energy.</h1>
        <Atom line="#12302F" className={s.atom} />
        <Swoosh className={s.heroSwoosh} />
      </section>

      <section className={s.board} aria-labelledby="pick">
        <h2 id="pick" className={s.pick}>Pick a topic</h2>
        <div className={s.grid}>
          {live.map((t, k) => {
            // Checkerboard: teal, orange / orange, teal. A lone last card spans the full row.
            const orange = k % 4 === 1 || k % 4 === 2;
            const full = live.length % 2 === 1 && k === live.length - 1;
            return (
              <Link key={t.id} href={`/play/${t.id}`} className={`${s.card} ${orange ? s.orange : s.teal} ${full ? s.full : ""}`}>
                <span className={s.title}>{t.name}</span>
                <BiteProgress topicId={t.id} />
                <TopicArt id={t.id} className={s.art} />
              </Link>
            );
          })}
        </div>
        <div className={s.soonGrid}>
          {soon.slice(0, 2).map((t) => (
            <div key={t.id} className={s.soon}><b>{t.name.replace(/:.*/, "")}</b><span>Coming soon</span></div>
          ))}
        </div>
        {soon.length > 2 && <p className={s.more}>Also on the way: {soon.slice(2).map((t) => t.name).join(", ")}.</p>}
      </section>

      <nav className={s.foot} aria-label="More">
        <Link href={firstBoard}>Leaderboards</Link>
        <Link href="/privacy">Privacy &amp; data</Link>
      </nav>
    </Shell>
  );
}
