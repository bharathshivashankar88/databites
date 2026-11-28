/**
 * Seed content: topics, the question bank and packs.
 * The live app reads from Supabase; this file is the source for supabase/seed.sql
 * (run `npm run seed:build`) and the fallback when Supabase is not configured.
 */
import type { Question, Topic } from "./types.ts";
import { BANK, CATEGORY_PACKS, DAILY, DAILY_START } from "./bank.ts";

export type SeedQuestion = Omit<Question, "topic_id" | "is_live" | "source" | "difficulty" | "band"> & {
  band?: 1 | 2 | 3;
  source_name: string;
  url?: string | null;
  as_of_date?: string | null;
  /** True only once a person has re-checked the fact against its source. */
  checked?: boolean;
};

export const TOPICS: Topic[] = [
  { id: "daily", name: "Daily bite", kind: "daily", colour: "#9FD8B2", dark_colour: "#12302F", icon: null, hook: "Same 5 questions for everyone, every day", is_live: true, sort_order: 0 },
  { id: "world", name: "India vs the world", kind: "category", colour: "#1D4A4C", dark_colour: "#12302F", icon: null, hook: "Where India stands", is_live: true, sort_order: 1 },
  { id: "money", name: "Money and prices", kind: "category", colour: "#E8673A", dark_colour: "#A8401C", icon: null, hook: "Then vs now", is_live: true, sort_order: 2 },
  { id: "cricket", name: "Cricket by the numbers", kind: "category", colour: "#E8673A", dark_colour: "#A8401C", icon: null, hook: "Records and finals", is_live: true, sort_order: 3 },
  { id: "movies", name: "Bollywood and box office", kind: "category", colour: "#1D4A4C", dark_colour: "#12302F", icon: null, hook: "Hits, records, crores", is_live: true, sort_order: 4 },
  { id: "food", name: "Food", kind: "category", colour: "#1D4A4C", dark_colour: "#12302F", icon: null, hook: "What India eats and grows", is_live: true, sort_order: 5 },
  { id: "tech", name: "Tech, apps and AI", kind: "category", colour: "#E8673A", dark_colour: "#A8401C", icon: null, hook: "Downloads, launches, AI", is_live: true, sort_order: 6 },
  { id: "gcc", name: "GCCs and tech jobs", kind: "extra", colour: "#1D4A4C", dark_colour: "#12302F", icon: null, hook: "Where the jobs are moving", is_live: true, sort_order: 20 },
  { id: "code", name: "Code puzzles", kind: "extra", colour: "#E9B44C", dark_colour: "#A77A1F", icon: null, hook: "What does it print?", is_live: true, sort_order: 21 },
  { id: "apps", name: "Apps, games and the internet", kind: "retired", colour: null, dark_colour: null, icon: null, hook: null, is_live: false, sort_order: 90 },
];

