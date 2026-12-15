import { Injectable, computed, inject, signal } from '@angular/core';
import { BranchWork, Commit, DayPlan, HistoryDay, Member, PlanReviewItem, PlanSource, PushDay, Standup, Suggestion, WorkItem } from '../../shared/models/standup.models';
import { addWorkdays, nextStandupDay } from '../../shared/utils/workday';
import { SPEAKING_TARGET_SECONDS } from '../../shared/utils/stopwatch';
import { ticketItem } from '../../shared/utils/ticket-text';
import { JiraTicket } from '../../shared/models/recap.models';
import { MOCK_HISTORY_DAYS, MOCK_MEMBERS, MOCK_SUGGESTIONS, buildMockData } from '../data/standup.mock';
import { PushFeedService } from './push-feed.service';
import { RecapService } from './recap.service';
import { PLANS_API_URL } from '../api';
import { JiraTeamService, teamMembers } from './jira-team.service';
import { AuthService } from './auth.service';

export const ALL_TEAMS = 'All';

/** localStorage key of the standup time, set in Settings. */
const TIME_KEY = 'autoscrum.standupTime';
const savedStandupTime = () => globalThis.localStorage?.getItem(TIME_KEY) || '09:30';
/** localStorage key of the repos the AI summary leaves out, set in Settings. */
const SUMMARY_SKIP_KEY = 'autoscrum.summarySkip';
function savedSummarySkip(): string[] {
  try { return JSON.parse(globalThis.localStorage?.getItem(SUMMARY_SKIP_KEY) ?? '[]'); } catch { return []; }
}

export type PlanList = 'notes' | 'today' | 'blockers';

/** Jira tickets in progress shown as a teammate's Today; the rest is a "+N more in Jira" count. */
const JIRA_TODAY_ITEMS = 3;

/** How far Looking Back goes: two weeks of workdays. */
export const LOOKING_BACK_WORKDAYS = 10;

@Injectable({ providedIn: 'root' })
export class StandupService {
  /** The standup being prepared: today's until an hour after it starts, then the next workday's (fixed for the page's life). */
  readonly latestDate = nextStandupDay();
  readonly oldestDate = addWorkdays(this.latestDate, -MOCK_HISTORY_DAYS);

  private readonly auth = inject(AuthService);
  private readonly jiraTeam = inject(JiraTeamService);

  /** Signed-in user as a board Member; falls back to the mock person when unauthenticated (e.g. unit tests). */
  get me(): Member {
    const user = this.auth.user();
    if (user) return this.auth.toMember(user);
    const savedId = globalThis.localStorage?.getItem('autoscrum.me');
    return MOCK_MEMBERS.find(m => !m.demo && m.id === savedId) ?? MOCK_MEMBERS[0];
  }

  /** Who can appear as a real team member (registered accounts, or mock non-demo people in tests). */
  get people(): Member[] {
    if (!this.auth.user()) return MOCK_MEMBERS.filter(m => !m.demo);
    const byId = new Map<string, Member>();
    byId.set(this.me.id, this.me);
    for (const member of this.auth.members()) {
      const mapped = this.auth.toMember(member);
      if (!byId.has(mapped.id)) byId.set(mapped.id, mapped);
    }
    return [...byId.values()];
  }

