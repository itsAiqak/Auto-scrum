import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Standup } from '../../models/standup.models';
import { DailyRecap } from '../../models/recap.models';
import { shortenStory } from '../../utils/ticket-text';

/**
 * What to read out for yesterday, short enough for a 30-second turn. With the AI summary of that day: its titles, my notes,
 * then the Jira moves it didn't name, one line per status with each ticket's goal under it in small print. Without: one line
 * per branch (merge-only ones dropped), my notes, and each Jira move with its user story shortened.
 */
export type ScrumLine = { text: string; tickets?: string[] };

export function scrumYesterday(standup: Pick<Standup, 'yesterday' | 'notes' | 'jira' | 'yesterdayDate'>, recap: DailyRecap | null): ScrumLine[] {
  const line = (text: string): ScrumLine => ({ text });
  const moved = standup.jira?.moved ?? [];
  if (recap?.source === 'llm' && recap.date === standup.yesterdayDate && recap.completedWork.length) {
    const named = new Set(recap.completedWork.flatMap(work => work.tickets));
    const byStatus = new Map<string, string[]>();
    for (const t of moved.filter(t => !named.has(t.key))) byStatus.set(t.status, [...(byStatus.get(t.status) ?? []), shortenStory(`${t.key} ${t.summary}`)]);
    return [
      ...recap.completedWork.map(work => line([...work.tickets, work.title].join(' · '))),
      ...standup.notes.map(line),
      ...[...byStatus].map(([status, tickets]) => ({ text: `Moved ${tickets.length} to ${status}`, tickets }))
    ];
  }
  return [
    ...standup.yesterday.filter(work => !work.commits.every(commit => /^merge\b/i.test(commit.message))).map(work => work.summary),
    ...standup.notes,
    ...moved.map(t => `${shortenStory(`${t.key} ${t.summary}`)} → ${t.status}`)
  ].map(line);
}

/** The short Yesterday / Today / Blockers lines a coder reads out at the scrum. */
@Component({
  selector: 'app-scrum-script',
  templateUrl: './scrum-script.html',
  styleUrl: './scrum-script.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ScrumScriptComponent {
  readonly standup = input.required<Standup>();
  /** The speaker's AI recap (only mine is loaded); used when it's of this standup's yesterday. */
  readonly recap = input<DailyRecap | null>(null);

  protected readonly yesterday = computed(() => scrumYesterday(this.standup(), this.recap()));
  protected readonly fromAi = computed(() => {
    const recap = this.recap();
    return recap?.source === 'llm' && recap.date === this.standup().yesterdayDate && recap.completedWork.length > 0;
  });
  protected readonly notFinished = computed(() => this.standup().planReview.filter(item => !item.done).map(item => shortenStory(item.text)));
  protected readonly today = computed(() => this.standup().today.map(item => shortenStory(item.text)));
}
