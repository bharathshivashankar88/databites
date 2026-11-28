import { ogCard, OG_SIZE } from "@/lib/og";
import { serverClient } from "@/lib/supabase";

export const alt = "Join a Data Bites squad";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code;
  const sb = serverClient();
  const { data } = sb && /^[a-z0-9]{6,16}$/.test(code) ? await sb.rpc("squad_today", { p_code: code }) : { data: null };
  const sq = data as { name: string; members: number } | null;
  return ogCard({
    kicker: sq ? `Squad · ${sq.members} ${sq.members === 1 ? "member" : "members"}` : "Data Bites squad",
    title: sq ? `Join ${sq.name}` : "Join the squad",
    pill: "Same 5 questions every day",
  });
}