  /** The board's people: the Jira team once loaded, just the real people while it loads, else real + demo teammates. */
  private readonly members = computed<Member[]>(() => {
    const status = this.jiraTeam.status();
    const team = this.jiraTeam.latest();
    // Me first, then the team as Jira lists it (by name).
    if (status === 'ready' && team) return teamMembers(team, this.people).sort((a, b) => Number(b.id === this.me.id) - Number(a.id === this.me.id));
    if (status === 'loading') return this.people;
    return this.auth.user() ? [...this.people, ...MOCK_MEMBERS.filter(m => m.demo)] : MOCK_MEMBERS;
  });
  /** Where the team comes from: see JiraTeamService.status. */
  readonly jiraStatus = this.jiraTeam.status;
  readonly teamSource = this.jiraTeam.source;
  readonly jiraProject = computed(() => this.jiraTeam.latest()?.project ?? '');
  /** True when the board shows made-up teammates (labelled "Demo"). */
  readonly hasDemo = computed(() => this.members().some(m => m.demo));
  /** Teammates' git emails (not mine), to load their real pushes for the board. */
  readonly teammateEmails = computed(() => this.members().filter(m => m.id !== this.me.id && !m.demo).flatMap(m => m.gitEmails));
  /** Teammates' dummy data, never mine: no dummy plan of mine can show up or be saved as mine. */
  private readonly mock = buildMockData(this.latestDate, this.me.id);
  private readonly pushFeed = inject(PushFeedService);
  /** Dummy commits plus the real ones pushed through the AutoScrum VS Code extension (mine and teammates'). */
  private readonly commits = computed<Commit[]>(() => [...this.mock.commits, ...this.pushFeed.commits(), ...this.pushFeed.teamCommits()]);
  private readonly plans = signal<DayPlan[]>(this.mock.plans);
  /** False once a change to my plan couldn't be saved (backend down): it then lives in this page only. */
  readonly planSaved = signal(true);
  /** Saving only starts after my saved plans are loaded, so a fresh page never overwrites them. */
  private plansLoaded = false;
  /** The load, then saves, one after another: an older version of a plan never lands after a newer one. */
  private saving: Promise<void> = Promise.resolve();
  private readonly recapService = inject(RecapService);
  /** My AI recap of yesterday (GET /recap); null while it loads or when the backend is down. */
  readonly myRecap = this.recapService.recap;
  readonly myRecapStatus = this.recapService.status;

  // ---- Scrum settings ----

  /** Seconds each person gets at the scrum; the countdowns use this. */
  readonly speakingSeconds = signal(SPEAKING_TARGET_SECONDS);
  /** Team scrum moves to the next person automatically when time is up. */
  readonly autoNext = signal(true);

  // ---- Team board ----

  readonly selectedDate = signal(this.latestDate);
  readonly selectedTeam = signal(ALL_TEAMS);

  readonly teams = computed(() => [ALL_TEAMS, ...new Set(this.members().map(m => m.team))]);
  readonly yesterdayDate = computed(() => addWorkdays(this.selectedDate(), -1));
  readonly canGoBack = computed(() => this.selectedDate() > this.oldestDate);
  readonly canGoForward = computed(() => this.selectedDate() < this.latestDate);
  readonly isLatest = computed(() => this.selectedDate() === this.latestDate);

  readonly board = computed<Standup[]>(() => {
    const team = this.selectedTeam();
    return this.members()
      .filter(member => team === ALL_TEAMS || member.team === team)
      .map(member => this.buildStandup(member, this.selectedDate()));
  });

  readonly stats = computed(() => {
    const board = this.board();
    const commits = board.flatMap(s => s.yesterday.flatMap(w => w.commits));
    return {
      members: board.length,
      ready: board.filter(s => s.ready).length,
      commits: commits.length,
      repos: new Set(commits.map(c => c.repo)).size,
      blocked: board.filter(s => s.blockers.length > 0).length
    };
  });

  previousDay(): void {
    if (this.canGoBack()) this.showDay(addWorkdays(this.selectedDate(), -1));
  }

  nextDay(): void {
    if (this.canGoForward()) this.showDay(addWorkdays(this.selectedDate(), 1));
  }

  goToLatest(): void {
    this.showDay(this.latestDate);
  }

  private showDay(date: string): void {
    void this.loadDayPlans(date);
    this.selectedDate.set(date);
    void this.jiraTeam.load(date); // that day's moved tickets
  }

  // ---- My standup (dashboard) ----

  /** Me as the board has me: with my Jira account once the team comes from Jira. */
  readonly myStandup = computed(() => this.buildStandup(this.members().find(m => m.id === this.me.id) ?? this.me, this.latestDate));

  /** My Jira tickets now (in progress, flagged), once the Jira team has loaded. */
  private readonly myJira = computed(() => {
    const jiraId = this.members().find(m => m.id === this.me.id)?.jiraId;
    return jiraId ? this.jiraTeam.person(this.latestDate, jiraId) : undefined;
  });

