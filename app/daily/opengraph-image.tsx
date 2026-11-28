import { getDailyBite } from "@/lib/data";
import { ogCard, OG_SIZE } from "@/lib/og";

export const alt = "Today’s Data Bites";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 600;

export default async function Image() {
  const pack = await getDailyBite().catch(() => null);
  return ogCard({
    kicker: pack?.bite_number ? `Data Bites #${pack.bite_number}` : "Daily bite",
    title: "5 questions on real data. Same for everyone today.",
    pill: "Play once · share your grid",
  });
}
