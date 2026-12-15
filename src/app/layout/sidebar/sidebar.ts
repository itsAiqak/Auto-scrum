import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NavigationItem } from '../../shared/models/dashboard.models';
import { StandupService } from '../../core/services/standup.service';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { BrandLogoComponent } from '../../shared/components/brand-logo/brand-logo';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  imports: [RouterLink, RouterLinkActive, BrandLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SidebarComponent {
  protected readonly standup = inject(StandupService);
  protected readonly theme = inject(ThemeService);
  private readonly auth = inject(AuthService);

  protected get me() {
    return this.standup.me;
  }

  protected async signOut(): Promise<void> {
    await this.auth.logout();
    window.location.assign('/login');
  }

  protected readonly navigationItems: NavigationItem[] = [
    { id: 'dashboard', icon: 'bi-grid-1x2-fill', label: 'My standup', route: '/dashboard' },
    { id: 'standup', icon: 'bi-people-fill', label: 'Team board', route: '/standup' },
    { id: 'tasks', icon: 'bi-check2-square', label: 'Tasks', route: '/tasks' },
    { id: 'settings', icon: 'bi-gear-fill', label: 'Settings', route: '/settings' }
  ];
}