  /** My Jira tickets flagged as blocked, as blocker lines: offered on the Blockers card while it's empty. */
  readonly myFlagged = computed(() => (this.myJira()?.flagged ?? []).map(flaggedItem));

  /** Ideas for today not yet added: unfinished items from yesterday's plan first, then my Jira tickets in progress, then the AI's. */
  readonly mySuggestions = computed<Suggestion[]>(() => {
    const standup = this.myStandup();
    const carried = standup.planReview.filter(item => !item.done).map((item): Suggestion => ({ text: item.text, source: 'carried' }));
    const inProgress = this.myJira()?.inProgress ?? [];
    const tickets = inProgress.slice(0, JIRA_TODAY_ITEMS).map((t): Suggestion => ({ text: ticketItem(t), source: 'jira' }));
    const recap = this.myRecap();
    // The dummy git ideas only while the backend can't be reached, so they never pass for real ones.
    const ideas: Suggestion[] = recap
      ? recap.suggestions.map(text => ({ text, source: 'ai' }))
      : this.pushFeed.connected() ? [] : (MOCK_SUGGESTIONS[this.me.id] ?? []).map(text => ({ text, source: 'suggested' }));
    const taken = new Set(standup.today.map(item => item.text));
    return [...carried, ...tickets, ...ideas].filter(suggestion => {
      if (taken.has(suggestion.text)) return false;
      taken.add(suggestion.text);
      return true;
    });
  });

  /** Every repo I pushed to (real pushes only), A to Z. */
  readonly myRepos = computed(() => [...new Set(this.myBranches().map(b => b.repo))].sort());

  /** Repos the AI summary leaves out (Settings, remembered in this browser). Their commits still show everywhere else. */
  readonly summarySkip = signal<string[]>(savedSummarySkip());

  setSummaryRepo(repo: string, included: boolean): void {
    this.summarySkip.update(skip => (included ? skip.filter(r => r !== repo) : [...new Set([...skip, repo])]));
    localStorage.setItem(SUMMARY_SKIP_KEY, JSON.stringify(this.summarySkip()));
  }

  /** Start time of the daily standup, 'HH:mm' (Settings, remembered in this browser). */
  readonly standupTime = signal(savedStandupTime());

  setStandupTime(value: string): void {
    localStorage.setItem(TIME_KEY, value);
    this.standupTime.set(value);
  }

  /** Yesterday's blockers I haven't kept or resolved yet. */
  readonly pendingBlockers = computed(() => {
    const standup = this.myStandup();
    return standup.previousBlockers.filter(text => !standup.blockers.includes(text) && !standup.resolvedBlockers.includes(text));
  });

  /** The three steps of getting ready for the standup. */
  readonly readiness = computed(() => {
    const standup = this.myStandup();
    const steps = {
      yesterday: standup.reviewed.yesterday,
      today: standup.today.length > 0,
      blockers: this.pendingBlockers().length === 0 && (standup.reviewed.blockers || standup.blockers.length > 0)
    };
    return { ...steps, done: Object.values(steps).filter(Boolean).length, total: 3 };
  });

  /**
   * Looking Back: my last two weeks of workdays with a saved plan or a push, newest first (my data is always real):
   * what I planned, what got done, blockers, and whether I finished on time.
   */
  readonly myHistory = computed<HistoryDay[]>(() => {
    const days: HistoryDay[] = [];
    const myPushes = this.commits().filter(c => this.me.gitEmails.includes(c.authorEmail));
    for (let offset = 1; offset <= LOOKING_BACK_WORKDAYS; offset++) {
      const date = addWorkdays(this.latestDate, -offset);
      const plan = this.findPlan(this.me.id, date);
      const commits = myPushes.filter(c => c.timestamp.startsWith(date));
      if (!plan && !commits.length) continue;
      days.push({
        date,
        plan: reviewPlan(plan, commits),
        blockers: plan?.blockers ?? [],
        commitCount: commits.length,
        submittedAt: plan?.submittedAt ?? null,
        onTime: !!plan?.submittedAt && plan.submittedAt <= this.standupTime()
      });
    }
    return days;
  });

