import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { formatDate } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SidebarComponent } from '../layout/sidebar/sidebar';
import { TopbarComponent } from '../layout/topbar/topbar';
import { PlanList, StandupService, summarizeCommit } from '../core/services/standup.service';
import { ScrumSessionService } from '../core/services/scrum-session.service';
import { NoteGroup, NoteLink, StandupNoteCardComponent } from './standup-note-card/standup-note-card';
import { MyWorkComponent } from './my-work/my-work';
import { EditDialogComponent } from './edit-dialog/edit-dialog';
import { ScrumDialogComponent } from './scrum-dialog/scrum-dialog';
import { LookingBackComponent } from './looking-back/looking-back';
import { standupToText } from '../shared/utils/standup-text';

const pause = (ms: number) => new Promise(done => setTimeout(done, ms));

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  imports: [RouterLink, SidebarComponent, TopbarComponent, StandupNoteCardComponent, MyWorkComponent, EditDialogComponent, ScrumDialogComponent, LookingBackComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.theme-dark]': 'dark()' }
})
export class DashboardComponent {
  /** Dark unless this browser picked light. */
  protected readonly dark = signal(storedTheme() !== 'light');
  protected readonly standup = inject(StandupService);
  protected readonly live = inject(ScrumSessionService);
  protected readonly mine = this.standup.myStandup;

  private readonly editDialog = viewChild.required(EditDialogComponent);
  private readonly scrumDialog = viewChild.required(ScrumDialogComponent);

  protected readonly yesterday = computed(() => {
    const { yesterday, notes, planReview } = this.mine();
    // The AI's summary of the commits listed below it (and of my notes and Jira moves), or how far it got.
    // With no commits it shows only once ready: a day of meetings or reviews can still have one.
    const recap = this.standup.myRecap();
    const status = this.standup.myRecapStatus();
    const work = recap?.source === 'llm' ? recap.completedWork : [];
    const summary: NoteGroup = { title: 'AI summary', items: work.map(w => [...w.tickets, w.title].join(' · ')), details: work.map(w => w.description), ai: true };
    const ai: NoteGroup[] = !yesterday.length ? (work.length ? [summary] : [])
      : status === 'loading' ? [{ title: 'AI summary', items: [], ai: true, status: 'The AI is summarising your commits…' }]
      : status === 'unavailable' ? [{ title: 'AI summary', items: [], ai: true, status: 'AI summary unavailable right now. Your commits are below.' }]
      : work.length ? [summary]
      : [];
    const commits = yesterday.reduce((total, work) => total + work.commits.length, 0);
    const branches = `${yesterday.length} ${yesterday.length === 1 ? 'branch' : 'branches'}`;
    const planChip = planReview.length ? [`Plan ${planReview.filter(item => item.done).length}/${planReview.length} done`] : [];
    return {
      // The AI summary, then every commit under its branch, then what the coder added by hand.
      groups: [
        ...ai,
        ...yesterday.map(work => ({ title: `${work.branch} · ${work.repo}`, items: work.commits.map(commit => summarizeCommit(commit.message)) })),
        ...(notes.length ? [{ title: 'Added by you', items: notes }] : [])
      ],
      count: commits + notes.length + (commits ? 0 : work.length),
      meta: `${commits} ${commits === 1 ? 'commit' : 'commits'}${commits ? ` on ${branches}` : ''}`,
      chips: [...planChip, ...new Set(yesterday.map(work => work.repo))],
      // Jira tickets the work names, opening in Jira.
      links: (recap?.tickets ?? []).map((t): NoteLink => ({ label: `${t.key} · ${t.status}`, url: t.url, title: t.summary, done: t.statusCategory === 'done' }))
    };
  });

  protected readonly today = computed(() => {
    const { today } = this.mine();
    const fromGit = today.filter(item => item.source === 'suggested').length;
    const fromAi = today.filter(item => item.source === 'ai').length;
    const carried = today.filter(item => item.source === 'carried').length;
    return {
      items: today.map(item => item.text),
      meta: `${today.length} ${today.length === 1 ? 'item' : 'items'}`,
      chips: [...(carried ? [`${carried} carried over`] : []), ...(fromAi ? [`${fromAi} from AI`] : []), ...(fromGit ? [`${fromGit} from git`] : [])],
      // The AI's one-line focus for today, while nothing is planned yet.
      aiNote: today.length ? '' : (this.standup.myRecap()?.source === 'llm' ? this.standup.myRecap()!.todayFocus : '')
    };
  });

  protected readonly blockers = computed(() => {
    const { blockers, resolvedBlockers } = this.mine();
    return {
      items: blockers,
      meta: blockers.length ? `${blockers.length} ${blockers.length === 1 ? 'blocker' : 'blockers'}` : 'All clear',
      chips: resolvedBlockers.length ? [`${resolvedBlockers.length} resolved since yesterday`] : []
    };
  });

  protected readonly submittedCount = computed(() => this.standup.teamStatus().filter(s => s.submittedAt).length);

  /** "Use N suggestions" was clicked: the AI-style pause, then the items arrive one by one. */
  protected readonly planning = signal(false);

  protected readonly suggestionLabel = computed(() => {
    if (this.planning()) return 'AI is planning your day…';
    const count = this.standup.mySuggestions().length;
    return count ? `Use ${count} ${count === 1 ? 'suggestion' : 'suggestions'}` : '';
  });

  // Presentation only: the AI wrote these suggestions when the page opened, so the pause does no work.
  protected async useSuggestions(): Promise<void> {
    if (this.planning()) return;
    const suggestions = this.standup.mySuggestions();
    this.planning.set(true);
    await pause(1500);
    for (const { text, source } of suggestions) {
      this.standup.addItem('today', text, source);
      await pause(350);
    }
    this.planning.set(false);
  }

  protected readonly copied = signal(false);

  protected async copyForChat(): Promise<void> {
    const text = standupToText(this.mine(), formatDate(this.mine().date, 'EEE, d MMM', 'en-US'));
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      window.prompt('Copy your standup:', text);
    }
  }

  protected edit(list: PlanList): void {
    this.editDialog().open(list);
  }

  protected startScrum(): void {
    this.scrumDialog().open();
  }

  protected toggleTheme(): void {
    this.dark.update(dark => !dark);
    try { localStorage.setItem(THEME_KEY, this.dark() ? 'dark' : 'light'); } catch { /* storage unavailable: resets on reload */ }
  }
}

const THEME_KEY = 'autoscrum.theme';

function storedTheme(): string | null {
  try { return localStorage.getItem(THEME_KEY); } catch { return null; }
}
