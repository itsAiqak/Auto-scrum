/** One finished piece of work, as GET /recap groups it: the model words it, the numbers come from the commits. */
export type CompletedWork = {
  title: string;
  description: string;
  /** Repository of its last commit; null for work known only from a note. */
  project: string | null;
  filesChanged: number;
  /** ISO date-time (real UTC) of its last commit. */
  completedAt: string | null;
  /** Commit shas it covers. */
  commits: string[];
};

/** GET /recap: an AI summary of one person's day. 'fallback' = the LLM was down, so items are raw commit messages. */
export type DailyRecap = {
  /** 'YYYY-MM-DD' */
  date: string;
  completedWork: CompletedWork[];
  blockers: string[];
  todayFocus: string;
  suggestions: string[];
  source: 'llm' | 'fallback' | 'empty';
};
