import { TIERS } from "@/lib/scoring";

export function Medal({ tier, id }: { tier: number; id: string }) {
  const t = TIERS[tier];
  const gid = `m${tier}${id}`;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={`${t.note} medal`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={t.c1} /><stop offset="1" stopColor={t.c2} />
        </linearGradient>
      </defs>
      <polygon points="50,3 91,26.5 91,73.5 50,97 9,73.5 9,26.5" fill={`url(#${gid})`} />
      <polygon points="50,13 82,31.5 82,68.5 50,87 18,68.5 18,31.5" fill="none" stroke="#0E1015" strokeOpacity=".22" strokeWidth="2" />
      <path d="M18 31.5L50 13l32 18.5" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2.5" />
      {Array.from({ length: t.stars }, (_, k) => (
        <polygon key={k} transform={`translate(${50 + (k - (t.stars - 1) / 2) * 15} 52) scale(.62)`}
          points="0,-10 2.9,-3.1 9.5,-3.1 4.2,1.2 6.2,8 0,4 -6.2,8 -4.2,1.2 -9.5,-3.1 -2.9,-3.1" fill="#0E1015" opacity=".85" />
      ))}
    </svg>
  );
}
