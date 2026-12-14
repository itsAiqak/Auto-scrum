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
  /** Keys of the Jira tickets its commits name (see DailyRecap.tickets). */
  tickets: string[];
};

/** A Jira ticket named in the day's commits, branches or notes. */
export type JiraTicket = {
  key: string;
  summary: string;
  status: string;
  /** 'new' (to do), 'indeterminate' (in progress) or 'done'. */
  statusCategory: string;
  url: string;
};

/** GET /recap: an AI summary of one person's day. 'fallback' = the LLM was down, so items are raw commit messages. */
export type DailyRecap = {
  /** 'YYYY-MM-DD' */
  date: string;
  completedWork: CompletedWork[];
  blockers: string[];
  todayFocus: string;
  suggestions: string[];
  /** Empty until the backend has Jira set up. */
  tickets: JiraTicket[];
  source: 'llm' | 'fallback' | 'empty';
};
