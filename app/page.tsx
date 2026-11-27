import Link from "next/link";
import { getTopics } from "@/lib/data";
import { Brand, Shell, TopicIcon } from "@/components/Shell";
import { Ticker } from "@/components/Ticker";
import s from "./home.module.css";

export const revalidate = 300;

export default async function Home() {
  const topics = await getTopics();
  const live = topics.filter((t) => t.is_live);
  const soon = topics.filter((t) => !t.is_live);
  return (
    <Shell>
      <Ticker topics={topics.map((t) => ({ id: t.id, name: t.name, colour: t.colour }))} />
      <div className="top"><Brand /><span className="small">Bengaluru beta</span></div>
      <h1>How well do you <span>really</span> know tech Bengaluru?</h1>
      <p className="small">Pick a bite. Five questions on real data. Win a medal, then dare a friend to beat it.</p>
      <div className={s.bento}>
        {live.map((t, k) => (
          <Link key={t.id} href={`/play/${t.id}`} className={`${s.tile} ${k === 0 ? s.wide : ""}`} style={{ background: t.colour ?? undefined }}>
            <TopicIcon svg={t.icon} />
            <span><span className={s.t}>{t.name}</span><br /><span className={s.s}>{t.hook} · 5 questions</span></span>
          </Link>
        ))}
      </div>
      <div className="small">Coming soon</div>
      <div className={`chips ${s.soon}`}>{soon.map((t) => <span key={t.id}>{t.name}</span>)}</div>
    </Shell>
  );
}