  readonly myStats = computed(() => {
    const history = this.myHistory();
    const planItems = history.flatMap(day => day.plan);
    const planDone = planItems.filter(item => item.done).length;
    const commits = history.reduce((total, day) => total + day.commitCount, 0);
    return {
      days: history.length,
      onTime: history.filter(day => day.onTime).length,
      onTimePercent: history.length ? Math.round((history.filter(day => day.onTime).length / history.length) * 100) : 0,
      planDone,
      planTotal: planItems.length,
      planPercent: planItems.length ? Math.round((planDone / planItems.length) * 100) : 0,
      commitsPerDay: history.length ? Math.round((commits / history.length) * 10) / 10 : 0,
      blockers: history.reduce((total, day) => total + day.blockers.length, 0)
    };
  });

  readonly teamStatus = computed(() =>
    this.members().map(member => {
      const plan = this.findPlan(member.id, this.latestDate);
      return { member, submittedAt: plan?.submittedAt ?? null, ready: isReady(plan), blocked: (plan?.blockers.length ?? 0) > 0 };
    })
  );

  /** My Work: every branch I really pushed to (through the AutoScrum extension, not dummy data), most recently pushed first. */
  readonly myBranches = computed<BranchWork[]>(() => {
    const branches = new Map<string, BranchWork>();
    const mine = this.pushFeed.commits().filter(c => this.me.gitEmails.includes(c.authorEmail));
    for (const commit of mine.sort((a, b) => b.timestamp.localeCompare(a.timestamp))) {
      const key = `${commit.repo}/${commit.branch}`;
      const branch = branches.get(key) ?? { repo: commit.repo, branch: commit.branch, commits: [], lastPush: commit.timestamp };
      branch.commits.push(commit);
      branches.set(key, branch);
    }
    return [...branches.values()];
  });

  /** My Work's Trail view: my pushes of the last two weeks (today too), all branches together, by day, newest first. */
  readonly myPushDays = computed<PushDay[]>(() => {
    const since = addWorkdays(this.latestDate, -LOOKING_BACK_WORKDAYS);
    const days = new Map<string, Commit[]>();
    const mine = this.pushFeed.commits().filter(c => this.me.gitEmails.includes(c.authorEmail) && c.timestamp.slice(0, 10) >= since);
    for (const commit of mine.sort((a, b) => b.timestamp.localeCompare(a.timestamp))) {
      const date = commit.timestamp.slice(0, 10);
      days.set(date, [...(days.get(date) ?? []), commit]);
    }
    return [...days].map(([date, commits]) => ({ date, commits }));
  });

  /** Who wrote a commit: the git author name when the source sent it, else the team member with that email, else the email. */
  authorOf(commit: Commit): { name: string; initials: string; email: string } {
    const name = commit.authorName || this.members().find(m => m.gitEmails.includes(commit.authorEmail))?.name || commit.authorEmail;
    const words = name.split(/[\s@._-]+/).filter(Boolean);
    return { name, initials: words.slice(0, 2).map(word => word[0].toUpperCase()).join(''), email: commit.authorEmail };
  }

  addItem(list: PlanList, text: string, source: PlanSource = 'manual'): void {
    const value = text.trim();
    if (!value) return;
    this.updateMyPlan(plan =>
      list === 'today' ? { ...plan, today: [...plan.today, { text: value, source }] } : { ...plan, [list]: [...plan[list], value] }
    );
  }

  removeItem(list: PlanList, index: number): void {
    const keep = (_: unknown, i: number) => i !== index;
    this.updateMyPlan(plan =>
      list === 'today' ? { ...plan, today: plan.today.filter(keep) } : { ...plan, [list]: plan[list].filter(keep) }
    );
  }

  /** Adds every current suggestion (carried-over first, then AI) to today's plan. */
  addAllSuggestions(): void {
    const suggestions = this.mySuggestions();
    if (!suggestions.length) return;
    this.updateMyPlan(plan => ({ ...plan, today: [...plan.today, ...suggestions.map(({ text, source }) => ({ text, source }))] }));
  }

  /** Adds my flagged Jira tickets to my blockers. */
  addFlaggedBlockers(): void {
    const flagged = this.myFlagged();
    if (!flagged.length) return;
    this.updateMyPlan(plan => ({ ...plan, blockers: [...plan.blockers, ...flagged] }));
  }

