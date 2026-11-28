import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

const atom = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${[0, 60, 120]
  .map((r) => `<ellipse cx="60" cy="60" rx="52" ry="18" fill="none" stroke="#F3E6C8" stroke-width="3" transform="rotate(${r} 60 60)"/>`)
  .join("")}<circle cx="60" cy="60" r="10" fill="#E8673A" stroke="#12302F" stroke-width="2"/><circle cx="112" cy="60" r="4.5" fill="#F3E6C8"/><circle cx="34" cy="15" r="4.5" fill="#F3E6C8"/><circle cx="34" cy="105" r="4.5" fill="#F3E6C8"/></svg>`;

/** Link-preview card in the Future Past style (what WhatsApp shows under a shared link). */
export function ogCard({ kicker, title, pill }: { kicker: string; title: string; pill: string }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#1D4A4C", padding: 28 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", border: "6px solid #F3E6C8", borderRadius: 36, padding: "44px 56px", position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ fontSize: 64, fontWeight: 900, fontStyle: "italic", color: "#F3E6C8", letterSpacing: -2 }}>DATA BITES</div>
            <div style={{ width: 160, height: 14, background: "#E8673A", borderRadius: 8, transform: "rotate(-12deg)" }} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 760 }}>
            <div style={{ fontSize: 34, fontWeight: 700, color: "#9FD8B2" }}>{kicker}</div>
            <div style={{ fontSize: 76, fontWeight: 900, fontStyle: "italic", color: "#F3E6C8", lineHeight: 1, letterSpacing: -2 }}>{title}</div>
            <div style={{ width: 520, height: 16, background: "#E8673A", marginTop: 8 }} />
          </div>
          <div style={{ display: "flex" }}>
            <div style={{ background: "#9FD8B2", color: "#12302F", fontSize: 34, fontWeight: 800, padding: "12px 30px", borderRadius: 999, border: "4px solid #12302F" }}>{pill}</div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="" width={300} height={300} src={`data:image/svg+xml;utf8,${encodeURIComponent(atom)}`} style={{ position: "absolute", right: 50, top: 150 }} />
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
