import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

/** Ink or cream, whichever reads better on a topic colour. */
export function textOn(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  const vsInk = (L + 0.05) / (0.0105 + 0.05), vsCream = (0.79 + 0.05) / (L + 0.05);
  return vsInk >= vsCream ? "#1B1A17" : "#F3E6C8";
}

/** One phone column, themed by the topic's colour pair. */
export function Shell({ colour, dark, children, footer = true }: { colour?: string | null; dark?: string | null; children: ReactNode; footer?: boolean }) {
  const tc = colour || "#E8673A";
  const style = { "--tc": tc, "--td": dark || "#A8401C", "--ton": textOn(tc) } as CSSProperties;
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

export function TopicIcon({ svg, className }: { svg: string | null; className?: string }) {
  if (!svg) return null;
  // Flat retro illustrations drawn on a 64x64 grid. They come from our own topics table (trusted, admin-written content).
  return <svg className={className} viewBox="0 0 64 64" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}
