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
import { toIsoDate } from '../shared/utils/workday';
import { shortenStory } from '../shared/utils/ticket-text';

/** Jira tickets listed on the Yesterday card; the rest is a "+N more" line. */
const MOVED_SHOWN = 4;
/** Names listed in the team strip; the rest is "and N more". */
const READY_NAMES_SHOWN = 4;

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

  /** On weekends the page prepares Monday's standup. */
  protected readonly subtitle = this.standup.latestDate !== toIsoDate(new Date())
    ? `Getting ready for ${formatDate(this.standup.latestDate, 'EEEE', 'en-US')}'s standup: "Yesterday" is your work on ${formatDate(this.standup.myStandup().yesterdayDate, 'EEE, d MMM', 'en-US')}`
    : 'Yesterday from your commits and Jira, today from your plan';

  private readonly editDialog = viewChild.required(EditDialogComponent);
  private readonly scrumDialog = viewChild.required(ScrumDialogComponent);

  protected readonly yesterday = computed(() => {
    const { yesterday, notes, planReview, jira, yesterdayDate } = this.mine();
    const moved = jira?.moved ?? [];
    // The AI's summary of the commits listed below it (and of my notes and Jira moves), or how far it got.
    // With no commits it shows only once ready: a day of meetings or reviews can still have one.
    const recap = this.standup.myRecap();
    const status = this.standup.myRecapStatus();
    const work = recap?.source === 'llm' ? recap.completedWork : [];
    const summary: NoteGroup = { title: 'AI summary', items: work.map(w => [...w.tickets, w.title].join(' · ')), details: work.map(w => w.description), ai: true };
    const ai: NoteGroup[] = !yesterday.length ? (work.length ? [summary] : [])
      : status === 'loading' ? [{ title: 'AI summary', items: [], ai: true, status: 'The AI is summarising your commits…', working: true }]
      : status === 'unavailable' ? [{ title: 'AI summary', items: [], ai: true, status: 'AI summary unavailable right now. Your commits are below.' }]
      : work.length ? [summary]
      : [];
    const commits = yesterday.reduce((total, work) => total + work.commits.length, 0);
    const branches = `${yesterday.length} ${yesterday.length === 1 ? 'branch' : 'branches'}`;
    // What I planned for that day, ticked as I go (or the next morning); a guess from commits until I tick it.
    const plan: NoteGroup[] = planReview.length ? [{
      title: `Planned · ${planReview.filter(item => item.done).length}/${planReview.length} done`,
      items: planReview.map(item => shortenStory(item.text)),
      checks: planReview.map(item => item.done),
      toggle: index => this.standup.setPlanReviewDone(index, !planReview[index].done)
    }] : [];
    // Once the AI summary covers them, the commits and Jira moves fold under a toggle: listed twice, the card ran off the page.
    const folded = work.length > 0 && (commits > 0 || moved.length > 0);
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    return {
      // The AI summary, then every commit under its branch, then what the coder added by hand.
      groups: [
        ...plan,
        ...ai,
        // Folded under the AI summary they're there to check it, so exact; without it they're the summary, so shortened.
        ...yesterday.map(work => ({ title: `${work.branch} · ${work.repo}`, items: work.commits.map(commit => (folded ? commit.message : summarizeCommit(commit.message))), more: folded })),
        // The first few only: a busy Jira day would push everything else off the card (the link chips list them all).
        // Folded, the link chips alone list them.
        ...(moved.length && !folded ? [{ title: 'Moved in Jira', items: [...moved.slice(0, MOVED_SHOWN).map(t => `${t.key} ${t.summary} → ${t.status}`), ...(moved.length > MOVED_SHOWN ? [`+${moved.length - MOVED_SHOWN} more`] : [])] }] : []),
        ...(notes.length ? [{ title: 'Added by you', items: notes }] : [])
      ],
      moreLabel: folded ? `Show the ${[...(commits ? [plural(commits, 'commit', 'commits')] : []), ...(moved.length ? [plural(moved.length, 'Jira move', 'Jira moves')] : [])].join(' and ')}` : '',
      count: commits + moved.length + notes.length + (commits || moved.length ? 0 : work.length),
      meta: `${formatDate(this.mine().yesterdayDate, 'EEE d MMM', 'en-US')} · ${commits} ${commits === 1 ? 'commit' : 'commits'}${commits ? ` on ${branches}` : ''}${moved.length ? ` · ${moved.length} moved in Jira` : ''}`,
      // Repos aren't chips: each commit group's heading names its repo.
      chips: [],
      // Jira tickets the work names, opening in Jira.
      links: (recap?.tickets ?? []).map((t): NoteLink => ({ label: `${t.key} · ${t.status}`, url: t.url, title: t.summary, done: t.statusCategory === 'done' }))
    };
  });

  protected readonly today = computed(() => {
    const { today } = this.mine();
    const fromGit = today.filter(item => item.source === 'suggested').length;
    const fromAi = today.filter(item => item.source === 'ai').length;
    const carried = today.filter(item => item.source === 'carried').length;
    const fromJira = today.filter(item => item.source === 'jira').length;
    return {
      // Jira items saved before stories were shortened read short too.
      items: today.map(item => (item.source === 'jira' ? shortenStory(item.text) : item.text)),
      checks: today.map(item => !!item.done),
      meta: today.length ? `${today.filter(item => item.done).length}/${today.length} done` : '0 items',
      chips: [...(carried ? [`${carried} carried over`] : []), ...(fromJira ? [`${fromJira} from Jira`] : []), ...(fromAi ? [`${fromAi} from AI`] : []), ...(fromGit ? [`${fromGit} from git`] : [])],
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

  /** "Use N flagged tickets" on the empty Blockers card. */
  protected readonly flaggedLabel = computed(() => {
    const count = this.standup.myFlagged().length;
    return count ? `Use ${count} flagged ${count === 1 ? 'ticket' : 'tickets'} from Jira` : '';
  });

  /** Who has a plan for the standup (or finished a scrum turn), by first name. */
  protected readonly ready = computed(() => {
    const ready = this.standup.teamStatus().filter(s => s.ready).map(s => s.member.name.split(' ')[0]);
    const shown = ready.slice(0, READY_NAMES_SHOWN).join(', ');
    return {
      count: ready.length,
      names: ready.length > READY_NAMES_SHOWN ? `${shown} and ${ready.length - READY_NAMES_SHOWN} more` : shown || 'No one has planned yet',
      all: ready.join(', ')
    };
  });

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
