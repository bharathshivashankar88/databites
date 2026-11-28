import { ogCard, OG_SIZE } from "@/lib/og";

export const alt = "Data Bites: small bites, big brain energy";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogCard({ kicker: "Free live trivia on real data", title: "Small bites. Big brain energy.", pill: "5 questions · Play now" });
}
