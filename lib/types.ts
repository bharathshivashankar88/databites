export type Format = "slider" | "higher_lower" | "this_or_that" | "rank" | "true_false" | "pick_one" | "code";

export type Topic = {
  id: string;
  name: string;
  colour: string | null;
  dark_colour: string | null;
  icon: string | null; // inner SVG markup for a 24x24 stroke icon
  hook: string | null;
  is_live: boolean;
  sort_order: number;
};

export type SliderOptions = { min: number; max: number; step: number; start: number; prefix?: string; suffix?: string };
export type ChoiceOptions = { choices: string[]; code?: string; lang?: string };
export type RankOptions = { items: string[] };

export type Question = {
  id: string;
  topic_id: string;
  format: Format;
  question_text: string;
  options: SliderOptions | ChoiceOptions | RankOptions | Record<string, never>;
  answer: { value?: number | boolean; index?: number; order?: string[] };
  explanation: string;
  difficulty: number;
  is_live: boolean;
  source?: { source_name: string; url: string | null } | null;
};

export type Pack = { id: string; topic_id: string; question_ids: string[]; questions: Question[] };

/** What the player submitted: a number for sliders, an index for choices, an ordered list for rank. */
export type PlayerAnswer = number | string[];

export type Scored = { p: number; label: string };

export type ChallengeInfo = {
  id: string;
  pack_id: string;
  topic_id: string;
  sender_name: string;
  sender_score: number;
  sender_per_question: number[];
};

export type SubmitResult = {
  attempt_id: string;
  score: number;
  per_question: number[];
  is_first: boolean;
  rank_today: number | null;
  players_today: number;
  city: string | null;
  city_rank_today: number | null;
  percentile: number | null;
  challenge: { sender_name: string; sender_score: number; winner: "sender" | "receiver" | "draw" } | null;
};
