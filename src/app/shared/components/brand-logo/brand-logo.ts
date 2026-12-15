import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { ThemeService } from '../../../core/services/theme.service';

@Component({
  selector: 'app-brand-logo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="brand-logo" [class]="size()" [class.compact]="compact()" role="img" aria-label="AutoScrum">
      @if (!compact() && !theme.dark()) {
        <img class="brand-img" src="autoscrum-logo.webp" alt="AutoScrum" decoding="async" />
      } @else {
        <svg class="brand-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path
            d="M46.5 18.5A20 20 0 1 0 49 41.5"
            [attr.stroke]="theme.dark() ? '#F1F5F9' : '#0F2A6B'"
            stroke-width="6.5"
            stroke-linecap="round"
          />
          <path
            d="M43 42.5L51.5 34L54 45.5L43 42.5Z"
            [attr.fill]="theme.dark() ? '#F1F5F9' : '#0F2A6B'"
          />
          <path
            d="M24 31.5L30.5 38L49 19.5"
            [attr.stroke]="theme.dark() ? '#14B8A6' : '#0EA59A'"
            stroke-width="6.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        @if (!compact()) {
          <span class="brand-wordmark">AutoScrum</span>
        }
      }
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
    }
    .brand-logo {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      user-select: none;
    }
    .brand-img {
      display: block;
      width: auto;
      mix-blend-mode: multiply;
    }
    .brand-mark {
      display: block;
      flex: 0 0 auto;
    }
    .brand-wordmark {
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text);
      line-height: 1;
    }
    .sm .brand-img { height: 28px; }
    .sm .brand-mark { width: 28px; height: 28px; }
    .sm .brand-wordmark { font-size: 18px; }

    .md .brand-img { height: 34px; }
    .md .brand-mark { width: 34px; height: 34px; }
    .md .brand-wordmark { font-size: 22px; }

    .lg .brand-img { height: 42px; }
    .lg .brand-mark { width: 42px; height: 42px; }
    .lg .brand-wordmark { font-size: 27px; }
  `,
})
export class BrandLogoComponent {
  protected readonly theme = inject(ThemeService);
  readonly compact = input(false);
  readonly size = input<'sm' | 'md' | 'lg'>('md');
}
