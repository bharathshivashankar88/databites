import type { Metadata } from "next";
import { Brand, Shell } from "@/components/Shell";
import { DeleteData } from "@/components/DeleteData";

export const metadata: Metadata = { title: "Privacy", description: "What Data Bites stores, and how to delete it." };

export default function Privacy() {
  return (
    <Shell>
      <div className="top"><Brand /><span className="small">Privacy</span></div>
      <h1>Your data, <span>briefly</span>.</h1>
      <div className="prose">
        <p>Data Bites is a free trivia game. There is no sign-up and we never ask for your email, phone number or location.</p>
        <h2>What we store</h2>
        <ul>
          <li>A random player id, created the first time you finish a round and kept in this browser.</li>
          <li>Your answers and scores, so we can rank you and show the live leaderboard.</li>
          <li>A nickname and city, only if you choose to add them. City comes from a short list.</li>
          <li>Challenges you send: your name on the card and your score.</li>
        </ul>
        <h2>What others see</h2>
        <p>Leaderboards and the “just played” ticker show your nickname (or “Anonymous”), your city if you picked one, and your score. Nothing else.</p>
        <h2>Where it lives</h2>
        <p>Scores are stored in our database on Supabase, hosted in Asia. The site runs on Vercel. We don’t use ad trackers and we don’t sell data.</p>
        <h2>Delete it</h2>
        <p>This removes your player id, every score and challenge you made, and your entries in the ticker. It can’t be undone. If you play again you start fresh.</p>
        <DeleteData />
        <h2>Questions</h2>
        <p className="small">
          {process.env.NEXT_PUBLIC_CONTACT_EMAIL
            ? <>Write to <a href={`mailto:${process.env.NEXT_PUBLIC_CONTACT_EMAIL}`}>{process.env.NEXT_PUBLIC_CONTACT_EMAIL}</a>. </>
            : null}
          Last updated 27 November 2026.
        </p>
      </div>
    </Shell>
  );
}
