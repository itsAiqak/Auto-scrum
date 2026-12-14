import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { SidebarComponent } from '../layout/sidebar/sidebar';
import { TopbarComponent } from '../layout/topbar/topbar';
import { StandupService } from '../core/services/standup.service';
import { StandupCardComponent } from './standup-card/standup-card';
import { TeamScrumDialogComponent } from './team-scrum-dialog/team-scrum-dialog';
import { Standup } from '../shared/models/standup.models';

/** Blocked, or nothing to show for yesterday (no pushes, Jira moves or notes): who the scrum master asks about first. */
export const needsAttention = (s: Standup) => s.blockers.length > 0 || (!s.yesterday.length && !s.notes.length && !s.jira?.moved.length);

@Component({
  selector: 'app-standup',
  templateUrl: './standup.html',
  styleUrl: './standup.scss',
  imports: [DatePipe, SidebarComponent, TopbarComponent, StandupCardComponent, TeamScrumDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StandupComponent {
  protected readonly standup = inject(StandupService);
  /** View-only filters: Team Scrum and the stats still cover the whole board. */
  protected readonly search = signal('');
  protected readonly attentionOnly = signal(false);
  protected readonly attentionCount = computed(() => this.standup.board().filter(needsAttention).length);
  protected readonly shown = computed(() => {
    const words = this.search().trim().toLowerCase();
    return this.standup.board().filter(s => (!words || s.member.name.toLowerCase().includes(words)) && (!this.attentionOnly() || needsAttention(s)));
  });
  protected readonly submittedPercent = computed(() => {
    const { submitted, members } = this.standup.stats();
    return members ? Math.round((submitted / members) * 100) : 0;
  });
}
