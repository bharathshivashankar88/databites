import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Shell } from "@/components/Shell";
import { SquadView } from "@/components/SquadView";
import { serverClient } from "@/lib/supabase";

const valid = (c: string) => /^[a-z0-9]{6,16}$/.test(c);

async function squadName(code: string) {
  const sb = serverClient();
  if (!sb || !valid(code)) return null;
  const { data } = await sb.rpc("squad_today", { p_code: code });
  return (data as { name: string } | null)?.name ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const name = await squadName((await params).code);
  return name
    ? { title: `Join ${name}`, description: `Join the ${name} squad on Data Bites: five questions on real data, every day.` }
    : { title: "Squad" };
}

export default async function SquadPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!valid(code)) notFound();
  return (
    <Shell fit>
      <Header board="/leaderboard?tab=squads" />
      <div className="fill"><SquadView code={code} /></div>
    </Shell>
  );
}
