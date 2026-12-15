import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { StandupService } from '../core/services/standup.service';
import { JiraTeamService, TeamSource } from '../core/services/jira-team.service';
import { SidebarComponent } from '../layout/sidebar/sidebar';
import { TopbarComponent } from '../layout/topbar/topbar';

@Component({
  selector: 'app-settings',
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
  imports: [SidebarComponent, TopbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SettingsComponent {
  protected readonly standup = inject(StandupService);

  private readonly jiraTeam = inject(JiraTeamService);

  protected setTeamSource(event: Event): void {
    this.jiraTeam.setSource((event.target as HTMLSelectElement).value as TeamSource);
  }

  /** The setting just saved (each one saves as it changes), shown as "✓ Saved" for a moment. */
  protected readonly saved = signal<'time' | 'repos' | null>(null);
  private savedTimer?: ReturnType<typeof setTimeout>;

  protected setTime(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!value) return;
    this.standup.setStandupTime(value);
    this.flashSaved('time');
  }

  protected setSummaryRepo(repo: string, event: Event): void {
    this.standup.setSummaryRepo(repo, (event.target as HTMLInputElement).checked);
    this.flashSaved('repos');
  }

  private flashSaved(setting: 'time' | 'repos'): void {
    this.saved.set(setting);
    clearTimeout(this.savedTimer);
    this.savedTimer = setTimeout(() => this.saved.set(null), 2000);
  }
}
