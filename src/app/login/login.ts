import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { BrandLogoComponent } from '../shared/components/brand-logo/brand-logo';

export type AuthMode = 'login' | 'register';

export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/dashboard';
  if (next === '/login' || next.startsWith('/login?')) return '/dashboard';
  return next;
}

@Component({
  selector: 'app-login',
  templateUrl: './login.html',
  styleUrl: './login.scss',
  imports: [BrandLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);

  protected readonly mode = signal<AuthMode>('login');
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly role = signal('');
  protected readonly team = signal('');
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected setMode(mode: AuthMode): void {
    this.mode.set(mode);
    this.error.set(null);
  }

  protected onInput(target: { set(v: string): void }, event: Event): void {
    target.set((event.target as HTMLInputElement).value);
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.submitting()) return;

    this.error.set(null);
    const email = this.email().trim();
    const password = this.password();

    if (!email || !password) {
      this.error.set('Please enter your email and password.');
      return;
    }

    if (this.mode() === 'register') {
      if (!this.name().trim()) {
        this.error.set('Please enter your full name.');
        return;
      }
      if (password.length < 8) {
        this.error.set('Password must be at least 8 characters long.');
        return;
      }
    }

    this.submitting.set(true);
    try {
      const result =
        this.mode() === 'login'
          ? await this.auth.login(email, password)
          : await this.auth.register({
              name: this.name().trim(),
              email,
              password,
              role: this.role().trim() || undefined,
              team: this.team().trim() || undefined,
            });

      if (!result.ok) {
        this.error.set(result.error);
        return;
      }

      const next = safeNextPath(this.route.snapshot.queryParamMap.get('next'));
      this.navigateTo(next);
    } finally {
      this.submitting.set(false);
    }
  }

  protected navigateTo(path: string): void {
    window.location.assign(path);
  }
}
