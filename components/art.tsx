/* Flat 1960s space-age artwork for Data Bites. Each piece is its own SVG.
   Palette: teal #1D4A4C / #2C6463, cream #F3E6C8, mint #9FD8B2, orange #E8673A, mustard #E9B44C, ink #12302F. */
import type { SVGProps } from "react";

const T = "#1D4A4C", T2 = "#2C6463", C = "#F3E6C8", C2 = "#E2D2AC", M = "#9FD8B2", O = "#E8673A", O2 = "#C9502A", Y = "#E9B44C", K = "#12302F";
type P = SVGProps<SVGSVGElement>;

export function Atom({ line = C, ...p }: P & { line?: string }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" {...p}>
      {[0, 60, 120].map((r) => (
        <ellipse key={r} cx="60" cy="60" rx="52" ry="18" fill="none" stroke={line} strokeWidth="3" transform={`rotate(${r} 60 60)`} />
      ))}
      <circle cx="60" cy="60" r="10" fill={O} stroke={K} strokeWidth="2" />
      <circle cx="56.5" cy="56.5" r="3" fill="#F7A07E" />
      <circle cx="112" cy="60" r="4.5" fill={C} stroke={line} strokeWidth="1.5" />
      <circle cx="34" cy="15" r="4.5" fill={C} stroke={line} strokeWidth="1.5" />
      <circle cx="34" cy="105" r="4.5" fill={C} stroke={line} strokeWidth="1.5" />
    </svg>
  );
}

export function Swoosh(p: P) {
  return (
    <svg viewBox="0 0 300 18" preserveAspectRatio="none" aria-hidden="true" className="swoosh" {...p}>
      <path d="M2 16 L298 2 L296 7 L8 18 Z" fill={O} />
    </svg>
  );
}

/** Brand star with a comet trail. */
export function Comet(p: P) {
  return (
    <svg viewBox="0 0 120 70" aria-hidden="true" {...p}>
      <path d="M4 64 C40 50 70 36 92 22 L96 28 C70 42 42 56 8 68 Z" fill={O} />
      <path d="M14 54 C40 44 60 34 80 24 L82 27 C62 37 42 47 16 57 Z" fill={C} opacity=".9" />
      <path d="M100 4 L105 18 L119 19 L108 28 L112 42 L100 34 L88 42 L92 28 L81 19 L95 18 Z" fill={O} stroke={K} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function Globe(p: P) {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true" {...p}>
      <circle cx="92" cy="82" r="56" fill={C} stroke={K} strokeWidth="3" />
      <clipPath id="globeClip"><circle cx="92" cy="82" r="55" /></clipPath>
      <g clipPath="url(#globeClip)">
        <path d="M58 40 c10-8 26-8 32 0 s-6 14 0 20 14 6 10 16 -16 6 -18 16 8 18 2 28 -16 6 -18-6 -2-20 -12-26 -16-10 -12-22 6-18 -4-26z" fill={T2} stroke={K} strokeWidth="1.5" />
        <path d="M104 34 c10 0 22 6 26 14 s-6 6 -12 6 -8 8 -16 6 -6-10 -4-16 -2-10 6-10z" fill={T2} stroke={K} strokeWidth="1.5" />
        <path d="M112 76 c8-4 22 0 26 10 s0 22 -10 26 -12 -4 -14 -12 -10-20 -2-24z" fill={T2} stroke={K} strokeWidth="1.5" />
        <g fill="none" stroke={K} strokeWidth="1" opacity=".35">
          <ellipse cx="92" cy="82" rx="22" ry="56" /><ellipse cx="92" cy="82" rx="44" ry="56" />
          <path d="M36 82h112M42 56h100M42 108h100" />
        </g>
        <path d="M92 26 a56 56 0 0 1 0 112 a44 56 0 0 0 0-112z" fill={K} opacity=".18" />
      </g>
      <ellipse cx="92" cy="82" rx="74" ry="14" fill="none" stroke={O} strokeWidth="3" transform="rotate(-18 92 82)" strokeDasharray="160 40" />
      <circle cx="26" cy="30" r="2.5" fill={C} /><circle cx="148" cy="20" r="2" fill={C} />
      <path d="M22 96 l2 6 6 2 -6 2 -2 6 -2-6 -6-2 6-2z" fill={C} />
    </svg>
  );
}

export function TapeComputer(p: P) {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true" {...p}>
      <rect x="128" y="34" width="26" height="90" fill={C2} stroke={K} strokeWidth="2.5" />
      <path d="M128 34 l10-10 h22 l-6 10z" fill={C} stroke={K} strokeWidth="2.5" strokeLinejoin="round" />
      <rect x="36" y="26" width="92" height="98" fill={C} stroke={K} strokeWidth="3" />
      <rect x="44" y="34" width="76" height="46" rx="3" fill={C2} stroke={K} strokeWidth="2" />
      {[64, 100].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="57" r="17" fill={C} stroke={K} strokeWidth="2.5" />
          <circle cx={cx} cy="57" r="12" fill="none" stroke={K} strokeWidth="1" opacity=".5" />
          {[0, 120, 240].map((a) => (
            <circle key={a} cx={cx + 8 * Math.cos((a * Math.PI) / 180)} cy={57 + 8 * Math.sin((a * Math.PI) / 180)} r="3.4" fill={K} />
          ))}
          <circle cx={cx} cy="57" r="2.5" fill={O} />
        </g>
      ))}
      <path d="M64 74 L100 74" stroke={K} strokeWidth="2" />
      <rect x="44" y="88" width="76" height="28" fill={C2} stroke={K} strokeWidth="2" />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={49 + (i % 6) * 11.5} y={93 + Math.floor(i / 6) * 11} width="8" height="6" rx="1"
          fill={[O, K, Y, K, M, O, K, Y, O, K, M, K][i]} />
      ))}
      <g fill={K}>{[46, 58, 70, 82, 94, 106].map((y) => <rect key={y} x="133" y={y} width="16" height="3" />)}</g>
      <circle cx="141" cy="114" r="3.5" fill={O} stroke={K} strokeWidth="1.5" />
    </svg>
  );
}

