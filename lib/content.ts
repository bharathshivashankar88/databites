/**
 * Seed content: the topics and 20 verified questions from the prototype.
 * The live app reads from Supabase; this file is the source for supabase/seed.sql
 * (run `npm run seed:build`) and the fallback when Supabase is not configured.
 */
import type { Question, Topic } from "./types.ts";

type SeedQuestion = Omit<Question, "topic_id" | "is_live" | "source" | "difficulty"> & {
  difficulty?: number;
  source_name: string;
  url?: string | null;
  as_of_date?: string | null;
};

export const TOPICS: Topic[] = [
  { id: "gcc", name: "GCCs and tech jobs", colour: "#1E4A4F", dark_colour: "#0F2A2D", hook: "Where the jobs are moving", is_live: true, sort_order: 1,
    icon: '<circle cx="32" cy="32" r="29" fill="#F3E6C8" stroke="#1B1A17" stroke-width="3"/><circle cx="41" cy="23" r="9" fill="#E8673A" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><rect x="15" y="18" width="17" height="34" fill="#1E4A4F" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><rect x="32" y="31" width="15" height="21" fill="#E9B44C" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><path d="M19 23h3M25 23h3M19 29h3M25 29h3M19 35h3M25 35h3M19 41h3M25 41h3" stroke="#F3E6C8" stroke-width="2.5"/><path d="M36 37h7M36 43h7" stroke="#1B1A17" stroke-width="2.5"/><path d="M10 52h44" stroke="#1B1A17" stroke-width="3" stroke-linecap="round"/>' },
  { id: "movies", name: "Movies and box office", colour: "#E8673A", dark_colour: "#A8401C", hook: "2026 at the box office", is_live: true, sort_order: 2,
    icon: '<circle cx="32" cy="32" r="29" fill="#F3E6C8" stroke="#1B1A17" stroke-width="3"/><rect x="14" y="29" width="36" height="21" rx="3" fill="#E8673A" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><g transform="rotate(-16 14 29)"><rect x="14" y="20" width="36" height="9" fill="#F3E6C8" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><path d="M21 20l5 9M31 20l5 9M41 20l5 9" stroke="#1B1A17" stroke-width="3.5"/></g><path d="M14 36h36" stroke="#1B1A17" stroke-width="2.5"/><path d="M32 39l2.4 4.8 5.3.8-3.8 3.7.9 5.2-4.8-2.5-4.8 2.5.9-5.2-3.8-3.7 5.3-.8z" fill="#E9B44C" stroke="#1B1A17" stroke-width="1.8" stroke-linejoin="round" transform="translate(0 -3) scale(1)"/>' },
  { id: "code", name: "Code puzzles", colour: "#E9B44C", dark_colour: "#A77A1F", hook: "What does it print?", is_live: true, sort_order: 3,
    icon: '<circle cx="32" cy="32" r="29" fill="#F3E6C8" stroke="#1B1A17" stroke-width="3"/><rect x="12" y="14" width="40" height="30" rx="6" fill="#E9B44C" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><rect x="17" y="19" width="30" height="20" rx="3" fill="#1E4A4F" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><path d="M27 25l-5 4 5 4M37 25l5 4-5 4M33.5 23l-3 12" fill="none" stroke="#F3E6C8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M26 44h12l3 8H23z" fill="#E8673A" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/>' },
  { id: "apps", name: "Apps, games and the internet", colour: "#9CC3AE", dark_colour: "#5E8A74", hook: "Downloads, crazes, crashes", is_live: true, sort_order: 4,
    icon: '<circle cx="32" cy="32" r="29" fill="#F3E6C8" stroke="#1B1A17" stroke-width="3"/><rect x="20" y="9" width="24" height="44" rx="6" fill="#1E4A4F" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><rect x="24" y="15" width="16" height="28" rx="2" fill="#F3E6C8" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><rect x="26.5" y="23" width="11" height="11" rx="2.5" fill="#E8673A" stroke="#1B1A17" stroke-width="2.5" stroke-linejoin="round"/><circle cx="29.5" cy="26" r="1.3" fill="#1B1A17"/><circle cx="32" cy="28.5" r="1.3" fill="#1B1A17"/><circle cx="34.5" cy="31" r="1.3" fill="#1B1A17"/><circle cx="32" cy="48" r="2" fill="#E9B44C" stroke="#1B1A17" stroke-width="1.5"/>' },
  ...[
    ["values", "Values: quick dilemmas"], ["ai", "AI and LLMs"], ["salaries", "Tech salaries"], ["startups", "Startups"], ["devtools", "Dev tools"],
    ["bigtech", "Big Tech"], ["blr", "Bengaluru life"], ["money", "Personal finance"], ["ipl", "Cricket and IPL"], ["phones", "Phones"],
    ["ev", "Cars and EVs"], ["travel", "Weekend travel"], ["mmm", "MMM and analytics"],
  ].map(([id, name], k): Topic => ({ id, name, colour: null, dark_colour: null, icon: null, hook: null, is_live: false, sort_order: 10 + k })),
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

export const SEED_QUESTIONS = Object.entries(SEED).flatMap(([topic_id, qs]) =>
  qs.map((q) => ({ ...q, topic_id, difficulty: q.difficulty ?? 2, is_live: true })),
);

export const LOCAL_QUESTIONS: Question[] = SEED_QUESTIONS.map(({ source_name, url, as_of_date, ...q }) => ({
  ...q,
  source: { source_name, url: url ?? null },
}));

/** One default pack per live topic: its five questions in order. */
export const SEED_PACKS = Object.entries(SEED).map(([topic_id, qs]) => ({
  id: `${topic_id}-classic`,
  topic_id,
  question_ids: qs.map((q) => q.id),
}));

export const CITIES = [
  "Bengaluru", "Mumbai", "Delhi NCR", "Hyderabad", "Chennai", "Pune", "Kolkata", "Ahmedabad", "Kochi",
  "Other city in India", "Outside India",
];
