// Server-side reads. Falls back to the bundled seed content when Supabase is not configured.
import { LOCAL_QUESTIONS, SEED_PACKS, TOPICS } from "./content.ts";
import { serverClient } from "./supabase.ts";
import type { ChallengeInfo, Pack, Question, Topic } from "./types.ts";

export async function getTopics(): Promise<Topic[]> {
  const sb = serverClient();
  if (!sb) return TOPICS;
  const { data, error } = await sb.from("topics").select("*").order("sort_order");
  if (error) throw error;
  return data as Topic[];
}

export async function getTopic(id: string): Promise<Topic | null> {
  return (await getTopics()).find((t) => t.id === id) ?? null;
}

async function hydrate(pack: { id: string; topic_id: string; question_ids: string[] }): Promise<Pack> {
  const sb = serverClient();
  let questions: Question[];
  if (!sb) {
    questions = LOCAL_QUESTIONS.filter((q) => pack.question_ids.includes(q.id));
  } else {
    const { data, error } = await sb
      .from("questions")
      .select("id, topic_id, format, question_text, options, answer, explanation, difficulty, is_live, sources(source_name, url)")
      .in("id", pack.question_ids);
    if (error) throw error;
    questions = (data ?? []).map(({ sources, ...q }: any) => ({ ...q, source: sources?.[0] ?? null }));
  }
  const byId = new Map(questions.map((q) => [q.id, q]));
  return { ...pack, questions: pack.question_ids.map((id) => byId.get(id)).filter(Boolean) as Question[] };
}

/** Today's daily pack for a topic if there is one, otherwise its standing pack. */
export async function getPackForTopic(topicId: string): Promise<Pack | null> {
  const sb = serverClient();
  if (!sb) {
    const p = SEED_PACKS.find((x) => x.topic_id === topicId);
    return p ? hydrate(p) : null;
  }
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const { data, error } = await sb
    .from("packs")
    .select("id, topic_id, question_ids, date, is_daily")
    .eq("topic_id", topicId)
    .or(`is_daily.eq.false,date.eq.${today}`)
    .order("is_daily", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return data?.[0] ? hydrate(data[0]) : null;
}

export async function getPackById(id: string): Promise<Pack | null> {
  const sb = serverClient();
  if (!sb) {
    const p = SEED_PACKS.find((x) => x.id === id);
    return p ? hydrate(p) : null;
  }
  const { data, error } = await sb.from("packs").select("id, topic_id, question_ids").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? hydrate(data) : null;
}

export async function getChallenge(id: string): Promise<ChallengeInfo | null> {
  const sb = serverClient();
  if (!sb || !/^[a-z0-9]{6,16}$/.test(id)) return null;
  const { data, error } = await sb.rpc("get_challenge", { p_id: id });
  if (error) throw error;
  return (data as ChallengeInfo) ?? null;
}
