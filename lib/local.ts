// Small per-browser conveniences. Every access is guarded: storage can be blocked.
export const store = {
  get(k: string): string | null {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set(k: string, v: string | null) {
    try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* ignore */ }
  },
  clearAll() {
    try { Object.keys(localStorage).filter((k) => k.startsWith("db_") || k.startsWith("databites")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  },
};

/** Public site address: the env setting, else the Vercel production address, else databites.live. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
  "https://databites.live"
).replace(/\/$/, "");

/** In the browser, share links use whatever address the player is on. */
export const siteOrigin = () => (typeof window !== "undefined" ? window.location.origin : SITE_URL);
