import type { ReactNode } from "react";

/** One phone column on the teal ground. */
export function Shell({ children }: { children: ReactNode }) {
  return <main className="app">{children}</main>;
}
