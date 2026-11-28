import Link from "next/link";
import type { ReactNode } from "react";

/** Back and forward links under the header, so no screen is a dead end. */
export function Crumbs({ back = { href: "/", label: "All topics" }, next, className = "" }: { back?: { href: string; label: string }; next?: { href: string; label: ReactNode }; className?: string }) {
  return (
    <nav className={`crumbs ${className}`} aria-label="Navigation">
      <Link href={back.href}>← {back.label}</Link>
      {next && <Link href={next.href}>{next.label} →</Link>}
    </nav>
  );
}