  /** Yesterday's blocker still applies: carry it into today. */
  keepBlocker(text: string): void {
    this.updateMyPlan(plan => ({ ...plan, blockers: [...plan.blockers, text], reviewed: { ...plan.reviewed, blockers: true } }));
  }

  resolveBlocker(text: string): void {
    this.updateMyPlan(plan => ({ ...plan, resolvedBlockers: [...plan.resolvedBlockers, text], reviewed: { ...plan.reviewed, blockers: true } }));
  }

  markReviewed(part: 'yesterday' | 'blockers'): void {
    if (this.myStandup().reviewed[part]) return;
    this.updateMyPlan(plan => ({ ...plan, reviewed: { ...plan.reviewed, [part]: true } }));
  }

  /** Owner's correction of the auto-detected done / not done for an item of yesterday's plan. */
  setPlanReviewDone(index: number, done: boolean): void {
    this.updateMyPlan(
      plan => ({ ...plan, today: plan.today.map((item, i) => (i === index ? { ...item, done } : item)) }),
      this.myStandup().yesterdayDate
    );
  }

  /** Ticks an item of today's plan as I finish it; tomorrow's Yesterday card starts from it. */
  setTodayDone(index: number, done: boolean): void {
    this.updateMyPlan(plan => ({ ...plan, today: plan.today.map((item, i) => (i === index ? { ...item, done } : item)) }));
  }

  submit(): void {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.updateMyPlan(plan => ({ ...plan, submittedAt: time }));
  }