const SEED: Record<string, SeedQuestion[]> = {
  gcc: [
    { id: "gcc-1", format: "slider", question_text: "How many global capability centres (GCCs) does India have?",
      options: { min: 0, max: 5000, step: 25, start: 1000 }, answer: { value: 2117 },
      explanation: "India has 2,117 GCCs, run by more than 500 Forbes Global 2000 companies.", source_name: "Nasscom–Zinnov, India GCC Landscape 2026 (FY26)" },
    { id: "gcc-2", format: "slider", question_text: "What share of all GCC hiring in India happens in Bengaluru?",
      options: { min: 0, max: 80, step: 1, start: 15, suffix: "%" }, answer: { value: 30 },
      explanation: "Bengaluru takes 30% of GCC hiring. Tier 2 cities are growing fastest.", source_name: "GCC hiring report via Business Today, Jul 2026" },
    { id: "gcc-3", format: "higher_lower", question_text: "Who added more net jobs in India in FY26?",
      options: { choices: ["GCCs", "IT services firms"] }, answer: { index: 0 },
      explanation: "GCCs added nearly 200,000 net jobs, almost twice the 110,000 added by IT services firms.", source_name: "TeamLease Digital, via TechRepublic, Jun 2026" },
    { id: "gcc-4", format: "true_false", question_text: "True or false: India’s GCCs earned more than $90 billion in revenue in FY26.",
      options: {}, answer: { value: true },
      explanation: "True. GCC revenue reached $98.4 billion in FY26, up from $64.6 billion in FY24.", source_name: "Nasscom–Zinnov, India GCC Landscape 2026" },
    { id: "gcc-5", format: "pick_one", question_text: "Roughly how many people work in India’s GCCs?",
      options: { choices: ["0.9 million", "1.5 million", "2.36 million", "5 million"] }, answer: { index: 2 },
      explanation: "About 2.36 million professionals worked in India’s GCCs in FY26.", source_name: "Nasscom–Zinnov, India GCC Landscape 2026" },
  ],
  movies: [
    { id: "movies-1", format: "slider", question_text: "How much did India’s box office gross in August 2026, the best month of the year?",
      options: { min: 0, max: 3000, step: 25, start: 900, prefix: "₹", suffix: " Cr" }, answer: { value: 1768 },
      explanation: "August 2026 grossed ₹1,768 Cr, driven by Hanuman Ansh, Toxic and Irumudi.", source_name: "Ormax Media, India Box Office Report, Aug 2026" },
    { id: "movies-2", format: "rank", question_text: "Rank these 2026 months by box office, highest first.",
      options: { items: ["April", "August", "October", "March"] }, answer: { order: ["August", "March", "October", "April"] },
      explanation: "August ₹1,768 Cr, March ₹1,690 Cr, October ₹1,550 Cr, April ₹787 Cr.", source_name: "Ormax Media, monthly India Box Office Reports, 2026" },
    { id: "movies-3", format: "higher_lower", question_text: "Which month earned more at India’s box office?",
      options: { choices: ["July 2026", "October 2026"] }, answer: { index: 0 },
      explanation: "Close call: July grossed ₹1,582 Cr, October ₹1,550 Cr.", source_name: "Ormax Media, India Box Office Reports" },
    { id: "movies-4", format: "slider", question_text: "What share of India’s first-half 2026 box office came from one film, Dhurandhar: The Revenge?",
      options: { min: 0, max: 60, step: 1, start: 8, suffix: "%" }, answer: { value: 20 },
      explanation: "One film took 20% of the first half. The top 15 films took 58%.", source_name: "Ormax Media, India Box Office Report, Jan–Jun 2026" },
    { id: "movies-5", format: "true_false", question_text: "True or false: February 2026 was the weakest month at the India box office since February 2023.",
      options: {}, answer: { value: true },
      explanation: "True. February 2026 grossed only ₹427 Cr.", source_name: "Ormax Media, India Box Office Report, Feb 2026" },
  ],
  code: [
    { id: "code-1", format: "code", question_text: "What does this print?",
      options: { code: "print(len(set([1, 2, 2, 3, 3, 3])))", lang: "Python", choices: ["6", "3", "2", "Error"] }, answer: { index: 1 },
      explanation: "A set keeps only unique values: {1, 2, 3}, so the length is 3.", source_name: "Run it yourself in Python 3" },
    { id: "code-2", format: "code", question_text: "What does this print?",
      options: { code: "console.log(0.1 + 0.2 === 0.3)", lang: "JavaScript", choices: ["true", "false", "undefined", "NaN"] }, answer: { index: 1 },
      explanation: "Floating-point maths makes 0.1 + 0.2 equal 0.30000000000000004, so the comparison is false.", source_name: "Run it yourself in any browser console" },
    { id: "code-3", format: "code", question_text: "What does this print?",
      options: { code: 'print("5" * 3)', lang: "Python", choices: ["15", "555", "Error", '"5""5""5"'] }, answer: { index: 1 },
      explanation: 'Multiplying a string by a number repeats it: "555".', source_name: "Run it yourself in Python 3" },
    { id: "code-4", format: "code", question_text: "What does this print?",
      options: { code: "console.log(typeof null)", lang: "JavaScript", choices: ['"null"', '"undefined"', '"object"', "Error"] }, answer: { index: 2 },
      explanation: 'A famous early JavaScript bug kept for compatibility: typeof null is "object".', source_name: "Run it yourself in any browser console" },
    { id: "code-5", format: "code", question_text: "What does this print?",
      options: { code: "a = [1, 2, 3]\nb = a\nb.append(4)\nprint(len(a))", lang: "Python", choices: ["3", "4", "Error", "None"] }, answer: { index: 1 },
      explanation: "b and a point to the same list, so appending to b changes a too.", source_name: "Run it yourself in Python 3" },
  ],
  apps: [
    { id: "apps-1", format: "slider", question_text: "How many times had Ludo King been downloaded, all-time, by mid-2025 (in millions)?",
      options: { min: 0, max: 3000, step: 25, start: 300, suffix: "M" }, answer: { value: 1250 },
      explanation: "Ludo King passed 1.25 billion downloads, India’s most downloaded mobile game since 2017.", source_name: "Sensor Tower, via Pocket Gamer.biz, 2025" },
    { id: "apps-2", format: "higher_lower", question_text: "Which was the bigger crowd?",
      options: { choices: ["Wordle: average daily players in 2025", "HQ Trivia: most players at one moment, ever"] }, answer: { index: 0 },
      explanation: "Wordle averaged about 4.05 million daily players in 2025; HQ Trivia peaked at 2.3 million at once.", source_name: "Udonis, 2026; TheWrap, 2020" },
    { id: "apps-3", format: "true_false", question_text: "True or false: QuizUp, the social quiz app with tens of millions of users, is still running today.",
      options: {}, answer: { value: false },
      explanation: "False. QuizUp couldn’t make money and was shut down in 2021.", source_name: "Buildd failure stories; Goodreads blog" },
    { id: "apps-4", format: "pick_one", question_text: "In which year did India’s games market first pass $1 billion in revenue?",
      options: { choices: ["2019", "2022", "2025", "Not yet"] }, answer: { index: 2 },
      explanation: "Revenue reached $1.04 billion in 2025, up 14.8% on the year.", source_name: "Niko Partners, via GameDev.net" },
    { id: "apps-5", format: "slider", question_text: "How many AI tools had the directory There’s An AI For That indexed by August 2026?",
      options: { min: 0, max: 100000, step: 500, start: 10000 }, answer: { value: 52140 },
      explanation: "52,140 tools, plus 1,463 language models mapped.", source_name: "There’s An AI For That homepage, 10 Aug 2026", as_of_date: "2026-08-10" },
  ],
};

