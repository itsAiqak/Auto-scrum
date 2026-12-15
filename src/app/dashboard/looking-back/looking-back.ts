import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LOOKING_BACK_WORKDAYS, StandupService } from '../../core/services/standup.service';
import { JiraTeam } from '../../core/services/jira-team.service';
import { JiraTicket } from '../../shared/models/recap.models';
import { JIRA_API_URL } from '../../core/api';
import { addWorkdays } from '../../shared/utils/workday';
import { shortenStory } from '../../shared/utils/ticket-text';

/** Ticket rows shown before "Show all". */
const SHOWN_TICKETS = 6;
const CATEGORY_ORDER = ['done', 'indeterminate', 'new'];
// shortcut: Jira's API gives no workflow order, so review/testing statuses are guessed by name; read the board's columns if the team's workflow differs.
const LATE_STAGE = /test|qa|review|verif|uat|deploy|release/i;

/** Furthest along first: done, then review/testing, then other work in progress, then to do; ties by status, then key. */
export function byProgress(a: JiraTicket, b: JiraTicket): number {
  const rank = (t: JiraTicket) => CATEGORY_ORDER.indexOf(t.statusCategory) * 2 + (t.statusCategory === 'indeterminate' && LATE_STAGE.test(t.status) ? 0 : 1);
  return rank(a) - rank(b) || a.status.localeCompare(b.status) || a.key.localeCompare(b.key);
}

/**
 * My last two weeks (past workdays), from real data only: the Jira tickets I moved (GET /jira/team over the range,
 * my entry by email) and my commits per day. Plan items done shows once a past plan has items.
 */
@Component({
  selector: 'app-looking-back',
  templateUrl: './looking-back.html',
  styleUrl: './looking-back.scss',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LookingBackComponent {
  protected readonly standup = inject(StandupService);
  protected readonly stats = this.standup.myStats;
  protected readonly jiraStatus = signal<'loading' | 'ready' | 'unavailable'>('loading');
  protected readonly moved = signal<JiraTicket[]>([]);
  protected readonly showAll = signal(false);

  /** Oldest first, so the bars read left to right. */
  protected readonly days = computed(() => {
    const counts = new Map(this.standup.myHistory().map(day => [day.date, day.commitCount]));
    return Array.from({ length: LOOKING_BACK_WORKDAYS }, (_, i) => {
      const date = addWorkdays(this.standup.latestDate, i - LOOKING_BACK_WORKDAYS);
      return { date, commits: counts.get(date) ?? 0 };
    });
  });
  protected readonly commits = computed(() => this.days().reduce((total, day) => total + day.commits, 0));
  protected readonly activeDays = computed(() => this.days().filter(day => day.commits).length);
  protected readonly maxCommits = computed(() => Math.max(1, ...this.days().map(day => day.commits)));

  private readonly sorted = computed(() => [...this.moved()].sort(byProgress));
  protected readonly tickets = computed(() => (this.showAll() ? this.sorted() : this.sorted().slice(0, SHOWN_TICKETS)));
  protected readonly hiddenTickets = computed(() => Math.max(0, this.moved().length - SHOWN_TICKETS));
  /** "3 Ready for Testing · 2 Done …", for the stat's second line. */
  protected readonly statusCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const ticket of this.sorted()) counts.set(ticket.status, (counts.get(ticket.status) ?? 0) + 1);
    return [...counts].map(([status, count]) => `${count} ${status}`).join(' · ');
  });

  constructor() {
    void this.loadMoved();
  }

  protected summary(ticket: JiraTicket): string {
    return shortenStory(ticket.summary);
  }

  private async loadMoved(): Promise<void> {
    const to = this.standup.latestDate;
    try {
      const response = await fetch(`${JIRA_API_URL}/team?from=${addWorkdays(to, -LOOKING_BACK_WORKDAYS)}&to=${to}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const team: JiraTeam = await response.json();
      if (!team.configured) throw new Error('Jira not set up');
      const emails = this.standup.me.gitEmails.map(email => email.toLowerCase());
      this.moved.set(team.people.find(p => p.email && emails.includes(p.email.toLowerCase()))?.moved ?? []);
      this.jiraStatus.set('ready');
    } catch {
      this.jiraStatus.set('unavailable');
    }
  }
}
