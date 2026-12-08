import type { UsageStat } from "@/bindings";

/** Typing speed the dashboard compares speech against, in words per minute. */
export const TYPING_WPM = 40;
export const HEATMAP_WEEKS = 26;

const DAY_MS = 86_400_000;

/** Local calendar day key, e.g. "2026-12-08". */
export const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

export interface DashboardStats {
  wordsByDay: Map<string, number>;
  streak: number;
  record: number;
  totalWords: number;
  /** Change of the last 7 days vs the 7 before, in percent; null without a baseline. */
  weekChange: number | null;
  wpm: number | null;
  speechMinutes: number;
  typingMinutes: number;
  savedThisWeekMinutes: number;
  languages: { code: string | null; words: number }[];
}

export const computeStats = (
  rows: UsageStat[],
  now: Date = new Date(),
): DashboardStats => {
  const wordsByDay = new Map<string, number>();
  const words = new Map<string | null, number>();
  let totalWords = 0;
  let timedWords = 0;
  let timedMs = 0;
  let thisWeek = 0;
  let lastWeek = 0;
  const today = startOfDay(now).getTime();

  for (const r of rows) {
    const date = new Date(r.timestamp * 1000);
    const key = dayKey(date);
    wordsByDay.set(key, (wordsByDay.get(key) ?? 0) + r.words);
    words.set(r.language, (words.get(r.language) ?? 0) + r.words);
    totalWords += r.words;
    if (r.duration_ms > 0) {
      timedWords += r.words;
      timedMs += r.duration_ms;
    }
    const daysAgo = Math.floor((today - startOfDay(date).getTime()) / DAY_MS);
    if (daysAgo < 7) thisWeek += r.words;
    else if (daysAgo < 14) lastWeek += r.words;
  }

  const wpm = timedMs > 0 ? timedWords / (timedMs / 60_000) : null;
  // Rows without a duration (seeded from old history) are timed at the measured pace.
  const speechMinutes = wpm ? totalWords / wpm : 0;
  const typingMinutes = totalWords / TYPING_WPM;
  const savedThisWeekMinutes = wpm
    ? Math.max(0, thisWeek / TYPING_WPM - thisWeek / wpm)
    : 0;

  // A streak survives a day without dictation until that day ends.
  const cursor = new Date(today);
  if (!wordsByDay.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (wordsByDay.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  let record = 0;
  let run = 0;
  let prev: number | null = null;
  for (const key of [...wordsByDay.keys()].sort()) {
    const [y, m, d] = key.split("-").map(Number);
    const t = new Date(y, m - 1, d).getTime();
    run = prev !== null && Math.round((t - prev) / DAY_MS) === 1 ? run + 1 : 1;
    record = Math.max(record, run);
    prev = t;
  }

  return {
    wordsByDay,
    streak,
    record,
    totalWords,
    weekChange:
      lastWeek > 0
        ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100)
        : null,
    wpm,
    speechMinutes,
    typingMinutes,
    savedThisWeekMinutes,
    languages: [...words.entries()]
      .map(([code, w]) => ({ code, words: w }))
      .sort((a, b) => b.words - a.words),
  };
};

/** Heatmap columns: weeks (Monday first), oldest left, ending with the current week. */
export const heatmapWeeks = (now: Date = new Date()): Date[][] => {
  const monday = startOfDay(now);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: HEATMAP_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = new Date(monday);
      day.setDate(monday.getDate() - (HEATMAP_WEEKS - 1 - w) * 7 + d);
      return day;
    }),
  );
};
