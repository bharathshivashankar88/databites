import Link from "next/link";
import { getTopics } from "@/lib/data";
import { Brand, Shell, TopicIcon, textOn } from "@/components/Shell";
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
      <p className={s.lead}>Pick a bite. Five questions on real data. Win a medal, then dare a friend to beat it.</p>
      <div className={s.bento}>
        {live.map((t, k) => {
          // First tile is the wide hero. If the tiles after it don't pair up, the last one goes full width too.
          const wide = k === 0 || ((live.length - 1) % 2 === 1 && k === live.length - 1);
          const c = t.colour ?? "#E8673A";
          return (
            <Link key={t.id} href={`/play/${t.id}`} className={`${s.tile} ${wide ? s.wide : ""}`}
              style={{ ["--tc" as string]: c, ["--ton" as string]: textOn(c) }}>
              <TopicIcon svg={t.icon} className={s.icon} />
              <span>
                <span className={s.t}>{t.name}</span>
                <span className={s.s}>{t.hook}</span>
                <span className={s.n}>5 questions</span>
              </span>
            </Link>
          );
        })}
      </div>
      <div className="small">Coming soon</div>
      <div className={`chips ${s.soon}`}>{soon.map((t) => <span key={t.id}>{t.name}</span>)}</div>
    </Shell>
  );
}
