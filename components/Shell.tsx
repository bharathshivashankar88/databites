import type { ReactNode } from "react";

/** On phones, "fit" pages are sized to exactly one screen so they never scroll.
 *  One phone column on the teal ground. On desktop, "wide" pages use the full poster width and "focus" pages sit in a centred column. */
export function Shell({ children, wide = false, fit = false }: { children: ReactNode; wide?: boolean; fit?: boolean }) {
  return <main className={`app ${wide ? "wide" : "focus"}${fit ? " fit" : ""}`}>{children}</main>;
}
