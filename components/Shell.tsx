import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

/** One phone column, themed by the topic's colour pair. */
export function Shell({ colour, dark, children, footer = true }: { colour?: string | null; dark?: string | null; children: ReactNode; footer?: boolean }) {
  const style = { "--tc": colour || "#FFC233", "--td": dark || "#B07F00" } as CSSProperties;
  return (
    <main className="app" style={style}>
      {children}
      {footer && (
        <nav className="foot" aria-label="Site">
          <Link href="/">Play</Link>
          <Link href="/leaderboard/gcc">Leaderboards</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
      )}
    </main>
  );
}

export function Brand() {
  return <Link href="/" className="brand">DATA <b>BITES</b></Link>;
}

export function TopicIcon({ svg }: { svg: string | null }) {
  if (!svg) return null;
  // Icons come from our own topics table (trusted, admin-written content).
  return <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}
