import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { StandupService } from '../core/services/standup.service';
import { JiraTeamService, TeamSource } from '../core/services/jira-team.service';
import { ApiTokenInfo, AuthService } from '../core/services/auth.service';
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
  protected readonly auth = inject(AuthService);

  private readonly jiraTeam = inject(JiraTeamService);

  protected readonly gitEmailsInput = signal(this.auth.user()?.gitEmails.join(', ') ?? '');
  protected readonly profileError = signal<string | null>(null);
  protected readonly savingProfile = signal(false);

  protected readonly tokens = signal<ApiTokenInfo[]>([]);
  protected readonly tokenLabel = signal('');
  protected readonly creatingToken = signal(false);
  protected readonly newlyCreatedToken = signal<string | null>(null);
  protected readonly tokenError = signal<string | null>(null);
  protected readonly copied = signal<'memberId' | 'token' | null>(null);

  /** The setting just saved (each one saves as it changes), shown as "✓ Saved" for a moment. */
  protected readonly saved = signal<'time' | 'repos' | 'profile' | null>(null);
  private savedTimer?: ReturnType<typeof setTimeout>;
  private copiedTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    if (this.auth.authenticated()) {
      void this.loadTokens();
    }
  }

  protected setTeamSource(event: Event): void {
    this.jiraTeam.setSource((event.target as HTMLSelectElement).value as TeamSource);
  }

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

  protected onTextInput(target: { set(v: string): void }, event: Event): void {
    target.set((event.target as HTMLInputElement).value);
  }

  protected async saveGitEmails(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.auth.authenticated() || this.savingProfile()) return;

    this.profileError.set(null);
    this.savingProfile.set(true);
    try {
      const gitEmails = this.gitEmailsInput()
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
      const result = await this.auth.updateProfile({ gitEmails });
      if (!result.ok) {
        this.profileError.set(result.error);
        return;
      }
      this.gitEmailsInput.set(this.auth.user()?.gitEmails.join(', ') ?? '');
      this.flashSaved('profile');
    } finally {
      this.savingProfile.set(false);
    }
  }

  protected async loadTokens(): Promise<void> {
    try {
      this.tokens.set(await this.auth.listTokens());
    } catch {
      // Non-fatal if backend is unreachable while editing settings.
    }
  }

  protected async createToken(event: Event): Promise<void> {
    event.preventDefault();
    const label = this.tokenLabel().trim();
    if (!label || this.creatingToken()) return;

    this.tokenError.set(null);
    this.creatingToken.set(true);
    try {
      const created = await this.auth.createToken(label);
      this.newlyCreatedToken.set(created.token);
      this.tokenLabel.set('');
      await this.loadTokens();
    } catch (error) {
      this.tokenError.set(error instanceof Error ? error.message : 'Could not create API token.');
    } finally {
      this.creatingToken.set(false);
    }
  }

  protected async revokeToken(id: number): Promise<void> {
    this.tokenError.set(null);
    try {
      await this.auth.revokeToken(id);
      this.tokens.update(list => list.filter(item => item.id !== id));
    } catch (error) {
      this.tokenError.set(error instanceof Error ? error.message : 'Could not revoke API token.');
    }
  }

  protected async copyText(kind: 'memberId' | 'token', value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.copied.set(kind);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(null), 2000);
    } catch {
      // Clipboard unavailable (e.g. non-secure context or test).
    }
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return 'Never used';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
  }

  private flashSaved(setting: 'time' | 'repos' | 'profile'): void {
    this.saved.set(setting);
    clearTimeout(this.savedTimer);
    this.savedTimer = setTimeout(() => this.saved.set(null), 2000);
  }
}
