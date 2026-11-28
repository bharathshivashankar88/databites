import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Shell } from "@/components/Shell";
import { DeleteData } from "@/components/DeleteData";
import { Atom, Swoosh } from "@/components/art";
import { Crumbs } from "@/components/Crumbs";
import s from "./privacy.module.css";

export const metadata: Metadata = { title: "Privacy", description: "What Data Bites stores, and how to delete it." };

export default function Privacy() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <Shell>
      <Header />
      <Crumbs />
      <div className="titleBlock">
        <div style={{ flex: 1 }}><h1>Privacy &amp; data</h1><Swoosh /></div>
        <Atom className="atom" />
      </div>
      <div className={`paper ${s.sheet}`}>
        <section>
          <h2 className={s.h}>What we store</h2>
          <p>No sign-up, and we never ask for your email, phone number or location. We store:</p>
          <ul>
            <li>A random player id, created when you finish your first round and kept in this browser.</li>
            <li>Your answers and scores (like 84/100), to rank you and run the live leaderboard.</li>
            <li>A nickname and city (like Bengaluru), only if you add them.</li>
            <li>Challenges you send: the name on the card and your score.</li>
          </ul>
        </section>
        <section>
          <h2 className={s.h}>Who sees what</h2>
          <p>Leaderboards and the “just played” strip show your nickname (or “Anonymous”), your city if you picked one, your score and your streak. If you join a squad, its members see your nickname and today’s score. Nothing else.</p>
        </section>
        <section>
          <h2 className={s.h}>Where it lives</h2>
          <p>Scores are stored in our Supabase database, hosted in Asia, and the site runs on Vercel. No ad trackers, and we don’t sell data.</p>
        </section>
        <section>
          <h2 className={s.h}>Delete your data</h2>
          <p>You can delete your nickname, city and all your saved scores and challenges from our servers at any time. It can’t be undone.</p>
        </section>
        <DeleteData />
        <Link className="btn outline" href="/">← Back to Data Bites</Link>
        <p className={s.small}>{contact ? <>Questions? Write to <a href={`mailto:${contact}`}>{contact}</a>. </> : null}Last updated 27 November 2026.</p>
      </div>
    </Shell>
  );
}
