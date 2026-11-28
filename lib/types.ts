export type Format = "slider" | "higher_lower" | "this_or_that" | "rank" | "true_false" | "pick_one" | "code";

export type Topic = {
  id: string;
  name: string;
  /** daily: the shared bite; category: one of the 6 launch categories; extra: bonus packs; retired/soon: hidden. */
  kind: "daily" | "category" | "extra" | "retired" | "soon";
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
  /** 1 easy, 2 medium, 3 hard. */
  band: number;
  is_live: boolean;
  source?: { source_name: string; url: string | null; as_of_date?: string | null } | null;
};

export type Pack = { id: string; topic_id: string; question_ids: string[]; questions: Question[]; is_daily?: boolean; date?: string | null; bite_number?: number | null };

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
  /** Daily bites only. */
  streak?: { current: number; best: number } | null;
};

export type DailyStanding = {
  score: number | null;
  rank: number | null;
  players: number;
  percentile: number | null;
  /** First tries per 10-point bucket: [0-9, 10-19, …, 90-100]. */
  dist: number[];
  streak_current: number;
  streak_best: number;
  rating: number | null;
  rating_bites: number;
  top_pct: number | null;
  season_rating: number | null;
  season_rank: number | null;
};

export type BoardRow = { rank: number; row_key: string; nickname: string; city: string | null; value: number; detail: string | null; is_me: boolean };

export type SquadInfo = {
  code: string;
  name: string;
  members: number;
  is_member: boolean;
  bite_number: number | null;
  played: number;
  avg: number | null;
  rows: { nickname: string; score: number | null; is_me: boolean }[];
  brain: number[] | null;
};