// The first four topics came from the prototype. Apps questions now live in "Tech, apps and AI".
const MOVED: Record<string, string> = { apps: "tech" };
const RUN_IT_YOURSELF = new Set(["code"]);
// As-of dates for the prototype questions, read from their source names.
const AS_OF: Record<string, string> = {
  "gcc-1": "2026-03-31", "gcc-2": "2026-07-01", "gcc-3": "2026-06-01", "gcc-4": "2026-03-31", "gcc-5": "2026-03-31",
  "movies-1": "2026-08-31", "movies-2": "2026-10-31", "movies-3": "2026-10-31", "movies-4": "2026-06-30", "movies-5": "2026-02-28",
  "code-1": "2026-11-27", "code-2": "2026-11-27", "code-3": "2026-11-27", "code-4": "2026-11-27", "code-5": "2026-11-27",
  "apps-1": "2025-06-30", "apps-2": "2026-01-01", "apps-3": "2021-12-31", "apps-4": "2025-12-31",
};

export const SEED_QUESTIONS = [...Object.entries(SEED), ...Object.entries(BANK)].flatMap(([key, qs]) =>
  qs.map((q) => ({
    ...q,
    topic_id: MOVED[key] ?? key,
    as_of_date: q.as_of_date ?? AS_OF[q.id] ?? null,
    band: q.band ?? 2,
    difficulty: q.band ?? 2,
    checked: q.checked ?? RUN_IT_YOURSELF.has(key),
    is_live: true,
  })),
);

export const LOCAL_QUESTIONS: Question[] = SEED_QUESTIONS.map(({ source_name, url, as_of_date, checked: _c, ...q }) => ({
  ...q,
  source: { source_name, url: url ?? null, as_of_date: as_of_date ?? null },
}));

export type SeedPack = { id: string; topic_id: string; question_ids: string[]; is_daily: boolean; date: string | null; bite_number: number | null };

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Daily bites (#1 onwards), category packs, and the older packs kept as extras. */
export const SEED_PACKS: SeedPack[] = [
  ...DAILY.map((ids, k) => ({ id: `daily-${k + 1}`, topic_id: "daily", question_ids: ids, is_daily: true, date: addDays(DAILY_START, k), bite_number: k + 1 })),
  ...Object.entries(CATEGORY_PACKS).map(([topic_id, ids]) => ({ id: `${topic_id}-classic`, topic_id, question_ids: ids, is_daily: false, date: null, bite_number: null })),
  ...(["gcc", "movies", "code"] as const).map((id) => ({ id: `${id}-classic`, topic_id: id, question_ids: SEED[id].map((q) => q.id), is_daily: false, date: null, bite_number: null })),
  { id: "tech-classic", topic_id: "tech", question_ids: SEED.apps.map((q) => q.id), is_daily: false, date: null, bite_number: null },
];

export const CITIES = [
  "Bengaluru", "Mumbai", "Delhi NCR", "Hyderabad", "Chennai", "Pune", "Kolkata", "Ahmedabad", "Kochi",
  "Other city in India", "Outside India",
];
