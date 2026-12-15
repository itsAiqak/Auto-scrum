import { Injectable, computed, signal } from '@angular/core';
import { Member } from '../../shared/models/standup.models';
import { JiraTicket } from '../../shared/models/recap.models';
import { addWorkdays } from '../../shared/utils/workday';
import { JIRA_API_URL } from '../api';

/** One person of the Jira team, as GET /jira/team gives it. */
export type JiraPerson = {
  accountId: string;
  name: string;
  email: string | null;
  /** In progress now, in the open sprint. */
  inProgress: JiraTicket[];
  /** Flagged as blocked now, in the open sprint. */
  flagged: JiraTicket[];
  /** Status changed during the day before the standup. */
  moved: JiraTicket[];
};

export type JiraTeam = { configured: boolean; project: string; people: JiraPerson[] };

/** Who the team board shows: the real team from Jira, or the made-up demo teammates. Picked in Settings. */
export type TeamSource = 'jira' | 'demo';

/** 'off' = demo team (or not started, as in unit tests); 'unavailable' = Jira not set up or not reachable. */
export type JiraTeamStatus = 'off' | 'loading' | 'ready' | 'unavailable';

const SOURCE_KEY = 'autoscrum.team';
const AVATAR_COLORS = ['#7050e8', '#dc1bb9', '#3534df', '#277d78', '#e8710a', '#3a6ee8'];

/**
 * Members from the Jira team. A Jira person whose email belongs to one of `real` (the people who can sign in)
 * becomes that member, so their plans and commits stay theirs; real people not in Jira are kept too.
 */
export function teamMembers(team: JiraTeam, real: Member[]): Member[] {
  const project = team.project;
  const fromJira = team.people.map((person, index): Member => {
    const email = person.email?.toLowerCase();
    const known = email ? real.find(m => m.gitEmails.some(e => e.toLowerCase() === email)) : undefined;
    if (known) return { ...known, team: project, jiraId: person.accountId };
    const words = person.name.split(/\s+/).filter(Boolean);
    return {
      id: person.accountId,
      name: person.name,
      initials: words.slice(0, 2).map(word => word[0].toUpperCase()).join(''),
      role: `${project} · from Jira`,
      team: project,
      avatarColor: AVATAR_COLORS[index % AVATAR_COLORS.length],
      gitEmails: person.email ? [person.email] : [],
      jiraId: person.accountId
    };
  });
  const missing = real.filter(m => !fromJira.some(j => j.id === m.id)).map(m => ({ ...m, team: project }));
  return [...missing, ...fromJira];
}

/** The team board's people and their Jira tickets (GET /jira/team), one answer per standup day. */
@Injectable({ providedIn: 'root' })
export class JiraTeamService {
  readonly source: TeamSource = globalThis.localStorage?.getItem(SOURCE_KEY) === 'demo' ? 'demo' : 'jira';
  readonly status = signal<JiraTeamStatus>('off');
  /** Answers by standup day ('YYYY-MM-DD'). */
  readonly days = signal<Record<string, JiraTeam>>({});
  /** The team as of the latest day: who is on the board. */
  readonly latest = computed(() => this.days()[this.latestDate()] ?? null);
  private readonly latestDate = signal('');
  private readonly loading = new Set<string>();

  /** Switches the board's team and reloads: members are read once per page. */
  setSource(source: TeamSource): void {
    localStorage.setItem(SOURCE_KEY, source);
    location.reload();
  }

  /** Loads the latest day's team. From main.ts, never in unit tests, so tests keep the demo team. */
  async start(latestDate: string): Promise<void> {
    if (this.source !== 'jira') return;
    this.latestDate.set(latestDate);
    this.status.set('loading');
    await this.load(latestDate);
    this.status.set(this.latest()?.configured ? 'ready' : 'unavailable');
  }

  /** The person's tickets for the standup of `date`, once loaded. */
  person(date: string, accountId: string): JiraPerson | undefined {
    return this.days()[date]?.people.find(p => p.accountId === accountId);
  }

  /** Loads the standup of `date` (its "yesterday" is the workday before). Does nothing until started, or when loaded. */
  async load(date: string): Promise<void> {
    if (this.status() === 'off' || this.days()[date] || this.loading.has(date)) return;
    this.loading.add(date);
    try {
      const response = await fetch(`${JIRA_API_URL}/team?from=${addWorkdays(date, -1)}&to=${date}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const team: JiraTeam = await response.json();
      this.days.update(days => ({ ...days, [date]: team }));
    } catch {
      // Jira or the backend is down: the board shows this day without Jira tickets.
    } finally {
      this.loading.delete(date);
    }
  }
}
