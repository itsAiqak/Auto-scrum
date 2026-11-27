import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { StandupService } from '../../core/services/standup.service';

/** Days listed before "Show older"; the stats always cover all of them. */
const RECENT_DAYS = 5;

/** My last two weeks of plans, from real data: three stats, then per day what I planned (done or not) and my blockers. */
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
  protected readonly showOlder = signal(false);

  /** Days with something planned or a blocker. Days with pushes only are on My Work's Trail. */
  private readonly days = computed(() => this.standup.myHistory().filter(day => day.plan.length || day.blockers.length));
  protected readonly history = computed(() => (this.showOlder() ? this.days() : this.days().slice(0, RECENT_DAYS)));
  protected readonly olderCount = computed(() => Math.max(0, this.days().length - RECENT_DAYS));

  protected doneCount(plan: { done: boolean }[]): number {
    return plan.filter(item => item.done).length;
  }
}
