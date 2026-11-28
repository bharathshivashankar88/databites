import { getChallenge, getTopic } from "@/lib/data";
import { ogCard, OG_SIZE } from "@/lib/og";

export const alt = "A Data Bites challenge";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const ch = await getChallenge((await params).id).catch(() => null);
  const topic = ch ? await getTopic(ch.topic_id) : null;
  if (!ch) return ogCard({ kicker: "You’ve been challenged", title: "Can you beat your friend?", pill: "Same five questions" });
  return ogCard({ kicker: `${topic?.name ?? "Data Bites"} · ${ch.sender_score}/100`, title: `Can you beat ${ch.sender_name}?`, pill: "Same five questions · Your turn" });
}
