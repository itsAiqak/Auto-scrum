import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Commit, PushDay } from '../../shared/models/standup.models';

/** Days listed before "Show older". */
const RECENT_DAYS = 5;

/** Trail: one rail going down, newest day first; each day lists every commit pushed that day, all branches together, or one branch with the filter. */
@Component({
  selector: 'app-push-trail',
  templateUrl: './push-trail.html',
  styleUrl: './push-trail.scss',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PushTrailComponent {
  readonly days = input.required<PushDay[]>();
  /** A commit's branch was clicked: show that branch's details. */
  readonly open = output<Commit>();

  /** 'repo/branch' picked in the filter; null = all branches. */
  protected readonly branch = signal<string | null>(null);
  protected readonly showOlder = signal(false);

  /** The branches on the trail, under their repo, for the filter. */
  protected readonly repos = computed(() => {
    const repos = new Map<string, Set<string>>();
    for (const commit of this.days().flatMap(day => day.commits)) {
      repos.set(commit.repo, (repos.get(commit.repo) ?? new Set()).add(commit.branch));
    }
    return [...repos].map(([repo, branches]) => ({ repo, branches: [...branches].sort() })).sort((a, b) => a.repo.localeCompare(b.repo));
  });
  protected readonly branchCount = computed(() => this.repos().reduce((total, repo) => total + repo.branches.length, 0));
  /** The picked branch, or null once it is no longer on the trail (another repo was chosen above). */
  protected readonly only = computed(() => {
    const picked = this.branch();
    return picked && this.repos().some(repo => repo.branches.some(name => `${repo.repo}/${name}` === picked)) ? picked : null;
  });

  private readonly filtered = computed(() => {
    const only = this.only();
    return this.days()
      .map(day => ({ date: day.date, commits: only ? day.commits.filter(c => `${c.repo}/${c.branch}` === only) : day.commits }))
      .filter(day => day.commits.length);
  });
  protected readonly shown = computed(() => (this.showOlder() ? this.filtered() : this.filtered().slice(0, RECENT_DAYS)));
  protected readonly olderCount = computed(() => Math.max(0, this.filtered().length - RECENT_DAYS));
}
