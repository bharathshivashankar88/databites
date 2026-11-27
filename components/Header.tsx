import Link from "next/link";
import type { ReactNode } from "react";
import { Comet, MenuIcon } from "./art";
import s from "./header.module.css";

/** Shared top bar: menu, Data Bites wordmark, Leaderboard pill, and a cream strip below it. */
export function Header({ sub, board = "/leaderboard/gcc" }: { sub?: ReactNode; board?: string }) {
  return (
    <>
      <header className={s.head}>
        <details className={s.menu}>
          <summary aria-label="Menu"><MenuIcon /></summary>
          <nav aria-label="Site">
            <Link href="/">Play</Link>
            <Link href={board}>Leaderboards</Link>
            <Link href="/privacy">Privacy &amp; data</Link>
          </nav>
        </details>
        <Link href="/" className={s.brand} aria-label="Data Bites home">
          <span>Data<br />Bites</span>
          <Comet />
        </Link>
        <Link href={board} className={s.lb}>Leaderboard</Link>
      </header>
      {sub === undefined ? <div className={s.sub}>Daily trivia · 5 questions · Real data</div> : sub}
    </>
  );
}

export const subStyle = s.sub;