export function Rocket(p: P) {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true" {...p}>
      {/* exhaust trail */}
      <path d="M0 130 L78 70 L92 84 L22 130 Z" fill={Y} opacity=".9" />
      <path d="M8 130 L80 76 L86 82 L28 130 Z" fill={C} />
      <path d="M-4 112 L70 64 L74 70 L0 120 Z" fill={O2} />
      {/* clouds */}
      <g fill={C} stroke={K} strokeWidth="2">
        <circle cx="18" cy="122" r="14" /><circle cx="40" cy="126" r="12" /><circle cx="4" cy="108" r="10" />
      </g>
      {/* rocket body, pointing up-right */}
      <g transform="rotate(45 104 52)">
        <path d="M104 4 C118 20 120 44 118 76 L90 76 C88 44 90 20 104 4 Z" fill={C} stroke={K} strokeWidth="3" strokeLinejoin="round" />
        <path d="M104 4 C110 11 114 18 116 26 L92 26 C94 18 98 11 104 4 Z" fill={O} stroke={K} strokeWidth="2.5" strokeLinejoin="round" />
        <circle cx="104" cy="42" r="8" fill={T} stroke={K} strokeWidth="2.5" />
        <circle cx="101.5" cy="39.5" r="2.4" fill={M} />
        <path d="M90 58 L76 82 L90 78 Z" fill={O} stroke={K} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M118 58 L132 82 L118 78 Z" fill={O} stroke={K} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M100 58 h8 v24 h-8z" fill={O} stroke={K} strokeWidth="2" />
        <path d="M94 76 h20 l-4 8 h-12z" fill={K} />
      </g>
      {/* stars */}
      <g fill={C}>
        <path d="M30 26 l2 7 7 2 -7 2 -2 7 -2-7 -7-2 7-2z" />
        <path d="M148 98 l1.6 5 5 1.6 -5 1.6 -1.6 5 -1.6-5 -5-1.6 5-1.6z" />
        <circle cx="60" cy="16" r="2" /><circle cx="142" cy="12" r="2.5" />
      </g>
    </svg>
  );
}

export function Towers(p: P) {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true" {...p}>
      <circle cx="40" cy="40" r="16" fill={O} opacity=".9" />
      {/* skyline */}
      <g fill={T2} stroke={K} strokeWidth="2">
        <rect x="58" y="52" width="12" height="70" /><rect x="72" y="36" width="10" height="86" /><rect x="84" y="60" width="14" height="62" />
      </g>
      <path d="M77 20 V36" stroke={K} strokeWidth="2" />
      {/* needle tower */}
      <path d="M128 26 V122" stroke={K} strokeWidth="7" />
      <path d="M128 26 V122" stroke={C} strokeWidth="3.5" />
      <ellipse cx="128" cy="40" rx="22" ry="6" fill={C} stroke={K} strokeWidth="2.5" />
      <path d="M110 40 q18 -18 36 0" fill={M} stroke={K} strokeWidth="2.5" />
      <ellipse cx="128" cy="62" rx="12" ry="4" fill={O} stroke={K} strokeWidth="2" />
      <path d="M128 6 V24" stroke={K} strokeWidth="2" />
      {/* saucer dome */}
      <path d="M18 106 q34 -38 68 0" fill={M} stroke={K} strokeWidth="2.5" />
      <path d="M26 104 q26 -26 52 0" fill="none" stroke={K} strokeWidth="1.2" opacity=".5" />
      <ellipse cx="52" cy="106" rx="42" ry="7" fill={C} stroke={K} strokeWidth="2.5" />
      <path d="M44 112 v12 M60 112 v12" stroke={K} strokeWidth="3" />
      {/* curved road */}
      <path d="M0 126 C40 112 90 132 160 112 L160 122 C96 140 40 122 0 134 Z" fill={C} stroke={K} strokeWidth="2.5" />
      <path d="M4 130 C44 118 94 136 156 118" fill="none" stroke={O} strokeWidth="2" strokeDasharray="8 6" />
      <g fill={C}><circle cx="100" cy="18" r="2" /><circle cx="150" cy="8" r="1.8" /><circle cx="20" cy="12" r="2" /></g>
    </svg>
  );
}

