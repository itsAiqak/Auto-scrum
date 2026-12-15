import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { StandupService } from '../../core/services/standup.service';
import { PushFeedService } from '../../core/services/push-feed.service';
import { BranchWork } from '../../shared/models/standup.models';
import { daysAgo } from '../../shared/utils/workday';
import { BranchCardComponent } from '../branch-card/branch-card';
import { PushTimelineComponent } from '../push-timeline/push-timeline';
import { PushTrailComponent } from '../push-trail/push-trail';
import { WorkDialogComponent } from '../work-dialog/work-dialog';

/** My Work panel: what I pushed, as branch cards, as a timeline (swimlanes) or as a trail (day by day), with commit details on click. */
@Component({
  selector: 'app-my-work',
  templateUrl: './my-work.html',
  styleUrl: './my-work.scss',
  imports: [BranchCardComponent, PushTimelineComponent, PushTrailComponent, WorkDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MyWorkComponent {
  protected readonly standup = inject(StandupService);
  protected readonly pushFeed = inject(PushFeedService);

  /** How far back all three views go: pushes at most N days ago, so "1d" is today and yesterday. Older branches hide behind "Show older". */
  protected readonly ranges = [1, 7, 14];
  protected readonly days = signal(14);
  protected readonly view = signal<'branches' | 'timeline' | 'trail'>('branches');
  /** null = all repos. */
  protected readonly repo = signal<string | null>(null);
  protected readonly showOlder = signal(false);

  protected readonly repos = this.standup.myRepos;
  protected readonly branches = computed(() => this.standup.myBranches().filter(b => !this.repo() || b.repo === this.repo()));
  private readonly recent = computed(() => this.branches().filter(b => daysAgo(b.lastPush) <= this.days()));
  protected readonly olderCount = computed(() => this.branches().length - this.recent().length);
  protected readonly shown = computed(() => (this.showOlder() ? this.branches() : this.recent()));
  /** The trail's days, for the chosen repo and range. */
  protected readonly trail = computed(() => {
    const repo = this.repo();
    return this.standup.myPushDays()
      .filter(day => daysAgo(day.date) <= this.days())
      .map(day => ({ date: day.date, commits: repo ? day.commits.filter(c => c.repo === repo) : day.commits }))
      .filter(day => day.commits.length);
  });

  private readonly dialog = viewChild.required(WorkDialogComponent);

  protected openBranch(branch: Pick<BranchWork, 'repo' | 'branch'>): void {
    this.dialog().open(branch.repo, branch.branch);
  }
}
