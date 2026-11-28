import type { ReactNode } from "react";

/** One phone column on the teal ground. On desktop, "wide" pages use the full poster width and "focus" pages sit in a centred column. */
export function Shell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <main className={`app ${wide ? "wide" : "focus"}`}>{children}</main>;
}