/** Speedometer gauge for the result screen. `value` is 0 to 100. */
export function Gauge({ value, ...p }: P & { value: number }) {
  const a0 = 210, a1 = -30; // degrees, measured anticlockwise from 3 o'clock
  const ang = (v: number) => ((a0 - ((a0 - a1) * v) / 100) * Math.PI) / 180;
  const pt = (v: number, r: number) => [100 + r * Math.cos(ang(v)), 100 - r * Math.sin(ang(v))];
  const arc = (from: number, to: number, r: number) => {
    const [x0, y0] = pt(from, r), [x1, y1] = pt(to, r);
    return `M${x0} ${y0} A${r} ${r} 0 ${(a0 - a1) * (to - from) / 100 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const [nx, ny] = pt(value, 62);
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" {...p}>
      <circle cx="100" cy="100" r="94" fill={C} stroke={K} strokeWidth="4" />
      <circle cx="100" cy="100" r="86" fill="none" stroke={K} strokeWidth="1.5" opacity=".4" />
      <path d={arc(0, 100, 72)} fill="none" stroke={C2} strokeWidth="16" />
      {value > 0 && <path d={arc(0, Math.max(1, value), 72)} fill="none" stroke={O} strokeWidth="16" />}
      {Array.from({ length: 21 }, (_, i) => {
        const [x0, y0] = pt(i * 5, 82), [x1, y1] = pt(i * 5, i % 5 ? 77 : 72);
        return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={K} strokeWidth={i % 5 ? 1.5 : 3} />;
      })}
      <line x1="100" y1="100" x2={nx} y2={ny} stroke={K} strokeWidth="5" strokeLinecap="round" style={{ transition: "all 1.2s cubic-bezier(.2,.8,.2,1)" }} />
      <circle cx="100" cy="100" r="9" fill={K} />
      <circle cx="54" cy="160" r="5" fill="none" stroke={K} strokeWidth="2.5" />
      <circle cx="146" cy="160" r="5" fill="none" stroke={K} strokeWidth="2.5" />
    </svg>
  );
}

export const TOPIC_ART: Record<string, (p: P) => React.ReactElement> = {
  gcc: Towers,
  movies: Rocket,
  code: TapeComputer,
  apps: Globe,
};

/** Crop of each artwork that reads well inside a small round badge. */
const BADGE_VIEW: Record<string, string> = { gcc: "8 0 150 130", movies: "58 -4 104 104", code: "28 18 132 112", apps: "32 22 120 120" };

export function TopicBadgeArt({ id, ...p }: P & { id: string }) {
  const A = TOPIC_ART[id] ?? Globe;
  return <A viewBox={BADGE_VIEW[id] ?? "0 0 160 130"} preserveAspectRatio="xMidYMid slice" {...p} />;
}

export function TopicArt({ id, ...p }: P & { id: string }) {
  const A = TOPIC_ART[id] ?? Globe;
  return <A {...p} />;
}

export function MenuIcon(p: P) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" {...p}><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>;
}

export function WhatsAppIcon(p: P) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...p}>
      <path d="M12 2.5a9.4 9.4 0 0 0-8.1 14.2L2.6 21.4l4.8-1.3A9.4 9.4 0 1 0 12 2.5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M8.6 7.6c.3-.6.6-.6.9-.6h.6c.2 0 .5 0 .7.5l.9 2.1c.1.3 0 .5-.1.7l-.6.7c-.2.2-.2.4 0 .7a7 7 0 0 0 3.3 2.9c.3.1.5.1.7-.1l.8-.9c.2-.2.4-.3.7-.2l2 1c.3.1.5.3.4.6-.1.9-.9 1.9-1.9 2-1 .2-2.3 0-4.4-1.1a11 11 0 0 1-4.2-4.3c-.8-1.5-.7-2.9-.3-3.6z" fill="currentColor" />
    </svg>
  );
}
export function LinkIcon(p: P) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" {...p}><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4L12 18.4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>;
}
export function TrashIcon(p: P) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function GlobeIcon(p: P) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" {...p}><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>;
}