  /** Loads my saved plans: Looking Back's two weeks and today. Saves wait for it; a plan changed meanwhile wins. */
  loadMyPlans(): Promise<void> {
    return (this.saving = this.saving.then(async () => {
      try {
        const from = addWorkdays(this.latestDate, -LOOKING_BACK_WORKDAYS);
        const response = await fetch(`${PLANS_API_URL}?member=${encodeURIComponent(this.me.id)}&from=${from}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const saved: DayPlan[] = await response.json();
        this.plans.update(plans => {
          const edited = new Set(plans.filter(p => p.memberId === this.me.id).map(p => p.date));
          return [...plans, ...saved.filter(p => p.memberId === this.me.id && !edited.has(p.date))];
        });
        this.plansLoaded = true;
      } catch {
        this.planSaved.set(false);
      }
    }));
  }

  /**
   * Loads everyone's saved plan of a day (GET /plans/day), so the board and "ready" show teammates' real plans.
   * Mine come from loadMyPlans; plans already here (mine, edited, demo) stay.
   */
  async loadDayPlans(date: string): Promise<void> {
    try {
      const response = await fetch(`${PLANS_API_URL}/day?date=${date}`);
      if (!response.ok) return;
      const saved: DayPlan[] = await response.json();
      this.plans.update(plans => {
        const have = new Set(plans.map(p => `${p.memberId}/${p.date}`));
        return [...plans, ...saved.filter(p => p.memberId !== this.me.id && !have.has(`${p.memberId}/${p.date}`))];
      });
    } catch {
      // Teammates then show as not ready; my own plan doesn't depend on this.
    }
  }

  private savePlan(plan: DayPlan): void {
    this.saving = this.saving.then(async () => {
      // Not loaded (backend down at start): saving now could replace a plan this page never saw.
      if (!this.plansLoaded) return this.planSaved.set(false);
      try {
        const response = await fetch(PLANS_API_URL, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(plan) });
        this.planSaved.set(response.ok);
      } catch {
        this.planSaved.set(false);
      }
    });
  }

  // ---- Helpers ----

  private findPlan(memberId: string, date: string): DayPlan | undefined {
    return this.plans().find(p => p.memberId === memberId && p.date === date);
  }

  /** Changes my plan of a day here, then saves the whole plan to the backend. */
  private updateMyPlan(change: (plan: DayPlan) => DayPlan, date = this.latestDate): void {
    const empty: DayPlan = { memberId: this.me.id, date, notes: [], today: [], blockers: [], resolvedBlockers: [], reviewed: { yesterday: false, blockers: false }, submittedAt: null };
    const plans = this.plans();
    const current = plans.find(p => p.memberId === this.me.id && p.date === date);
    const updated = change(current ?? empty);
    this.plans.set(current ? plans.map(p => (p === current ? updated : p)) : [...plans, updated]);
    this.savePlan(updated);
  }

  private buildStandup(member: Member, date: string): Standup {
    const yesterdayDate = addWorkdays(date, -1);
    const commits = this.commits()
      .filter(c => member.gitEmails.includes(c.authorEmail) && c.timestamp.startsWith(yesterdayDate))
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const plan = this.findPlan(member.id, date);
    const previousPlan = this.findPlan(member.id, yesterdayDate);
    const jira = member.jiraId ? this.jiraTeam.person(date, member.jiraId) : undefined;
    // Teammates who haven't written a plan: their Jira tickets in progress and flagged stand in (now only: Jira has no past state).
    const fromJira = !plan && member.id !== this.me.id && date === this.latestDate && jira;
    const inProgress = fromJira ? jira.inProgress : [];

    return {
      member,
      date,
      yesterdayDate,
      yesterday: groupByBranch(commits),
      planReview: reviewPlan(previousPlan, commits),
      notes: plan?.notes ?? [],
      today: plan?.today ?? inProgress.slice(0, JIRA_TODAY_ITEMS).map(t => ({ text: ticketItem(t), source: 'jira' as const })),
      blockers: plan?.blockers ?? (fromJira ? jira.flagged.map(flaggedItem) : []),
      previousBlockers: previousPlan?.blockers ?? [],
      resolvedBlockers: plan?.resolvedBlockers ?? [],
      reviewed: plan?.reviewed ?? { yesterday: false, blockers: false },
      submittedAt: plan?.submittedAt ?? null,
      ready: isReady(plan),
      jira: jira ? { moved: jira.moved, moreInProgress: Math.max(0, inProgress.length - JIRA_TODAY_ITEMS) } : null
    };
  }
}

function groupByBranch(commits: Commit[]): WorkItem[] {
  const groups = new Map<string, WorkItem>();
  for (const commit of commits) {
    const key = `${commit.repo}/${commit.branch}`;
    const group = groups.get(key) ?? { repo: commit.repo, branch: commit.branch, summary: summarizeCommit(commit.message), commits: [] };
    group.commits.push(commit);
    groups.set(key, group);
  }
  return [...groups.values()];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'add', 'start', 'continue', 'finish', 'wip', 'open', 'get', 'make', 'work',
  'feat', 'fix', 'test', 'chore', 'refactor', 'style', 'doc', 'feature', 'bugfix', 'hotfix'
]);

function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map(word => word.replace(/s$/, ''))
    .filter(word => word.length > 2 && !STOP_WORDS.has(word));
}

/** A day's plan items, done as the owner marked them, else as guessed from that day's commits. */
/** "Submitted" only came from Finish in the scrum dialog, which most never press: a plan for the day counts too. */
function isReady(plan: DayPlan | undefined): boolean {
  return !!plan && (!!plan.submittedAt || plan.today.length > 0);
}

function reviewPlan(plan: DayPlan | undefined, commits: Commit[]): PlanReviewItem[] {
  return (plan?.today ?? []).map(item => ({ text: item.text, done: item.done ?? matchesCommits(item.text, commits), auto: item.done === undefined }));
}

/** Rough guess until the backend links plans to tickets: done if 2+ of the item's keywords show up in that day's commits. */
function matchesCommits(text: string, commits: Commit[]): boolean {
  const pushed = new Set(commits.flatMap(c => keywords(`${c.message} ${c.branch}`)));
  const words = keywords(text);
  const hits = words.filter(word => pushed.has(word)).length;
  return hits > 0 && hits >= Math.min(2, words.length);
}

/** A Jira ticket flagged as blocked, as a blocker line. */
const flaggedItem = (t: JiraTicket) => `${t.key} ${t.summary} (flagged in Jira)`;

/** 'feat(sso): Google OAuth callback' -> 'Google OAuth callback'. A placeholder for a smarter (AI) summary later. */
export function summarizeCommit(message: string): string {
  const text = message.replace(/^\w+(\([^)]*\))?!?:\s*/, '').replace(/^WIP\s+/i, '').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
